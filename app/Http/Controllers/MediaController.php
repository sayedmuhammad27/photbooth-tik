<?php

namespace App\Http\Controllers;

use Illuminate\Support\Facades\Storage;

/**
 * Menyajikan file dari storage/app/public secara langsung sehingga aplikasi
 * tidak bergantung pada symlink `php artisan storage:link` (sering gagal di Windows).
 * Hanya folder results/ dan templates/ dengan nama file aman yang bisa diakses.
 */
class MediaController extends Controller
{
    public function show(string $path)
    {
        abort_unless(preg_match('#^(results|templates)/[A-Za-z0-9._-]+$#', $path) === 1, 404);
        abort_if(str_contains($path, '..'), 404);

        $disk = Storage::disk('public');
        abort_unless($disk->exists($path), 404);

        $headers = [
            'Cache-Control'          => 'public, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
        ];

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $mimeMap = [
            'jpg'  => 'image/jpeg',
            'jpeg' => 'image/jpeg',
            'png'  => 'image/png',
            'webp' => 'image/webp',
            'mp4'  => 'video/mp4',
            'webm' => 'video/webm',
            'mov'  => 'video/quicktime',
        ];
        if (isset($mimeMap[$ext])) {
            $headers['Content-Type'] = $mimeMap[$ext];
        }

        // Gunakan BinaryFileResponse agar HTTP Range (206) bekerja lancar untuk pemutaran <video>
        $localPath = $disk->path($path);
        if (is_file($localPath)) {
            return response()->file($localPath, $headers);
        }

        return $disk->response($path, null, $headers);
    }
}
