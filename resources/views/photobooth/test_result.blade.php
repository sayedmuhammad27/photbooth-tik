@extends('layouts.app')

@section('title', 'Hasil Test Foto : SnapTik')

@section('content')
<div class="result">
    <div class="result__head reveal">
        <span class="badge badge--danger" style="font-size:var(--fs-d-xs);margin-bottom:8px">@include('partials.icon', ['name' => 'flask']) MODE TEST FOTO</span>
        <h1 style="color:var(--color-cream)">PRATINJAU SELESAI</h1>
        <p>Strip foto percobaan Anda siap diunduh.<span class="sr-only">Foto ini TIDAK disimpan ke database</span></p>
    </div>

    <div class="result__grid">
        <div class="px-box px-box--raised result__strip is-printing">
            @if(!empty($hasVideos) && !empty($templateData))
                <div class="result__strip-bar">
                    <div class="seg" role="group" aria-label="Mode tampilan strip">
                        <button type="button" class="chip" data-result-strip-mode="photo" aria-pressed="true">Foto Strip</button>
                        <button type="button" class="chip" data-result-strip-mode="video" aria-pressed="false">Strip Video</button>
                    </div>
                    <button type="button" class="btn btn--ghost btn--xs" id="result-strip-playpause" hidden>Jeda</button>
                </div>
            @endif
            <img id="result-strip-img" src="{{ $finalUrl }}" alt="Strip foto hasil test" width="1200" height="1800">
            @if(!empty($hasVideos) && !empty($templateData))
                <div id="result-strip-live" hidden></div>
            @endif
        </div>

        <div class="result__side">
            @if(!empty($metadata['template']))
                <div class="px-box reveal" style="padding:var(--sp-4) var(--sp-5);border-left:4px solid var(--color-burgundy);margin-bottom:var(--sp-4)">
                    <span style="font-size:var(--fs-xs);color:var(--color-sand)">Template Dipilih:</span>
                    <div style="font-family:var(--font-display);font-size:var(--fs-md);color:var(--color-cream);font-weight:700">
                        {{ $metadata['template'] }}
                    </div>
                </div>
            @endif

            <div class="result__actions">
                <a class="btn btn--primary btn--block" href="{{ route('test.photo.download', $token) }}" download data-no-transition>
                    @include('partials.icon', ['name' => 'download']) UNDUH STRIP FOTO
                </a>
                @if(count($galleryItems) > 0)
                    <button type="button" class="btn btn--ghost btn--block" data-open-result-gallery="grid">
                        @include('partials.icon', ['name' => 'grid']) PREVIEW SEMUA FOTO ({{ count($galleryItems) }})
                    </button>
                @endif
                @if(!empty($hasVideos))
                    <button type="button" class="btn btn--ghost btn--block" data-open-result-gallery="reel">
                        @include('partials.icon', ['name' => 'film']) PUTAR SEMUA VIDEO
                    </button>
                @endif
                <a class="btn btn--ghost btn--block" href="{{ route('test.photo.setup') }}">
                    @include('partials.icon', ['name' => 'refresh']) AMBIL LAGI
                </a>
                <a class="btn btn--ghost btn--block" href="{{ route('home') }}">
                    @include('partials.icon', ['name' => 'home']) KEMBALI KE BERANDA
                </a>
            </div>
        </div>
    </div>

    @include('partials.result_gallery', ['items' => $galleryItems, 'hasVideos' => $hasVideos, 'templateData' => $templateData])
</div>
@endsection

@push('scripts')
<script src="{{ asset('assets/js/strip.js') }}?v={{ @filemtime(public_path('assets/js/strip.js')) }}" defer></script>
<script src="{{ asset('assets/js/result-gallery.js') }}?v={{ @filemtime(public_path('assets/js/result-gallery.js')) }}" defer></script>
@endpush
