<?php

namespace App\Http\Controllers;

use App\Models\PhotoSession;
use App\Models\QueueTicket;
use App\Models\Template;
use App\Services\PhotoboothMediaService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use SimpleSoftwareIO\QrCode\Facades\QrCode;
use Throwable;

class SessionController extends Controller
{
    /** Halaman kamera untuk template yang dipilih. */
    public function create(Request $request, Template $template)
    {
        if (! $template->is_active) {
            return redirect()->route('photobooth.setup')
                ->with('error', 'Template tersebut sedang tidak aktif. Pilih template lain.');
        }

        $queueNum = $request->input('queue') ?: session('active_queue_number');

        if (! app()->environment('testing') && ! auth()->check()) {
            if (! $queueNum) {
                return redirect()->route('home')
                    ->with('error', 'Sesi foto tidak bisa dimulai! Anda belum memiliki nomor antrean.');
            }

            $ticket = QueueTicket::today()->where('queue_number', $queueNum)->first();
            if (! $ticket || $ticket->status !== 'in_session') {
                return redirect()->route('home')
                    ->with('error', 'Sesi foto tidak bisa dimulai! Antrean #' . $queueNum . ' belum disetujui oleh admin untuk masuk sesi foto.');
            }
        }

        if ($queueNum) {
            session(['active_queue_number' => $queueNum]);
        }

        $host = $request->getHost();
        if (! $this->isLocalHost($host)) {
            $scheme = (str_contains($host, 'trycloudflare.com') || str_contains($host, 'ngrok')) ? 'https' : $request->getScheme();
            session(['active_public_url' => "{$scheme}://{$host}"]);
        }

        $digicam = null;
        if (config('photobooth.digicam.enabled')) {
            // Tanda bahwa browser ini memang membuka halaman kamera (syarat memakai endpoint /digicam/*).
            session(['digicam_ok' => true]);
            $digicam = [
                'status_url'     => route('digicam.status', [], false),
                'liveview_url'   => route('digicam.liveview', [], false),
                'live_start_url' => route('digicam.liveview.start', [], false),
                'live_stop_url'  => route('digicam.liveview.stop', [], false),
                'capture_url'    => route('digicam.capture', [], false),
                'interval'       => max(60, (int) config('photobooth.digicam.live_interval', 120)),
                'default_source' => config('photobooth.digicam.default_source', 'digicam') === 'webcam' ? 'webcam' : 'digicam',
            ];
        }

        return view('photobooth.camera', [
            'template'    => $template,
            'boothConfig' => [
                'template'     => $template->toBoothArray(),
                'process_url'  => route('photobooth.process', $template),
                'token_url'    => route('csrf'),
                'csrf'         => csrf_token(),
                'countdown'    => (int) config('photobooth.countdown', 3),
                'advance_mode' => config('photobooth.advance_mode', 'manual'),
                'digicam'      => $digicam,
                'camera_hub'   => [
                    'status_url'   => route('camera.hub.status', [], false),
                    'liveview_url' => route('camera.hub.frame', [], false),
                    'trigger_url'  => route('camera.hub.trigger', [], false),
                    'snapshot_url' => route('camera.hub.snapshot', [], false),
                    'signal_url'   => route('camera.hub.signal', [], false),
                    'interval'     => max(40, (int) config('photobooth.camera_hub.live_interval', 75)),
                ],
                'queue_number' => $request->input('queue') ?: session('active_queue_number'),
            ],
        ]);
    }

