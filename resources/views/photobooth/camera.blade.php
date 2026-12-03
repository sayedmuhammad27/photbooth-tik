@extends('layouts.app')

@section('title', 'Sesi Foto : '.$template->name)
@section('body_class', 'booth-page')

@section('content')
@if(!empty($isTestMode))
    <div style="background:var(--burgundy-dark);color:var(--color-cream);padding:6px 14px;text-align:center;font-family:var(--font-display);font-size:var(--fs-d-xs);letter-spacing:.08em;border-bottom:1px solid var(--border-subtle)">
        @include('partials.icon', ['name' => 'flask']) MODE TEST FOTO
    </div>
@endif

<div class="topbar">
    <a class="back-link" href="{{ !empty($isTestMode) ? route('test.photo.setup') : route('photobooth.setup') }}">‹ Batalkan sesi</a>
    <h1 class="topbar__title">{{ $template->name }}</h1>
</div>

<div class="booth">
    <section class="booth__main" aria-label="Kamera">
        <div class="vf-wrap">
            <div class="vf is-mirrored" id="vf">
                <video id="cam-video" autoplay playsinline muted></video>
                <img class="vf__live" id="cam-live" alt="Live view kamera Canon">
                <div class="vf__grid" id="vf-grid" aria-hidden="true"></div>
                <div class="vf__guide" id="vf-guide" aria-hidden="true"></div>
                <div class="vf__rec" id="vf-rec" hidden aria-live="off">
                    <span class="vf__rec-dot" aria-hidden="true"></span>
                    <span>REC KLIP</span>
                </div>
                <div class="vf__count" id="vf-count" aria-hidden="true"><span></span></div>
                <div class="vf__flash" id="vf-flash" aria-hidden="true"></div>
                <div class="vf__wait" id="vf-wait" hidden role="status"><strong>Memotret…</strong><span>Tahan pose sampai kamera selesai</span></div>
                <div class="vf__prompt" id="vf-prompt" hidden>
                    <div class="vf__prompt-media" id="vf-prompt-media">
                        <video class="vf__prompt-thumb vf__prompt-thumb--video" id="vf-prompt-video" autoplay loop muted playsinline hidden></video>
                        <img class="vf__prompt-thumb" id="vf-prompt-thumb" alt="Pratinjau foto" hidden>
                        <button type="button" class="vf__prompt-media-toggle" id="btn-vf-media-toggle" hidden aria-label="Ubah pratinjau Video atau Foto">VIDEO</button>
                    </div>
                    <div class="vf__prompt-info">
                        <span class="vf__prompt-title" id="vf-prompt-title">Foto Selesai!</span>
                        <span class="vf__prompt-sub" id="vf-prompt-sub">Puas dengan hasilnya?</span>
                    </div>
                    <div class="vf__prompt-actions">
                        <button type="button" class="btn btn--ghost btn--sm" id="btn-vf-preview-all">@include('partials.icon', ['name' => 'grid']) Preview Semua</button>
                        <button type="button" class="btn btn--ghost btn--sm" id="btn-vf-retake">@include('partials.icon', ['name' => 'refresh']) Ulangi Foto Ini</button>
                        <button type="button" class="btn btn--primary btn--sm" id="btn-vf-next">@include('partials.icon', ['name' => 'play']) Lanjut ke Foto 2</button>
                        <button type="button" class="btn btn--ghost btn--sm" id="btn-vf-retake-session" hidden>@include('partials.icon', ['name' => 'refresh']) Ulangi Sesi</button>
                        <button type="button" class="btn btn--success btn--sm" id="btn-vf-finish" hidden>@include('partials.icon', ['name' => 'check']) Simpan & Selesai</button>
                    </div>
                </div>
                <div class="vf__msg" id="vf-msg" hidden role="alert">
                    <h2 id="vf-msg-title"></h2>
                    <p id="vf-msg-text"></p>
                    <div class="vf__msg-actions">
                        <button type="button" class="btn btn--primary btn--sm" id="vf-msg-retry">Coba lagi</button>
                        <button type="button" class="btn btn--ghost btn--sm" id="vf-msg-switch" hidden>Pakai webcam</button>
                        <label class="btn btn--ghost btn--sm" for="msg-upload">Unggah foto</label>
                        <input id="msg-upload" type="file" accept="image/jpeg,image/png" multiple hidden>
                    </div>
                </div>
            </div>
        </div>

        <div class="controls">
            <div class="controls__group" id="source-group" hidden>
                <label for="source-select">Sumber Kamera</label>
                <select class="select" id="source-select">
                    <option value="hub">Kamera Admin (Bilik)</option>
                    <option value="webcam">Webcam Perangkat Ini</option>
                    @if(!empty($boothConfig['digicam']))
                        <option value="digicam">Canon (digiCamControl)</option>
                    @endif
                </select>
            </div>
            <div class="controls__group" role="group" aria-label="Hitung mundur">
                <span>Timer</span>
                <div class="seg">
                    <button type="button" class="chip" data-secs="3" aria-pressed="true">3 dtk</button>
                    <button type="button" class="chip" data-secs="5" aria-pressed="false">5 dtk</button>
                    <button type="button" class="chip" data-secs="10" aria-pressed="false">10 dtk</button>
                </div>
            </div>
            <div class="controls__group" role="group" aria-label="Mode Lanjut Foto">
                <span>Lanjut</span>
                <div class="seg" id="advance-seg">
                    <button type="button" class="chip" data-advance="auto" aria-pressed="true" title="Lanjut otomatis ke foto berikutnya secara otomatis">Otomatis</button>
                    <button type="button" class="chip" data-advance="manual" aria-pressed="false" title="Tunggu tombol Lanjut atau Spasi sebelum foto berikutnya">Manual</button>
                </div>
            </div>
            <div class="controls__group" id="cam-group" hidden>
                <label for="cam-select">Kamera</label>
                <select class="select" id="cam-select"></select>
            </div>
            <button type="button" class="chip" id="btn-mirror" aria-pressed="true">Cermin</button>
            <button type="button" class="chip" id="btn-grid" aria-pressed="false">Garis bantu</button>
            <label class="chip" for="upload-input">Unggah foto</label>
            <input id="upload-input" type="file" accept="image/jpeg,image/png" multiple hidden>
        </div>

        <div class="actions">
            <button type="button" class="btn btn--primary btn--lg" id="btn-main" disabled>Ambil Foto Sekarang</button>
            <button type="button" class="btn btn--ghost btn--lg" id="btn-preview-all" hidden>@include('partials.icon', ['name' => 'film']) <span id="btn-preview-all-label">Preview Foto &amp; Video</span></button>
            <button type="button" class="btn btn--ghost btn--lg" id="btn-retake" hidden>@include('partials.icon', ['name' => 'refresh']) Ulangi foto ini</button>
            <button type="button" class="btn btn--ghost" id="btn-reset" hidden>Reset Semua Foto</button>
        </div>
        <p class="hint" id="hint"></p>
    </section>

    <aside class="booth__side" aria-label="Preview strip">
        <div class="px-box side-box">
            <h2>Preview strip</h2>
            <div id="strip-preview"></div>
        </div>
        <div class="px-box side-box">
            <div class="side-box__head">
                <h2>Progres</h2>
                <button type="button" class="btn btn--ghost btn--xs" id="btn-side-preview" hidden>Preview Semua</button>
            </div>
            <div class="progress" id="progress" aria-hidden="true"></div>
            <p class="progress__label" id="progress-label"></p>
            <div class="thumbs" id="thumbs" style="margin-top:12px"></div>
        </div>
    </aside>
