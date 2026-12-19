(function () {
  const isTelepartyApp = () =>
    document.documentElement.dataset.telepartyPlus === '1' ||
    document.title.toLowerCase().includes('cowatch') ||
    document.title.includes('Teleparty Plus');

  let callPort = null;
  let dead = false;

  function isContextValid() {
    try {
      return !dead && Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function cleanup() {
    dead = true;
    window.removeEventListener('message', onWindowMessage);
    if (callPort) {
      try {
        callPort.disconnect();
      } catch {
        // ignore
      }
      callPort = null;
    }
  }

  function getCallPort() {
    if (!isContextValid()) {
      cleanup();
      return null;
    }
    if (callPort) return callPort;
    try {
      callPort = chrome.runtime.connect({ name: 'tp-call-bridge' });
      callPort.onDisconnect.addListener(() => {
        callPort = null;
        if (!isContextValid()) {
          cleanup();
        }
      });
      return callPort;
    } catch {
      cleanup();
      return null;
    }
  }

  function safeSend(payload, cb) {
    if (!isContextValid()) {
      cleanup();
      return;
    }
    try {
      const maybePromise = chrome.runtime.sendMessage(payload, (resp) => {
        try {
          if (!isContextValid() || chrome.runtime.lastError) return;
          if (typeof cb === 'function') cb(resp);
        } catch {
          cleanup();
        }
      });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      cleanup();
    }
  }

  function safePortPost(payload) {
    const port = getCallPort();
    if (!port) return;
    try {
      port.postMessage(payload);
    } catch {
      callPort = null;
    }
  }

  function postToApp(payload) {
    window.postMessage(
      Object.assign({ channel: 'tp-plus-bridge', dir: 'ext-to-app' }, payload),
      '*'
    );
  }

  function onWindowMessage(ev) {
    if (!isContextValid()) {
      cleanup();
      return;
    }
    if (ev.source !== window || !ev.data || ev.data.channel !== 'tp-plus-bridge') return;
    if (ev.data.dir !== 'app-to-ext') return;
    if (!isTelepartyApp()) return;

    if (ev.data.type === 'PING') {
      safeSend({ type: 'APP_PING' }, (resp) => {
        if (resp) postToApp({ type: 'BRIDGE_STATUS', status: resp });
      });
    } else if (ev.data.type === 'SYNC_CMD') {
      safeSend({ type: 'APP_SYNC_CMD', command: ev.data.command });
    } else if (ev.data.type === 'OVERLAY_STATE') {
      safeSend({ type: 'APP_OVERLAY_STATE', state: ev.data.state });
    } else if (ev.data.type === 'REACTION_OUT') {
      safeSend({ type: 'APP_REACTION', reaction: ev.data.reaction });
    } else if (ev.data.type === 'FOCUS_NETFLIX') {
      safeSend({ type: 'APP_FOCUS_NETFLIX' });
    } else if (ev.data.type === 'CALL_STATE') {
      safePortPost({
        type: 'CALL_STATE',
        isInCall: Boolean(ev.data.isInCall),
        participants: Array.isArray(ev.data.participants) ? ev.data.participants : [],
      });
    } else if (ev.data.type === 'CALL_FRAME') {
      safePortPost({
        type: 'CALL_FRAME',
        isInCall: Boolean(ev.data.isInCall),
        participants: Array.isArray(ev.data.participants) ? ev.data.participants : [],
      });
    }
  }

  window.addEventListener('message', onWindowMessage);

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!isContextValid()) {
        cleanup();
        return;
      }
      if (!msg || !isTelepartyApp()) return;
      if (msg.type === 'EXT_NETFLIX_EVENT') {
        postToApp({ type: 'NETFLIX_EVENT', event: msg.event });
      } else if (msg.type === 'EXT_CHAT_SEND') {
        postToApp({ type: 'NETFLIX_CHAT_SEND', text: msg.text });
      } else if (msg.type === 'EXT_REACTION_SEND') {
        postToApp({ type: 'NETFLIX_REACTION_SEND', emoji: msg.emoji });
      } else if (msg.type === 'EXT_REQUEST_STATE') {
        postToApp({ type: 'NETFLIX_REQUEST_STATE' });
      } else if (msg.type === 'EXT_CREATE_PARTY') {
        postToApp({ type: 'NETFLIX_CREATE_PARTY', url: msg.url, title: msg.title });
      } else if (msg.type === 'EXT_POLICY_TOGGLE') {
        postToApp({ type: 'NETFLIX_POLICY_TOGGLE', controlPolicy: msg.controlPolicy });
      } else if (msg.type === 'EXT_CALL_ACTION') {
        postToApp({ type: 'NETFLIX_CALL_ACTION', action: msg.action });
      } else if (msg.type === 'EXT_RESYNC') {
        postToApp({
          type: 'NETFLIX_RESYNC',
          currentTime: msg.currentTime,
          isPlaying: msg.isPlaying,
          playbackRate: msg.playbackRate,
          url: msg.url,
          title: msg.title,
        });
      }
    });
  } catch {
    cleanup();
  }

  if (isTelepartyApp()) {
    safeSend({ type: 'APP_PING' }, (resp) => {
      if (resp) postToApp({ type: 'BRIDGE_STATUS', status: resp });
    });
  }
})();
