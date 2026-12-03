@extends('layouts.app')

@section('title', 'Hasil Foto : SnapTik')

@section('content')
<div class="result">
    <div class="result__head reveal">
        <h1>SESI SELESAI</h1>
        <p>Fotomu sudah jadi. Pindai QR di samping atau unduh langsung.</p>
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
            <img id="result-strip-img" src="{{ $session->final_url }}" alt="Strip foto hasil sesi {{ $session->id }}" width="1200" height="1800">
            @if(!empty($hasVideos) && !empty($templateData))
                <div id="result-strip-live" hidden></div>
            @endif
        </div>

        <div class="result__side">
            <div class="px-box qr reveal">
                <div class="qr__code" role="img" aria-label="QR code untuk membuka hasil foto">{!! $qrCode !!}</div>
                <div>
                    <h2>Bawa pulang lewat ponsel</h2>
                    <p>Arahkan kamera ponsel ke kode ini untuk membuka dan mengunduh fotomu.</p>
                    @if(!empty($shareUrl))
                        <p style="margin-top:10px;font-size:0.85rem;color:var(--color-sand);word-break:break-all">
                            <a href="{{ $shareUrl }}" target="_blank" rel="noopener" style="color:var(--color-sand);text-decoration:underline">{{ $shareUrl }}</a>
                        </p>
                    @endif
                </div>
            </div>

            <div class="result__actions">
                <a class="btn btn--primary btn--block" href="{{ route('photobooth.download', [$session->session_token, 'strip']) }}" download data-no-transition>UNDUH STRIP</a>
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
                <a class="btn btn--ghost btn--block" href="{{ route('home') }}">SELESAI</a>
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