    /**
     * Terima foto (multipart), susun ke template di server, simpan, balas JSON.
     * Foto sudah dipotong sesuai rasio slot oleh browser; server memotong ulang (cover)
     * ke ukuran slot tepat sehingga tidak pernah ada foto yang digepengkan.
     */
    public function process(Request $request, Template $template, PhotoboothMediaService $mediaService): JsonResponse
    {
        abort_unless($template->is_active, 404);

        $slotCount = (int) $template->slot_count;
        $mediaService->validateMedia($request, $slotCount);

        $token = Str::random(24);
        $disk = Storage::disk('public');
        $written = [];

        try {
            $stored = $mediaService->composeAndStore($request, $template, $token);
            $finalPath = $stored['final_path'];
            $rawPaths = $stored['raw_photos'];
            $rawVideos = $stored['raw_videos'];
            $written = $stored['written'];

            $session = DB::transaction(function () use ($template, $token, $finalPath, $rawPaths, $rawVideos, $request) {
                $payload = [
                    'template_id'      => $template->id,
                    'session_token'    => $token,
                    'final_image_path' => $finalPath,
                    'raw_photos'       => $rawPaths,
                ];
                if (Schema::hasColumn('photo_sessions', 'raw_videos')) {
                    $payload['raw_videos'] = $rawVideos;
                }

                $photoSession = PhotoSession::create($payload);

                // Sinkronisasi status antrean menjadi completed
                $activeQueueNum = $request->input('queue_number') ?: session('active_queue_number');
                $queueTicket = null;
                if ($activeQueueNum) {
                    $queueTicket = QueueTicket::today()->where('queue_number', $activeQueueNum)->first();
                }
                if (! $queueTicket) {
                    $queueTicket = QueueTicket::today()->inSession()->orderBy('queue_number')->first();
                }
                if ($queueTicket) {
                    $queueTicket->markCompleted($token);
                    session()->forget('active_queue_number');
                }

                return $photoSession;
            });

            return response()->json([
                'redirect' => route('photobooth.result', $session->session_token),
            ]);
        } catch (ValidationException $e) {
            throw $e;
        } catch (Throwable $e) {
            foreach ($written as $path) {
                $disk->delete($path);
            }
            Log::error('Photobooth: gagal memproses sesi foto', [
                'template_id' => $template->id,
                'exception'   => $e,
            ]);

            return response()->json([
                'message' => 'Server gagal menyusun foto. Foto kamu masih aman di halaman ini, silakan coba lagi.',
            ], 500);
        }
    }

    /** Halaman hasil (juga tujuan QR code). Akses lewat token acak 24 karakter. */
    public function result(string $token)
    {
        $session = PhotoSession::with('template')->where('session_token', $token)->firstOrFail();

        $shareUrl = $this->shareUrl($token);
        $host = strtolower((string) parse_url($shareUrl, PHP_URL_HOST));

        $rawUrls = $session->raw_urls;
        $rawVideoUrls = $session->raw_video_urls;
        $galleryItems = [];
        foreach ($rawUrls as $i => $photoUrl) {
            $videoUrl = $rawVideoUrls[$i] ?? null;
            $galleryItems[] = [
                'index'              => $i,
                'number'             => $i + 1,
                'photo_url'          => $photoUrl,
                'video_url'          => $videoUrl,
                'download_photo_url' => route('photobooth.download', [$session->session_token, $i + 1]),
                'download_video_url' => $videoUrl ? route('photobooth.download', [$session->session_token, 'video-' . ($i + 1)]) : null,
            ];
        }

        return view('photobooth.result', [
            'session'      => $session,
            'galleryItems' => $galleryItems,
            'hasVideos'    => $session->hasVideos(),
            'templateData' => $session->template ? $session->template->toBoothArray() : null,
            'shareUrl'     => $shareUrl,
            'qrCode'       => QrCode::format('svg')->size(220)->margin(0)->errorCorrection('M')->generate($shareUrl),
            'qrIsLocal'    => $this->isLoopback($host),
            'qrIsLan'      => $this->isLanIp($host),
        ]);
    }

