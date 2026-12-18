// Client-side ZIP builder (PKZIP Store method 0 + CRC32) for the Netflix Sync Bridge browser extension.
// Zero external dependencies required.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(files: Array<{ name: string; content: string }>): Blob {
  const enc = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const dataBytes = enc.encode(file.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // method: store (0)
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra len
    lh.set(nameBytes, 30);

    localChunks.push(lh, dataBytes);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralChunks.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localChunks, ...centralChunks, eocd] as BlobPart[], {
    type: 'application/zip',
  });
}

const MANIFEST_JSON = JSON.stringify(
  {
    manifest_version: 3,
    name: 'Teleparty Plus - Netflix Sync Bridge',
    version: '1.0.0',
    description:
      'Synchronizes Play, Pause, Seek, and Speed between your Netflix tab and Teleparty Plus P2P rooms without any central server.',
    background: {
      service_worker: 'background.js',
    },
    content_scripts: [
      {
        matches: ['https://www.netflix.com/*'],
        js: ['content-netflix-isolated.js'],
        run_at: 'document_idle',
      },
      {
        matches: ['https://www.netflix.com/*'],
        js: ['content-netflix-main.js'],
        world: 'MAIN',
        run_at: 'document_idle',
      },
      {
        matches: ['<all_urls>'],
        exclude_matches: ['https://www.netflix.com/*'],
        js: ['content-teleparty.js'],
        run_at: 'document_idle',
      },
    ],
  },
  null,
  2
);

const BACKGROUND_JS = `
const appTabIds = new Set();

function broadcastToApps(payload) {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (!tab.id) continue;
      if (appTabIds.size > 0 && !appTabIds.has(tab.id)) continue;
      chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
    }
  });
}

function sendToNetflixTabs(payload) {
  chrome.tabs.query({ url: 'https://www.netflix.com/*' }, (tabs) => {
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
      }
    }
  });
}

chrome.tabs.onRemoved.addListener((tabId) => {
  appTabIds.delete(tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'APP_PING') {
    if (sender.tab && sender.tab.id) {
      appTabIds.add(sender.tab.id);
    }
    chrome.tabs.query({ url: 'https://www.netflix.com/*' }, (tabs) => {
      const watchTab = tabs.find((t) => (t.url || '').includes('/watch/')) || tabs[0];
      sendResponse({
        ok: true,
        version: '1.0.0',
        netflixOpen: tabs.length > 0,
        netflixUrl: watchTab ? watchTab.url : null,
      });
    });
    return true;
  }

  if (msg.type === 'APP_SYNC_CMD') {
    if (sender.tab && sender.tab.id) {
      appTabIds.add(sender.tab.id);
    }
    sendToNetflixTabs({ type: 'EXT_SYNC_CMD', command: msg.command });
    return false;
  }

  if (msg.type === 'NETFLIX_EVENT') {
    broadcastToApps({ type: 'EXT_NETFLIX_EVENT', event: msg.event });
    return false;
  }

  return false;
});
`;

const CONTENT_TELEPARTY_JS = `
(function () {
  const isTelepartyApp = () =>
    document.documentElement.dataset.telepartyPlus === '1' ||
    document.title.includes('Teleparty Plus');

  function postToApp(payload) {
    window.postMessage(
      Object.assign({ channel: 'tp-plus-bridge', dir: 'ext-to-app' }, payload),
      '*'
    );
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.channel !== 'tp-plus-bridge') return;
    if (ev.data.dir !== 'app-to-ext') return;
    if (!isTelepartyApp()) return;

    if (ev.data.type === 'PING') {
      chrome.runtime.sendMessage({ type: 'APP_PING' }, (resp) => {
        if (chrome.runtime.lastError || !resp) return;
        postToApp({ type: 'BRIDGE_STATUS', status: resp });
      });
    } else if (ev.data.type === 'SYNC_CMD') {
      chrome.runtime.sendMessage({ type: 'APP_SYNC_CMD', command: ev.data.command });
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !isTelepartyApp()) return;
    if (msg.type === 'EXT_NETFLIX_EVENT') {
      postToApp({ type: 'NETFLIX_EVENT', event: msg.event });
    }
  });
})();
`;

const CONTENT_NETFLIX_ISOLATED_JS = `
(function () {
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.channel !== 'tp-netflix-main') return;
    if (ev.data.dir !== 'main-to-iso') return;
    chrome.runtime.sendMessage({ type: 'NETFLIX_EVENT', event: ev.data.event });
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'EXT_SYNC_CMD') return;
    window.postMessage(
      { channel: 'tp-netflix-main', dir: 'iso-to-main', command: msg.command },
      '*'
    );
  });
})();
`;

const CONTENT_NETFLIX_MAIN_JS = `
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
`;

const README_TXT = `Teleparty Plus - Netflix Sync Bridge Extension
==============================================

1. Unzip this folder to any location on your computer.
2. Open Chrome, Edge, or Brave and go to: chrome://extensions
3. Turn ON "Developer mode" (top-right toggle).
4. Click "Load unpacked" and select this unzipped folder.
5. Open Netflix in one tab and Teleparty Plus in another tab.
   Play/Pause/Seek in either tab will now sync over P2P WebRTC!
`;

export function downloadNetflixExtensionZip(): void {
  const blob = buildZipBlob([
    { name: 'teleparty-netflix-bridge/manifest.json', content: MANIFEST_JSON },
    { name: 'teleparty-netflix-bridge/background.js', content: BACKGROUND_JS },
    { name: 'teleparty-netflix-bridge/content-teleparty.js', content: CONTENT_TELEPARTY_JS },
    { name: 'teleparty-netflix-bridge/content-netflix-isolated.js', content: CONTENT_NETFLIX_ISOLATED_JS },
    { name: 'teleparty-netflix-bridge/content-netflix-main.js', content: CONTENT_NETFLIX_MAIN_JS },
    { name: 'teleparty-netflix-bridge/README.txt', content: README_TXT },
  ]);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'teleparty-plus-netflix-bridge.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
