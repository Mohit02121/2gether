(function () {
  let activeVideo = null;
  let suppressUntil = 0;
  let lastEmitAt = 0;
  let lastUrl = window.location.href;

  function detectPlatform() {
    const h = window.location.hostname.toLowerCase();
    if (h.includes('primevideo.com') || (h.includes('amazon.') && window.location.pathname.includes('/gp/video'))) {
      return 'prime';
    }
    if (h.includes('hotstar.com') || h.includes('jiohotstar.com')) {
      return 'hotstar';
    }
    return 'netflix';
  }

  function isWatchPage() {
    const p = window.location.pathname.toLowerCase();
    const plat = detectPlatform();
    if (plat === 'netflix') return p.includes('/watch/');
    if (plat === 'prime') {
      return Boolean(findBestVideo()) || p.includes('/detail/') || p.includes('/gp/video/detail');
    }
    if (plat === 'hotstar') {
      return (
        Boolean(findBestVideo()) ||
        p.includes('/shows/') ||
        p.includes('/movies/') ||
        p.includes('/sports/') ||
        p.includes('/watch')
      );
    }
    return false;
  }

  function findBestVideo() {
    const list = Array.from(document.querySelectorAll('video'));
    if (list.length === 0) return null;
    let best = null;
    let bestArea = 0;
    for (const v of list) {
      const rect = v.getBoundingClientRect();
      const area = Math.max(0, rect.width) * Math.max(0, rect.height);
      const hasSrc = Boolean(v.currentSrc || v.src || v.readyState > 0);
      const score = area + (hasSrc ? 10000 : 0);
      if (score > bestArea) {
        bestArea = score;
        best = v;
      }
    }
    return best || list[0];
  }

  function getNetflixPlayer() {
    if (detectPlatform() !== 'netflix') return null;
    try {
      const api =
        window.netflix &&
        window.netflix.appContext &&
        window.netflix.appContext.state &&
        window.netflix.appContext.state.playerApp &&
        window.netflix.appContext.state.playerApp.getAPI &&
        window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      if (!api) return null;
      const ids = api.getAllPlayerSessionIds ? api.getAllPlayerSessionIds() : [];
      const watchId = ids.find((id) => String(id).startsWith('watch-')) || ids[0];
      return watchId ? api.getVideoPlayerBySessionId(watchId) : null;
    } catch {
      return null;
    }
  }

  function getTitle() {
    const plat = detectPlatform();
    try {
      if (plat === 'netflix') {
        const titleEl = document.querySelector('[data-uia="video-title"]');
        if (titleEl && titleEl.textContent) {
          const clean = titleEl.textContent.replace(/\s+/g, ' ').trim();
          if (clean) return clean;
        }
        const docTitle = (document.title || '').replace(/\s*-\s*Netflix$/i, '').trim();
        return docTitle && docTitle !== 'Netflix' ? docTitle : '';
      }

      if (plat === 'prime') {
        const selectors = [
          '.atvwebplayersdk-title-text',
          '[data-testid="title"]',
          'h1[data-automation-id="title"]',
        ];
        for (const sel of selectors) {
          const el = document.querySelector(sel);
          if (el && el.textContent) {
            const clean = el.textContent.replace(/\s+/g, ' ').trim();
            if (clean) return clean;
          }
        }
        const docTitle = (document.title || '')
          .replace(/\s*[-|]\s*(Prime Video|Amazon Prime Video|Amazon\.[a-z.]+).*$/i, '')
          .trim();
        return docTitle && !/prime video/i.test(docTitle) ? docTitle : '';
      }

      if (plat === 'hotstar') {
        const selectors = [
          'h1',
          '[data-testid="title"]',
          '[class*="title"]',
        ];
        for (const sel of selectors) {
          const el = document.querySelector(sel);
          if (el && el.textContent) {
            const clean = el.textContent.replace(/\s+/g, ' ').trim();
            if (clean && clean.length < 90 && !/^(jio)?hotstar$/i.test(clean)) return clean;
          }
        }
        const docTitle = (document.title || '')
          .replace(/\s*[-|]\s*(JioHotstar|Disney\+\s*Hotstar|Hotstar).*$/i, '')
          .trim();
        return docTitle && !/^(jio)?hotstar$/i.test(docTitle) ? docTitle : '';
      }
      return '';
    } catch {
      return '';
    }
  }

  function getSnapshot(overridePlaying) {
    const video = activeVideo && document.contains(activeVideo) ? activeVideo : findBestVideo();
    const player = getNetflixPlayer();
    const isPlaying =
      typeof overridePlaying === 'boolean'
        ? overridePlaying
        : player && typeof player.isPlaying === 'function'
          ? Boolean(player.isPlaying())
          : video
            ? !video.paused
            : false;
    const currentTime =
      player && typeof player.getCurrentTime === 'function'
        ? Number(player.getCurrentTime()) / 1000
        : Number(video ? video.currentTime || 0 : 0);
    const duration =
      player && typeof player.getDuration === 'function' && Number(player.getDuration()) > 0
        ? Number(player.getDuration()) / 1000
        : Number(video && Number.isFinite(video.duration) ? video.duration : 0);
    const playbackRate = Number(video ? video.playbackRate || 1 : 1);

    return {
      platform: detectPlatform(),
      isPlaying,
      currentTime: Number.isFinite(currentTime) ? currentTime : 0,
      duration: Number.isFinite(duration) ? duration : 0,
      playbackRate: Number.isFinite(playbackRate) ? playbackRate : 1,
      title: getTitle(),
      url: window.location.href,
      hasVideo: Boolean(video),
    };
  }

  function emitEvent(action, overridePlaying) {
    const snap = getSnapshot(overridePlaying);
    if (!snap.hasVideo && action !== 'tick') return;
    window.postMessage(
      {
        channel: 'cowatch-stream-main',
        dir: 'main-to-iso',
        event: Object.assign({ action }, snap),
      },
      '*'
    );
  }

  function bindVideo(video) {
    if (!video || video === activeVideo) return;
    activeVideo = video;

    const onPlay = () => {
      if (performance.now() < suppressUntil) return;
      emitEvent('play', true);
    };
    const onPause = () => {
      if (performance.now() < suppressUntil) return;
      emitEvent('pause', false);
    };
    const onSeeked = () => {
      if (performance.now() < suppressUntil) return;
      emitEvent('seek');
    };
    const onRateChange = () => {
      if (performance.now() < suppressUntil) return;
      emitEvent('rate');
    };
    const onTimeUpdate = () => {
      const now = performance.now();
      if (now - lastEmitAt > 800) {
        lastEmitAt = now;
        emitEvent('tick');
      }
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('ratechange', onRateChange);
    video.addEventListener('timeupdate', onTimeUpdate);
    emitEvent('tick');
  }

  function applyCommand(cmd, allowEmit) {
    const video = activeVideo && document.contains(activeVideo) ? activeVideo : findBestVideo();
    const player = getNetflixPlayer();
    if (!allowEmit) {
      suppressUntil = performance.now() + 1400;
    }

    if (typeof cmd.currentTime === 'number' && Number.isFinite(cmd.currentTime)) {
      const currentSec =
        player && typeof player.getCurrentTime === 'function'
          ? Number(player.getCurrentTime()) / 1000
          : Number(video ? video.currentTime : 0);

      const driftLimit = cmd.action === 'heartbeat' ? 1.25 : 0.65;
      if (cmd.action === 'seek' || Math.abs(currentSec - cmd.currentTime) > driftLimit) {
        if (player && typeof player.seek === 'function') {
          player.seek(Math.max(0, Math.round(cmd.currentTime * 1000)));
        } else if (video) {
          video.currentTime = Math.max(0, cmd.currentTime);
        }
      }
    }

    if (
      typeof cmd.playbackRate === 'number' &&
      video &&
      Math.abs(video.playbackRate - cmd.playbackRate) > 0.01
    ) {
      video.playbackRate = cmd.playbackRate;
    }

    if (cmd.isPlaying === true) {
      if (player && typeof player.play === 'function') {
        if (typeof player.isPlaying !== 'function' || !player.isPlaying()) {
          player.play();
        }
      } else if (video && video.paused) {
        video.play().catch(() => {});
      }
    } else if (cmd.isPlaying === false) {
      if (player && typeof player.pause === 'function') {
        if (typeof player.isPlaying !== 'function' || player.isPlaying()) {
          player.pause();
        }
      } else if (video && !video.paused) {
        video.pause();
      }
    }
  }

  let ducked = false;
  let savedVolume = null;
  let savedPlayerVolume = null;
  let duckRestoreTimer = null;

  function applyAudioDuck(factor, durationMs) {
    const video = activeVideo && document.contains(activeVideo) ? activeVideo : findBestVideo();
    const player = getNetflixPlayer();
    try {
      if (!ducked) {
        ducked = true;
        if (video) {
          savedVolume = video.volume;
          video.volume = Math.max(0, Math.min(1, savedVolume * factor));
        }
        if (player && typeof player.getVolume === 'function' && typeof player.setVolume === 'function') {
          savedPlayerVolume = Number(player.getVolume());
          if (Number.isFinite(savedPlayerVolume)) {
            player.setVolume(Math.max(0, Math.min(1, savedPlayerVolume * factor)));
          }
        }
      }
    } catch {
      // ignore volume control restriction
    }

    if (duckRestoreTimer) clearTimeout(duckRestoreTimer);
    duckRestoreTimer = setTimeout(() => {
      try {
        const v = activeVideo && document.contains(activeVideo) ? activeVideo : findBestVideo();
        const p = getNetflixPlayer();
        if (v && typeof savedVolume === 'number' && Number.isFinite(savedVolume)) {
          v.volume = savedVolume;
        }
        if (
          p &&
          typeof p.setVolume === 'function' &&
          typeof savedPlayerVolume === 'number' &&
          Number.isFinite(savedPlayerVolume)
        ) {
          p.setVolume(savedPlayerVolume);
        }
      } catch {
        // ignore
      }
      ducked = false;
      savedVolume = null;
      savedPlayerVolume = null;
      duckRestoreTimer = null;
    }, Math.max(300, Number(durationMs) || 1050));
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.channel !== 'cowatch-stream-main') return;
    if (ev.data.dir !== 'iso-to-main') return;

    if (ev.data.type === 'REQUEST_SNAPSHOT') {
      emitEvent('tick');
      return;
    }

    if (ev.data.type === 'DUCK_AUDIO') {
      const factor = typeof ev.data.factor === 'number' ? ev.data.factor : 0.5;
      const durationMs = typeof ev.data.durationMs === 'number' ? ev.data.durationMs : 1050;
      applyAudioDuck(factor, durationMs);
      return;
    }

    if (ev.data.type === 'LOCAL_CMD' && ev.data.command) {
      applyCommand(ev.data.command, true);
      window.setTimeout(() => {
        emitEvent(ev.data.command.action || 'tick', ev.data.command.isPlaying);
      }, 120);
      return;
    }

    if (ev.data.command) {
      applyCommand(ev.data.command, false);
    }
  });

  setInterval(() => {
    const v = findBestVideo();
    if (v && v !== activeVideo) {
      bindVideo(v);
    }
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      if (isWatchPage()) {
        emitEvent('tick');
      }
    }
  }, 800);
})();
