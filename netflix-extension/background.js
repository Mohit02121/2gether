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
