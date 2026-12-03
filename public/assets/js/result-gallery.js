/* SNAPTIK : result-gallery.js
   Menangani pratinjau klip video per foto, preview strip video,
   serta galeri "Preview Semua Foto & Video" pada halaman hasil sesi & test foto. */
(function () {
  'use strict';
  var PB = (window.PB = window.PB || {});
  var cfgNode = document.getElementById('result-gallery-config');
  if (!cfgNode) return;

  var data;
  try {
    data = JSON.parse(cfgNode.textContent);
  } catch (_) {
    return;
  }

  var items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) return;

  var hasVideos = !!data.has_videos;
  var tpl = data.template || null;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 1. Toggle Strip Video Inline di Hasil Utama ---------- */
  var stripImg = $('result-strip-img');
  var stripLiveHost = $('result-strip-live');
  var stripPlayPause = $('result-strip-playpause');
  var inlineStripInst = null;
  var inlineStripMode = 'photo';
  var inlineStripPaused = false;

  if (stripImg && stripLiveHost && tpl && hasVideos && PB.strip) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-result-strip-mode]'), function (btn) {
      btn.addEventListener('click', function () {
        inlineStripMode = btn.dataset.resultStripMode;
        Array.prototype.forEach.call(document.querySelectorAll('[data-result-strip-mode]'), function (b) {
          b.setAttribute('aria-pressed', String(b === btn));
        });

        if (inlineStripMode === 'video') {
          stripImg.hidden = true;
          stripLiveHost.hidden = false;
          if (!inlineStripInst) {
            inlineStripInst = PB.strip.build(stripLiveHost, tpl);
          }
          items.forEach(function (it) {
            if (it.video_url) inlineStripInst.setVideo(it.index, it.video_url, it.photo_url);
            else inlineStripInst.setPhoto(it.index, it.photo_url, false);
          });
          inlineStripPaused = false;
          if (stripPlayPause) {
            stripPlayPause.hidden = false;
            stripPlayPause.textContent = 'Jeda';
          }
          inlineStripInst.playVideos();
        } else {
          if (inlineStripInst) inlineStripInst.pauseVideos();
          stripLiveHost.hidden = true;
          stripImg.hidden = false;
          if (stripPlayPause) stripPlayPause.hidden = true;
        }
      });
    });

    if (stripPlayPause) {
      stripPlayPause.addEventListener('click', function () {
        if (!inlineStripInst) return;
        inlineStripPaused = !inlineStripPaused;
        if (inlineStripPaused) inlineStripInst.pauseVideos();
        else inlineStripInst.playVideos();
        stripPlayPause.textContent = inlineStripPaused ? 'Putar' : 'Jeda';
      });
    }
  }

  /* ---------- 2. Toggle Foto / Video di Kartu Satuan ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-gallery-card]'), function (card) {
    var img = card.querySelector('[data-card-img]');
    var vid = card.querySelector('[data-card-video]');
    var buttons = card.querySelectorAll('[data-card-media]');
    if (!img || !vid || !buttons.length) return;

    Array.prototype.forEach.call(buttons, function (btn) {
      btn.addEventListener('click', function () {
        var isVid = btn.dataset.cardMedia === 'video';
        Array.prototype.forEach.call(buttons, function (b) {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        img.hidden = isVid;
        vid.hidden = !isVid;
        if (isVid) {
          vid.play().catch(function () {});
        } else {
          try { vid.pause(); } catch (_) {}
        }
      });
    });
  });

  /* ---------- 3. Modal Preview Semua Foto & Video ---------- */
  var modal = $('result-gallery-modal');
  if (!modal) return;

  var btnClose = $('rgm-close');
  var btnFootClose = $('rgm-btn-close');
  var gridTools = $('rgm-grid-tools');
  var gridEl = $('rgm-grid');
  var gridPlayPause = $('rgm-grid-playpause');
  var panelGrid = $('rgm-panel-grid');
  var panelFocus = $('rgm-panel-focus');
  var panelReel = $('rgm-panel-reel');
  var panelStrip = $('rgm-panel-strip');

  var focusStage = $('rgm-focus-stage');
  var focusVideo = $('rgm-focus-video');
  var focusImg = $('rgm-focus-img');
  var focusBadge = $('rgm-focus-badge');
  var focusNote = $('rgm-focus-note');
  var btnFocusVideo = $('rgm-btn-video');
  var btnFocusPhoto = $('rgm-btn-photo');
  var btnFocusPrev = $('rgm-btn-prev');
  var btnFocusNext = $('rgm-btn-next');
  var focusDots = $('rgm-focus-dots');
  var dlPhoto = $('rgm-dl-photo');
  var dlVideo = $('rgm-dl-video');

  var reelStage = $('rgm-reel-stage');
  var reelVideo = $('rgm-reel-video');
  var reelImg = $('rgm-reel-img');
  var reelBadge = $('rgm-reel-badge');
  var reelKind = $('rgm-reel-kind');
  var reelTimeline = $('rgm-reel-timeline');
  var reelToggle = $('rgm-reel-toggle');
  var reelRestart = $('rgm-reel-restart');

  var stripHost = $('rgm-strip-host');
  var modalStripPlayPause = $('rgm-strip-playpause');

  var activeTab = 'grid';
  var gridMedia = hasVideos ? 'video' : 'photo';
  var gridPaused = false;
  var focusIdx = 0;
  var focusMedia = hasVideos ? 'video' : 'photo';
  var reelIdx = 0;
  var reelPlaying = false;
  var reelTimer = null;
  var modalStripInst = null;
  var modalStripPaused = false;

  function slotAspect(idx) {
    if (!tpl || !Array.isArray(tpl.layout)) return 4 / 3;
    for (var k = 0; k < tpl.layout.length; k++) {
      if (tpl.layout[k].photo === idx) return tpl.layout[k].width / tpl.layout[k].height;
    }
    return 4 / 3;
  }

  function stopReelTimer() {
    if (reelTimer) {
      clearTimeout(reelTimer);
      reelTimer = null;
    }
  }

  function pauseAll() {
    stopReelTimer();
    reelPlaying = false;
    if (focusVideo) { try { focusVideo.pause(); } catch (_) {} }
    if (reelVideo) { try { reelVideo.pause(); } catch (_) {} }
    if (gridEl) {
      Array.prototype.forEach.call(gridEl.querySelectorAll('video'), function (v) {
        try { v.pause(); } catch (_) {}
      });
    }
    if (modalStripInst) modalStripInst.pauseVideos();
  }

  function openModal(tab, idx) {
    activeTab = tab || 'grid';
    if (idx !== undefined && idx !== null && items[idx]) {
      focusIdx = idx;
    } else if (!items[focusIdx]) {
      focusIdx = 0;
    }
    focusMedia = (items[focusIdx] && items[focusIdx].video_url) ? 'video' : 'photo';
    gridMedia = hasVideos ? 'video' : 'photo';
    gridPaused = false;
    modalStripPaused = false;
    reelIdx = 0;

    renderModal();
    if (!modal.open) modal.showModal();
  }

  function closeModal() {
    pauseAll();
    if (modal.open) modal.close();
  }

  function renderModal() {
    Array.prototype.forEach.call(modal.querySelectorAll('[data-rgm-tab]'), function (b) {
      var act = b.dataset.rgmTab === activeTab;
      b.setAttribute('aria-selected', String(act));
      b.classList.toggle('is-active', act);
    });

    if (panelGrid) panelGrid.hidden = activeTab !== 'grid';
    if (panelFocus) panelFocus.hidden = activeTab !== 'focus';
    if (panelReel) panelReel.hidden = activeTab !== 'reel';
    if (panelStrip) panelStrip.hidden = activeTab !== 'strip';
    if (gridTools) gridTools.hidden = activeTab !== 'grid';

    if (activeTab !== 'focus' && focusVideo) { try { focusVideo.pause(); } catch (_) {} }
    if (activeTab !== 'reel') {
      stopReelTimer();
      reelPlaying = false;
      if (reelVideo) { try { reelVideo.pause(); } catch (_) {} }
    }
    if (activeTab !== 'strip' && modalStripInst) modalStripInst.pauseVideos();
    if (activeTab !== 'grid' && gridEl) {
      Array.prototype.forEach.call(gridEl.querySelectorAll('video'), function (v) {
        try { v.pause(); } catch (_) {}
      });
    }

    if (activeTab === 'grid') renderGrid();
    else if (activeTab === 'focus') renderFocus();
    else if (activeTab === 'reel') renderReel(true);
    else if (activeTab === 'strip') renderStrip();
  }

  function renderGrid() {
    if (!gridEl) return;
    Array.prototype.forEach.call(modal.querySelectorAll('[data-rgm-grid-media]'), function (btn) {
      var isVid = btn.dataset.rgmGridMedia === 'video';
      btn.disabled = isVid && !hasVideos;
      btn.setAttribute('aria-pressed', String(btn.dataset.rgmGridMedia === gridMedia));
    });
    if (gridPlayPause) {
      gridPlayPause.hidden = gridMedia !== 'video' || !hasVideos;
      gridPlayPause.setAttribute('aria-pressed', String(gridPaused));
      gridPlayPause.textContent = gridPaused ? 'Putar Video' : 'Jeda Video';
    }

    gridEl.innerHTML = '';
    items.forEach(function (it, pos) {
      var hasVid = !!it.video_url;
      var cardMode = (gridMedia === 'video' && hasVid) ? 'video' : 'photo';

      var card = document.createElement('article');
      card.className = 'review-card';

      var head = document.createElement('div');
      head.className = 'review-card__head';
      head.innerHTML =
        '<span class="review-card__num">FOTO ' + it.number + '</span>' +
        '<span class="badge ' + (hasVid ? 'badge--pink' : 'badge--off') + '">' +
          (hasVid ? 'VIDEO KLIP' : 'FOTO') +
        '</span>';

      var stage = document.createElement('div');
      stage.className = 'review-card__stage';
      stage.style.aspectRatio = slotAspect(it.index).toFixed(4);

      var img = document.createElement('img');
      img.src = it.photo_url;
      img.alt = 'Foto ' + it.number;
      img.hidden = cardMode === 'video';
      stage.appendChild(img);

      var vid = null;
      if (hasVid) {
        vid = document.createElement('video');
        vid.src = it.video_url;
        vid.poster = it.photo_url;
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.autoplay = !gridPaused && cardMode === 'video';
        vid.setAttribute('muted', '');
        vid.setAttribute('loop', '');
        vid.setAttribute('playsinline', '');
        vid.setAttribute('aria-label', 'Video preview foto ' + it.number);
        vid.hidden = cardMode !== 'video';
        stage.appendChild(vid);
      }

      var actions = document.createElement('div');
      actions.className = 'review-card__actions';

      if (hasVid) {
        var toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'btn btn--ghost btn--xs';
        toggleBtn.textContent = cardMode === 'video' ? 'Lihat Foto' : 'Putar Video';
        toggleBtn.addEventListener('click', function () {
          var showVid = vid.hidden;
          vid.hidden = !showVid;
          img.hidden = showVid;
          toggleBtn.textContent = showVid ? 'Lihat Foto' : 'Putar Video';
          if (showVid) vid.play().catch(function () {});
          else { try { vid.pause(); } catch (_) {} }
        });
        actions.appendChild(toggleBtn);
      }

      var zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'btn btn--ghost btn--xs';
      zoomBtn.textContent = 'Perbesar';
      zoomBtn.addEventListener('click', function () {
        activeTab = 'focus';
        focusIdx = pos;
        focusMedia = hasVid ? 'video' : 'photo';
        renderModal();
      });
      actions.appendChild(zoomBtn);

      var dlLink = document.createElement('a');
      dlLink.className = 'btn btn--primary btn--xs';
      dlLink.href = (cardMode === 'video' && it.download_video_url) ? it.download_video_url : it.download_photo_url;
      dlLink.setAttribute('download', '');
      dlLink.setAttribute('data-no-transition', '');
      dlLink.textContent = (cardMode === 'video' && it.download_video_url) ? 'Unduh Video' : 'Unduh Foto';
      actions.appendChild(dlLink);

      card.appendChild(head);
      card.appendChild(stage);
      card.appendChild(actions);
      gridEl.appendChild(card);

      if (vid && cardMode === 'video' && !gridPaused) {
        vid.play().catch(function () {});
      }
    });
  }

  function renderFocus() {
    var it = items[focusIdx] || items[0];
    if (!it) return;
    var hasVid = !!it.video_url;
    if (!hasVid && focusMedia === 'video') focusMedia = 'photo';

    if (focusStage) focusStage.style.aspectRatio = slotAspect(it.index).toFixed(4);
    if (focusBadge) focusBadge.textContent = 'FOTO ' + it.number + ' / ' + items.length;
    if (focusNote) {
      focusNote.textContent = hasVid
        ? 'Putar klip video pose ini atau unduh langsung dalam kualitas penuh.'
        : 'Tampilan penuh foto satuan. Ketuk Unduh Foto untuk menyimpan ke perangkat.';
    }

    if (btnFocusVideo) {
      btnFocusVideo.disabled = !hasVid;
      btnFocusVideo.setAttribute('aria-pressed', String(focusMedia === 'video' && hasVid));
    }
    if (btnFocusPhoto) {
      btnFocusPhoto.setAttribute('aria-pressed', String(focusMedia === 'photo' || !hasVid));
    }

    if (focusMedia === 'video' && hasVid) {
      focusImg.hidden = true;
      if (focusVideo.getAttribute('src') !== it.video_url) focusVideo.src = it.video_url;
      focusVideo.poster = it.photo_url;
      focusVideo.hidden = false;
      focusVideo.play().catch(function () {});
    } else {
      try { focusVideo.pause(); } catch (_) {}
      focusVideo.hidden = true;
      focusImg.src = it.photo_url;
      focusImg.alt = 'Foto ' + it.number;
      focusImg.hidden = false;
    }

    if (btnFocusPrev) btnFocusPrev.disabled = items.length < 2 || focusIdx <= 0;
    if (btnFocusNext) btnFocusNext.disabled = items.length < 2 || focusIdx >= items.length - 1;

    if (dlPhoto) {
      dlPhoto.href = it.download_photo_url;
    }
    if (dlVideo) {
      dlVideo.hidden = !it.download_video_url;
      if (it.download_video_url) dlVideo.href = it.download_video_url;
    }

    if (focusDots) {
      focusDots.innerHTML = '';
      items.forEach(function (dotIt, pos) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'chip' + (pos === focusIdx ? ' is-active' : '');
        dot.textContent = 'Foto ' + dotIt.number;
        dot.setAttribute('aria-pressed', String(pos === focusIdx));
        dot.addEventListener('click', function () {
          focusIdx = pos;
          focusMedia = dotIt.video_url ? 'video' : 'photo';
          renderFocus();
        });
        focusDots.appendChild(dot);
      });
    }
  }

  function renderReel(autoStart) {
    stopReelTimer();
    if (reelIdx < 0 || reelIdx >= items.length) reelIdx = 0;
    if (autoStart) reelPlaying = true;

    var it = items[reelIdx];
    if (!it) return;

    if (reelStage) reelStage.style.aspectRatio = slotAspect(it.index).toFixed(4);
    if (reelBadge) reelBadge.textContent = 'FOTO ' + it.number + ' / ' + items.length;

    if (reelTimeline) {
      reelTimeline.innerHTML = '';
      items.forEach(function (tIt, pos) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'reel-step' + (pos === reelIdx ? ' is-active' : '');
        b.innerHTML =
          '<img src="' + tIt.photo_url + '" alt="Thumb foto ' + tIt.number + '">' +
          '<span>' + tIt.number + (tIt.video_url ? ' • VID' : '') + '</span>';
        b.addEventListener('click', function () {
          reelIdx = pos;
          renderReel(true);
        });
        reelTimeline.appendChild(b);
      });
    }

    if (reelToggle) reelToggle.textContent = reelPlaying ? 'Jeda' : 'Putar';

    function nextStep() {
      if (!reelPlaying) return;
      reelIdx = (reelIdx + 1) % items.length;
      renderReel(true);
    }

    if (it.video_url) {
      if (reelKind) reelKind.textContent = 'KLIP VIDEO';
      reelImg.hidden = true;
      reelVideo.hidden = false;
      reelVideo.loop = false;
      reelVideo.muted = true;
      reelVideo.src = it.video_url;
      reelVideo.poster = it.photo_url;
      reelVideo.onended = function () {
        if (reelPlaying) nextStep();
      };
      if (reelPlaying) reelVideo.play().catch(function () {});
      else { try { reelVideo.pause(); } catch (_) {} }
    } else {
      if (reelKind) reelKind.textContent = 'FOTO SLIDE';
      try { reelVideo.pause(); } catch (_) {}
      reelVideo.onended = null;
      reelVideo.hidden = true;
      reelImg.src = it.photo_url;
      reelImg.alt = 'Foto ' + it.number;
      reelImg.hidden = false;
      if (reelPlaying) reelTimer = setTimeout(nextStep, 2200);
    }
  }

  function renderStrip() {
    if (!stripHost || !tpl || !PB.strip) return;
    if (!modalStripInst) modalStripInst = PB.strip.build(stripHost, tpl);

    items.forEach(function (it) {
      if (it.video_url) modalStripInst.setVideo(it.index, it.video_url, it.photo_url);
      else modalStripInst.setPhoto(it.index, it.photo_url, false);
    });
    if (modalStripPaused) modalStripInst.pauseVideos();
    else modalStripInst.playVideos();
    if (modalStripPlayPause) {
      modalStripPlayPause.textContent = modalStripPaused ? 'Putar Strip' : 'Jeda Strip';
    }
  }

  /* ---------- Event Listeners Galeri ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-open-result-gallery]'), function (btn) {
    btn.addEventListener('click', function () {
      openModal(btn.dataset.openResultGallery || 'grid', 0);
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-open-result-focus]'), function (btn) {
    btn.addEventListener('click', function () {
      openModal('focus', Number(btn.dataset.openResultFocus) || 0);
    });
  });

  modal.addEventListener('close', pauseAll);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  if (btnClose) btnClose.addEventListener('click', closeModal);
  if (btnFootClose) btnFootClose.addEventListener('click', closeModal);

  Array.prototype.forEach.call(modal.querySelectorAll('[data-rgm-tab]'), function (btn) {
    btn.addEventListener('click', function () {
      activeTab = btn.dataset.rgmTab;
      renderModal();
    });
  });

  Array.prototype.forEach.call(modal.querySelectorAll('[data-rgm-grid-media]'), function (btn) {
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      gridMedia = btn.dataset.rgmGridMedia;
      gridPaused = false;
      renderGrid();
    });
  });

  if (gridPlayPause) {
    gridPlayPause.addEventListener('click', function () {
      gridPaused = !gridPaused;
      Array.prototype.forEach.call(gridEl.querySelectorAll('video'), function (v) {
        if (v.hidden) return;
        if (gridPaused) { try { v.pause(); } catch (_) {} }
        else v.play().catch(function () {});
      });
      gridPlayPause.setAttribute('aria-pressed', String(gridPaused));
      gridPlayPause.textContent = gridPaused ? 'Putar Video' : 'Jeda Video';
    });
  }

  if (btnFocusVideo) {
    btnFocusVideo.addEventListener('click', function () {
      if (btnFocusVideo.disabled) return;
      focusMedia = 'video';
      renderFocus();
    });
  }
  if (btnFocusPhoto) {
    btnFocusPhoto.addEventListener('click', function () {
      focusMedia = 'photo';
      renderFocus();
    });
  }
  if (btnFocusPrev) {
    btnFocusPrev.addEventListener('click', function () {
      if (focusIdx > 0) {
        focusIdx--;
        focusMedia = (items[focusIdx] && items[focusIdx].video_url) ? 'video' : 'photo';
        renderFocus();
      }
    });
  }
  if (btnFocusNext) {
    btnFocusNext.addEventListener('click', function () {
      if (focusIdx < items.length - 1) {
        focusIdx++;
        focusMedia = (items[focusIdx] && items[focusIdx].video_url) ? 'video' : 'photo';
        renderFocus();
      }
    });
  }

  if (reelToggle) {
    reelToggle.addEventListener('click', function () {
      reelPlaying = !reelPlaying;
      renderReel(false);
    });
  }
  if (reelRestart) {
    reelRestart.addEventListener('click', function () {
      reelIdx = 0;
      renderReel(true);
    });
  }
  if (modalStripPlayPause) {
    modalStripPlayPause.addEventListener('click', function () {
      modalStripPaused = !modalStripPaused;
      if (modalStripInst) {
        if (modalStripPaused) modalStripInst.pauseVideos();
        else modalStripInst.playVideos();
      }
      modalStripPlayPause.textContent = modalStripPaused ? 'Putar Strip' : 'Jeda Strip';
    });
  }

  document.addEventListener('keydown', function (e) {
    if (!modal.open || activeTab !== 'focus') return;
    if (e.key === 'ArrowLeft' && btnFocusPrev && !btnFocusPrev.disabled) {
      e.preventDefault();
      btnFocusPrev.click();
    } else if (e.key === 'ArrowRight' && btnFocusNext && !btnFocusNext.disabled) {
      e.preventDefault();
      btnFocusNext.click();
    }
  });

  window.addEventListener('pagehide', closeModal);
})();
