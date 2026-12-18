(function () {
  let activeVideo = null;
  let suppressUntil = 0;
  let lastEmitAt = 0;

  function getNetflixPlayer() {
    try {
      const api = window.netflix &&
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
    try {
      const titleEl = document.querySelector('[data-uia="video-title"]');
      if (titleEl && titleEl.textContent) {
        const clean = titleEl.textContent.replace(/\s+/g, ' ').trim();
        if (clean) return clean;
      }
      const docTitle = (document.title || '').replace(/\s*-\s*Netflix$/i, '').trim();
      return docTitle && docTitle !== 'Netflix' ? docTitle : '';
    } catch {
      return '';
    }
  }

  function emitEvent(action, overridePlaying) {
    const video = activeVideo || document.querySelector('video');
    if (!video) return;
    const player = getNetflixPlayer();
    const isPlaying = typeof overridePlaying === 'boolean'
      ? overridePlaying
      : player && typeof player.isPlaying === 'function'
        ? Boolean(player.isPlaying())
        : !video.paused;
    const currentTime = player && typeof player.getCurrentTime === 'function'
      ? Number(player.getCurrentTime()) / 1000
      : Number(video.currentTime || 0);
    const playbackRate = Number(video.playbackRate || 1);
    const duration = Number(video.duration || 0);

    window.postMessage(
      {
        channel: 'tp-netflix-main',
        dir: 'main-to-iso',
        event: {
          action,
          isPlaying,
          currentTime,
          duration,
          playbackRate,
          title: getTitle(),
          url: window.location.href,
        },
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
      if (now - lastEmitAt > 1000) {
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

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.channel !== 'tp-netflix-main') return;
    if (ev.data.dir !== 'iso-to-main') return;
    const cmd = ev.data.command;
    if (!cmd) return;

    const video = activeVideo || document.querySelector('video');
    const player = getNetflixPlayer();
    suppressUntil = performance.now() + 1400;

    if (typeof cmd.currentTime === 'number' && Number.isFinite(cmd.currentTime)) {
      const currentSec = player && typeof player.getCurrentTime === 'function'
        ? Number(player.getCurrentTime()) / 1000
        : Number(video ? video.currentTime : 0);

      if (cmd.action === 'seek' || Math.abs(currentSec - cmd.currentTime) > 0.75) {
        if (player && typeof player.seek === 'function') {
          player.seek(Math.max(0, Math.round(cmd.currentTime * 1000)));
        } else if (video) {
          video.currentTime = Math.max(0, cmd.currentTime);
        }
      }
    }

    if (typeof cmd.playbackRate === 'number' && video && Math.abs(video.playbackRate - cmd.playbackRate) > 0.01) {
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
  });

  setInterval(() => {
    const v = document.querySelector('video');
    if (v && v !== activeVideo) {
      bindVideo(v);
    }
  }, 900);
})();
