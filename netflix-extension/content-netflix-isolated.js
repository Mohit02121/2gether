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
