(function () {
  function safeSendMessage(payload) {
    try {
      if (!chrome || !chrome.runtime || !chrome.runtime.id) return;
      chrome.runtime.sendMessage(payload, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // ignore invalidated context after extension reload
    }
  }

  let overlayHost = null;
  let shadow = null;
  let drawerOpen = false;
  let latestState = {
    roomName: 'Teleparty Plus',
    peerCount: 1,
    messages: [],
  };

  function ensureOverlay() {
    if (overlayHost && document.body.contains(overlayHost)) return;
    if (!document.body) return;

    overlayHost = document.createElement('div');
    overlayHost.id = 'tp-plus-netflix-hud';
    overlayHost.style.position = 'fixed';
    overlayHost.style.inset = '0';
    overlayHost.style.pointerEvents = 'none';
    overlayHost.style.zIndex = '2147483647';

    shadow = overlayHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
        .wrap { position: fixed; top: 16px; right: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none; }
        .pill { pointer-events: auto; display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 10px; background: rgba(11,12,14,0.88); color: #F4F4F5; border: 1px solid rgba(255,255,255,0.14); font-size: 12px; font-weight: 600; cursor: pointer; backdrop-filter: blur(8px); }
        .pill:hover { border-color: #E5A93B; }
        .brand { color: #E5A93B; font-weight: 800; letter-spacing: -0.02em; }
        .drawer { pointer-events: auto; width: 310px; max-height: 430px; display: none; flex-direction: column; background: rgba(15,17,22,0.94); border: 1px solid rgba(255,255,255,0.14); border-radius: 12px; overflow: hidden; color: #F4F4F5; backdrop-filter: blur(12px); box-shadow: 0 18px 40px rgba(0,0,0,0.55); }
        .drawer.open { display: flex; }
        .head { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 12px; }
        .head-btn { background: transparent; border: 1px solid rgba(255,255,255,0.14); color: #E5A93B; border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
        .head-btn:hover { background: rgba(255,255,255,0.08); }
        .msgs { flex: 1; overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; min-height: 150px; max-height: 240px; font-size: 12px; line-height: 1.4; }
        .msg-sys { color: #9CA3AF; font-size: 11px; }
        .msg-sender { font-weight: 700; margin-right: 5px; }
        .reacts { display: flex; justify-content: space-between; padding: 6px 10px; border-top: 1px solid rgba(255,255,255,0.08); background: rgba(11,12,14,0.6); }
        .react-btn { background: transparent; border: none; font-size: 18px; cursor: pointer; padding: 2px 6px; border-radius: 6px; }
        .react-btn:hover { background: rgba(255,255,255,0.1); }
        .form { display: flex; gap: 6px; padding: 8px 10px; border-top: 1px solid rgba(255,255,255,0.08); }
        .input { flex: 1; background: #0B0C0E; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #F4F4F5; padding: 7px 9px; font-size: 12px; outline: none; }
        .input:focus { border-color: #E5A93B; }
        .send { background: #E5A93B; color: #0B0C0E; border: none; border-radius: 8px; padding: 0 12px; font-size: 12px; font-weight: 700; cursor: pointer; }
        .toast { position: fixed; top: 18px; left: 50%; transform: translateX(-50%); background: rgba(11,12,14,0.9); color: #F4F4F5; border: 1px solid rgba(229,169,59,0.45); border-radius: 8px; padding: 6px 14px; font-size: 12px; font-weight: 600; opacity: 0; transition: opacity 0.2s; pointer-events: none; }
        .toast.show { opacity: 1; }
        .bursts { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }
        @keyframes tpFloat { 0% { transform: translateY(0) scale(0.8); opacity: 0; } 20% { opacity: 1; transform: translateY(-20px) scale(1.1); } 100% { transform: translateY(-220px) scale(1); opacity: 0; } }
        .burst { position: fixed; bottom: 80px; display: flex; flex-direction: column; align-items: center; animation: tpFloat 2.3s ease-out forwards; }
        .burst-emoji { font-size: 32px; filter: drop-shadow(0 2px 6px rgba(0,0,0,0.6)); }
        .burst-name { font-size: 11px; color: rgba(255,255,255,0.9); font-weight: 600; text-shadow: 0 1px 4px rgba(0,0,0,0.8); }
      </style>
      <div class="bursts" id="bursts"></div>
      <div class="toast" id="toast"></div>
      <div class="wrap">
        <button class="pill" id="toggle-btn" type="button">
          <span class="brand">TP+</span>
          <span id="peer-label">Party Chat</span>
        </button>
        <div class="drawer" id="drawer">
          <div class="head">
            <span id="room-title" style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:170px;">Teleparty Plus</span>
            <button class="head-btn" id="focus-app-btn" type="button">Party Tab</button>
          </div>
          <div class="msgs" id="msgs"></div>
          <div class="reacts">
            ${['👏', '😂', '😮', '🔥', '❤️'].map((e) => `<button type="button" class="react-btn" data-emoji="${e}">${e}</button>`).join('')}
          </div>
          <form class="form" id="chat-form">
            <input class="input" id="chat-input" type="text" placeholder="Message party..." autocomplete="off" />
            <button class="send" type="submit">Send</button>
          </form>
        </div>
      </div>
    `;

    document.body.appendChild(overlayHost);

    const toggleBtn = shadow.getElementById('toggle-btn');
    const drawer = shadow.getElementById('drawer');
    const focusBtn = shadow.getElementById('focus-app-btn');
    const chatForm = shadow.getElementById('chat-form');
    const chatInput = shadow.getElementById('chat-input');

    toggleBtn.addEventListener('click', () => {
      drawerOpen = !drawerOpen;
      drawer.classList.toggle('open', drawerOpen);
      if (drawerOpen) chatInput.focus();
    });

    focusBtn.addEventListener('click', () => {
      safeSendMessage({ type: 'NETFLIX_FOCUS_APP' });
    });

    shadow.querySelectorAll('.react-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emoji = btn.getAttribute('data-emoji');
        if (!emoji) return;
        spawnBurst(emoji, 'You');
        safeSendMessage({ type: 'NETFLIX_REACTION_SEND', emoji });
      });
    });

    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = (chatInput.value || '').trim();
      if (!text) return;
      safeSendMessage({ type: 'NETFLIX_CHAT_SEND', text });
      chatInput.value = '';
    });

    // Stop Netflix keyboard shortcuts (Space / Arrow keys) while typing in HUD chat
    chatInput.addEventListener('keydown', (e) => e.stopPropagation());
    chatInput.addEventListener('keyup', (e) => e.stopPropagation());

    renderState();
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
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }

  function spawnBurst(emoji, senderName) {
    ensureOverlay();
    if (!shadow) return;
    const bursts = shadow.getElementById('bursts');
    if (!bursts) return;
    const node = document.createElement('div');
    node.className = 'burst';
    node.style.left = `${15 + Math.random() * 70}%`;
    const eSpan = document.createElement('span');
    eSpan.className = 'burst-emoji';
    eSpan.textContent = emoji;
    const nSpan = document.createElement('span');
    nSpan.className = 'burst-name';
    nSpan.textContent = senderName || '';
    node.appendChild(eSpan);
    node.appendChild(nSpan);
    bursts.appendChild(node);
    setTimeout(() => node.remove(), 2400);
  }

  function renderState() {
    if (!shadow) return;
    const peerLabel = shadow.getElementById('peer-label');
    const roomTitle = shadow.getElementById('room-title');
    const msgsEl = shadow.getElementById('msgs');
    if (peerLabel) {
      peerLabel.textContent = latestState.peerCount > 1 ? `${latestState.peerCount} watching` : 'Party Chat';
    }
    if (roomTitle) {
      roomTitle.textContent = latestState.roomName || 'Teleparty Plus';
    }
    if (msgsEl) {
      msgsEl.innerHTML = '';
      const list = Array.isArray(latestState.messages) ? latestState.messages.slice(-25) : [];
      if (list.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'msg-sys';
        empty.textContent = 'Chat messages and sync alerts appear here while you watch.';
        msgsEl.appendChild(empty);
      } else {
        for (const m of list) {
          const row = document.createElement('div');
          if (m.isSystem) {
            row.className = 'msg-sys';
            row.textContent = m.text;
          } else {
            const sender = document.createElement('span');
            sender.className = 'msg-sender';
            sender.style.color = m.senderColor || '#E5A93B';
            sender.textContent = `${m.senderName}:`;
            const body = document.createElement('span');
            body.textContent = m.text;
            row.appendChild(sender);
            row.appendChild(body);
          }
          msgsEl.appendChild(row);
        }
        msgsEl.scrollTop = msgsEl.scrollHeight;
      }
    }
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.channel !== 'tp-netflix-main') return;
    if (ev.data.dir !== 'main-to-iso') return;
    safeSendMessage({ type: 'NETFLIX_EVENT', event: ev.data.event });
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === 'EXT_SYNC_CMD') {
      window.postMessage(
        { channel: 'tp-netflix-main', dir: 'iso-to-main', command: msg.command },
        '*'
      );
      if (msg.command && msg.command.action && msg.command.action !== 'heartbeat') {
        const t = typeof msg.command.currentTime === 'number' ? Math.floor(msg.command.currentTime) : 0;
        const mm = String(Math.floor(t / 60)).padStart(2, '0');
        const ss = String(t % 60).padStart(2, '0');
        showToast(`Party ${msg.command.isPlaying ? 'playing' : 'paused'} · ${mm}:${ss}`);
      }
    } else if (msg.type === 'EXT_OVERLAY_STATE' && msg.state) {
      ensureOverlay();
      latestState = msg.state;
      renderState();
    } else if (msg.type === 'EXT_REACTION' && msg.reaction) {
      spawnBurst(msg.reaction.emoji, msg.reaction.senderName);
    }
  });

  setInterval(() => {
    if (window.location.pathname.includes('/watch/')) {
      ensureOverlay();
    } else if (overlayHost && document.body.contains(overlayHost)) {
      overlayHost.remove();
      overlayHost = null;
      shadow = null;
    }
  }, 1200);
})();