</div>

<!-- Modal Preview Video Per Foto & Semua Foto Yang Sudah Di-take -->
<dialog class="review-modal" id="review-modal" aria-labelledby="review-modal-title">
    <div class="review-modal__head">
        <div>
            <h2 id="review-modal-title">PREVIEW HASIL TAKE</h2>
            <p class="review-modal__sub" id="review-modal-sub">Tinjau hasil foto dan klip video untuk setiap pose sebelum disimpan.</p>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" id="review-modal-close" aria-label="Tutup preview">@include('partials.icon', ['name' => 'close']) Tutup</button>
    </div>

    <div class="review-modal__bar">
        <div class="seg" role="tablist" aria-label="Mode preview hasil">
            <button type="button" class="chip" role="tab" data-review-tab="grid" aria-selected="true">@include('partials.icon', ['name' => 'grid']) Semua Foto</button>
            <button type="button" class="chip" role="tab" data-review-tab="focus" aria-selected="false">@include('partials.icon', ['name' => 'zoom-in']) Detail &amp; Video</button>
            <button type="button" class="chip" role="tab" data-review-tab="reel" aria-selected="false">@include('partials.icon', ['name' => 'film']) Putar Semua Video</button>
            <button type="button" class="chip" role="tab" data-review-tab="strip" aria-selected="false">@include('partials.icon', ['name' => 'image']) Preview Strip</button>
        </div>

        <div class="review-modal__tools" id="review-grid-tools">
            <div class="seg" role="group" aria-label="Tampilan media grid">
                <button type="button" class="chip" data-grid-media="video" aria-pressed="true">Video Klip</button>
                <button type="button" class="chip" data-grid-media="photo" aria-pressed="false">Foto Diam</button>
            </div>
            <button type="button" class="btn btn--ghost btn--sm" id="btn-grid-playpause" aria-pressed="false">@include('partials.icon', ['name' => 'pause']) Jeda Video</button>
        </div>
    </div>

    <div class="review-modal__body">
        <!-- Tab 1: Semua Foto Grid -->
        <section class="review-panel" id="review-panel-grid" aria-label="Daftar semua foto yang diambil">
            <div class="review-grid" id="review-grid"></div>
        </section>

        <!-- Tab 2: Detail Satu Foto & Video -->
        <section class="review-panel" id="review-panel-focus" hidden aria-label="Detail satu foto dan video">
            <div class="review-focus">
                <div class="review-focus__stage-wrap">
                    <div class="review-focus__stage" id="review-focus-stage">
                        <video id="review-focus-video" controls playsinline loop muted hidden></video>
                        <img id="review-focus-img" alt="Detail foto" hidden>
                    </div>
                </div>
                <div class="review-focus__meta">
                    <div class="review-focus__header">
                        <span class="badge badge--pink" id="review-focus-badge">FOTO 1</span>
                        <span class="review-focus__note" id="review-focus-note"></span>
                    </div>
                    <div class="seg review-focus__switch" role="group" aria-label="Pilih media">
                        <button type="button" class="chip" id="btn-focus-video" aria-pressed="true">@include('partials.icon', ['name' => 'film']) Video Klip</button>
                        <button type="button" class="chip" id="btn-focus-photo" aria-pressed="false">@include('partials.icon', ['name' => 'image']) Foto Asli</button>
                    </div>
                    <div class="review-focus__nav">
                        <button type="button" class="btn btn--ghost btn--sm" id="btn-focus-prev">@include('partials.icon', ['name' => 'chevron-left']) Sebelumnya</button>
                        <button type="button" class="btn btn--ghost btn--sm" id="btn-focus-next">Berikutnya @include('partials.icon', ['name' => 'chevron-right'])</button>
                    </div>
                    <div class="review-focus__dots" id="review-focus-dots" role="group" aria-label="Pilih nomor foto"></div>
                    <div class="review-focus__actions">
                        <button type="button" class="btn btn--ghost btn--sm" id="btn-focus-retake">@include('partials.icon', ['name' => 'refresh']) Ulangi Foto Ini</button>
                    </div>
                </div>
            </div>
        </section>

        <!-- Tab 3: Putar Semua Video Berurutan -->
        <section class="review-panel" id="review-panel-reel" hidden aria-label="Putar semua klip berurutan">
            <div class="review-reel">
                <div class="review-reel__stage-wrap">
                    <div class="review-reel__stage" id="review-reel-stage">
                        <video id="review-reel-video" playsinline muted hidden></video>
                        <img id="review-reel-img" alt="Pratinjau slide foto" hidden>
                        <div class="review-reel__hud">
                            <span class="badge badge--pink" id="review-reel-badge">FOTO 1</span>
                            <span class="review-reel__kind" id="review-reel-kind">KLIP VIDEO</span>
                        </div>
                    </div>
                </div>
                <div class="review-reel__timeline" id="review-reel-timeline" aria-label="Daftar klip"></div>
                <div class="review-reel__controls">
                    <button type="button" class="btn btn--primary btn--sm" id="btn-reel-toggle">@include('partials.icon', ['name' => 'pause']) Jeda</button>
                    <button type="button" class="btn btn--ghost btn--sm" id="btn-reel-restart">@include('partials.icon', ['name' => 'refresh']) Ulangi dari Awal</button>
                </div>
            </div>
        </section>

        <!-- Tab 4: Preview Strip -->
        <section class="review-panel" id="review-panel-strip" hidden aria-label="Preview strip hasil">
            <div class="review-strip">
                <div class="review-strip__controls">
                    <div class="seg" role="group" aria-label="Mode tampilan strip">
                        <button type="button" class="chip" data-strip-mode="photo" aria-pressed="true">Foto Strip Cetak</button>
                        <button type="button" class="chip" data-strip-mode="video" aria-pressed="false" id="btn-strip-mode-video">Strip Video Bergerak</button>
                    </div>
                    <button type="button" class="btn btn--ghost btn--sm" id="btn-strip-playpause" hidden>@include('partials.icon', ['name' => 'pause']) Jeda Strip</button>
                </div>
                <div class="review-strip__frame">
                    <div id="review-strip-host"></div>
                </div>
            </div>
        </section>
    </div>

    <div class="review-modal__foot">
        <span class="review-modal__status" id="review-modal-status"></span>
        <div class="review-modal__foot-actions">
            <button type="button" class="btn btn--ghost btn--sm" id="review-btn-close">Kembali ke Kamera</button>
            <button type="button" class="btn btn--primary btn--sm" id="review-btn-continue" hidden>@include('partials.icon', ['name' => 'camera']) Lanjut Ambil Foto</button>
            <button type="button" class="btn btn--danger btn--sm" id="review-btn-reset-all">@include('partials.icon', ['name' => 'refresh']) Ulangi Semua</button>
            <button type="button" class="btn btn--success btn--sm" id="review-btn-save" hidden>@include('partials.icon', ['name' => 'check']) Simpan &amp; Lihat Hasil</button>
        </div>
    </div>
</dialog>

<div class="loader" id="loader" hidden role="alertdialog" aria-live="assertive" aria-label="Memproses foto">
    <div class="loader__box">
        <h2 class="loader__title">MEMPROSES</h2>
        <p class="loader__text" id="loader-text">Menyusun foto ke dalam template…</p>
        <div class="loader__bar"></div>
    </div>
</div>
<p class="sr-only" id="status" aria-live="polite"></p>

<script type="application/json" id="booth-config">@json($boothConfig, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE)</script>
@endsection

@push('scripts')
<script src="{{ asset('assets/js/strip.js') }}?v={{ @filemtime(public_path('assets/js/strip.js')) }}" defer></script>
<script src="{{ asset('assets/js/booth.js') }}?v={{ @filemtime(public_path('assets/js/booth.js')) }}" defer></script>
@endpush
