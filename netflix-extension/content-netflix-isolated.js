(function () {
  const SIDEBAR_WIDTH = 340;
  const STORAGE_SIDEBAR_PREF = 'tp_plus_netflix_sidebar_open';
  const STORAGE_SOUND_PREF = 'tp_plus_ext_chat_sound';

  function detectPlatform() {
    const h = window.location.hostname.toLowerCase();
    if (h.includes('primevideo.com') || (h.includes('amazon.') && window.location.pathname.includes('/gp/video'))) {
      return { id: 'prime', label: 'Prime Video', color: '#00A8E1' };
    }
    if (h.includes('hotstar.com') || h.includes('jiohotstar.com')) {
      return { id: 'hotstar', label: 'Hotstar', color: '#1F80E0' };
    }
    return { id: 'netflix', label: 'Netflix', color: '#E50914' };
  }

  function isWatchPage() {
    const p = window.location.pathname.toLowerCase();
    const plat = detectPlatform().id;
    if (plat === 'netflix') return p.includes('/watch/');
    if (plat === 'prime') {
      return Boolean(document.querySelector('video')) || p.includes('/detail/') || p.includes('/gp/video/detail');
    }
    if (plat === 'hotstar') {
      return (
        Boolean(document.querySelector('video')) ||
        p.includes('/shows/') ||
        p.includes('/movies/') ||
        p.includes('/sports/') ||
        p.includes('/watch')
      );
    }
    return false;
  }

  let chatAudioCtx = null;
  function playChatChime() {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!chatAudioCtx || chatAudioCtx.state === 'closed') {
        chatAudioCtx = new AudioCtx();
      }
      if (chatAudioCtx.state === 'suspended') {
        chatAudioCtx.resume().catch(() => {});
      }
      const now = chatAudioCtx.currentTime;
      [
        { freq: 587.33, start: 0, dur: 0.14 },
        { freq: 880, start: 0.1, dur: 0.22 },
      ].forEach((note) => {
        const osc = chatAudioCtx.createOscillator();
        const gain = chatAudioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.freq, now + note.start);
        gain.gain.setValueAtTime(0.001, now + note.start);
        gain.gain.exponentialRampToValueAtTime(0.09, now + note.start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);
        osc.connect(gain);
        gain.connect(chatAudioCtx.destination);
        osc.start(now + note.start);
        osc.stop(now + note.start + note.dur + 0.02);
      });
    } catch {
      // ignore audio restriction
    }
  }

  function isContextValid() {
    try {
      return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function safeSendMessage(payload, cb) {
    if (!isContextValid()) return;
    try {
      const maybePromise = chrome.runtime.sendMessage(payload, (resp) => {
        try {
          if (!isContextValid() || chrome.runtime.lastError) return;
          if (typeof cb === 'function') cb(resp);
        } catch {
          // ignore
        }
      });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // ignore invalidated context
    }
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatMsgTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  let overlayHost = null;
  let shadow = null;
  let layoutStyleEl = null;
  let sidebarOpen = true;
  let soundEnabled = true;
  let unreadCount = 0;
  let lastSeenMsgKey = null;
  let initializedMsgTracker = false;
  let activeTab = 'chat'; // 'chat' | 'people'
  let appLinked = false;
  let lastLocalState = {
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    playbackRate: 1,
    title: '',
    url: window.location.href,
  };
  let latestState = {
    roomName: 'Teleparty Plus',
    roomActive: false,
    roomCode: '',
    role: 'host',
    selfId: '',
    controlPolicy: 'everyone',
    peerCount: 1,
    peers: [],
    inviteUrl: '',
    messages: [],
  };

  try {
    const saved = localStorage.getItem(STORAGE_SIDEBAR_PREF);
    if (saved === '0') sidebarOpen = false;
    const savedSound = localStorage.getItem(STORAGE_SOUND_PREF);
    if (savedSound === '0') soundEnabled = false;
  } catch {
    // ignore
  }

  function persistSidebarPref(open) {
    try {
      localStorage.setItem(STORAGE_SIDEBAR_PREF, open ? '1' : '0');
    } catch {
      // ignore
    }
  }

  function persistSoundPref(enabled) {
    try {
      localStorage.setItem(STORAGE_SOUND_PREF, enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }

  function ensureLayoutStyle() {
    if (layoutStyleEl && document.head.contains(layoutStyleEl)) return;
    layoutStyleEl = document.createElement('style');
    layoutStyleEl.id = 'tp-plus-netflix-layout-css';
    layoutStyleEl.textContent = `
      html.tp-plus-docked,
      html.tp-plus-docked body {
        overflow-x: hidden !important;
      }
      html.tp-plus-docked body {
        width: calc(100vw - ${SIDEBAR_WIDTH}px) !important;
        max-width: calc(100vw - ${SIDEBAR_WIDTH}px) !important;
      }
      html.tp-plus-docked .watch-video,
      html.tp-plus-docked [data-uia="watch-video"],
      html.tp-plus-docked .sizing-wrapper,
      html.tp-plus-docked .nf-player-container,
      html.tp-plus-docked .VideoContainer,
      html.tp-plus-docked [data-uia="player"],
      html.tp-plus-docked #dv-web-player,
      html.tp-plus-docked .atvwebplayersdk-overlays-container,
      html.tp-plus-docked [data-testid="player-container"],
      html.tp-plus-docked [class*="shaka-video-container"] {
        width: calc(100vw - ${SIDEBAR_WIDTH}px) !important;
        max-width: calc(100vw - ${SIDEBAR_WIDTH}px) !important;
        right: ${SIDEBAR_WIDTH}px !important;
        box-sizing: border-box !important;
      }
      html.tp-plus-docked.tp-plus-fullscreen .watch-video,
      html.tp-plus-docked.tp-plus-fullscreen [data-uia="watch-video"],
      html.tp-plus-docked.tp-plus-fullscreen #dv-web-player,
      html.tp-plus-docked.tp-plus-fullscreen [data-testid="player-container"] {
        width: 100vw !important;
        max-width: 100vw !important;
        right: 0 !important;
        padding-right: ${SIDEBAR_WIDTH}px !important;
        box-sizing: border-box !important;
      }
    `;
    (document.head || document.documentElement).appendChild(layoutStyleEl);
  }

  function updateLayoutDocking() {
    const onWatch = isWatchPage();
    const shouldDock = onWatch && sidebarOpen;
    document.documentElement.classList.toggle('tp-plus-docked', shouldDock);
    document.documentElement.classList.toggle(
      'tp-plus-fullscreen',
      Boolean(document.fullscreenElement)
    );
    window.dispatchEvent(new Event('resize'));
  }

  function getMountContainer() {
    return document.fullscreenElement || document.body || document.documentElement;
  }

  function ensureOverlay() {
    ensureLayoutStyle();
    const mountParent = getMountContainer();
    if (!mountParent) return;

    if (overlayHost && shadow) {
      if (overlayHost.parentElement !== mountParent) {
        mountParent.appendChild(overlayHost);
      }
      return;
    }

    overlayHost = document.createElement('div');
    overlayHost.id = 'tp-plus-netflix-root';
    overlayHost.style.position = 'fixed';
    overlayHost.style.inset = '0';
    overlayHost.style.pointerEvents = 'none';
    overlayHost.style.zIndex = '2147483647';

    shadow = overlayHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }

        /* Collapsed right-edge toggle tab (never blocks player center or Skip Intro) */
        .edge-tab {
          pointer-events: auto;
          position: fixed;
          top: 50%;
          right: 0;
          transform: translateY(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          padding: 12px 9px;
          background: rgba(11, 12, 14, 0.92);
          color: #F4F4F5;
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-right: none;
          border-radius: 12px 0 0 12px;
          cursor: pointer;
          box-shadow: -6px 0 24px rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(10px);
          transition: background 0.15s, border-color 0.15s;
        }
        .edge-tab:hover { background: #131519; border-color: #E5A93B; }
        .edge-tab.hidden { display: none; }
        .edge-logo {
          width: 26px; height: 26px; border-radius: 7px;
          background: #E5A93B; color: #0B0C0E;
          display: flex; align-items: center; justify-content: center;
          font-size: 11px; font-weight: 900; letter-spacing: -0.04em;
        }
        .edge-dot {
          width: 7px; height: 7px; border-radius: 50%;
          background: #6B7280;
        }
        .edge-dot.live { background: #34D399; box-shadow: 0 0 8px rgba(52,211,153,0.7); }
        .edge-badge {
          min-width: 18px;
          height: 18px;
          border-radius: 999px;
          background: #E5A93B;
          color: #0B0C0E;
          font-size: 10px;
          font-weight: 800;
          display: none;
          align-items: center;
          justify-content: center;
          padding: 0 5px;
        }
        .edge-badge.show { display: flex; }
        .edge-label {
          writing-mode: vertical-rl;
          text-orientation: mixed;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #D1D5DB;
        }

        /* Docked Full-Height Right Sidebar (Teleparty Original style) */
        .sidebar {
          pointer-events: auto;
          position: fixed;
          top: 0;
          right: 0;
          bottom: 0;
          width: ${SIDEBAR_WIDTH}px;
          background: #0B0C0E;
          border-left: 1px solid rgba(255, 255, 255, 0.12);
          color: #F4F4F5;
          display: flex;
          flex-direction: column;
          box-shadow: -8px 0 32px rgba(0, 0, 0, 0.65);
          transform: translateX(0);
          transition: transform 0.18s ease;
        }
        .sidebar.closed { transform: translateX(100%); pointer-events: none; }

        .sb-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 12px 14px;
          background: #131519;
          border-bottom: 1px solid rgba(255, 255, 255, 0.09);
        }
        .sb-brand {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }
        .sb-mark {
          width: 28px; height: 28px; border-radius: 7px; flex-shrink: 0;
          background: #E5A93B; color: #0B0C0E;
          display: flex; align-items: center; justify-content: center;
          font-size: 12px; font-weight: 900; letter-spacing: -0.04em;
        }
        .sb-titles { min-width: 0; }
        .sb-room {
          font-size: 13px; font-weight: 700; color: #F4F4F5;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          max-width: 195px;
        }
        .sb-sub {
          display: flex; align-items: center; gap: 5px;
          font-size: 11px; color: #9CA3AF; margin-top: 1px;
        }
        .dot {
          width: 6px; height: 6px; border-radius: 50%; background: #6B7280; flex-shrink: 0;
        }
        .dot.live { background: #34D399; }
        .dot.warn { background: #E5A93B; }
        .sb-head-btns { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
        .icon-btn {
          background: transparent;
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #D1D5DB;
          border-radius: 6px;
          width: 28px; height: 28px;
          display: flex; align-items: center; justify-content: center;
          cursor: pointer;
          font-size: 13px;
          font-weight: 700;
        }
        .icon-btn:hover { background: rgba(255, 255, 255, 0.08); color: #F4F4F5; }

        /* Action / Sync Strip */
        .sb-controls {
          padding: 10px 12px;
          background: #101216;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .connect-banner {
          background: rgba(229, 169, 59, 0.11);
          border: 1px solid rgba(229, 169, 59, 0.35);
          border-radius: 8px;
          padding: 9px 10px;
          font-size: 11px;
          line-height: 1.4;
          color: #F4F4F5;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .connect-banner.hidden { display: none; }
        .btn-row { display: flex; gap: 6px; }
        .btn-amber {
          flex: 1;
          background: #E5A93B; color: #0B0C0E; border: none;
          border-radius: 7px; padding: 7px 10px;
          font-size: 12px; font-weight: 700; cursor: pointer;
        }
        .btn-amber:hover { background: #ebb754; }
        .btn-ghost {
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #F4F4F5;
          border-radius: 7px; padding: 6px 9px;
          font-size: 11px; font-weight: 600; cursor: pointer;
          white-space: nowrap;
        }
        .btn-ghost:hover { background: rgba(255, 255, 255, 0.12); }

        .sync-row {
          display: flex; align-items: center; justify-content: space-between; gap: 6px;
        }
        .sync-left { display: flex; align-items: center; gap: 6px; }
        .time-pill {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 11px; color: #D1D5DB;
          background: #0B0C0E;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 6px; padding: 4px 7px;
        }

        /* Sidebar Tabs */
        .sb-tabs {
          display: grid;
          grid-template-columns: 1fr 1fr;
          background: #0B0C0E;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }
        .sb-tab {
          background: transparent; border: none; border-bottom: 2px solid transparent;
          color: #9CA3AF; font-size: 12px; font-weight: 600;
          padding: 9px 10px; cursor: pointer;
        }
        .sb-tab:hover { color: #F4F4F5; }
        .sb-tab.active { color: #E5A93B; border-bottom-color: #E5A93B; }

        /* Panels */
        .panel { flex: 1; display: none; flex-direction: column; min-height: 0; }
        .panel.active { display: flex; }

        /* Chat Panel */
        .msgs {
          flex: 1; overflow-y: auto; padding: 12px;
          display: flex; flex-direction: column; gap: 9px;
          font-size: 13px; line-height: 1.42;
        }
        .msgs::-webkit-scrollbar { width: 5px; }
        .msgs::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.16); border-radius: 4px; }
        .msg-empty {
          margin: auto 0; text-align: center; color: #6B7280;
          font-size: 12px; padding: 16px 10px; line-height: 1.5;
        }
        .msg-sys {
          font-size: 11px; color: #9CA3AF;
          text-align: center; padding: 3px 8px;
          background: rgba(255,255,255,0.04); border-radius: 6px;
        }
        .msg-item {
          display: flex; flex-direction: column; gap: 2px;
          background: #131519; border: 1px solid rgba(255,255,255,0.06);
          border-radius: 9px; padding: 7px 10px;
        }
        .msg-meta {
          display: flex; align-items: center; justify-content: space-between; gap: 6px;
        }
        .msg-sender { font-size: 11px; font-weight: 700; }
        .msg-time { font-size: 10px; color: #6B7280; }
        .msg-text { font-size: 13px; color: #F4F4F5; word-break: break-word; }

        /* People Panel */
        .people-wrap {
          flex: 1; overflow-y: auto; padding: 12px;
          display: flex; flex-direction: column; gap: 12px;
        }
        .section-title {
          font-size: 10px; font-weight: 700; letter-spacing: 0.08em;
          text-transform: uppercase; color: #9CA3AF; margin-bottom: 6px;
        }
        .peer-list { display: flex; flex-direction: column; gap: 6px; }
        .peer-row {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          background: #131519; border: 1px solid rgba(255,255,255,0.07);
          border-radius: 8px; padding: 8px 10px;
        }
        .peer-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .avatar {
          width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          font-size: 11px; font-weight: 800; color: #0B0C0E;
        }
        .peer-name {
          font-size: 12px; font-weight: 600; color: #F4F4F5;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .peer-meta { font-size: 10px; color: #9CA3AF; }
        .role-tag {
          font-size: 10px; font-weight: 700; text-transform: uppercase;
          padding: 2px 6px; border-radius: 5px;
          background: rgba(255,255,255,0.08); color: #D1D5DB;
        }
        .role-tag.host { background: rgba(229,169,59,0.2); color: #E5A93B; }
        .invite-box {
          background: #131519; border: 1px solid rgba(255,255,255,0.09);
          border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 8px;
        }
        .invite-url {
          width: 100%; background: #0B0C0E; border: 1px solid rgba(255,255,255,0.12);
          color: #9CA3AF; border-radius: 6px; padding: 6px 8px;
          font-family: ui-monospace, monospace; font-size: 10px; outline: none;
        }
        .policy-toggle {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          background: #131519; border: 1px solid rgba(255,255,255,0.08);
          border-radius: 8px; padding: 9px 10px; font-size: 12px;
        }

        /* Reactions & Input Footer */
        .reacts {
          display: flex; justify-content: space-around; padding: 6px 8px;
          background: #101216; border-top: 1px solid rgba(255, 255, 255, 0.08);
        }
        .react-btn {
          background: transparent; border: none; font-size: 18px;
          cursor: pointer; padding: 3px 8px; border-radius: 7px;
          transition: transform 0.1s, background 0.1s;
        }
        .react-btn:hover { background: rgba(255, 255, 255, 0.1); transform: scale(1.12); }
        .chat-form {
          display: flex; gap: 7px; padding: 10px;
          background: #131519; border-top: 1px solid rgba(255, 255, 255, 0.08);
        }
        .chat-input {
          flex: 1; background: #0B0C0E; border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 8px; color: #F4F4F5; padding: 9px 11px;
          font-size: 12px; outline: none;
        }
        .chat-input:focus { border-color: #E5A93B; }
        .send-btn {
          background: #E5A93B; color: #0B0C0E; border: none;
          border-radius: 8px; padding: 0 14px;
          font-size: 12px; font-weight: 700; cursor: pointer;
        }
        .send-btn:hover { background: #ebb754; }

        /* Floating Toast & Emoji Bursts centered over video area */
        .video-overlay-zone {
          pointer-events: none;
          position: fixed;
          top: 0; left: 0; bottom: 0; right: 0;
          overflow: hidden;
        }
        .video-overlay-zone.docked { right: ${SIDEBAR_WIDTH}px; }
        .toast {
          position: absolute; top: 20px; left: 50%; transform: translateX(-50%);
          background: rgba(11,12,14,0.92); color: #F4F4F5;
          border: 1px solid rgba(229,169,59,0.55); border-radius: 9px;
          padding: 7px 14px; font-size: 12px; font-weight: 600;
          opacity: 0; transition: opacity 0.2s; pointer-events: none;
          box-shadow: 0 8px 24px rgba(0,0,0,0.45);
        }
        .toast.show { opacity: 1; }
        @keyframes tpFloat {
          0% { transform: translateY(0) scale(0.8); opacity: 0; }
          18% { opacity: 1; transform: translateY(-20px) scale(1.1); }
          100% { transform: translateY(-240px) scale(1); opacity: 0; }
        }
        .burst {
          position: absolute; bottom: 90px;
          display: flex; flex-direction: column; align-items: center;
          animation: tpFloat 2.3s ease-out forwards;
        }
        .burst-emoji { font-size: 34px; filter: drop-shadow(0 2px 6px rgba(0,0,0,0.7)); }
        .burst-name {
          font-size: 11px; color: #FFFFFF; font-weight: 600;
          text-shadow: 0 1px 4px rgba(0,0,0,0.9);
        }
      </style>

      <div class="video-overlay-zone" id="video-zone">
        <div class="toast" id="toast"></div>
      </div>

      <button class="edge-tab hidden" id="edge-tab" type="button" title="Open Teleparty Plus Sidebar">
        <span class="edge-logo">TP</span>
        <span class="edge-badge" id="edge-badge">0</span>
        <span class="edge-dot" id="edge-dot"></span>
        <span class="edge-label">Party</span>
      </button>

      <aside class="sidebar" id="sidebar" aria-label="Teleparty Plus Sidebar">
        <div class="sb-header">
          <div class="sb-brand">
            <div class="sb-mark" id="sb-mark">TP</div>
            <div class="sb-titles">
              <div class="sb-room" id="room-title">Teleparty Plus</div>
              <div class="sb-sub">
                <span class="dot" id="status-dot"></span>
                <span id="status-text">Waiting for party tab</span>
              </div>
            </div>
          </div>
          <div class="sb-head-btns">
            <button class="icon-btn" id="sound-toggle-btn" type="button" title="Mute/Unmute Chat Sound Alerts">🔔</button>
            <button class="icon-btn" id="focus-app-btn" type="button" title="Open Party / Video Call Tab">↗</button>
            <button class="icon-btn" id="collapse-btn" type="button" title="Hide Sidebar">»</button>
          </div>
        </div>

        <div class="sb-controls">
          <div class="connect-banner" id="connect-banner">
            <span id="connect-banner-text">
              Start a room or link your Teleparty Plus tab so Play, Pause, Seek, and Chat sync live inside ${detectPlatform().label}.
            </span>
            <div class="btn-row">
              <button class="btn-amber" id="start-party-btn" type="button">Start Party</button>
              <button class="btn-ghost" id="open-app-btn" type="button">Party Tab</button>
            </div>
          </div>

          <div class="sync-row">
            <div class="sync-left">
              <button class="btn-ghost" id="play-toggle-btn" type="button">▶ Play</button>
              <span class="time-pill" id="time-pill">00:00</span>
            </div>
            <div class="sync-left">
              <button class="btn-ghost" id="resync-btn" type="button" title="Push your timestamp to everyone">Sync</button>
              <button class="btn-ghost" id="copy-invite-top-btn" type="button" style="display:none;">Copy Link</button>
            </div>
          </div>
        </div>

        <div class="sb-tabs">
          <button class="sb-tab active" id="tab-chat" type="button">Chat</button>
          <button class="sb-tab" id="tab-people" type="button">People (1)</button>
        </div>

        <div class="panel active" id="panel-chat">
          <div class="msgs" id="msgs"></div>
          <div class="reacts">
            ${['👏', '😂', '😮', '🔥', '❤️'].map((e) => `<button type="button" class="react-btn" data-emoji="${e}" title="React ${e}">${e}</button>`).join('')}
          </div>
          <form class="chat-form" id="chat-form">
            <input class="chat-input" id="chat-input" type="text" placeholder="Type a message..." autocomplete="off" />
            <button class="send-btn" type="submit">Send</button>
          </form>
        </div>

        <div class="panel" id="panel-people">
          <div class="people-wrap">
            <div>
              <div class="section-title">Watching Now</div>
              <div class="peer-list" id="peer-list"></div>
            </div>

            <div class="invite-box" id="invite-box" style="display:none;">
              <div class="section-title" style="margin-bottom:0;">Invite Link</div>
              <input class="invite-url" id="invite-url-input" type="text" readonly />
              <button class="btn-amber" id="copy-invite-btn" type="button">Copy Invite Link</button>
            </div>

            <div class="policy-toggle" id="policy-row" style="display:none;">
              <span>Only host controls playback</span>
              <input type="checkbox" id="policy-checkbox" />
            </div>

            <button class="btn-ghost" id="open-call-btn" type="button" style="width:100%;padding:9px;">
              Open Camera / Voice Call Tab ↗
            </button>
          </div>
        </div>
      </aside>
    `;

    mountParent.appendChild(overlayHost);

    // Block Netflix hotkeys inside any input in the sidebar
    const stopKeys = (e) => e.stopPropagation();
    const chatInput = shadow.getElementById('chat-input');
    const inviteInput = shadow.getElementById('invite-url-input');
    ['keydown', 'keyup', 'keypress'].forEach((evtName) => {
      chatInput.addEventListener(evtName, stopKeys);
      inviteInput.addEventListener(evtName, stopKeys);
    });

    const soundToggleBtn = shadow.getElementById('sound-toggle-btn');
    const sbMark = shadow.getElementById('sb-mark');
    const platInfo = detectPlatform();
    if (sbMark) {
      sbMark.style.boxShadow = `inset 0 -3px 0 ${platInfo.color}`;
    }
    if (soundToggleBtn) {
      soundToggleBtn.textContent = soundEnabled ? '🔔' : '🔕';
      soundToggleBtn.addEventListener('click', () => {
        soundEnabled = !soundEnabled;
        persistSoundPref(soundEnabled);
        soundToggleBtn.textContent = soundEnabled ? '🔔' : '🔕';
        showToast(soundEnabled ? 'Chat notification sound ON' : 'Chat notification sound OFF');
        if (soundEnabled) playChatChime();
      });
    }

    shadow.getElementById('collapse-btn').addEventListener('click', () => {
      setSidebarOpen(false);
    });
    shadow.getElementById('edge-tab').addEventListener('click', () => {
      unreadCount = 0;
      updateUnreadBadge();
      setSidebarOpen(true);
    });
    shadow.getElementById('focus-app-btn').addEventListener('click', () => {
      safeSendMessage({ type: 'NETFLIX_FOCUS_APP' });
    });
    shadow.getElementById('open-app-btn').addEventListener('click', () => {
      safeSendMessage({ type: 'NETFLIX_FOCUS_APP' });
    });
    shadow.getElementById('open-call-btn').addEventListener('click', () => {
      safeSendMessage({ type: 'NETFLIX_FOCUS_APP' });
    });
    shadow.getElementById('start-party-btn').addEventListener('click', () => {
      const plat = detectPlatform();
      safeSendMessage({
        type: 'NETFLIX_CREATE_PARTY',
        url: window.location.href,
        title: lastLocalState.title || `${plat.label} Watch Party`,
      });
      showToast(appLinked ? 'Starting watch party...' : 'Opening Teleparty Plus tab...');
    });

    shadow.getElementById('tab-chat').addEventListener('click', () => switchTab('chat'));
    shadow.getElementById('tab-people').addEventListener('click', () => switchTab('people'));

    shadow.getElementById('play-toggle-btn').addEventListener('click', () => {
      const nextPlaying = !lastLocalState.isPlaying;
      window.postMessage(
        {
          channel: 'tp-netflix-main',
          dir: 'iso-to-main',
          type: 'LOCAL_CMD',
          command: { action: nextPlaying ? 'play' : 'pause', isPlaying: nextPlaying },
        },
        '*'
      );
    });

    shadow.getElementById('resync-btn').addEventListener('click', () => {
      const plat = detectPlatform();
      window.postMessage(
        { channel: 'tp-netflix-main', dir: 'iso-to-main', type: 'REQUEST_SNAPSHOT' },
        '*'
      );
      safeSendMessage({
        type: 'NETFLIX_RESYNC',
        currentTime: lastLocalState.currentTime,
        isPlaying: lastLocalState.isPlaying,
        playbackRate: lastLocalState.playbackRate,
        url: window.location.href,
        title: lastLocalState.title || `${plat.label} Watch Party`,
      });
      showToast(`Synced party to ${formatTime(lastLocalState.currentTime)}`);
    });

    const copyInvite = (btn) => {
      const valueToCopy = latestState.roomCode || latestState.inviteUrl;
      if (!valueToCopy) return;
      const done = () => {
        const prev = btn.textContent;
        btn.textContent = 'Copied!';
        showToast(latestState.roomCode ? `Room code ${latestState.roomCode} copied!` : 'Invite link copied!');
        window.setTimeout(() => {
          btn.textContent = prev;
        }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(valueToCopy).then(done).catch(() => {
          fallbackCopy(valueToCopy);
          done();
        });
      } else {
        fallbackCopy(valueToCopy);
        done();
      }
    };

    shadow.getElementById('copy-invite-top-btn').addEventListener('click', (e) => copyInvite(e.currentTarget));
    shadow.getElementById('copy-invite-btn').addEventListener('click', (e) => copyInvite(e.currentTarget));

    shadow.getElementById('policy-checkbox').addEventListener('change', (e) => {
      safeSendMessage({
        type: 'NETFLIX_POLICY_TOGGLE',
        controlPolicy: e.target.checked ? 'host-only' : 'everyone',
      });
    });

    shadow.querySelectorAll('.react-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emoji = btn.getAttribute('data-emoji');
        if (!emoji) return;
        spawnBurst(emoji, 'You');
        safeSendMessage({ type: 'NETFLIX_REACTION_SEND', emoji });
      });
    });

    shadow.getElementById('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = (chatInput.value || '').trim();
      if (!text) return;
      if (!appLinked) {
        showToast('Open your Teleparty Plus tab to send chat.');
        return;
      }
      safeSendMessage({ type: 'NETFLIX_CHAT_SEND', text });
      chatInput.value = '';
    });

    applySidebarVisibility();
    renderState();
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      // ignore
    }
    document.body.removeChild(ta);
  }

  function updateUnreadBadge() {
    if (!shadow) return;
    const badge = shadow.getElementById('edge-badge');
    if (!badge) return;
    if (unreadCount > 0 && !sidebarOpen) {
      badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
      badge.classList.add('show');
    } else {
      badge.classList.remove('show');
    }
  }

  function switchTab(next) {
    activeTab = next;
    if (!shadow) return;
    if (next === 'chat') {
      unreadCount = 0;
      updateUnreadBadge();
    }
    shadow.getElementById('tab-chat').classList.toggle('active', next === 'chat');
    shadow.getElementById('tab-people').classList.toggle('active', next === 'people');
    shadow.getElementById('panel-chat').classList.toggle('active', next === 'chat');
    shadow.getElementById('panel-people').classList.toggle('active', next === 'people');
  }

  function setSidebarOpen(open) {
    sidebarOpen = Boolean(open);
    if (sidebarOpen && activeTab === 'chat') {
      unreadCount = 0;
    }
    persistSidebarPref(sidebarOpen);
    applySidebarVisibility();
    updateUnreadBadge();
    updateLayoutDocking();
  }

  function applySidebarVisibility() {
    if (!shadow) return;
    const sidebar = shadow.getElementById('sidebar');
    const edgeTab = shadow.getElementById('edge-tab');
    const videoZone = shadow.getElementById('video-zone');
    if (sidebar) sidebar.classList.toggle('closed', !sidebarOpen);
    if (edgeTab) edgeTab.classList.toggle('hidden', sidebarOpen);
    if (videoZone) videoZone.classList.toggle('docked', sidebarOpen);
  }

  let toastTimer = null;
  function showToast(text) {
    ensureOverlay();
    if (!shadow) return;
    const toast = shadow.getElementById('toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
  }

  function spawnBurst(emoji, senderName) {
    ensureOverlay();
    if (!shadow) return;
    const zone = shadow.getElementById('video-zone');
    if (!zone) return;
    const node = document.createElement('div');
    node.className = 'burst';
    node.style.left = `${14 + Math.random() * 68}%`;
    const eSpan = document.createElement('span');
    eSpan.className = 'burst-emoji';
    eSpan.textContent = emoji;
    const nSpan = document.createElement('span');
    nSpan.className = 'burst-name';
    nSpan.textContent = senderName || '';
    node.appendChild(eSpan);
    node.appendChild(nSpan);
    zone.appendChild(node);
    setTimeout(() => node.remove(), 2400);
  }

  function renderState() {
    if (!shadow) return;
    const peerCount = Math.max(
      1,
      Number(latestState.peerCount || (Array.isArray(latestState.peers) ? latestState.peers.length : 1))
    );
    const roomTitle = shadow.getElementById('room-title');
    const statusDot = shadow.getElementById('status-dot');
    const edgeDot = shadow.getElementById('edge-dot');
    const statusText = shadow.getElementById('status-text');
    const connectBanner = shadow.getElementById('connect-banner');
    const connectBannerText = shadow.getElementById('connect-banner-text');
    const startPartyBtn = shadow.getElementById('start-party-btn');
    const copyTopBtn = shadow.getElementById('copy-invite-top-btn');
    const inviteBox = shadow.getElementById('invite-box');
    const inviteInput = shadow.getElementById('invite-url-input');
    const policyRow = shadow.getElementById('policy-row');
    const policyCheckbox = shadow.getElementById('policy-checkbox');
    const tabPeople = shadow.getElementById('tab-people');
    const playToggleBtn = shadow.getElementById('play-toggle-btn');
    const timePill = shadow.getElementById('time-pill');

    if (roomTitle) roomTitle.textContent = latestState.roomName || 'Teleparty Plus';
    if (tabPeople) tabPeople.textContent = `People (${peerCount})`;
    if (playToggleBtn) {
      playToggleBtn.textContent = lastLocalState.isPlaying ? '❚❚ Pause' : '▶ Play';
    }
    if (timePill) {
      timePill.textContent =
        lastLocalState.duration > 0
          ? `${formatTime(lastLocalState.currentTime)} / ${formatTime(lastLocalState.duration)}`
          : formatTime(lastLocalState.currentTime);
    }

    if (latestState.roomActive && appLinked) {
      if (statusDot) statusDot.className = 'dot live';
      if (edgeDot) edgeDot.className = 'edge-dot live';
      if (statusText) {
        statusText.textContent =
          peerCount > 1 ? `${peerCount} watching · synced` : 'Room live · invite friends';
      }
      if (connectBanner) connectBanner.classList.add('hidden');
    } else if (appLinked) {
      if (statusDot) statusDot.className = 'dot warn';
      if (edgeDot) edgeDot.className = 'edge-dot live';
      if (statusText) statusText.textContent = 'Bridge linked · ready';
      if (connectBanner) connectBanner.classList.remove('hidden');
      if (connectBannerText) {
        connectBannerText.textContent =
          `Your Teleparty Plus tab is linked! Start a party to get an 8-digit code and sync ${detectPlatform().label} automatically.`;
      }
      if (startPartyBtn) startPartyBtn.textContent = 'Start Party';
    } else {
      if (statusDot) statusDot.className = 'dot';
      if (edgeDot) edgeDot.className = 'edge-dot';
      if (statusText) statusText.textContent = 'Not linked to party tab';
      if (connectBanner) connectBanner.classList.remove('hidden');
      if (connectBannerText) {
        connectBannerText.textContent =
          'Keep your Teleparty Plus tab open in this browser, or click Party Tab to connect.';
      }
      if (startPartyBtn) startPartyBtn.textContent = 'Start Party';
    }

    const hasShareable = Boolean(latestState.roomCode || latestState.inviteUrl);
    if (copyTopBtn) {
      copyTopBtn.style.display = hasShareable ? 'inline-block' : 'none';
      copyTopBtn.textContent = latestState.roomCode ? `Code ${latestState.roomCode}` : 'Copy Link';
    }
    if (inviteBox) inviteBox.style.display = hasShareable ? 'flex' : 'none';
    if (inviteInput && hasShareable) {
      inviteInput.value = latestState.roomCode || latestState.inviteUrl;
    }

    if (policyRow) {
      policyRow.style.display = latestState.roomActive && latestState.role === 'host' ? 'flex' : 'none';
    }
    if (policyCheckbox) {
      policyCheckbox.checked = latestState.controlPolicy === 'host-only';
    }

    // Render People list only when roster changes
    const peerListEl = shadow.getElementById('peer-list');
    if (peerListEl) {
      const peers = Array.isArray(latestState.peers) ? latestState.peers : [];
      const peerSig = JSON.stringify(peers);
      if (peerListEl.dataset.sig !== peerSig) {
        peerListEl.dataset.sig = peerSig;
        peerListEl.innerHTML = '';
        if (peers.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'msg-sys';
          empty.textContent = 'Start or join a party to see watchers here.';
          peerListEl.appendChild(empty);
        } else {
          for (const p of peers) {
            const row = document.createElement('div');
            row.className = 'peer-row';
            const left = document.createElement('div');
            left.className = 'peer-left';
            const av = document.createElement('div');
            av.className = 'avatar';
            av.style.background = p.color || '#E5A93B';
            av.textContent = (p.name || '?').slice(0, 1).toUpperCase();
            const info = document.createElement('div');
            const name = document.createElement('div');
            name.className = 'peer-name';
            name.textContent = p.name || 'Watcher';
            const meta = document.createElement('div');
            meta.className = 'peer-meta';
            meta.textContent =
              p.rttMs && p.rttMs > 0
                ? `${p.connectionState || 'connected'} · ${p.rttMs}ms`
                : p.connectionState || 'connected';
            info.appendChild(name);
            info.appendChild(meta);
            left.appendChild(av);
            left.appendChild(info);

            const tag = document.createElement('span');
            tag.className = `role-tag ${p.role === 'host' ? 'host' : ''}`;
            tag.textContent = p.role || 'guest';
            row.appendChild(left);
            row.appendChild(tag);
            peerListEl.appendChild(row);
          }
        }
      }
    }

    // Render Chat messages only when messages change + play chime / show toast / unread badge on new incoming messages
    const msgsEl = shadow.getElementById('msgs');
    if (msgsEl) {
      const list = Array.isArray(latestState.messages) ? latestState.messages.slice(-40) : [];
      const newest = list.length > 0 ? list[list.length - 1] : null;
      const newestKey = newest ? newest.id || `${newest.timestamp}-${newest.senderName}-${newest.text}` : null;
      if (!initializedMsgTracker) {
        initializedMsgTracker = true;
        lastSeenMsgKey = newestKey;
      } else if (newestKey && newestKey !== lastSeenMsgKey) {
        let newSlice = [newest];
        if (lastSeenMsgKey) {
          const prevIdx = list.findIndex(
            (m) => (m.id || `${m.timestamp}-${m.senderName}-${m.text}`) === lastSeenMsgKey
          );
          if (prevIdx >= 0) newSlice = list.slice(prevIdx + 1);
        }
        lastSeenMsgKey = newestKey;
        const incoming = newSlice.filter(
          (m) => m && !m.isSystem && (!latestState.selfId || m.senderId !== latestState.selfId)
        );
        if (incoming.length > 0) {
          const lastIn = incoming[incoming.length - 1];
          playChatChime();
          const preview = String(lastIn.text || '').slice(0, 72);
          showToast(`${lastIn.senderName || 'Watcher'}: ${preview}`);
          if (!sidebarOpen || activeTab !== 'chat') {
            unreadCount += incoming.length;
            updateUnreadBadge();
          }
        }
      }

      const msgSig = JSON.stringify(list);
      if (msgsEl.dataset.sig !== msgSig) {
        msgsEl.dataset.sig = msgSig;
        const wasAtBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 60;
        msgsEl.innerHTML = '';
        if (list.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'msg-empty';
          empty.textContent =
            `Chat messages, friend joins, and play/pause sync alerts appear right here alongside ${detectPlatform().label}.`;
          msgsEl.appendChild(empty);
        } else {
          for (const m of list) {
            if (m.isSystem) {
              const sys = document.createElement('div');
              sys.className = 'msg-sys';
              sys.textContent = m.text;
              msgsEl.appendChild(sys);
            } else {
              const item = document.createElement('div');
              item.className = 'msg-item';
              const meta = document.createElement('div');
              meta.className = 'msg-meta';
              const sender = document.createElement('span');
              sender.className = 'msg-sender';
              sender.style.color = m.senderColor || '#E5A93B';
              sender.textContent = m.senderName || 'Watcher';
              const time = document.createElement('span');
              time.className = 'msg-time';
              time.textContent = formatMsgTime(m.timestamp);
              meta.appendChild(sender);
              meta.appendChild(time);
              const body = document.createElement('div');
              body.className = 'msg-text';
              body.textContent = m.text;
              item.appendChild(meta);
              item.appendChild(body);
              msgsEl.appendChild(item);
            }
          }
          if (wasAtBottom) {
            msgsEl.scrollTop = msgsEl.scrollHeight;
          }
        }
      }
    }
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.channel !== 'tp-netflix-main') return;
    if (ev.data.dir !== 'main-to-iso') return;
    if (ev.data.event) {
      lastLocalState = Object.assign({}, lastLocalState, ev.data.event);
      renderState();
      safeSendMessage({ type: 'NETFLIX_EVENT', event: ev.data.event });
    }
  });

  document.addEventListener('fullscreenchange', () => {
    if (overlayHost && isWatchPage()) {
      ensureOverlay();
      updateLayoutDocking();
    }
  });

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!isContextValid() || !msg) return;
      if (msg.type === 'EXT_SYNC_CMD') {
        window.postMessage(
          { channel: 'tp-netflix-main', dir: 'iso-to-main', command: msg.command },
          '*'
        );
        if (msg.command && msg.command.action && msg.command.action !== 'heartbeat') {
          const t = typeof msg.command.currentTime === 'number' ? msg.command.currentTime : 0;
          showToast(`Party ${msg.command.isPlaying ? 'playing' : 'paused'} · ${formatTime(t)}`);
        }
      } else if (msg.type === 'EXT_OVERLAY_STATE' && msg.state) {
        appLinked = true;
        latestState = Object.assign({}, latestState, msg.state);
        if (isWatchPage()) {
          ensureOverlay();
          updateLayoutDocking();
          renderState();
        }
      } else if (msg.type === 'EXT_REACTION' && msg.reaction) {
        spawnBurst(msg.reaction.emoji, msg.reaction.senderName);
      } else if (msg.type === 'EXT_TOGGLE_SIDEBAR') {
        if (isWatchPage()) {
          ensureOverlay();
          setSidebarOpen(!sidebarOpen);
        }
      }
    });
  } catch {
    // ignore invalidated context
  }

  let requestedInitialState = false;
  function tickMount() {
    if (!isContextValid()) return;
    if (isWatchPage()) {
      ensureOverlay();
      updateLayoutDocking();
      if (!requestedInitialState) {
        requestedInitialState = true;
        safeSendMessage({ type: 'NETFLIX_REQUEST_STATE' });
        window.postMessage(
          { channel: 'tp-netflix-main', dir: 'iso-to-main', type: 'REQUEST_SNAPSHOT' },
          '*'
        );
      }
    } else {
      requestedInitialState = false;
      document.documentElement.classList.remove('tp-plus-docked', 'tp-plus-fullscreen');
      if (overlayHost && overlayHost.parentElement) {
        overlayHost.remove();
        overlayHost = null;
        shadow = null;
      }
    }
  }

  tickMount();
  setInterval(tickMount, 1000);
})();
