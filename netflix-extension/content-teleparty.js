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
