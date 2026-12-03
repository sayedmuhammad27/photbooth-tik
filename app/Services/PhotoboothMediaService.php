<?php

namespace App\Services;

use App\Models\Template;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\ImageManager;
use Throwable;

class PhotoboothMediaService
{
    /** Validasi payload foto (wajib) dan klip video (opsional per slot). */
    public function validateMedia(Request $request, int $slotCount): void
    {
        $request->validate([
            'photos'   => ['required', 'array', 'size:' . $slotCount],
            'photos.*' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png', 'max:12288'],
            'videos'   => ['nullable', 'array', 'max:' . $slotCount],
            'videos.*' => ['nullable', 'file', 'max:25600'],
        ], [
            'photos.required' => 'Foto belum dikirim.',
            'photos.array'    => 'Format foto tidak valid.',
            'photos.size'     => 'Jumlah foto harus tepat ' . $slotCount . ' untuk template ini.',
            'photos.*.image'  => 'Berkas harus berupa gambar.',
            'photos.*.mimes'  => 'Foto harus berformat JPG atau PNG.',
            'photos.*.max'    => 'Ukuran satu foto maksimal 12 MB.',
            'videos.array'    => 'Format daftar video tidak valid.',
            'videos.max'      => 'Jumlah klip video tidak boleh melebihi jumlah slot template.',
            'videos.*.file'   => 'Klip video harus berupa berkas yang sah.',
            'videos.*.max'    => 'Ukuran satu klip video maksimal 25 MB.',
        ]);
    }

    /**
     * Susun strip foto, simpan foto satuan & klip video opsional ke disk public.
     * Menjamin pembersihan berkas tertulis bila terjadi kegagalan.
     *
     * @return array{final_path: string, raw_photos: array<int, string>, raw_videos: array<int, ?string>, written: array<int, string>}
     */
    public function composeAndStore(Request $request, Template $template, string $token): array
    {
        $slotCount = (int) $template->slot_count;
        $files = array_values($request->file('photos', []));
        $uploadedVideos = $request->file('videos', []);
        if (! is_array($uploadedVideos)) {
            $uploadedVideos = [];
        }

        $disk = Storage::disk('public');
        $written = [];

        try {
            $width = Template::CANVAS_WIDTH;
            $height = Template::CANVAS_HEIGHT;

            $manager = new ImageManager(new Driver());
            $canvas = $manager->create($width, $height)->fill($template->bg_color ?: '#131947');

            foreach ($template->normalizedSlots() as $slot) {
                $file = $files[$slot['photo']] ?? null;
                if ($file === null) {
                    continue;
                }
                $photo = $manager->read($file->getRealPath())->cover($slot['width'], $slot['height']);
                $canvas->place($photo, 'top-left', $slot['x'], $slot['y']);
            }

            if ($template->frame_asset && $disk->exists($template->frame_asset)) {
                $frame = $manager->read($disk->path($template->frame_asset));
                if ($frame->width() !== $width || $frame->height() !== $height) {
                    $frame = $frame->resize($width, $height);
                }
                $canvas->place($frame, 'top-left', 0, 0);
            }

            $finalPath = "results/{$token}_final.jpg";
            $disk->put($finalPath, (string) $canvas->toJpeg(92));
            $written[] = $finalPath;

            $rawPaths = [];
            foreach ($files as $i => $file) {
                $ext = $file->guessExtension() === 'png' ? 'png' : 'jpg';
                $stored = $disk->putFileAs('results', $file, "{$token}_raw_" . ($i + 1) . ".{$ext}");
                if ($stored === false) {
                    throw new \RuntimeException('Gagal menyimpan foto satuan.');
                }
                $written[] = $stored;
                $rawPaths[] = $stored;
            }

            $rawVideos = array_fill(0, $slotCount, null);
            $hasAnyVideo = false;

            for ($i = 0; $i < $slotCount; $i++) {
                $videoFile = $uploadedVideos[$i] ?? null;
                if (! $videoFile instanceof UploadedFile || ! $videoFile->isValid()) {
                    continue;
                }

                $ext = $this->resolveValidatedVideoExtension($videoFile, $i);
                $storedVideo = $disk->putFileAs('results', $videoFile, "{$token}_video_" . ($i + 1) . ".{$ext}");
                if ($storedVideo === false) {
                    throw new \RuntimeException('Gagal menyimpan klip video satuan.');
                }
                $written[] = $storedVideo;
                $rawVideos[$i] = $storedVideo;
                $hasAnyVideo = true;
            }

            return [
                'final_path' => $finalPath,
                'raw_photos' => $rawPaths,
                'raw_videos' => $hasAnyVideo ? $rawVideos : [],
                'written'    => $written,
            ];
        } catch (Throwable $e) {
            foreach ($written as $path) {
                $disk->delete($path);
            }
            throw $e;
        }
    }

    /**
     * Tentukan ekstensi video yang sah (webm / mp4 / mov) serta periksa magic bytes
     * untuk mencegah berkas skrip atau HTML disamarkan sebagai video.
     */
    private function resolveValidatedVideoExtension(UploadedFile $file, int $slotIndex): string
    {
        $clientExt = strtolower((string) $file->getClientOriginalExtension());
        $clientMime = strtolower((string) $file->getClientMimeType());
        $detectedMime = strtolower((string) ($file->getMimeType() ?: ''));

        $blockedMimes = ['text/html', 'text/plain', 'text/x-php', 'application/x-php', 'application/javascript', 'image/svg+xml'];
        if (in_array($detectedMime, $blockedMimes, true) || in_array($clientMime, $blockedMimes, true)) {
            throw ValidationException::withMessages([
                "videos.{$slotIndex}" => ['Klip video harus berformat MP4 atau WebM yang valid.'],
            ]);
        }

        $head = '';
        $realPath = $file->getRealPath();
        if ($realPath && is_readable($realPath)) {
            $fh = @fopen($realPath, 'rb');
            if ($fh) {
                $head = (string) fread($fh, 32);
                fclose($fh);
            }
        }

        $isEbml = strlen($head) >= 4 && substr($head, 0, 4) === "\x1A\x45\xDF\xA3";
        $isMp4Box = strlen($head) >= 8 && substr($head, 4, 4) === 'ftyp';

        if (strlen($head) >= 12 && ! $isEbml && ! $isMp4Box) {
            throw ValidationException::withMessages([
                "videos.{$slotIndex}" => ['Isi berkas klip video tidak dikenali (harus MP4 atau WebM).'],
            ]);
        }

        if ($isMp4Box || str_contains($detectedMime, 'mp4') || str_contains($clientMime, 'mp4') || $clientExt === 'mp4') {
            return 'mp4';
        }
        if ($clientExt === 'mov' || str_contains($detectedMime, 'quicktime')) {
            return 'mov';
        }
        if ($isEbml || str_contains($detectedMime, 'webm') || str_contains($detectedMime, 'matroska') || str_contains($clientMime, 'webm') || $clientExt === 'webm') {
            return 'webm';
        }

        throw ValidationException::withMessages([
            "videos.{$slotIndex}" => ['Format klip video harus MP4 atau WebM.'],
        ]);
    }
}