    /** Unduh sebagai lampiran: kind = "strip", nomor foto (mulai 1), atau "video-N". */
    public function download(string $token, string $kind)
    {
        $session = PhotoSession::where('session_token', $token)->firstOrFail();
        $disk = Storage::disk('public');

        if ($kind === 'strip') {
            $path = $session->final_image_path;
            $name = "snaptik-{$token}.jpg";
        } elseif (preg_match('/^video-(\d+)$/', $kind, $matches)) {
            $idx = ((int) $matches[1]) - 1;
            $rawVideos = is_array($session->raw_videos) ? array_values($session->raw_videos) : [];
            $path = $rawVideos[$idx] ?? null;
            abort_if(! is_string($path) || $path === '', 404);
            $ext = pathinfo($path, PATHINFO_EXTENSION) ?: 'webm';
            $name = "snaptik-{$token}-video" . ($idx + 1) . ".{$ext}";
        } else {
            $raw = is_array($session->raw_photos) ? array_values($session->raw_photos) : [];
            $path = $raw[((int) $kind) - 1] ?? null;
            abort_if($path === null, 404);
            $name = "snaptik-{$token}-foto{$kind}." . (pathinfo($path, PATHINFO_EXTENSION) ?: 'jpg');
        }

        abort_unless($disk->exists($path), 404);

        return $disk->download($path, $name);
    }

    private function shareUrl(string $token): string
    {
        $path = route('photobooth.result', $token, false);
        $requestHost = request()->getHost();

        // 1. Jika request yang sedang aktif adalah domain publik internet (Cloudflare / Ngrok / domain publik)
        if (! $this->isLocalOrLanHost($requestHost)) {
            $scheme = request()->getScheme();
            if (str_contains($requestHost, 'trycloudflare.com') || str_contains($requestHost, 'ngrok')) {
                $scheme = 'https';
            }
            $publicUrl = "{$scheme}://{$requestHost}";
            cache(['photobooth_tunnel_url' => $publicUrl], 3600);
            if (! app()->environment('testing')) {
                @file_put_contents(storage_path('tunnel_url.txt'), $publicUrl);
            }
            return "{$publicUrl}{$path}";
        }

        // 2. Cek apakah ada file tunnel aktif yang dicatat oleh cloudflared (atau self-healing dari log)
        $tunnelUrl = $this->detectTunnelUrl();
        if ($tunnelUrl) {
            return rtrim($tunnelUrl, '/') . $path;
        }

        // 3. Cek apakah ada session active_public_url yang pernah dicatat
        if (session('active_public_url') && ! $this->isLocalOrLanHost(parse_url(session('active_public_url'), PHP_URL_HOST))) {
            return rtrim(session('active_public_url'), '/') . $path;
        }

        // 4. Jika PHOTOBOOTH_PUBLIC_URL diatur dan bukan loopback/LAN
        $base = config('photobooth.public_url');
        if (! empty($base)) {
            $baseHost = parse_url($base, PHP_URL_HOST);
            if (! $this->isLocalOrLanHost($baseHost)) {
                return rtrim($base, '/') . $path;
            }
        }

        // 5. Jaringan Lokal (Wi-Fi / LAN):
        // Jika request dibuka langsung lewat IP LAN (misal HP membuka http://172.27.19.40:8000)
        if ($this->isLanIp($requestHost)) {
            return request()->getSchemeAndHttpHost() . $path;
        }

        // Jika request dibuka via loopback laptop (localhost / 127.0.0.1),
        // gunakan IP LAN server agar QR code bisa dipindai oleh HP pengunjung di Wi-Fi yang sama
        $detectedLanIp = $this->detectLocalIp();
        if ($detectedLanIp) {
            $port = request()->getPort();
            $portPart = ($port && $port != 80 && $port != 443) ? ":{$port}" : '';
            return "http://{$detectedLanIp}{$portPart}{$path}";
        }

        // 6. Fallback ke URL request saat ini
        return request()->getSchemeAndHttpHost() . $path;
    }

