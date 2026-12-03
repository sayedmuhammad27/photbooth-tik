@if(count($items) > 0)
    <section class="raw reveal" aria-labelledby="raw-title">
        <div class="raw__head">
            <div>
                <h2 id="raw-title">{{ $hasVideos ? 'FOTO & VIDEO SATUAN' : 'FOTO SATUAN' }}</h2>
                <p class="raw__sub">
                    {{ $hasVideos
                        ? 'Tonton klip video di setiap pose, perbesar foto, atau putar semua video sekaligus.'
                        : 'Ketuk salah satu foto untuk melihat tampilan penuh semua hasil jepretan.' }}
                </p>
            </div>
            <div class="raw__head-actions">
                <button type="button" class="btn btn--ghost btn--sm" data-open-result-gallery="grid">
                    @include('partials.icon', ['name' => 'grid']) Preview Semua Foto ({{ count($items) }})
                </button>
                @if($hasVideos)
                    <button type="button" class="btn btn--primary btn--sm" data-open-result-gallery="reel">
                        @include('partials.icon', ['name' => 'film']) Putar Semua Video
                    </button>
                @endif
            </div>
        </div>

        <div class="raw__grid">
            @foreach($items as $item)
                <article class="px-box raw__item" data-gallery-card="{{ $item['index'] }}">
                    <div class="raw__item-head">
                        <span class="raw__item-num">FOTO {{ $item['number'] }}</span>
                        <div class="raw__item-badges">
                            @if($item['video_url'])
                                <div class="seg raw__seg" role="group" aria-label="Pilih pratinjau Foto {{ $item['number'] }}">
                                    <button type="button" class="chip" data-card-media="photo" aria-pressed="true">Foto</button>
                                    <button type="button" class="chip" data-card-media="video" aria-pressed="false">Video</button>
                                </div>
                            @else
                                <button type="button" class="btn btn--ghost btn--xs" data-open-result-focus="{{ $item['index'] }}">
                                    @include('partials.icon', ['name' => 'zoom-in']) Perbesar
                                </button>
                            @endif
                        </div>
                    </div>

                    <div class="raw__stage">
                        <img src="{{ $item['photo_url'] }}" alt="Foto ke-{{ $item['number'] }}" loading="lazy" data-card-img>
                        @if($item['video_url'])
                            <video src="{{ $item['video_url'] }}" poster="{{ $item['photo_url'] }}" controls playsinline loop muted preload="metadata" hidden data-card-video></video>
                        @endif
                    </div>

                    <div class="raw__item-actions">
                        <button type="button" class="btn btn--ghost btn--sm btn--block" data-open-result-focus="{{ $item['index'] }}">
                            @include('partials.icon', ['name' => 'zoom-in']) {{ $item['video_url'] ? 'Preview Penuh / Video' : 'Lihat Lebih Besar' }}
                        </button>
                        <a class="btn btn--sm btn--block" href="{{ $item['download_photo_url'] }}" download data-no-transition>
                            @include('partials.icon', ['name' => 'download']) Unduh Foto {{ $item['number'] }}
                        </a>
                        @if($item['download_video_url'])
                            <a class="btn btn--ghost btn--sm btn--block" href="{{ $item['download_video_url'] }}" download data-no-transition>
                                @include('partials.icon', ['name' => 'film']) Unduh Video {{ $item['number'] }}
                            </a>
                        @endif
                    </div>
                </article>
            @endforeach
        </div>
    </section>

    <dialog class="review-modal" id="result-gallery-modal" aria-labelledby="rgm-title">
        <div class="review-modal__head">
            <div>
                <h2 id="rgm-title">PREVIEW SEMUA HASIL</h2>
                <p class="review-modal__sub" id="rgm-sub">Jelajahi semua foto{{ $hasVideos ? ' dan klip video' : '' }} dari sesi ini.</p>
            </div>
            <button type="button" class="btn btn--ghost btn--sm" id="rgm-close" aria-label="Tutup galeri">@include('partials.icon', ['name' => 'close']) Tutup</button>
        </div>

        <div class="review-modal__bar">
            <div class="seg" role="tablist" aria-label="Mode tampilan galeri">
                <button type="button" class="chip" role="tab" data-rgm-tab="grid" aria-selected="true">@include('partials.icon', ['name' => 'grid']) Semua Foto</button>
                <button type="button" class="chip" role="tab" data-rgm-tab="focus" aria-selected="false">@include('partials.icon', ['name' => 'zoom-in']) Detail{{ $hasVideos ? ' & Video' : '' }}</button>
                <button type="button" class="chip" role="tab" data-rgm-tab="reel" aria-selected="false">@include('partials.icon', ['name' => 'film']) Putar Berurutan</button>
                @if($hasVideos && !empty($templateData))
                    <button type="button" class="chip" role="tab" data-rgm-tab="strip" aria-selected="false">@include('partials.icon', ['name' => 'image']) Strip Video</button>
                @endif
            </div>

            @if($hasVideos)
                <div class="review-modal__tools" id="rgm-grid-tools">
                    <div class="seg" role="group" aria-label="Tampilan media">
                        <button type="button" class="chip" data-rgm-grid-media="video" aria-pressed="true">Video Klip</button>
                        <button type="button" class="chip" data-rgm-grid-media="photo" aria-pressed="false">Foto Diam</button>
                    </div>
                    <button type="button" class="btn btn--ghost btn--sm" id="rgm-grid-playpause" aria-pressed="false">Jeda Video</button>
                </div>
            @endif
        </div>

        <div class="review-modal__body">
            <section class="review-panel" id="rgm-panel-grid" aria-label="Daftar semua foto">
                <div class="review-grid" id="rgm-grid"></div>
            </section>

            <section class="review-panel" id="rgm-panel-focus" hidden aria-label="Detail satu foto">
                <div class="review-focus">
                    <div class="review-focus__stage-wrap">
                        <div class="review-focus__stage" id="rgm-focus-stage">
                            <video id="rgm-focus-video" controls playsinline loop muted hidden></video>
                            <img id="rgm-focus-img" alt="Detail foto" hidden>
                        </div>
                    </div>
                    <div class="review-focus__meta">
                        <div class="review-focus__header">
                            <span class="badge badge--pink" id="rgm-focus-badge">FOTO 1</span>
                            <span class="review-focus__note" id="rgm-focus-note"></span>
                        </div>
                        <div class="seg review-focus__switch" role="group" aria-label="Pilih tampilan media">
                            <button type="button" class="chip" id="rgm-btn-video" aria-pressed="true">@include('partials.icon', ['name' => 'film']) Video Klip</button>
                            <button type="button" class="chip" id="rgm-btn-photo" aria-pressed="false">@include('partials.icon', ['name' => 'image']) Foto Asli</button>
                        </div>
                        <div class="review-focus__nav">
                            <button type="button" class="btn btn--ghost btn--sm" id="rgm-btn-prev">@include('partials.icon', ['name' => 'chevron-left']) Sebelumnya</button>
                            <button type="button" class="btn btn--ghost btn--sm" id="rgm-btn-next">Berikutnya @include('partials.icon', ['name' => 'chevron-right'])</button>
                        </div>
                        <div class="review-focus__dots" id="rgm-focus-dots" role="group" aria-label="Pilih nomor foto"></div>
                        <div class="review-focus__actions">
                            <a class="btn btn--primary btn--sm" id="rgm-dl-photo" href="#" download data-no-transition>@include('partials.icon', ['name' => 'download']) Unduh Foto</a>
                            <a class="btn btn--ghost btn--sm" id="rgm-dl-video" href="#" download data-no-transition hidden>@include('partials.icon', ['name' => 'film']) Unduh Video</a>
                        </div>
                    </div>
                </div>
            </section>

            <section class="review-panel" id="rgm-panel-reel" hidden aria-label="Putar semua secara berurutan">
                <div class="review-reel">
                    <div class="review-reel__stage-wrap">
                        <div class="review-reel__stage" id="rgm-reel-stage">
                            <video id="rgm-reel-video" playsinline muted hidden></video>
                            <img id="rgm-reel-img" alt="Slide foto" hidden>
                            <div class="review-reel__hud">
                                <span class="badge badge--pink" id="rgm-reel-badge">FOTO 1</span>
                                <span class="review-reel__kind" id="rgm-reel-kind">KLIP VIDEO</span>
                            </div>
                        </div>
                    </div>
                    <div class="review-reel__timeline" id="rgm-reel-timeline" aria-label="Daftar pose"></div>
                    <div class="review-reel__controls">
                        <button type="button" class="btn btn--primary btn--sm" id="rgm-reel-toggle">Jeda</button>
                        <button type="button" class="btn btn--ghost btn--sm" id="rgm-reel-restart">@include('partials.icon', ['name' => 'refresh']) Ulangi dari Awal</button>
                    </div>
                </div>
            </section>

            @if($hasVideos && !empty($templateData))
                <section class="review-panel" id="rgm-panel-strip" hidden aria-label="Preview strip video bergerak">
                    <div class="review-strip">
                        <div class="review-strip__controls">
                            <button type="button" class="btn btn--ghost btn--sm" id="rgm-strip-playpause">Jeda Strip</button>
                        </div>
                        <div class="review-strip__frame">
                            <div id="rgm-strip-host"></div>
                        </div>
                    </div>
                </section>
            @endif
        </div>

        <div class="review-modal__foot">
            <span class="review-modal__status" id="rgm-status">{{ count($items) }} foto tersedia</span>
            <div class="review-modal__foot-actions">
                <button type="button" class="btn btn--ghost btn--sm" id="rgm-btn-close">Tutup</button>
            </div>
        </div>
    </dialog>

    <script type="application/json" id="result-gallery-config">@json(['items' => $items, 'has_videos' => $hasVideos, 'template' => $templateData], JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE)</script>
@endif
