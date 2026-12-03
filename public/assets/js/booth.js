/* SNAPTIK : booth.js
   Mesin kamera: hitung mundur, flash, perekaman klip video per take, retake per slot,
   preview semua foto/video sebelum simpan, preview strip, dan unggah ke Laravel. */
(function () {
  'use strict';
  var PB = window.PB;
  var cfgNode = document.getElementById('booth-config');
  if (!cfgNode) return;
  var cfg = JSON.parse(cfgNode.textContent);
  var tpl = cfg.template;
  var TOTAL = tpl.slot_count;

  var $ = function (id) { return document.getElementById(id); };
  var vf = $('vf'), video = $('cam-video'), guide = $('vf-guide'), gridEl = $('vf-grid'), flashEl = $('vf-flash');
  var vfRec = $('vf-rec');
  var countWrap = $('vf-count'), countNum = countWrap.firstElementChild;
  var msg = $('vf-msg'), msgTitle = $('vf-msg-title'), msgText = $('vf-msg-text'), msgRetry = $('vf-msg-retry');
  var btnMain = $('btn-main'), btnReset = $('btn-reset'), btnMirror = $('btn-mirror'), btnGrid = $('btn-grid');
  var btnPreviewAll = $('btn-preview-all'), btnPreviewAllLabel = $('btn-preview-all-label'), btnSidePreview = $('btn-side-preview');
  var selCam = $('cam-select'), camGroup = $('cam-group'), hint = $('hint'), status = $('status');
  var progress = $('progress'), progressLabel = $('progress-label'), thumbs = $('thumbs'), upIn = $('upload-input');
  var loader = $('loader'), loaderText = $('loader-text');
  var liveImg = $('cam-live'), srcGroup = $('source-group'), srcSelect = $('source-select'), waitEl = $('vf-wait'), msgSwitch = $('vf-msg-switch');
  var vfPrompt = $('vf-prompt'),
      vfPromptMedia = $('vf-prompt-media'),
      vfPromptVideo = $('vf-prompt-video'),
      vfPromptThumb = $('vf-prompt-thumb'),
      btnVfMediaToggle = $('btn-vf-media-toggle'),
      vfPromptTitle = $('vf-prompt-title'),
      vfPromptSub = $('vf-prompt-sub'),
      btnVfPreviewAll = $('btn-vf-preview-all'),
      btnVfRetake = $('btn-vf-retake'),
      btnVfNext = $('btn-vf-next'),
      btnVfRetakeSession = $('btn-vf-retake-session'),
      btnVfFinish = $('btn-vf-finish'),
      btnRetake = $('btn-retake');

  // Review Modal elements
  var reviewModal = $('review-modal'),
      reviewModalSub = $('review-modal-sub'),
      reviewModalClose = $('review-modal-close'),
      reviewGridTools = $('review-grid-tools'),
      btnGridPlayPause = $('btn-grid-playpause'),
      reviewGridEl = $('review-grid'),
      reviewPanelGrid = $('review-panel-grid'),
      reviewPanelFocus = $('review-panel-focus'),
      reviewPanelReel = $('review-panel-reel'),
      reviewPanelStrip = $('review-panel-strip'),
      reviewFocusStage = $('review-focus-stage'),
      reviewFocusVideo = $('review-focus-video'),
      reviewFocusImg = $('review-focus-img'),
      reviewFocusBadge = $('review-focus-badge'),
      reviewFocusNote = $('review-focus-note'),
      btnFocusVideo = $('btn-focus-video'),
      btnFocusPhoto = $('btn-focus-photo'),
      btnFocusPrev = $('btn-focus-prev'),
      btnFocusNext = $('btn-focus-next'),
      reviewFocusDots = $('review-focus-dots'),
      btnFocusRetake = $('btn-focus-retake'),
      reviewReelStage = $('review-reel-stage'),
      reviewReelVideo = $('review-reel-video'),
      reviewReelImg = $('review-reel-img'),
      reviewReelBadge = $('review-reel-badge'),
      reviewReelKind = $('review-reel-kind'),
      reviewReelTimeline = $('review-reel-timeline'),
      btnReelToggle = $('btn-reel-toggle'),
      btnReelRestart = $('btn-reel-restart'),
      reviewStripHost = $('review-strip-host'),
      btnStripModeVideo = $('btn-strip-mode-video'),
      btnStripPlayPause = $('btn-strip-playpause'),
      reviewModalStatus = $('review-modal-status'),
      reviewBtnClose = $('review-btn-close'),
      reviewBtnContinue = $('review-btn-continue'),
      reviewBtnResetAll = $('review-btn-reset-all'),
      reviewBtnSave = $('review-btn-save');

  var dcc = cfg.digicam || null;
  var hub = cfg.camera_hub || null;
  var hubPc = null;
  var hubDc = null;
  var hubViewerId = 'v_' + Math.random().toString(36).substring(2, 10);
  var hubWebrtcActive = false;
  var hubAbortController = null;
  var strip = PB.strip.build($('strip-preview'), tpl);
  var canvas = document.createElement('canvas');
  var recCanvas = document.createElement('canvas');

  var stream = null, deviceId = null, mirrored = true, countdown = cfg.countdown || 3;
  var source = 'webcam';
  var live = { ok: false, on: false, paused: false, busy: false, fails: 0, timer: null, w: 0, h: 0 };
  var savedSrc = null;
  try { savedSrc = localStorage.getItem('pb_source'); } catch (e) {}
  if (savedSrc === 'digicam' && !dcc) savedSrc = null;
  if (savedSrc === 'hub' && !hub) savedSrc = null;
  if (savedSrc === 'webcam' || savedSrc === 'digicam' || savedSrc === 'hub') {
    source = savedSrc;
  } else if (dcc) {
    source = dcc.default_source === 'webcam' ? 'webcam' : 'digicam';
  }
  // Setiap slot menyimpan: { blob, url, videoBlob, videoUrl, videoMime, durationMs }
  var shots = new Array(TOTAL).fill(null);
  var advanceMode = cfg.advance_mode || 'auto';
  try {
    var savedAdv = localStorage.getItem('pb_advance_mode');
    if (savedAdv === 'manual' || savedAdv === 'auto') advanceMode = savedAdv;
  } catch (e) {}
  var mode = 'init';                              // init | ready | running | uploading | error
  var ctl = null;
  var currentTarget = null, armedReset = false, armTimer = null;
  var lastCapturedIdx = null;
  var vfPromptPreferVideo = true;
  var armedVfReset = false, armVfTimer = null;

  // State untuk perekaman video klip per take
  var activeRec = null;

  // State untuk modal preview semua foto & video
  var reviewTab = 'grid';                         // 'grid' | 'focus' | 'reel' | 'strip'
  var reviewGridMedia = 'video';                  // 'video' | 'photo'
  var reviewGridPaused = false;
  var reviewFocusIdx = 0;
  var reviewFocusMedia = 'video';
  var reviewReelIdx = 0;
  var reviewReelPlaying = false;
  var reviewReelTimer = null;
  var reviewStripMode = 'photo';                  // 'photo' | 'video'
  var reviewStripPaused = false;
  var reviewStripInst = null;
  var armedReviewReset = false, armReviewTimer = null;

  /* ---------- Util ---------- */
  function slotAspect(i) {
    for (var k = 0; k < tpl.layout.length; k++) if (tpl.layout[k].photo === i) return tpl.layout[k].width / tpl.layout[k].height;
    return 4 / 3;
  }
  function filled() { return shots.filter(Boolean).length; }
  function allFilled() { return filled() === TOTAL; }
  function emptyIdx() { var r = []; shots.forEach(function (s, i) { if (!s) r.push(i); }); return r; }
  function takenIndices() { var r = []; shots.forEach(function (s, i) { if (s) r.push(i); }); return r; }
  function hasAnyVideo() { return shots.some(function (s) { return !!(s && s.videoUrl); }); }
  function say(t) { if (status) status.textContent = t; }
  function sleep(ms, signal) {
    return new Promise(function (res, rej) {
      var t = setTimeout(res, ms);
      if (signal) signal.addEventListener('abort', function () { clearTimeout(t); rej(new DOMException('Dibatalkan', 'AbortError')); }, { once: true });
    });
  }
  function revokeShotMedia(s) {
    if (!s) return;
    if (s.url) URL.revokeObjectURL(s.url);
    if (s.videoUrl) URL.revokeObjectURL(s.videoUrl);
  }
  function clearAllShots() {
    shots.forEach(function (s, i) {
      if (s) {
        revokeShotMedia(s);
        strip.clearPhoto(i);
      }
    });
    shots = new Array(TOTAL).fill(null);
    lastCapturedIdx = null;
  }

  /* ---------- Pesan di atas viewfinder ---------- */
  function fallbackSource() {
    if (source === 'hub' || source === 'digicam') return 'webcam';
    if (source === 'webcam') {
      if (dcc) return 'digicam';
      if (hub) return 'hub';
    }
    return null;
  }
  function showMsg(title, text, kind, retryLabel) {
    msg.hidden = false;
    msg.classList.toggle('vf__msg--error', kind === 'error');
    msgTitle.textContent = title;
    msgText.textContent = text;
    msgRetry.textContent = retryLabel || 'Coba lagi';
    var altSrc = fallbackSource();
    msgSwitch.hidden = !altSrc;
    if (altSrc === 'webcam') msgSwitch.textContent = 'Pakai webcam';
    else if (altSrc === 'digicam') msgSwitch.textContent = 'Pakai Canon (digiCamControl)';
    else if (altSrc === 'hub') msgSwitch.textContent = 'Pakai Kamera Admin';
  }
  function hideMsg() { msg.hidden = true; }

  var ERR = {
    insecure: ['Kamera butuh koneksi aman', 'Browser hanya mengizinkan kamera di HTTPS atau localhost. Buka aplikasi lewat http://localhost:8000 (atau 127.0.0.1:8000), atau pakai tunnel HTTPS seperti ngrok.'],
    unsupported: ['Browser tidak mendukung kamera', 'Gunakan Chrome, Edge, Firefox, atau Safari versi terbaru. Kamu juga bisa mengunggah foto secara manual.'],
    NotAllowedError: ['Izin kamera ditolak', 'Klik ikon kamera atau gembok di bilah alamat, pilih “Izinkan”, lalu coba lagi.'],
    NotFoundError: ['Kamera tidak ditemukan', 'Pastikan webcam atau kamera DSLR (lewat aplikasi webcam utility) tersambung dan menyala, lalu coba lagi.'],
    NotReadableError: ['Kamera sedang dipakai', 'Tutup aplikasi atau tab lain yang memakai kamera (Zoom, OBS, dll.), lalu coba lagi.'],
    disconnected: ['Koneksi kamera terputus', 'Periksa kabel atau daya kamera, lalu sambungkan ulang.'],
    generic: ['Kamera tidak bisa dibuka', 'Terjadi kendala saat membuka kamera. Coba lagi, pilih kamera lain, atau unggah foto manual.']
  };
  function showCamError(key) {
    var e = ERR[key] || ERR.generic;
    mode = 'error';
    showMsg(e[0], e[1], 'error');
    render();
  }
  function errKey(err) {
    var n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'NotAllowedError';
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return 'NotFoundError';
    if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'NotReadableError';
    return 'generic';
  }

  /* ---------- Kamera: webcam bawaan laptop ---------- */
  function stopStream() {
    abortClipRecording();
    stopLive();
    stopHubWebRTC();
    if (stream) {
      stream.getTracks().forEach(function (t) {
        t.onended = null;
        t.stop();
      });
      stream = null;
    }

    video.pause();
    video.srcObject = null;
    if (liveImg) {
      if (liveImg.dataset.url) {
        URL.revokeObjectURL(liveImg.dataset.url);
        delete liveImg.dataset.url;
      }
      liveImg.removeAttribute('src');
    }
  }

  function gum(videoConstraints) {
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: videoConstraints
    });
  }

  function startCamera() {
    stopStream();
    hideMsg();
    mode = 'init';
    render();
    applySourceUI();

    if (source === 'hub') {
      return startHub();
    }

    if (source === 'digicam') {
      return startDigicam();
    }

    if (!navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia) {
      showCamError(
        window.isSecureContext === false
          ? 'insecure'
          : 'unsupported'
      );
      return Promise.resolve();
    }

    var constraints = deviceId
      ? {
          deviceId: { exact: deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      : {
          width: { ideal: 1280 },
          height: { ideal: 720 }
        };

    return gum(constraints)
      .catch(function (err) {
        if (
          err &&
          (
            err.name === 'OverconstrainedError' ||
            err.name === 'ConstraintNotSatisfiedError' ||
            (
              deviceId &&
              (
                err.name === 'NotFoundError' ||
                err.name === 'NotReadableError'
              )
            )
          )
        ) {
          deviceId = null;
          return gum(true);
        }

        throw err;
      })
      .then(function (s) {
        stream = s;
        video.srcObject = s;

        var track = s.getVideoTracks()[0];
        if (track) {
          track.onended = onTrackEnded;
        }

        mirrored = true;
        vf.classList.toggle('is-mirrored', mirrored);
        btnMirror.setAttribute('aria-pressed', String(mirrored));

        return new Promise(function (resolve, reject) {
          var timeout = setTimeout(function () {
            video.onloadedmetadata = null;
            reject(new Error('metadata-timeout'));
          }, 10000);

          function onMetadata() {
            clearTimeout(timeout);
            video.onloadedmetadata = null;
            if (video.videoWidth > 0 && video.videoHeight > 0) {
              resolve();
            } else {
              reject(new Error('Ukuran video webcam tidak tersedia.'));
            }
          }

          if (video.readyState >= 1 && video.videoWidth > 0) {
            clearTimeout(timeout);
            resolve();
          } else {
            video.onloadedmetadata = onMetadata;
          }
        });
      })
      .then(function () {
        return video.play();
      })
      .then(function () {
        vf.style.setProperty(
          '--vf-ar',
          (video.videoWidth / video.videoHeight).toFixed(4)
        );

        updateGuide(nextTarget());
        mode = 'ready';
        render();

        return refreshDevices();
      })
      .catch(function (err) {
        console.error('Gagal membuka webcam:', err);
        stopStream();

        if (err && err.message === 'metadata-timeout') {
          showMsg(
            'Webcam tidak merespons',
            'Kamera berhasil dipanggil, tetapi video tidak mengirimkan data. Tutup aplikasi lain yang menggunakan kamera, lalu coba lagi.',
            'error'
          );
          mode = 'error';
          render();
          return;
        }

        showCamError(errKey(err));
      });
  }

  function onTrackEnded() {
    if (ctl) ctl.abort();
    stopStream();
    if (mode !== 'uploading') {
      showCamError('disconnected');
    }
  }

  function refreshDevices() {
    if (!navigator.mediaDevices.enumerateDevices) {
      return Promise.resolve();
    }

    return navigator.mediaDevices.enumerateDevices()
      .then(function (all) {
        var cams = all.filter(function (d) { return d.kind === 'videoinput'; });
        var activeTrack = stream && stream.getVideoTracks()[0];
        var activeId = activeTrack ? activeTrack.getSettings().deviceId : null;

        selCam.innerHTML = '';
        cams.forEach(function (cam, i) {
          var option = document.createElement('option');
          option.value = cam.deviceId;
          option.textContent = cam.label || ('Kamera ' + (i + 1));
          if (cam.deviceId === activeId) option.selected = true;
          selCam.appendChild(option);
        });

        camGroup.hidden = cams.length < 2;
        if (activeId) deviceId = activeId;
      })
      .catch(function (err) {
        console.warn('Tidak dapat membaca daftar kamera:', err);
      });
  }

  /* Panduan crop: area yang benar-benar masuk ke slot (sesuai rasio slot template). */
  function updateGuide(idx) {
    var a = slotAspect(idx === null ? 0 : idx);
    var sz = srcSize();
    var va = (sz.w && sz.h) ? sz.w / sz.h : 16 / 9;
    var w = a >= va ? 100 : (a / va * 100);
    var h = a >= va ? (va / a * 100) : 100;
    [guide, gridEl].forEach(function (el) {
      el.style.width = w + '%'; el.style.height = h + '%';
      el.style.left = ((100 - w) / 2) + '%'; el.style.top = ((100 - h) / 2) + '%';
    });
  }
  function nextTarget() { var e = emptyIdx(); return e.length ? e[0] : 0; }

  /* ---------- Kamera: Perangkat Admin & Canon lewat digiCamControl ---------- */
  function hasSource() {
    if (source === 'hub') return hubWebrtcActive ? (video.videoWidth > 0) : live.ok;
    if (source === 'digicam') return live.ok;
    return !!stream;
  }
  function srcSize() {
    if (source === 'hub' && hubWebrtcActive) return { w: video.videoWidth, h: video.videoHeight };
    if (source === 'digicam' || source === 'hub') return { w: live.w, h: live.h };
    return { w: video.videoWidth, h: video.videoHeight };
  }

  function applySourceUI() {
    var isLiveImg = (source === 'digicam' || (source === 'hub' && !hubWebrtcActive));
    vf.classList.toggle('is-digicam', isLiveImg);
    srcGroup.hidden = !(dcc || hub);
    if (srcSelect && srcSelect.value !== source) srcSelect.value = source;
    if (source === 'digicam' || source === 'hub') camGroup.hidden = true;
  }

  function setSource(next) {
    if (next === 'digicam' && !dcc) next = 'webcam';
    if (next === 'hub' && !hub) next = 'webcam';
    if (next === source || mode === 'running' || mode === 'uploading') {
      if (srcSelect) srcSelect.value = source;
      return;
    }
    source = next;
    try { localStorage.setItem('pb_source', next); } catch (e) {}
    startCamera();
  }

  function postJson(url, body) {
    return fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-TOKEN': cfg.csrf,
        'Accept': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (d) {
        if (!res.ok) throw new Error((d && d.message) || ('HTTP ' + res.status));
        return d;
      });
    });
  }

  var hubSnapshotListeners = {};

  function setupHubDataChannel(dc) {
    if (!dc) return;
    dc.onmessage = function (e) {
      try {
        var data = JSON.parse(e.data);
        if (data && data.type === 'snapshot_ready') {
          var cid = data.capture_id;
          if (cid && hubSnapshotListeners[cid]) {
            hubSnapshotListeners[cid]();
          }
        }
      } catch (err) {}
    };
  }

  function stopHubWebRTC() {
    hubWebrtcActive = false;
    hubSnapshotListeners = {};
    if (hubDc) {
      try { hubDc.close(); } catch (e) {}
      hubDc = null;
    }
    if (hubPc) {
      try { hubPc.close(); } catch (e) {}
      hubPc = null;
    }
  }

  function startHubWebRTC() {
    if (!window.RTCPeerConnection || !hub || !hub.signal_url) return;
    stopHubWebRTC();

    var pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    });
    hubPc = pc;

    pc.ontrack = function (e) {
      if (e.streams && e.streams[0]) {
        video.srcObject = e.streams[0];
        video.play().catch(function () {});
        hubWebrtcActive = true;
        live.ok = true;
        applySourceUI();

        video.onloadedmetadata = function () {
          if (video.videoWidth > 0 && video.videoHeight > 0) {
            vf.style.setProperty('--vf-ar', (video.videoWidth / video.videoHeight).toFixed(4));
            updateGuide(nextTarget());
            mode = 'ready';
            render();
          }
        };
      }
    };

    pc.ondatachannel = function (e) {
      hubDc = e.channel;
      setupHubDataChannel(hubDc);
    };

    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        hubWebrtcActive = false;
        applySourceUI();
      }
    };

    postJson(hub.signal_url, { action: 'join', viewer_id: hubViewerId })
      .then(function () { return pollHubOffer(15); })
      .then(function (offerSdp) {
        if (!offerSdp || hubPc !== pc) return;
        var offerDesc = new RTCSessionDescription(JSON.parse(offerSdp));
        return pc.setRemoteDescription(offerDesc)
          .then(function () { return pc.createAnswer(); })
          .then(function (answer) { return pc.setLocalDescription(answer); })
          .then(function () { return waitForIceComplete(pc); })
          .then(function () {
            return postJson(hub.signal_url, {
              action: 'send_answer',
              viewer_id: hubViewerId,
              answer: JSON.stringify(pc.localDescription)
            });
          });
      })
      .catch(function (err) {
        console.warn('WebRTC hub fallback ke HTTP relay:', err);
      });
  }

  function waitForIceComplete(pc) {
    return new Promise(function (resolve) {
      if (pc.iceGatheringState === 'complete') {
        resolve();
        return;
      }
      var timer = setTimeout(function () { resolve(); }, 800);
      pc.onicecandidate = function (e) {
        if (!e.candidate) {
          clearTimeout(timer);
          resolve();
        }
      };
    });
  }

  function pollHubOffer(tries) {
    if (tries <= 0 || !hub || !hub.signal_url) return Promise.resolve(null);
    return fetch(hub.signal_url + '?action=get_offer&viewer_id=' + encodeURIComponent(hubViewerId), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.ok && d.offer) return d.offer;
        return sleep(300).then(function () { return pollHubOffer(tries - 1); });
      })
      .catch(function () {
        return sleep(300).then(function () { return pollHubOffer(tries - 1); });
      });
  }

  function setLiveBlob(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var prev = liveImg.dataset.url;
      liveImg.onload = function () {
        if (prev) URL.revokeObjectURL(prev);
        liveImg.dataset.url = url;
        var w = liveImg.naturalWidth, h = liveImg.naturalHeight;
        if (w && h && (w !== live.w || h !== live.h)) {
          live.w = w; live.h = h;
          vf.style.setProperty('--vf-ar', (w / h).toFixed(4));
          updateGuide(currentTarget === null ? nextTarget() : currentTarget);
        }
        resolve();
      };
      liveImg.onerror = function () { URL.revokeObjectURL(url); reject(new Error('frame-rusak')); };
      liveImg.src = url;
    });
  }

  function fetchLiveFrame() {
    if (source === 'hub' && hubWebrtcActive) return Promise.resolve();

    var url = '';
    if (source === 'hub' && hub) {
      url = hub.liveview_url + '?t=' + Date.now();
    } else if (source === 'digicam' && dcc) {
      url = dcc.liveview_url + '?t=' + Date.now();
    }
    if (!url) return Promise.reject(new Error('no-liveview-url'));

    if (hubAbortController) {
      try { hubAbortController.abort(); } catch (e) {}
    }
    hubAbortController = new AbortController();

    return fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: hubAbortController.signal })
      .then(function (r) { if (!r.ok) throw new Error('liveview ' + r.status); return r.blob(); })
      .then(setLiveBlob);
  }

  function waitFirstFrame(tries) {
    return fetchLiveFrame().catch(function (err) {
      if (tries <= 1) {
        var msg = source === 'hub'
          ? 'Live view kamera admin belum tampil. Pastikan admin telah memulai siaran di menu "Kamera Bilik".'
          : 'Live view belum tampil. Pastikan kamera Canon menyala dan Live View bisa dibuka di digiCamControl.';
        throw new Error(msg);
      }
      return sleep(400).then(function () { return waitFirstFrame(tries - 1); });
    });
  }

  function startHub() {
    live.ok = false; live.w = 0; live.h = 0;
    hubWebrtcActive = false;
    applySourceUI();
    mirrored = false;
    vf.classList.remove('is-mirrored');
    btnMirror.setAttribute('aria-pressed', 'false');

    startHubWebRTC();

    return fetch(hub.status_url, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (statusData) {
        if (!statusData.hub_active) {
          throw new Error('Kamera laptop admin belum aktif. Buka menu "Kamera Bilik" di dashboard laptop admin dan klik "Mulai Siaran Kamera".');
        }
        return waitFirstFrame(12);
      })
      .then(function () {
        live.ok = true;
        mode = 'ready';
        updateGuide(nextTarget());
        render();
        startLive();
      })
      .catch(function (err) {
        if (hubWebrtcActive) return;
        console.error('Gagal menyambung ke Kamera Admin:', err);
        stopLive();
        live.ok = false;
        mode = 'error';
        showMsg('Kamera Admin Belum Siap', err.message || 'Pastikan admin telah membuka menu Kamera Bilik di dashboard admin dan menyalakan siaran kamera.', 'error');
        render();
      });
  }

  function startLive() {
    if (live.on) return;
    live.on = true; live.paused = false; live.fails = 0;
    pumpLive();
  }
  function stopLive() {
    live.on = false; live.busy = false;
    clearTimeout(live.timer); live.timer = null;
  }
  function pauseLive() { live.paused = true; }
  function resumeLive() {
    live.paused = false; live.fails = 0;
    if (live.on && !live.busy) pumpLive();
  }
  function pumpLive() {
    if (!live.on || live.paused) return;

    if (source === 'hub' && hubWebrtcActive) {
      live.timer = setTimeout(pumpLive, 1000);
      return;
    }

    if (live.busy) return;
    live.busy = true;
    var t0 = Date.now();
    fetchLiveFrame()
      .then(function () { live.fails = 0; })
      .catch(function (err) {
        if (err && err.name !== 'AbortError') live.fails++;
      })
      .then(function () {
        live.busy = false;
        if (!live.on || live.paused) return;
        if (live.fails >= 12) { live.on = false; onLiveLost(); return; }
        var interval = (source === 'hub' && hub && hub.interval) ? hub.interval : ((dcc && dcc.interval) ? dcc.interval : 120);
        var wait = live.fails ? 400 : Math.max(0, interval - (Date.now() - t0));
        live.timer = setTimeout(pumpLive, wait);
      });
  }
  function onLiveLost() {
    if (ctl) ctl.abort();
    live.ok = false;
    if (mode !== 'uploading') {
      mode = 'error';
      showMsg('Live view terputus', 'Gambar dari digiCamControl berhenti. Periksa kabel USB dan daya kamera, pastikan digiCamControl masih berjalan, lalu coba lagi.', 'error');
      render();
    }
  }

  function showDigicamError(err) {
    var text = (err && err.dcc && err.message) ? err.message
      : (err && err.userMessage) ? err.userMessage
      : 'Pastikan digiCamControl berjalan, web server-nya aktif (File → Settings → Webserver, port 5513), kamera Canon menyala, dan EOS Utility / EOS Webcam Utility sudah ditutup.';
    showMsg('digiCamControl belum siap', text, 'error');
  }

  function startDigicam() {
    live.ok = false; live.w = 0; live.h = 0;
    applySourceUI();
    mirrored = true;
    vf.classList.add('is-mirrored');
    btnMirror.setAttribute('aria-pressed', 'true');

    return fetch(dcc.status_url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (r.status === 403 || r.status === 404) {
            var e = new Error('Fitur kamera Canon tidak aktif atau sesi halaman habis. Muat ulang halaman ini.');
            e.userMessage = e.message; throw e;
          }
          if (!r.ok || !j) throw new Error('Status digiCamControl tidak terbaca (HTTP ' + r.status + ').');
          if (!j.ok) { var e2 = new Error(j.message || 'digiCamControl tidak terjangkau.'); e2.dcc = true; throw e2; }
          return j;
        });
      })
      .then(function () { return postJson(dcc.live_start_url); })
      .then(function () { return waitFirstFrame(14); })
      .then(function () {
        live.ok = true;
        mode = 'ready';
        updateGuide(nextTarget());
        render();
        startLive();
      })
      .catch(function (err) {
        console.error('Gagal menyambung ke digiCamControl:', err);
        stopLive();
        live.ok = false;
        mode = 'error';
        showDigicamError(err);
        render();
      });
  }

  function captureRequest(retried) {
    var abort = new AbortController();
    var to = setTimeout(function () { abort.abort(); }, 60000);
    return fetch(dcc.capture_url, {
      method: 'POST', credentials: 'same-origin', signal: abort.signal,
      headers: { 'X-CSRF-TOKEN': cfg.csrf, 'Accept': 'image/jpeg, application/json', 'X-Requested-With': 'XMLHttpRequest' }
    }).then(function (res) {
      clearTimeout(to);
      if (res.status === 419 && !retried) return refreshToken().then(function () { return captureRequest(true); });
      if (res.ok) return res.blob();
      return res.json().catch(function () { return null; }).then(function (d) {
        var e = new Error((d && d.message) || ('Kamera gagal memotret (HTTP ' + res.status + ').'));
        e.userMessage = e.message;
        throw e;
      });
    }, function () {
      clearTimeout(to);
      var e = new Error('Koneksi ke server terputus saat memotret.');
      e.userMessage = e.message;
      throw e;
    });
  }

  function digicamCapture(idx) {
    pauseLive();
    var finish = function () {
      postJson(dcc.live_start_url).catch(function () {}).then(resumeLive);
    };
    return captureRequest(false)
      .then(function (blob) { return createImageBitmap(blob); })
      .then(function (bmp) {
        return cropToBlob(bmp, bmp.width, bmp.height, idx, mirrored).then(function (b) {
          if (bmp.close) bmp.close();
          return b;
        });
      })
      .then(function (b) { finish(); return b; }, function (err) { finish(); throw err; });
  }

  function pollHubSnapshot(cid, retries, delay) {
    delay = delay || 120;
    return fetch(hub.snapshot_url + '?capture_id=' + encodeURIComponent(cid) + '&t=' + Date.now(), {
      credentials: 'same-origin', cache: 'no-store'
    }).then(function (res) {
      if (res.ok) return res.blob();
      if (retries <= 1) throw new Error('Kamera admin tidak merespons foto.');
      return sleep(delay).then(function () {
        return pollHubSnapshot(cid, retries - 1, Math.min(delay + 40, 350));
      });
    });
  }

  function waitForHubSnapshot(cid) {
    return new Promise(function (resolve, reject) {
      var isResolved = false;

      function onReady() {
        if (isResolved) return;
        isResolved = true;
        delete hubSnapshotListeners[cid];
        fetch(hub.snapshot_url + '?capture_id=' + encodeURIComponent(cid) + '&t=' + Date.now(), {
          credentials: 'same-origin', cache: 'no-store'
        })
          .then(function (res) {
            if (res.ok) return res.blob();
            return pollHubSnapshot(cid, 25, 120);
          })
          .then(resolve)
          .catch(reject);
      }

      hubSnapshotListeners[cid] = onReady;

      sleep(180).then(function () {
        if (isResolved) return;
        return pollHubSnapshot(cid, 35, 150);
      }).then(function (blob) {
        if (!isResolved && blob) {
          isResolved = true;
          delete hubSnapshotListeners[cid];
          resolve(blob);
        }
      }).catch(function (err) {
        if (!isResolved) {
          isResolved = true;
          delete hubSnapshotListeners[cid];
          reject(err);
        }
      });
    });
  }

  function hubCapture(idx) {
    return postJson(hub.trigger_url)
      .then(function (trigRes) {
        var cid = trigRes.capture_id;
        if (hubDc && hubDc.readyState === 'open') {
          try {
            hubDc.send(JSON.stringify({ type: 'trigger_capture', capture_id: cid }));
          } catch (e) {}
        }
        return waitForHubSnapshot(cid);
      })
      .then(function (blob) { return createImageBitmap(blob); })
      .then(function (bmp) {
        return cropToBlob(bmp, bmp.width, bmp.height, idx, false).then(function (b) {
          if (bmp.close) bmp.close();
          return b;
        });
      });
  }

  /* ---------- Perekaman Klip Video Per Take (Live Motion) ---------- */
  function detectSupportedVideoMime() {
    if (typeof MediaRecorder === 'undefined' || !recCanvas || typeof recCanvas.captureStream !== 'function') {
      return null;
    }
    var candidates = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (var i = 0; i < candidates.length; i++) {
      try {
        if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
      } catch (_) {}
    }
    return '';
  }

  function currentLiveVisualSource() {
    var useLiveImg = (source === 'digicam' || (source === 'hub' && !hubWebrtcActive));
    if (useLiveImg) {
      if (liveImg && liveImg.complete && liveImg.naturalWidth > 0 && liveImg.naturalHeight > 0) {
        return { el: liveImg, w: liveImg.naturalWidth, h: liveImg.naturalHeight, flip: mirrored };
      }
      return null;
    }
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      return { el: video, w: video.videoWidth, h: video.videoHeight, flip: mirrored };
    }
    return null;
  }

  function drawCroppedToCanvas(targetCtx, cw, ch, el, sw0, sh0, idx, flip) {
    if (!sw0 || !sh0) return;
    var a = slotAspect(idx), sa = sw0 / sh0, sw, sh;
    if (a >= sa) { sw = sw0; sh = sw0 / a; } else { sh = sh0; sw = sh0 * a; }
    var sx = (sw0 - sw) / 2, sy = (sh0 - sh) / 2;
    targetCtx.save();
    if (flip) {
      targetCtx.translate(cw, 0);
      targetCtx.scale(-1, 1);
    }
    targetCtx.drawImage(el, sx, sy, sw, sh, 0, 0, cw, ch);
    targetCtx.restore();
  }

  function stopRecStreamTracks(rec) {
    if (!rec) return;
    if (rec.drawTimer) { clearInterval(rec.drawTimer); rec.drawTimer = null; }
    if (rec.stream) {
      try {
        rec.stream.getTracks().forEach(function (t) { t.stop(); });
      } catch (_) {}
      rec.stream = null;
    }
    if (vfRec) vfRec.hidden = true;
  }

  function startClipRecording(idx) {
    abortClipRecording();
    var preferredMime = detectSupportedVideoMime();
    if (preferredMime === null) return;

    var visual = currentLiveVisualSource();
    if (!visual) return;

    var a = slotAspect(idx);
    var rw, rh;
    if (a >= 1) {
      rw = 640;
      rh = Math.round((640 / a) / 2) * 2;
    } else {
      rh = 640;
      rw = Math.round((640 * a) / 2) * 2;
    }
    rw = Math.max(240, rw);
    rh = Math.max(240, rh);
    recCanvas.width = rw;
    recCanvas.height = rh;

    var recCtx = recCanvas.getContext('2d');
    if (!recCtx) return;

    // Gambar frame awal sebelum captureStream agar detik pertama tidak kosong
    drawCroppedToCanvas(recCtx, rw, rh, visual.el, visual.w, visual.h, idx, visual.flip);

    var recStream = null;
    try {
      recStream = recCanvas.captureStream(24);
    } catch (e) {
      console.warn('captureStream tidak didukung:', e);
      return;
    }

    var recorder = null;
    var recOpts = { videoBitsPerSecond: 900000 };
    if (preferredMime) recOpts.mimeType = preferredMime;
    try {
      recorder = new MediaRecorder(recStream, recOpts);
    } catch (_) {
      try {
        recorder = preferredMime ? new MediaRecorder(recStream, { mimeType: preferredMime }) : new MediaRecorder(recStream);
      } catch (err) {
        console.warn('MediaRecorder gagal dibuat:', err);
        try { recStream.getTracks().forEach(function (t) { t.stop(); }); } catch (_) {}
        return;
      }
    }

    var rec = {
      recorder: recorder,
      stream: recStream,
      ctx: recCtx,
      rw: rw,
      rh: rh,
      idx: idx,
      chunks: [],
      mime: recorder.mimeType || preferredMime || 'video/webm',
      drawTimer: null,
      cancelled: false,
      startTime: Date.now()
    };
    activeRec = rec;

    recorder.ondataavailable = function (ev) {
      if (ev && ev.data && ev.data.size > 0 && !rec.cancelled) {
        rec.chunks.push(ev.data);
      }
    };

    rec.drawTimer = setInterval(function () {
      if (rec.cancelled || activeRec !== rec) return;
      var v = currentLiveVisualSource();
      if (v) {
        drawCroppedToCanvas(rec.ctx, rec.rw, rec.rh, v.el, v.w, v.h, rec.idx, v.flip);
      }
    }, 42);

    try {
      recorder.start(250);
      if (vfRec) vfRec.hidden = false;
    } catch (err) {
      console.warn('MediaRecorder start gagal:', err);
      abortClipRecording();
    }
  }

  function finishClipRecording(finalPhotoBlob) {
    var rec = activeRec;
    if (!rec) return Promise.resolve(null);
    activeRec = null;

    if (rec.drawTimer) { clearInterval(rec.drawTimer); rec.drawTimer = null; }

    // Tampilkan frame akhir hasil jepretan sesaat supaya video berhenti tepat pada pose akhir
    var holdFinalFrame = Promise.resolve();
    if (finalPhotoBlob && window.createImageBitmap && !rec.cancelled) {
      holdFinalFrame = createImageBitmap(finalPhotoBlob).then(function (bmp) {
        try {
          rec.ctx.drawImage(bmp, 0, 0, rec.rw, rec.rh);
          if (bmp.close) bmp.close();
        } catch (_) {}
        return new Promise(function (res) { setTimeout(res, 240); });
      }).catch(function () {});
    }

    return holdFinalFrame.then(function () {
      return new Promise(function (resolve) {
        if (rec.cancelled || rec.recorder.state === 'inactive') {
          stopRecStreamTracks(rec);
          resolve(null);
          return;
        }

        var done = false;
        var finishTimer = setTimeout(function () {
          if (done) return;
          done = true;
          stopRecStreamTracks(rec);
          resolve(buildVideoResult(rec));
        }, 1500);

        rec.recorder.onstop = function () {
          if (done) return;
          done = true;
          clearTimeout(finishTimer);
          stopRecStreamTracks(rec);
          resolve(buildVideoResult(rec));
        };

        try {
          rec.recorder.stop();
        } catch (_) {
          if (!done) {
            done = true;
            clearTimeout(finishTimer);
            stopRecStreamTracks(rec);
            resolve(null);
          }
        }
      });
    });
  }

  function buildVideoResult(rec) {
    if (rec.cancelled || !rec.chunks || !rec.chunks.length) return null;
    var mime = rec.recorder.mimeType || rec.mime || 'video/webm';
    var videoBlob = new Blob(rec.chunks, { type: mime });
    if (!videoBlob || videoBlob.size < 128) return null;
    return {
      videoBlob: videoBlob,
      videoUrl: URL.createObjectURL(videoBlob),
      videoMime: mime,
      durationMs: Math.max(400, Date.now() - rec.startTime)
    };
  }

  function abortClipRecording() {
    var rec = activeRec;
    if (!rec) {
      if (vfRec) vfRec.hidden = true;
      return;
    }
    activeRec = null;
    rec.cancelled = true;
    rec.chunks = [];
    if (rec.recorder && rec.recorder.state !== 'inactive') {
      try { rec.recorder.onstop = null; rec.recorder.stop(); } catch (_) {}
    }
    stopRecStreamTracks(rec);
  }

  /* ---------- Ambil gambar ---------- */
  function cropToBlob(sourceEl, sw0, sh0, idx, flip) {
    var a = slotAspect(idx), sa = sw0 / sh0, sw, sh;
    if (a >= sa) { sw = sw0; sh = sw0 / a; } else { sh = sh0; sw = sh0 * a; }
    var sx = (sw0 - sw) / 2, sy = (sh0 - sh) / 2;
    var scale = Math.min(1, 1600 / sw);
    var cw = Math.round(sw * scale), ch = Math.round(sh * scale);
    canvas.width = cw; canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.save();
    if (flip) { ctx.translate(cw, 0); ctx.scale(-1, 1); }
    ctx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, cw, ch);
    ctx.restore();
    return new Promise(function (res) { canvas.toBlob(res, 'image/jpeg', 0.92); });
  }
  function grabFrame(idx) {
    if (source === 'hub') return hubCapture(idx);
    if (source === 'digicam') return digicamCapture(idx);
    return cropToBlob(video, video.videoWidth, video.videoHeight, idx, mirrored);
  }

  function putShot(idx, blob, videoData) {
    if (shots[idx]) revokeShotMedia(shots[idx]);
    var url = URL.createObjectURL(blob);
    shots[idx] = {
      blob: blob,
      url: url,
      videoBlob: videoData ? videoData.videoBlob : null,
      videoUrl: videoData ? videoData.videoUrl : null,
      videoMime: videoData ? videoData.videoMime : null,
      durationMs: videoData ? videoData.durationMs : 0
    };
    strip.setPhoto(idx, url, true);
    lastCapturedIdx = idx;
    vfPromptPreferVideo = !!(videoData && videoData.videoUrl);
    say('Foto ' + (idx + 1) + ' tersimpan.');
  }

  /* ---------- Countdown, flash ---------- */
  function showTick(n) {
    countNum.textContent = String(n);
    countNum.classList.remove('tick'); void countNum.offsetWidth; countNum.classList.add('tick');
    say(String(n));
  }
  function hideTick() { countNum.classList.remove('tick'); countNum.textContent = ''; }
  function flash() { flashEl.classList.remove('is-on'); void flashEl.offsetWidth; flashEl.classList.add('is-on'); }

  function setTarget(idx) {
    currentTarget = idx;
    strip.setTarget(idx);
    updateGuide(idx === null ? nextTarget() : idx);
    renderThumbs();
  }

  function captureOne(idx, signal) {
    setTarget(idx);
    var recWindow = Math.min(Math.max(1, countdown), 4);
    var recStarted = false;
    var chain = Promise.resolve();
    for (var n = countdown; n > 0; n--) {
      (function (k) {
        chain = chain.then(function () {
          if (!recStarted && k <= recWindow) {
            recStarted = true;
            startClipRecording(idx);
          }
          showTick(k);
          return sleep(1000, signal);
        });
      })(n);
    }
    return chain.then(function () {
      hideTick();
      flash();
      return grabFrame(idx);
    }).then(function (blob) {
      if (!blob) throw new Error('Gagal membuat gambar dari kamera.');
      return finishClipRecording(blob).then(function (videoData) {
        putShot(idx, blob, videoData);
      });
    }).catch(function (err) {
      abortClipRecording();
      throw err;
    });
  }

  function runSequence(indices, opts) {
    opts = opts || {};
    if (mode !== 'ready' || !hasSource() || !indices.length) return;
    if (advanceMode === 'manual' && indices.length > 1) {
      indices = [indices[0]];
    }
    closeReviewModal();
    ctl = new AbortController();
    var signal = ctl.signal;
    var seqSucceeded = false;
    mode = 'running';
    if (vfPrompt) vfPrompt.hidden = true;
    render();
    var chain = Promise.resolve();
    indices.forEach(function (idx, k) {
      chain = chain.then(function () { return captureOne(idx, signal); });
      if (k < indices.length - 1) {
        chain = chain.then(function () {
          setTarget(null);
          return sleep(2000, signal);
        });
      }
    });
    chain.then(function () {
      seqSucceeded = true;
    }).catch(function (err) {
      abortClipRecording();
      if (!err || err.name !== 'AbortError') {
        console.error(err);
        PB.toast((err && err.userMessage) || 'Foto gagal diambil. Coba lagi.', 'error', 7000);
      }
    }).then(function () {
      ctl = null;
      hideTick();
      mode = hasSource() ? 'ready' : 'error';
      setTarget(null);
      render();
      if (seqSucceeded && allFilled()) {
        say('Semua foto siap. Tinjau hasilnya lalu simpan.');
        setTimeout(function () {
          if (mode === 'ready' && allFilled() && (!reviewModal || !reviewModal.open)) {
            if (opts.returnToFocus !== undefined && opts.returnToFocus !== null) {
              openReviewModal('focus', opts.returnToFocus);
            } else {
              openReviewModal('grid');
            }
          }
        }, 420);
      } else if (seqSucceeded && opts.reopenAfterRetake) {
        setTimeout(function () {
          if (mode === 'ready' && filled() > 0 && (!reviewModal || !reviewModal.open)) {
            openReviewModal('focus', indices[0]);
          }
        }, 380);
      }
    });
  }

  /* ---------- Aksi tombol ---------- */
  function onMain() {
    if (mode === 'running') { if (ctl) ctl.abort(); return; }
    if (mode !== 'ready') return;
    if (allFilled()) { upload(); return; }
    var empty = emptyIdx();
    if (!empty.length) return;
    runSequence(advanceMode === 'manual' ? [empty[0]] : empty);
  }
  function onReset() {
    if (mode !== 'ready' || !filled()) return;
    if (!armedReset) {
      armedReset = true;
      btnReset.textContent = 'Yakin? Klik lagi';
      clearTimeout(armTimer);
      armTimer = setTimeout(disarm, 3200);
      return;
    }
    disarm();
    clearAllShots();
    setTarget(null);
    if (vfPrompt) vfPrompt.hidden = true;
    render();
    PB.toast('Semua foto dihapus. Mulai lagi dari awal.', 'info');
  }
  function disarm() { armedReset = false; clearTimeout(armTimer); btnReset.textContent = 'Ulangi semua'; }

  function retake(idx, opts) {
    if (mode !== 'ready' || !shots[idx]) return;
    disarm();
    runSequence([idx], opts);
  }

  /* ---------- Render Viewfinder Prompt ---------- */
  function syncVfPromptMedia(shot) {
    if (!vfPromptMedia || !vfPromptThumb || !vfPromptVideo) return;
    if (!shot) {
      vfPromptThumb.hidden = true;
      vfPromptVideo.hidden = true;
      try { vfPromptVideo.pause(); } catch (_) {}
      if (btnVfMediaToggle) btnVfMediaToggle.hidden = true;
      return;
    }

    var hasVid = !!shot.videoUrl;
    if (btnVfMediaToggle) {
      btnVfMediaToggle.hidden = !hasVid;
      btnVfMediaToggle.textContent = (hasVid && vfPromptPreferVideo) ? 'VIDEO' : 'FOTO';
    }

    if (hasVid && vfPromptPreferVideo) {
      if (vfPromptVideo.getAttribute('src') !== shot.videoUrl) {
        vfPromptVideo.src = shot.videoUrl;
      }
      vfPromptVideo.poster = shot.url;
      vfPromptVideo.hidden = false;
      vfPromptThumb.hidden = true;
      vfPromptVideo.play().catch(function () {});
    } else {
      try { vfPromptVideo.pause(); } catch (_) {}
      vfPromptVideo.hidden = true;
      vfPromptThumb.src = shot.url;
      vfPromptThumb.hidden = false;
    }
  }

  /* ---------- Render UI Utama ---------- */
  function render() {
    var n = filled();
    var busy = mode === 'running' || mode === 'uploading';
    btnMain.classList.remove('btn--primary', 'btn--danger', 'btn--success');
    if (mode === 'running') {
      btnMain.textContent = 'Batalkan';
      btnMain.classList.add('btn--danger');
      btnMain.disabled = false;
      if (btnRetake) btnRetake.hidden = true;
    } else if (allFilled()) {
      btnMain.textContent = 'Simpan & lihat hasil';
      btnMain.classList.add('btn--success');
      btnMain.disabled = mode !== 'ready';
      if (btnRetake) {
        btnRetake.hidden = false;
        btnRetake.textContent = 'Ulangi Foto Terakhir';
        btnRetake.disabled = mode !== 'ready';
      }
    } else if (n > 0) {
      var nextNum = nextTarget() + 1;
      btnMain.textContent = 'Lanjut ke Foto ' + nextNum;
      btnMain.classList.add('btn--primary');
      btnMain.disabled = mode !== 'ready';
      if (btnRetake) {
        btnRetake.hidden = lastCapturedIdx === null || !shots[lastCapturedIdx];
        if (lastCapturedIdx !== null) {
          btnRetake.textContent = 'Ulangi Foto ' + (lastCapturedIdx + 1);
        }
        btnRetake.disabled = mode !== 'ready';
      }
    } else {
      btnMain.textContent = 'Mulai foto';
      btnMain.classList.add('btn--primary');
      btnMain.disabled = mode !== 'ready';
      if (btnRetake) btnRetake.hidden = true;
    }

    if (btnPreviewAll) {
      btnPreviewAll.hidden = n === 0 || busy;
      btnPreviewAll.disabled = mode !== 'ready';
      var previewLbl = allFilled()
        ? 'Preview Semua Foto & Video'
        : ('Preview Foto & Video (' + n + '/' + TOTAL + ')');
      if (btnPreviewAllLabel) btnPreviewAllLabel.textContent = previewLbl;
      else btnPreviewAll.textContent = previewLbl;
    }
    if (btnSidePreview) {
      btnSidePreview.hidden = n === 0 || busy;
      btnSidePreview.disabled = mode !== 'ready';
    }

    btnReset.hidden = !n;
    btnReset.disabled = mode !== 'ready';
    btnMain.setAttribute('aria-busy', String(mode === 'init'));

    Array.prototype.forEach.call(document.querySelectorAll('[data-secs]'), function (b) {
      b.disabled = busy;
      b.setAttribute('aria-pressed', String(Number(b.dataset.secs) === countdown));
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-advance]'), function (b) {
      b.disabled = busy;
      b.setAttribute('aria-pressed', String(b.dataset.advance === advanceMode));
    });
    selCam.disabled = busy;
    srcSelect.disabled = busy;

    // Viewfinder prompt (hanya saat mode Manual aktif)
    if (vfPrompt) {
      if (mode === 'ready' && n > 0 && advanceMode === 'manual') {
        vfPrompt.hidden = false;
        var activeShot = (lastCapturedIdx !== null && shots[lastCapturedIdx]) ? shots[lastCapturedIdx] : null;
        syncVfPromptMedia(activeShot);

        if (allFilled()) {
          if (vfPromptTitle) vfPromptTitle.textContent = 'Semua Foto Selesai (' + TOTAL + '/' + TOTAL + ')';
          if (vfPromptSub) vfPromptSub.textContent = 'Tinjau semua foto & video sebelum menyimpan.';
          if (btnVfRetake) btnVfRetake.hidden = true;
          if (btnVfNext) btnVfNext.hidden = true;
          if (btnVfRetakeSession) {
            btnVfRetakeSession.hidden = false;
            btnVfRetakeSession.textContent = 'Ulangi Sesi';
          }
          if (btnVfFinish) {
            btnVfFinish.hidden = false;
            btnVfFinish.textContent = 'Simpan & Selesai';
          }
        } else {
          var nextSlotNum = nextTarget() + 1;
          var curNum = (lastCapturedIdx !== null) ? (lastCapturedIdx + 1) : n;
          if (vfPromptTitle) vfPromptTitle.textContent = 'Foto ' + curNum + ' Selesai!';
          if (vfPromptSub) {
            vfPromptSub.textContent = (activeShot && activeShot.videoUrl)
              ? 'Pratinjau video & foto siap ditinjau.'
              : 'Puas dengan pose ini? Ulangi bila belum puas.';
          }
          if (btnVfRetake) {
            btnVfRetake.hidden = false;
            btnVfRetake.textContent = 'Ulangi Foto ' + curNum;
          }
          if (btnVfNext) {
            btnVfNext.hidden = false;
            btnVfNext.textContent = 'Lanjut ke Foto ' + nextSlotNum;
          }
          if (btnVfRetakeSession) btnVfRetakeSession.hidden = true;
          if (btnVfFinish) btnVfFinish.hidden = true;
        }
      } else {
        vfPrompt.hidden = true;
        syncVfPromptMedia(null);
      }
    }

    // Progres
    progress.innerHTML = '';
    for (var i = 0; i < TOTAL; i++) {
      var s = document.createElement('i');
      if (shots[i]) s.className = 'is-done'; else if (currentTarget === i) s.className = 'is-current';
      progress.appendChild(s);
    }
    progressLabel.textContent = 'Foto ' + n + ' dari ' + TOTAL;

    // Petunjuk
    if (mode === 'init') {
      hint.textContent = source === 'digicam' ? 'Menghubungkan ke kamera Canon lewat digiCamControl…' : 'Membuka kamera… izinkan akses kamera jika browser meminta.';
    } else if (mode === 'error') {
      hint.textContent = 'Kamera belum siap. Coba lagi, atau unggah foto manual.';
    } else if (mode === 'running') {
      hint.textContent = source === 'digicam' ? 'Bersiap, lihat ke kamera. Klip video & foto direkam saat hitung mundur.' : 'Bersiap, lihat ke kamera. Tekan Esc untuk membatalkan.';
    } else if (allFilled()) {
      hint.textContent = 'Semua foto siap! Klik “Preview Semua Foto & Video” atau ketuk foto di samping untuk meninjau video dan hasil jepretan.';
    } else if (n > 0) {
      var targetNum = nextTarget() + 1;
      if (advanceMode === 'manual') {
        hint.textContent = 'Foto ' + n + ' tersimpan! Klik “Lanjut ke Foto ' + targetNum + '”, tinjau preview semua foto, atau ulangi foto.';
      } else {
        hint.textContent = 'Klik “Lanjut ke Foto ' + targetNum + '” atau “Preview Foto & Video” untuk meninjau hasil sementara.';
      }
    } else {
      hint.textContent = 'Tekan Spasi atau Mulai foto. Setiap pose otomatis merekam foto & klip video dengan hitung mundur ' + countdown + ' detik.';
    }
    renderThumbs();
  }

  function renderThumbs() {
    thumbs.innerHTML = '';
    thumbs.style.setProperty('--n', String(Math.min(TOTAL, 4)));
    for (var i = 0; i < TOTAL; i++) {
      (function (idx) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'thumb' + (shots[idx] ? '' : ' is-empty') + (currentTarget === idx ? ' is-target' : '');
        b.style.setProperty('--thumb-ar', String(slotAspect(idx)));
        if (shots[idx]) {
          var badgeHtml = shots[idx].videoUrl
            ? '<span class="thumb__vid" aria-label="Memiliki klip video">VID</span>'
            : '';
          b.innerHTML =
            '<img alt="Foto ' + (idx + 1) + '" src="' + shots[idx].url + '">' +
            '<span class="thumb__n">' + (idx + 1) + '</span>' +
            badgeHtml +
            '<span class="thumb__retake">Preview</span>';
          b.setAttribute('aria-label', 'Preview foto dan video ' + (idx + 1));
          b.disabled = mode !== 'ready';
          b.addEventListener('click', function () {
            openReviewModal('focus', idx);
          });
        } else {
          b.textContent = String(idx + 1);
          b.disabled = true;
          b.setAttribute('aria-label', 'Foto ' + (idx + 1) + ' belum diambil');
        }
        thumbs.appendChild(b);
      })(i);
    }
  }

  /* ---------- Modal Preview Semua Foto & Video Per Foto ---------- */
  function stopReelTimer() {
    if (reviewReelTimer) {
      clearTimeout(reviewReelTimer);
      reviewReelTimer = null;
    }
  }

  function pauseAllReviewVideos() {
    stopReelTimer();
    reviewReelPlaying = false;
    if (reviewFocusVideo) { try { reviewFocusVideo.pause(); } catch (_) {} }
    if (reviewReelVideo) { try { reviewReelVideo.pause(); } catch (_) {} }
    if (reviewGridEl) {
      Array.prototype.forEach.call(reviewGridEl.querySelectorAll('video'), function (v) {
        try { v.pause(); } catch (_) {}
      });
    }
    if (reviewStripInst) reviewStripInst.pauseVideos();
  }

  function openReviewModal(tab, focusIdx) {
    if (!reviewModal || !filled() || mode === 'running' || mode === 'uploading') return;
    var taken = takenIndices();
    if (!taken.length) return;

    reviewTab = tab || 'grid';
    if (focusIdx !== undefined && focusIdx !== null && shots[focusIdx]) {
      reviewFocusIdx = focusIdx;
    } else if (!shots[reviewFocusIdx]) {
      reviewFocusIdx = taken[0];
    }

    if (shots[reviewFocusIdx] && shots[reviewFocusIdx].videoUrl) {
      reviewFocusMedia = 'video';
    } else {
      reviewFocusMedia = 'photo';
    }

    reviewGridMedia = hasAnyVideo() ? 'video' : 'photo';
    reviewGridPaused = false;
    reviewStripMode = hasAnyVideo() ? 'video' : 'photo';
    reviewStripPaused = false;
    reviewReelIdx = 0;

    renderReviewModal();
    if (!reviewModal.open) {
      reviewModal.showModal();
    }
  }

  function closeReviewModal() {
    pauseAllReviewVideos();
    disarmReviewReset();
    if (reviewModal && reviewModal.open) {
      reviewModal.close();
    }
  }

  function disarmReviewReset() {
    armedReviewReset = false;
    clearTimeout(armReviewTimer);
    if (reviewBtnResetAll) reviewBtnResetAll.textContent = 'Ulangi Semua';
  }

  function renderReviewModal() {
    if (!reviewModal) return;
    var n = filled();
    var anyVid = hasAnyVideo();

    if (reviewModalSub) {
      reviewModalSub.textContent = allFilled()
        ? ('Semua ' + TOTAL + ' pose selesai. Periksa setiap video dan foto sebelum menyimpan.')
        : (n + ' dari ' + TOTAL + ' foto sudah diambil. Kamu bisa tinjau atau ulangi foto mana saja.');
    }
    if (reviewModalStatus) {
      reviewModalStatus.textContent = 'Terisi: ' + n + ' / ' + TOTAL + ' foto';
    }

    if (reviewBtnContinue) {
      reviewBtnContinue.hidden = allFilled();
      if (!allFilled()) {
        reviewBtnContinue.textContent = 'Lanjut Foto ' + (nextTarget() + 1);
      }
    }
    if (reviewBtnSave) {
      reviewBtnSave.hidden = !allFilled();
    }

    // Sinkronkan tab aktif
    Array.prototype.forEach.call(reviewModal.querySelectorAll('[data-review-tab]'), function (btn) {
      var active = btn.dataset.reviewTab === reviewTab;
      btn.setAttribute('aria-selected', String(active));
      btn.classList.toggle('is-active', active);
    });

    reviewPanelGrid.hidden = reviewTab !== 'grid';
    reviewPanelFocus.hidden = reviewTab !== 'focus';
    reviewPanelReel.hidden = reviewTab !== 'reel';
    reviewPanelStrip.hidden = reviewTab !== 'strip';
    if (reviewGridTools) reviewGridTools.hidden = reviewTab !== 'grid';

    // Hentikan video dari tab yang tidak terlihat agar hemat CPU/memori
    if (reviewTab !== 'focus' && reviewFocusVideo) {
      try { reviewFocusVideo.pause(); } catch (_) {}
    }
    if (reviewTab !== 'reel') {
      stopReelTimer();
      reviewReelPlaying = false;
      if (reviewReelVideo) { try { reviewReelVideo.pause(); } catch (_) {} }
    }
    if (reviewTab !== 'strip' && reviewStripInst) {
      reviewStripInst.pauseVideos();
    }
    if (reviewTab !== 'grid' && reviewGridEl) {
      Array.prototype.forEach.call(reviewGridEl.querySelectorAll('video'), function (v) {
        try { v.pause(); } catch (_) {}
      });
    }

    if (reviewTab === 'grid') {
      renderReviewGrid(anyVid);
    } else if (reviewTab === 'focus') {
      renderReviewFocus();
    } else if (reviewTab === 'reel') {
      renderReviewReel(true);
    } else if (reviewTab === 'strip') {
      renderReviewStrip(anyVid);
    }
  }

  function renderReviewGrid(anyVid) {
    if (!reviewGridEl) return;

    Array.prototype.forEach.call(reviewModal.querySelectorAll('[data-grid-media]'), function (btn) {
      var isVidBtn = btn.dataset.gridMedia === 'video';
      btn.disabled = isVidBtn && !anyVid;
      btn.setAttribute('aria-pressed', String(btn.dataset.gridMedia === reviewGridMedia));
    });
    if (btnGridPlayPause) {
      btnGridPlayPause.hidden = reviewGridMedia !== 'video' || !anyVid;
      btnGridPlayPause.setAttribute('aria-pressed', String(reviewGridPaused));
      btnGridPlayPause.textContent = reviewGridPaused ? 'Putar Video' : 'Jeda Video';
    }

    reviewGridEl.innerHTML = '';

    for (var i = 0; i < TOTAL; i++) {
      (function (idx) {
        var shot = shots[idx];
        var ar = slotAspect(idx);
        var card = document.createElement('article');
        card.className = 'review-card' + (shot ? '' : ' is-empty');

        if (!shot) {
          card.innerHTML =
            '<div class="review-card__head">' +
              '<span class="review-card__num">FOTO ' + (idx + 1) + '</span>' +
              '<span class="badge badge--off">BELUM DIAMBIL</span>' +
            '</div>' +
            '<div class="review-card__stage review-card__stage--empty" style="aspect-ratio:' + ar.toFixed(4) + '">' +
              '<span>Slot ini masih kosong</span>' +
            '</div>' +
            '<div class="review-card__actions">' +
              '<button type="button" class="btn btn--primary btn--sm btn--block" data-card-capture="' + idx + '">Ambil Foto ' + (idx + 1) + '</button>' +
            '</div>';
          card.querySelector('[data-card-capture]').addEventListener('click', function () {
            closeReviewModal();
            runSequence([idx]);
          });
          reviewGridEl.appendChild(card);
          return;
        }

        var hasVid = !!shot.videoUrl;
        var cardMode = (reviewGridMedia === 'video' && hasVid) ? 'video' : 'photo';

        var stage = document.createElement('div');
        stage.className = 'review-card__stage';
        stage.style.aspectRatio = ar.toFixed(4);

        var img = document.createElement('img');
        img.src = shot.url;
        img.alt = 'Foto ' + (idx + 1);
        img.hidden = cardMode === 'video';
        stage.appendChild(img);

        var vid = null;
        if (hasVid) {
          vid = document.createElement('video');
          vid.src = shot.videoUrl;
          vid.poster = shot.url;
          vid.muted = true;
          vid.loop = true;
          vid.playsInline = true;
          vid.autoplay = !reviewGridPaused && cardMode === 'video';
          vid.setAttribute('muted', '');
          vid.setAttribute('loop', '');
          vid.setAttribute('playsinline', '');
          vid.setAttribute('aria-label', 'Video preview foto ' + (idx + 1));
          vid.hidden = cardMode !== 'video';
          stage.appendChild(vid);
        }

        var head = document.createElement('div');
        head.className = 'review-card__head';
        var durTxt = (hasVid && shot.durationMs) ? (' (' + (shot.durationMs / 1000).toFixed(1) + ' dtk)') : '';
        head.innerHTML =
          '<span class="review-card__num">FOTO ' + (idx + 1) + '</span>' +
          '<span class="badge ' + (hasVid ? 'badge--pink' : 'badge--off') + '">' +
            (hasVid ? ('VIDEO' + durTxt) : 'FOTO SAJA') +
          '</span>';

        var actions = document.createElement('div');
        actions.className = 'review-card__actions';

        if (hasVid) {
          var toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'btn btn--ghost btn--xs';
          toggleBtn.textContent = cardMode === 'video' ? 'Lihat Foto' : 'Putar Video';
          toggleBtn.addEventListener('click', function () {
            var nextVideo = vid.hidden;
            vid.hidden = !nextVideo;
            img.hidden = nextVideo;
            toggleBtn.textContent = nextVideo ? 'Lihat Foto' : 'Putar Video';
            if (nextVideo) {
              vid.play().catch(function () {});
            } else {
              try { vid.pause(); } catch (_) {}
            }
          });
          actions.appendChild(toggleBtn);
        }

        var zoomBtn = document.createElement('button');
        zoomBtn.type = 'button';
        zoomBtn.className = 'btn btn--ghost btn--xs';
        zoomBtn.textContent = 'Perbesar';
        zoomBtn.addEventListener('click', function () {
          reviewTab = 'focus';
          reviewFocusIdx = idx;
          reviewFocusMedia = hasVid ? 'video' : 'photo';
          renderReviewModal();
        });
        actions.appendChild(zoomBtn);

        var retakeBtn = document.createElement('button');
        retakeBtn.type = 'button';
        retakeBtn.className = 'btn btn--ghost btn--xs';
        retakeBtn.textContent = 'Ulangi';
        retakeBtn.addEventListener('click', function () {
          retake(idx, { returnToFocus: null, reopenAfterRetake: !allFilled() });
        });
        actions.appendChild(retakeBtn);

        card.appendChild(head);
        card.appendChild(stage);
        card.appendChild(actions);
        reviewGridEl.appendChild(card);

        if (vid && cardMode === 'video' && !reviewGridPaused) {
          vid.play().catch(function () {});
        }
      })(i);
    }
  }

  function renderReviewFocus() {
    var taken = takenIndices();
    if (!taken.length) return;
    if (!shots[reviewFocusIdx]) reviewFocusIdx = taken[0];

    var shot = shots[reviewFocusIdx];
    var hasVid = !!shot.videoUrl;
    if (!hasVid && reviewFocusMedia === 'video') reviewFocusMedia = 'photo';

    var ar = slotAspect(reviewFocusIdx);
    if (reviewFocusStage) {
      reviewFocusStage.style.aspectRatio = ar.toFixed(4);
    }
    if (reviewFocusBadge) {
      reviewFocusBadge.textContent = 'FOTO ' + (reviewFocusIdx + 1) + ' / ' + TOTAL;
    }
    if (reviewFocusNote) {
      reviewFocusNote.textContent = hasVid
        ? ('Klip video tersedia (' + ((shot.durationMs || 3000) / 1000).toFixed(1) + ' dtk)')
        : 'Diambil tanpa klip video (unggah manual atau peramban tidak mendukung rekam klip).';
    }

    if (btnFocusVideo) {
      btnFocusVideo.disabled = !hasVid;
      btnFocusVideo.setAttribute('aria-pressed', String(reviewFocusMedia === 'video' && hasVid));
    }
    if (btnFocusPhoto) {
      btnFocusPhoto.setAttribute('aria-pressed', String(reviewFocusMedia === 'photo' || !hasVid));
    }

    if (reviewFocusMedia === 'video' && hasVid) {
      reviewFocusImg.hidden = true;
      if (reviewFocusVideo.getAttribute('src') !== shot.videoUrl) {
        reviewFocusVideo.src = shot.videoUrl;
      }
      reviewFocusVideo.poster = shot.url;
      reviewFocusVideo.hidden = false;
      reviewFocusVideo.play().catch(function () {});
    } else {
      try { reviewFocusVideo.pause(); } catch (_) {}
      reviewFocusVideo.hidden = true;
      reviewFocusImg.src = shot.url;
      reviewFocusImg.alt = 'Detail foto ' + (reviewFocusIdx + 1);
      reviewFocusImg.hidden = false;
    }

    var pos = taken.indexOf(reviewFocusIdx);
    if (btnFocusPrev) btnFocusPrev.disabled = taken.length < 2 || pos <= 0;
    if (btnFocusNext) btnFocusNext.disabled = taken.length < 2 || pos >= taken.length - 1;
    if (btnFocusRetake) {
      btnFocusRetake.textContent = 'Ulangi Foto ' + (reviewFocusIdx + 1);
    }

    if (reviewFocusDots) {
      reviewFocusDots.innerHTML = '';
      taken.forEach(function (slotIdx) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'chip' + (slotIdx === reviewFocusIdx ? ' is-active' : '');
        dot.textContent = 'Foto ' + (slotIdx + 1);
        dot.setAttribute('aria-pressed', String(slotIdx === reviewFocusIdx));
        dot.addEventListener('click', function () {
          reviewFocusIdx = slotIdx;
          if (shots[slotIdx] && shots[slotIdx].videoUrl) reviewFocusMedia = 'video';
          renderReviewFocus();
        });
        reviewFocusDots.appendChild(dot);
      });
    }
  }

  function renderReviewReel(autoStart) {
    var taken = takenIndices();
    if (!taken.length) return;
    stopReelTimer();

    if (reviewReelIdx < 0 || reviewReelIdx >= taken.length) {
      reviewReelIdx = 0;
    }
    if (autoStart) reviewReelPlaying = true;

    var slotIdx = taken[reviewReelIdx];
    var shot = shots[slotIdx];
    var ar = slotAspect(slotIdx);

    if (reviewReelStage) reviewReelStage.style.aspectRatio = ar.toFixed(4);
    if (reviewReelBadge) reviewReelBadge.textContent = 'FOTO ' + (slotIdx + 1) + ' / ' + TOTAL;

    // Bangun tombol timeline
    if (reviewReelTimeline) {
      reviewReelTimeline.innerHTML = '';
      taken.forEach(function (sIdx, tPos) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'reel-step' + (tPos === reviewReelIdx ? ' is-active' : '');
        item.innerHTML =
          '<img src="' + shots[sIdx].url + '" alt="Thumb foto ' + (sIdx + 1) + '">' +
          '<span>' + (sIdx + 1) + (shots[sIdx].videoUrl ? ' • VID' : '') + '</span>';
        item.addEventListener('click', function () {
          reviewReelIdx = tPos;
          renderReviewReel(true);
        });
        reviewReelTimeline.appendChild(item);
      });
    }

    if (btnReelToggle) {
      btnReelToggle.textContent = reviewReelPlaying ? 'Jeda' : 'Putar';
    }

    function advanceReel() {
      if (!reviewReelPlaying) return;
      reviewReelIdx = (reviewReelIdx + 1) % taken.length;
      renderReviewReel(true);
    }

    if (shot.videoUrl) {
      if (reviewReelKind) reviewReelKind.textContent = 'KLIP VIDEO';
      reviewReelImg.hidden = true;
      reviewReelVideo.hidden = false;
      reviewReelVideo.loop = false;
      reviewReelVideo.muted = true;
      reviewReelVideo.src = shot.videoUrl;
      reviewReelVideo.poster = shot.url;
      reviewReelVideo.onended = function () {
        if (reviewReelPlaying) advanceReel();
      };
      if (reviewReelPlaying) {
        reviewReelVideo.play().catch(function () {});
      } else {
        try { reviewReelVideo.pause(); } catch (_) {}
      }
    } else {
      if (reviewReelKind) reviewReelKind.textContent = 'FOTO SLIDE';
      try { reviewReelVideo.pause(); } catch (_) {}
      reviewReelVideo.onended = null;
      reviewReelVideo.hidden = true;
      reviewReelImg.src = shot.url;
      reviewReelImg.alt = 'Foto ' + (slotIdx + 1);
      reviewReelImg.hidden = false;
      if (reviewReelPlaying) {
        reviewReelTimer = setTimeout(advanceReel, 2200);
      }
    }
  }

  function renderReviewStrip(anyVid) {
    if (!reviewStripHost) return;
    if (!reviewStripInst) {
      reviewStripInst = PB.strip.build(reviewStripHost, tpl);
    }
    if (btnStripModeVideo) {
      btnStripModeVideo.disabled = !anyVid;
    }
    Array.prototype.forEach.call(reviewModal.querySelectorAll('[data-strip-mode]'), function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.stripMode === reviewStripMode));
    });
    if (btnStripPlayPause) {
      btnStripPlayPause.hidden = reviewStripMode !== 'video' || !anyVid;
      btnStripPlayPause.textContent = reviewStripPaused ? 'Putar Strip' : 'Jeda Strip';
    }

    for (var i = 0; i < TOTAL; i++) {
      var shot = shots[i];
      if (!shot) {
        reviewStripInst.clearPhoto(i);
      } else if (reviewStripMode === 'video' && shot.videoUrl) {
        reviewStripInst.setVideo(i, shot.videoUrl, shot.url);
      } else {
        reviewStripInst.setPhoto(i, shot.url, false);
      }
    }
    if (reviewStripMode === 'video') {
      if (reviewStripPaused) reviewStripInst.pauseVideos();
      else reviewStripInst.playVideos();
    }
  }

  /* ---------- Unggah foto manual ---------- */
  function onManualFiles(files) {
    var list = Array.prototype.slice.call(files).filter(function (f) { return /^image\/(jpeg|png)$/.test(f.type); });
    if (!list.length) { PB.toast('Pilih file JPG atau PNG.', 'error'); return; }
    var targets = emptyIdx();
    if (!targets.length) { PB.toast('Semua slot sudah terisi. Klik foto untuk meninjau atau mengulang.', 'info'); return; }
    var chain = Promise.resolve();
    list.slice(0, targets.length).forEach(function (f, k) {
      chain = chain.then(function () {
        return createImageBitmap(f).then(function (bmp) {
          return cropToBlob(bmp, bmp.width, bmp.height, targets[k], false).then(function (blob) {
            if (bmp.close) bmp.close();
            putShot(targets[k], blob, null);
          });
        });
      });
    });
    chain.catch(function (e) { console.error(e); PB.toast('Gagal membaca gambar.', 'error'); }).then(function () {
      if (mode === 'error') { mode = 'ready'; hideMsg(); }
      render();
      if (allFilled() && (!reviewModal || !reviewModal.open)) {
        openReviewModal('grid');
      }
    });
  }

  /* ---------- Kirim ke server ---------- */
  function refreshToken() {
    return fetch(cfg.token_url, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.token) cfg.csrf = j.token; })
      .catch(function () {});
  }

  function post(retried) {
    var fd = new FormData();
    shots.forEach(function (s, i) {
      fd.append('photos[]', s.blob, 'foto-' + (i + 1) + '.jpg');
      if (s.videoBlob) {
        var ext = (s.videoMime && s.videoMime.indexOf('mp4') !== -1) ? 'mp4' : 'webm';
        fd.append('videos[' + i + ']', s.videoBlob, 'video-' + (i + 1) + '.' + ext);
      }
    });
    var abort = new AbortController();
    var to = setTimeout(function () { abort.abort(); }, 180000);
    return fetch(cfg.process_url, {
      method: 'POST', body: fd, credentials: 'same-origin', signal: abort.signal,
      headers: { 'X-CSRF-TOKEN': cfg.csrf, 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
    }).then(function (res) {
      clearTimeout(to);
      if (res.status === 419 && !retried) return refreshToken().then(function () { return post(true); });
      return res.json().catch(function () { return null; }).then(function (data) { return { res: res, data: data }; });
    });
  }

  function failMessage(r) {
    if (!r || !r.res) return 'Koneksi terputus. Periksa jaringan lalu coba lagi.';
    if (r.res.status === 419) return 'Sesi halaman kedaluwarsa. Coba simpan sekali lagi.';
    if (r.res.status === 422 && r.data) {
      var first = r.data.errors ? Object.keys(r.data.errors)[0] : null;
      return (first && r.data.errors[first][0]) || r.data.message || 'Data foto tidak valid.';
    }
    if (r.res.status === 429) return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.';
    return (r.data && r.data.message) || 'Server gagal memproses foto. Foto kamu masih aman di halaman ini, coba lagi.';
  }

  function upload() {
    if (!allFilled() || mode !== 'ready') return;
    closeReviewModal();
    mode = 'uploading';
    render();
    loader.hidden = false;
    loaderText.textContent = hasAnyVideo()
      ? 'Menyusun strip foto dan menyimpan klip video…'
      : 'Menyusun foto ke dalam template…';
    post(false).then(function (r) {
      if (r.res.ok && r.data && r.data.redirect) {
        loaderText.textContent = 'Selesai! Membuka hasil…';
        stopStream();
        PB.toast('Sesi tersimpan.', 'success', 2500);
        if (window.PB && PB.isFullscreen && PB.isFullscreen()) {
          try { sessionStorage.setItem('pb_fullscreen_wanted', '1'); } catch (_) {}
        }
        document.body.classList.add('is-leaving');
        setTimeout(function () { location.href = r.data.redirect; }, PB.reduceMotion() ? 0 : 500);
        return;
      }
      throw r;
    }).catch(function (r) {
      console.error('Upload gagal:', r);
      loader.hidden = true;
      mode = hasSource() ? 'ready' : 'error';
      render();
      PB.toast(failMessage(r && r.res ? r : null), 'error', 8000);
    });
  }

  /* ---------- Event ---------- */
  btnMain.addEventListener('click', onMain);
  if (btnVfNext) btnVfNext.addEventListener('click', onMain);
  if (btnVfFinish) btnVfFinish.addEventListener('click', onMain);
  if (btnPreviewAll) btnPreviewAll.addEventListener('click', function () { openReviewModal('grid'); });
  if (btnSidePreview) btnSidePreview.addEventListener('click', function () { openReviewModal('grid'); });
  if (btnVfPreviewAll) btnVfPreviewAll.addEventListener('click', function () { openReviewModal('grid'); });

  if (btnVfMediaToggle) {
    btnVfMediaToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      vfPromptPreferVideo = !vfPromptPreferVideo;
      var activeShot = (lastCapturedIdx !== null && shots[lastCapturedIdx]) ? shots[lastCapturedIdx] : null;
      syncVfPromptMedia(activeShot);
    });
  }
  if (vfPromptVideo) {
    vfPromptVideo.addEventListener('click', function () {
      if (lastCapturedIdx !== null && shots[lastCapturedIdx]) openReviewModal('focus', lastCapturedIdx);
    });
  }
  if (vfPromptThumb) {
    vfPromptThumb.addEventListener('click', function () {
      if (lastCapturedIdx !== null && shots[lastCapturedIdx]) openReviewModal('focus', lastCapturedIdx);
    });
  }

  function triggerRetakeLast() {
    if (mode !== 'ready' || lastCapturedIdx === null || !shots[lastCapturedIdx]) return;
    retake(lastCapturedIdx);
  }
  if (btnVfRetake) btnVfRetake.addEventListener('click', triggerRetakeLast);
  if (btnRetake) btnRetake.addEventListener('click', triggerRetakeLast);

  if (btnVfRetakeSession) {
    btnVfRetakeSession.addEventListener('click', function () {
      if (!armedVfReset) {
        armedVfReset = true;
        btnVfRetakeSession.textContent = 'Yakin? Klik lagi';
        clearTimeout(armVfTimer);
        armVfTimer = setTimeout(function () {
          armedVfReset = false;
          if (btnVfRetakeSession) btnVfRetakeSession.textContent = 'Ulangi Sesi';
        }, 3200);
        return;
      }
      armedVfReset = false;
      clearTimeout(armVfTimer);
      clearAllShots();
      setTarget(null);
      if (vfPrompt) vfPrompt.hidden = true;
      render();
      PB.toast('Sesi diulang dari awal. Silakan berpose kembali.', 'info');
    });
  }

  // Review Modal events
  if (reviewModal) {
    reviewModal.addEventListener('close', function () {
      pauseAllReviewVideos();
      disarmReviewReset();
    });
    reviewModal.addEventListener('click', function (e) {
      if (e.target === reviewModal) closeReviewModal();
    });
    if (reviewModalClose) reviewModalClose.addEventListener('click', closeReviewModal);
    if (reviewBtnClose) reviewBtnClose.addEventListener('click', closeReviewModal);
    if (reviewBtnContinue) {
      reviewBtnContinue.addEventListener('click', function () {
        closeReviewModal();
        onMain();
      });
    }
    if (reviewBtnSave) {
      reviewBtnSave.addEventListener('click', function () { upload(); });
    }
    if (reviewBtnResetAll) {
      reviewBtnResetAll.addEventListener('click', function () {
        if (!armedReviewReset) {
          armedReviewReset = true;
          reviewBtnResetAll.textContent = 'Yakin Ulangi Semua?';
          clearTimeout(armReviewTimer);
          armReviewTimer = setTimeout(disarmReviewReset, 3200);
          return;
        }
        disarmReviewReset();
        closeReviewModal();
        clearAllShots();
        setTarget(null);
        if (vfPrompt) vfPrompt.hidden = true;
        render();
        PB.toast('Semua foto & klip dihapus. Mulai lagi dari awal.', 'info');
      });
    }

    Array.prototype.forEach.call(reviewModal.querySelectorAll('[data-review-tab]'), function (btn) {
      btn.addEventListener('click', function () {
        reviewTab = btn.dataset.reviewTab;
        renderReviewModal();
      });
    });

    Array.prototype.forEach.call(reviewModal.querySelectorAll('[data-grid-media]'), function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        reviewGridMedia = btn.dataset.gridMedia;
        reviewGridPaused = false;
        renderReviewGrid(hasAnyVideo());
      });
    });

    if (btnGridPlayPause) {
      btnGridPlayPause.addEventListener('click', function () {
        reviewGridPaused = !reviewGridPaused;
        Array.prototype.forEach.call(reviewGridEl.querySelectorAll('video'), function (v) {
          if (v.hidden) return;
          if (reviewGridPaused) { try { v.pause(); } catch (_) {} }
          else v.play().catch(function () {});
        });
        btnGridPlayPause.setAttribute('aria-pressed', String(reviewGridPaused));
        btnGridPlayPause.textContent = reviewGridPaused ? 'Putar Video' : 'Jeda Video';
      });
    }

    if (btnFocusVideo) {
      btnFocusVideo.addEventListener('click', function () {
        if (btnFocusVideo.disabled) return;
        reviewFocusMedia = 'video';
        renderReviewFocus();
      });
    }
    if (btnFocusPhoto) {
      btnFocusPhoto.addEventListener('click', function () {
        reviewFocusMedia = 'photo';
        renderReviewFocus();
      });
    }
    if (btnFocusPrev) {
      btnFocusPrev.addEventListener('click', function () {
        var taken = takenIndices();
        var pos = taken.indexOf(reviewFocusIdx);
        if (pos > 0) {
          reviewFocusIdx = taken[pos - 1];
          reviewFocusMedia = (shots[reviewFocusIdx] && shots[reviewFocusIdx].videoUrl) ? 'video' : 'photo';
          renderReviewFocus();
        }
      });
    }
    if (btnFocusNext) {
      btnFocusNext.addEventListener('click', function () {
        var taken = takenIndices();
        var pos = taken.indexOf(reviewFocusIdx);
        if (pos >= 0 && pos < taken.length - 1) {
          reviewFocusIdx = taken[pos + 1];
          reviewFocusMedia = (shots[reviewFocusIdx] && shots[reviewFocusIdx].videoUrl) ? 'video' : 'photo';
          renderReviewFocus();
        }
      });
    }
    if (btnFocusRetake) {
      btnFocusRetake.addEventListener('click', function () {
        var idx = reviewFocusIdx;
        retake(idx, { returnToFocus: idx, reopenAfterRetake: !allFilled() });
      });
    }

    if (btnReelToggle) {
      btnReelToggle.addEventListener('click', function () {
        reviewReelPlaying = !reviewReelPlaying;
        renderReviewReel(false);
      });
    }
    if (btnReelRestart) {
      btnReelRestart.addEventListener('click', function () {
        reviewReelIdx = 0;
        renderReviewReel(true);
      });
    }

    Array.prototype.forEach.call(reviewModal.querySelectorAll('[data-strip-mode]'), function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        reviewStripMode = btn.dataset.stripMode;
        reviewStripPaused = false;
        renderReviewStrip(hasAnyVideo());
      });
    });
    if (btnStripPlayPause) {
      btnStripPlayPause.addEventListener('click', function () {
        reviewStripPaused = !reviewStripPaused;
        if (reviewStripInst) {
          if (reviewStripPaused) reviewStripInst.pauseVideos();
          else reviewStripInst.playVideos();
        }
        btnStripPlayPause.textContent = reviewStripPaused ? 'Putar Strip' : 'Jeda Strip';
      });
    }
  }

  btnReset.addEventListener('click', onReset);
  msgRetry.addEventListener('click', function () { startCamera(); });
  msgSwitch.addEventListener('click', function () {
    var altSrc = fallbackSource();
    if (altSrc) setSource(altSrc);
  });
  srcSelect.addEventListener('change', function () { setSource(srcSelect.value); });
  btnMirror.addEventListener('click', function () {
    mirrored = !mirrored;
    vf.classList.toggle('is-mirrored', mirrored);
    btnMirror.setAttribute('aria-pressed', String(mirrored));
  });
  btnGrid.addEventListener('click', function () {
    var on = !vf.classList.contains('show-grid');
    vf.classList.toggle('show-grid', on);
    btnGrid.setAttribute('aria-pressed', String(on));
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-secs]'), function (b) {
    b.addEventListener('click', function () { countdown = Number(b.dataset.secs); render(); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-advance]'), function (b) {
    b.addEventListener('click', function () {
      advanceMode = b.dataset.advance;
      try { localStorage.setItem('pb_advance_mode', advanceMode); } catch (e) {}
      render();
    });
  });
  selCam.addEventListener('change', function () { deviceId = selCam.value; startCamera(); });
  upIn.addEventListener('change', function () { onManualFiles(upIn.files); upIn.value = ''; });
  $('msg-upload').addEventListener('change', function (e) { onManualFiles(e.target.files); e.target.value = ''; });

  document.addEventListener('keydown', function (e) {
    if (reviewModal && reviewModal.open) {
      if (reviewTab === 'focus') {
        if (e.key === 'ArrowLeft' && btnFocusPrev && !btnFocusPrev.disabled) {
          e.preventDefault();
          btnFocusPrev.click();
        } else if (e.key === 'ArrowRight' && btnFocusNext && !btnFocusNext.disabled) {
          e.preventDefault();
          btnFocusNext.click();
        }
      }
      return;
    }

    if (e.key === 'Escape' && ctl) { ctl.abort(); return; }
    var tag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.repeat) return;

    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (mode === 'ready') onMain();
    } else if (e.key === 'r' || e.key === 'R') {
      if (mode === 'ready' && lastCapturedIdx !== null && shots[lastCapturedIdx]) {
        e.preventDefault();
        retake(lastCapturedIdx);
      }
    }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && ctl) ctl.abort(); });
  window.addEventListener('pagehide', function () {
    stopStream();
    closeReviewModal();
    shots.forEach(revokeShotMedia);
  });
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', function () { if (stream) refreshDevices(); });
  }
  setInterval(refreshToken, 10 * 60 * 1000);

  /* ---------- Mulai ---------- */
  applySourceUI();
  updateGuide(0);
  render();

  if (hub && !savedSrc) {
    fetch(hub.status_url, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.hub_active) {
          source = 'hub';
          applySourceUI();
        }
        startCamera();
      })
      .catch(function () {
        startCamera();
      });
  } else {
    startCamera();
  }
})();
