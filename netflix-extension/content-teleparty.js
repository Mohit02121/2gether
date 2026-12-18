(function () {
  const isTelepartyApp = () =>
    document.documentElement.dataset.telepartyPlus === '1' ||
    document.title.includes('Teleparty Plus');

  function safeSend(payload, cb) {
    try {
      if (!chrome || !chrome.runtime || !chrome.runtime.id) return;
      chrome.runtime.sendMessage(payload, (resp) => {
        if (chrome.runtime.lastError) return;
        if (typeof cb === 'function') cb(resp);
      });
    } catch {
      // ignore invalidated context after extension reload
    }
  }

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
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !isTelepartyApp()) return;
    if (msg.type === 'EXT_NETFLIX_EVENT') {
      postToApp({ type: 'NETFLIX_EVENT', event: msg.event });
    } else if (msg.type === 'EXT_CHAT_SEND') {
      postToApp({ type: 'NETFLIX_CHAT_SEND', text: msg.text });
    } else if (msg.type === 'EXT_REACTION_SEND') {
      postToApp({ type: 'NETFLIX_REACTION_SEND', emoji: msg.emoji });
    }
  });

  // Immediately announce bridge presence if Teleparty Plus is already loaded
  if (isTelepartyApp()) {
    safeSend({ type: 'APP_PING' }, (resp) => {
      if (resp) postToApp({ type: 'BRIDGE_STATUS', status: resp });
    });
  }
})();
