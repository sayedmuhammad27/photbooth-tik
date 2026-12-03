<?php

namespace App\Http\Controllers;

use App\Models\Template;
use App\Services\PhotoboothMediaService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

class TestPhotoController extends Controller
{
    /**
     * Galeri template khusus mode test foto.
     */
    public function setup()
    {
        $templates = Template::active()
            ->ordered()
            ->get()
            ->map(function (Template $t) {
                $arr = $t->toBoothArray();
                $arr['session_url'] = route('test.photo.session', $t);
                return $arr;
            })
            ->values();

        return view('photobooth.setup', [
            'templates'  => $templates,
            'isTestMode' => true,
        ]);
    }

    /**
     * Bilik kamera khusus test foto (tanpa perlu antrean).
     */
    public function create(Template $template)
    {
        if (! $template->is_active) {
            return redirect()->route('test.photo.setup')
                ->with('error', 'Template tersebut sedang tidak aktif. Pilih template lain.');
        }

        $digicam = null;
        if (config('photobooth.digicam.enabled')) {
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
            'isTestMode'  => true,
            'boothConfig' => [
                'template'     => $template->toBoothArray(),
                'process_url'  => route('test.photo.process', $template),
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
                'is_test_mode' => true,
            ],
        ]);
    }

    /**
     * Proses foto uji coba (test foto).
     * Foto & video disimpan sementara di disk, TETAPI TIDAK disimpan ke database photo_sessions.
     */
    public function process(Request $request, Template $template, PhotoboothMediaService $mediaService): JsonResponse
    {
        abort_unless($template->is_active, 404);

        $slotCount = (int) $template->slot_count;
        $mediaService->validateMedia($request, $slotCount);

        $token = 'test_' . Str::random(20);
        $disk = Storage::disk('public');
        $written = [];

        try {
            $stored = $mediaService->composeAndStore($request, $template, $token);
            $finalPath = $stored['final_path'];
            $rawPaths = $stored['raw_photos'];
            $rawVideos = $stored['raw_videos'];
            $written = $stored['written'];

            // Simpan metadata test di session (TIDAK KE DATABASE!)
            session([
                'test_photo_' . $token => [
                    'final_path'     => $finalPath,
                    'raw_paths'      => $rawPaths,
                    'raw_videos'     => $rawVideos,
                    'template'       => $template->name,
                    'template_booth' => $template->toBoothArray(),
                    'created_at'     => now()->format('H:i:s'),
                ],
            ]);

            return response()->json([
                'redirect' => route('test.photo.result', $token),
            ]);
        } catch (ValidationException $e) {
            throw $e;
        } catch (Throwable $e) {
            foreach ($written as $path) {
                $disk->delete($path);
            }
            Log::error('Test photo gagal diproses', ['exception' => $e]);

            return response()->json([
                'message' => 'Gagal memproses foto test. Silakan coba lagi.',
            ], 500);
        }
    }

    /**
     * Halaman hasil test foto (hanya sementara di session/disk, tidak di database).
     */
    public function result(string $token)
    {
        $finalPath = "results/{$token}_final.jpg";
        $disk = Storage::disk('public');

        abort_unless($disk->exists($finalPath), 404);

        $finalUrl = route('media', ['path' => $finalPath], false);
        $metadata = session('test_photo_' . $token, []);

        $rawPaths = is_array($metadata['raw_paths'] ?? null) ? array_values($metadata['raw_paths']) : [];
        $rawVideoPaths = is_array($metadata['raw_videos'] ?? null) ? array_values($metadata['raw_videos']) : [];

        $rawUrls = [];
        $galleryItems = [];
        $hasVideos = false;

        foreach ($rawPaths as $i => $rp) {
            if (! $disk->exists($rp)) {
                continue;
            }
            $photoUrl = route('media', ['path' => $rp], false);
            $rawUrls[] = $photoUrl;

            $vp = $rawVideoPaths[$i] ?? null;
            $videoUrl = (is_string($vp) && $vp !== '' && $disk->exists($vp))
                ? route('media', ['path' => $vp], false)
                : null;
            if ($videoUrl !== null) {
                $hasVideos = true;
            }

            $galleryItems[] = [
                'index'              => count($galleryItems),
                'number'             => count($galleryItems) + 1,
                'photo_url'          => $photoUrl,
                'video_url'          => $videoUrl,
                'download_photo_url' => route('test.photo.download', [$token, $i + 1]),
                'download_video_url' => $videoUrl ? route('test.photo.download', [$token, 'video-' . ($i + 1)]) : null,
            ];
        }

        return view('photobooth.test_result', [
            'token'        => $token,
            'finalUrl'     => $finalUrl,
            'rawUrls'      => $rawUrls,
            'galleryItems' => $galleryItems,
            'hasVideos'    => $hasVideos,
            'templateData' => $metadata['template_booth'] ?? null,
            'metadata'     => $metadata,
        ]);
    }

    /**
     * Unduh hasil test foto (strip, foto satuan N, atau video-N).
     */
    public function download(string $token, string $kind = 'strip'): BinaryFileResponse
    {
        $disk = Storage::disk('public');
        $metadata = session('test_photo_' . $token, []);

        if ($kind === 'strip') {
            $path = "results/{$token}_final.jpg";
            $name = "snaptik-test-{$token}.jpg";
        } elseif (preg_match('/^video-(\d+)$/', $kind, $matches)) {
            $idx = ((int) $matches[1]) - 1;
            $rawVideos = is_array($metadata['raw_videos'] ?? null) ? array_values($metadata['raw_videos']) : [];
            $path = $rawVideos[$idx] ?? null;
            abort_if(! is_string($path) || $path === '', 404);
            $ext = pathinfo($path, PATHINFO_EXTENSION) ?: 'webm';
            $name = "snaptik-test-{$token}-video" . ($idx + 1) . ".{$ext}";
        } else {
            $idx = ((int) $kind) - 1;
            $rawPaths = is_array($metadata['raw_paths'] ?? null) ? array_values($metadata['raw_paths']) : [];
            $path = $rawPaths[$idx] ?? null;
            abort_if(! is_string($path) || $path === '', 404);
            $ext = pathinfo($path, PATHINFO_EXTENSION) ?: 'jpg';
            $name = "snaptik-test-{$token}-foto{$kind}.{$ext}";
        }

        abort_unless($disk->exists($path), 404);

        return response()->download($disk->path($path), $name);
    }
}