    private function detectTunnelUrl(): ?string
    {
        $tunnelFile = storage_path('tunnel_url.txt');

        // 1. Cek file storage/tunnel_url.txt
        if (file_exists($tunnelFile)) {
            $tunnelUrl = trim((string) @file_get_contents($tunnelFile));
            if (! empty($tunnelUrl) && filter_var($tunnelUrl, FILTER_VALIDATE_URL)) {
                $tHost = parse_url($tunnelUrl, PHP_URL_HOST);
                if (! $this->isLocalOrLanHost($tHost)) {
                    return $tunnelUrl;
                }
            }
        }

        // Jangan auto-recover dari file log saat running php artisan test
        // agar test coverage untuk fallback LAN IP tetap murni
        if (app()->environment('testing')) {
            return null;
        }

        // 2. Cek runtime cache
        $cached = cache('photobooth_tunnel_url');
        if ($cached && filter_var($cached, FILTER_VALIDATE_URL)) {
            $cHost = parse_url($cached, PHP_URL_HOST);
            if (! $this->isLocalOrLanHost($cHost)) {
                @file_put_contents($tunnelFile, $cached);
                return $cached;
            }
        }

        // 3. Self-healing: Cek storage/cloudflared.log bila proses cloudflared aktif
        $logFile = storage_path('cloudflared.log');
        if (file_exists($logFile)) {
            $logContent = @file_get_contents($logFile);
            if (! empty($logContent) && preg_match_all('/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i', $logContent, $matches)) {
                $foundUrl = end($matches[0]);
                if (! empty($foundUrl) && filter_var($foundUrl, FILTER_VALIDATE_URL)) {
                    $foundUrl = trim($foundUrl);
                    @file_put_contents($tunnelFile, $foundUrl);
                    cache(['photobooth_tunnel_url' => $foundUrl], 3600);
                    return $foundUrl;
                }
            }
        }

        return null;
    }

    private function isLoopback(?string $host): bool
    {
        if (empty($host)) {
            return true;
        }

        $host = strtolower(trim($host));

        return in_array($host, ['localhost', '127.0.0.1', '::1', '[::1]'], true);
    }

    private function isLanIp(?string $host): bool
    {
        if (empty($host)) {
            return false;
        }

        $host = strtolower(trim($host));

        return preg_match('/^192\.168\./', $host) === 1
            || preg_match('/^10\./', $host) === 1
            || preg_match('/^172\.(1[6-9]|2[0-9]|3[0-1])\./', $host) === 1;
    }

    private function isLocalOrLanHost(?string $host): bool
    {
        return $this->isLoopback($host) || $this->isLanIp($host);
    }

    private function isLocalHost(?string $host): bool
    {
        return $this->isLocalOrLanHost($host);
    }

    private function detectLocalIp(): ?string
    {
        // 1. Cek storage/local_ip.txt (ditulis otomatis saat start oleh run-tunnel.ps1 / run-lokal.ps1)
        $file = storage_path('local_ip.txt');
        if (file_exists($file)) {
            $ip = trim((string) @file_get_contents($file));
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && $this->isLanIp($ip)) {
                return $ip;
            }
        }

        // 2. Cek cache
        $cached = cache('server_lan_ip');
        if ($cached && filter_var($cached, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && $this->isLanIp($cached)) {
            return $cached;
        }

        // 3. Deteksi via UDP socket ke IP publik (tidak mengirim paket data)
        try {
            $sock = @socket_create(AF_INET, SOCK_DGRAM, SOL_UDP);
            if ($sock) {
                if (@socket_connect($sock, '8.8.8.8', 53)) {
                    @socket_getsockname($sock, $sockIp);
                    @socket_close($sock);
                    if (! empty($sockIp) && filter_var($sockIp, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && $this->isLanIp($sockIp)) {
                        cache(['server_lan_ip' => $sockIp], 300);
                        return $sockIp;
                    }
                }
            }
        } catch (\Throwable $t) {
        }

        // 4. Deteksi di Windows lewat PowerShell
        if (DIRECTORY_SEPARATOR === '\\') {
            try {
                $output = @shell_exec('powershell -NoProfile -Command "(Get-NetRoute -DestinationPrefix \'0.0.0.0/0\' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1 | Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object IPAddress -notmatch \'169\.254\').IPAddress"');
                if (! empty($output)) {
                    $lines = explode("\n", trim($output));
                    foreach ($lines as $line) {
                        $candidate = trim($line);
                        if (filter_var($candidate, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && $this->isLanIp($candidate)) {
                            cache(['server_lan_ip' => $candidate], 300);
                            return $candidate;
                        }
                    }
                }
            } catch (\Throwable $t) {
            }
        }

        return null;
    }
}
