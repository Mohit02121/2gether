const STREAM_QUERY = [
  'https://*.netflix.com/*',
  'https://*.primevideo.com/*',
  'https://*.amazon.com/gp/video/*',
  'https://*.amazon.in/gp/video/*',
  'https://*.amazon.co.uk/gp/video/*',
  'https://*.hotstar.com/*',
  'https://*.jiohotstar.com/*',
];
const STORAGE_KEY_APPS = 'cowatch_app_tab_ids';
const STORAGE_KEY_LAST_URL = 'cowatch_last_app_url';

const appCallPorts = new Set();
const streamPorts = new Set();
let lastCallState = { type: 'CALL_STATE', isInCall: false, participants: [] };
const lastCallFrames = new Map(); // peerId -> dataUrl

function relayToStreamPorts(payload) {
  for (const port of Array.from(streamPorts)) {
    try {
      port.postMessage(payload);
    } catch {
      streamPorts.delete(port);
    }
  }
}

function buildCachedCallFrameMessage() {
  if (lastCallState.participants.length === 0) return null;
  let hasAnyFrame = false;
  const participants = lastCallState.participants.map((p) => {
    const frame = lastCallFrames.get(p.peerId) || null;
    if (frame) hasAnyFrame = true;
    return Object.assign({}, p, { frame });
  });
  return {
    type: hasAnyFrame ? 'CALL_FRAME' : 'CALL_STATE',
    isInCall: lastCallState.isInCall,
    participants,
  };
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'cowatch-call-bridge') {
    appCallPorts.add(port);
    if (port.sender && port.sender.tab && port.sender.tab.id) {
      void saveAppTab(port.sender.tab.id, port.sender.tab.url);
    }
    port.onMessage.addListener((msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'CALL_STATE') {
        const list = Array.isArray(msg.participants) ? msg.participants : [];
        const activeIds = new Set(list.map((p) => p.peerId));
        for (const id of Array.from(lastCallFrames.keys())) {
          if (!activeIds.has(id)) lastCallFrames.delete(id);
        }
        lastCallState = {
          type: 'CALL_STATE',
          isInCall: Boolean(msg.isInCall),
          participants: list,
        };
        relayToStreamPorts(lastCallState);
      } else if (msg.type === 'CALL_FRAME') {
        const list = Array.isArray(msg.participants) ? msg.participants : [];
        const activeIds = new Set();
        lastCallState = {
          type: 'CALL_STATE',
          isInCall: Boolean(msg.isInCall),
          participants: list.map((p) => {
            activeIds.add(p.peerId);
            if (p.camOn && p.frame) {
              lastCallFrames.set(p.peerId, p.frame);
            } else if (!p.camOn) {
              lastCallFrames.delete(p.peerId);
            }
            return {
              peerId: p.peerId,
              name: p.name,
              color: p.color,
              camOn: p.camOn,
              micOn: p.micOn,
              isSelf: p.isSelf,
              speaking: p.speaking,
            };
          }),
        };
        for (const id of Array.from(lastCallFrames.keys())) {
          if (!activeIds.has(id)) lastCallFrames.delete(id);
        }
        if (streamPorts.size > 0) {
          relayToStreamPorts(msg);
        }
      }
    });
    port.onDisconnect.addListener(() => {
      appCallPorts.delete(port);
      if (appCallPorts.size === 0) {
        lastCallState = { type: 'CALL_STATE', isInCall: false, participants: [] };
        lastCallFrames.clear();
        relayToStreamPorts(lastCallState);
      }
    });
  } else if (port.name === 'cowatch-stream-bridge') {
    streamPorts.add(port);
    try {
      port.postMessage(buildCachedCallFrameMessage() || lastCallState);
    } catch {
      streamPorts.delete(port);
    }
    port.onDisconnect.addListener(() => {
      streamPorts.delete(port);
    });
  }
});

function isStreamingUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const u = url.toLowerCase();
  return (
    u.includes('netflix.com') ||
    u.includes('primevideo.com') ||
    (u.includes('amazon.') && u.includes('/gp/video')) ||
    u.includes('hotstar.com') ||
    u.includes('jiohotstar.com')
  );
}

function isStreamingWatchUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const u = url.toLowerCase();
  if (u.includes('netflix.com')) return u.includes('/watch/');
  if (u.includes('primevideo.com') || (u.includes('amazon.') && u.includes('/gp/video'))) {
    return u.includes('/detail/') || u.includes('/gp/video/detail') || u.includes('/region/');
  }
  if (u.includes('hotstar.com') || u.includes('jiohotstar.com')) {
    return (
      u.includes('/shows/') ||
      u.includes('/movies/') ||
      u.includes('/sports/') ||
      u.includes('/watch')
    );
  }
  return false;
}

function getPlatformName(url) {
  const u = (url || '').toLowerCase();
  if (u.includes('primevideo.com') || (u.includes('amazon.') && u.includes('/gp/video'))) {
    return 'Prime Video';
  }
  if (u.includes('hotstar.com') || u.includes('jiohotstar.com')) {
    return 'Hotstar';
  }
  return 'Netflix';
}

async function getStoredAppIds() {
  try {
    const res = await chrome.storage.local.get([STORAGE_KEY_APPS, STORAGE_KEY_LAST_URL]);
    const list = Array.isArray(res[STORAGE_KEY_APPS]) ? res[STORAGE_KEY_APPS] : [];
    return {
      tabIds: new Set(list),
      lastAppUrl: typeof res[STORAGE_KEY_LAST_URL] === 'string' ? res[STORAGE_KEY_LAST_URL] : null,
    };
  } catch {
    return { tabIds: new Set(), lastAppUrl: null };
  }
}

async function saveAppTab(tabId, url) {
  if (!tabId) return;
  try {
    const { tabIds } = await getStoredAppIds();
    tabIds.add(tabId);
    const update = { [STORAGE_KEY_APPS]: Array.from(tabIds) };
    if (url && !isStreamingUrl(url)) {
      update[STORAGE_KEY_LAST_URL] = url;
    }
    await chrome.storage.local.set(update);
  } catch {
    // ignore storage errors
  }
}

async function removeAppTab(tabId) {
  try {
    const { tabIds } = await getStoredAppIds();
    if (tabIds.delete(tabId)) {
      await chrome.storage.local.set({ [STORAGE_KEY_APPS]: Array.from(tabIds) });
    }
  } catch {
    // ignore
  }
}

async function findAppTabs() {
  const { tabIds } = await getStoredAppIds();
  const allTabs = await chrome.tabs.query({});
  return allTabs.filter((tab) => {
    if (!tab.id) return false;
    if (tabIds.has(tab.id)) return true;
    return (
      typeof tab.title === 'string' &&
      (tab.title.toLowerCase().includes('cowatch') || tab.title.includes('cowatch'))
    );
  });
}

async function broadcastToApps(payload) {
  const tabs = await findAppTabs();
  for (const tab of tabs) {
    if (!tab.id) continue;
    chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
  }
}

function sendToNetflixTabs(payload) {
  chrome.tabs.query({ url: STREAM_QUERY }, (tabs) => {
    for (const tab of tabs || []) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
      }
    }
  });
}

async function focusOrOpenApp() {
  const [appTabs, stored] = await Promise.all([findAppTabs(), getStoredAppIds()]);
  const target = appTabs[0];
  if (target && target.id) {
    chrome.tabs.update(target.id, { active: true });
    if (typeof target.windowId === 'number') {
      chrome.windows.update(target.windowId, { focused: true }).catch(() => {});
    }
    return true;
  }
  if (stored.lastAppUrl) {
    chrome.tabs.create({ url: stored.lastAppUrl });
    return true;
  }
  return false;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void removeAppTab(tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'APP_PING') {
    if (sender.tab && sender.tab.id) {
      void saveAppTab(sender.tab.id, sender.tab.url);
    }
    chrome.tabs.query({ url: STREAM_QUERY }, (tabs) => {
      const list = tabs || [];
      const watchTab = list.find((t) => isStreamingWatchUrl(t.url || '')) || list[0];
      sendResponse({
        ok: true,
        version: '1.5.3',
        netflixOpen: list.length > 0,
        netflixWatchOpen: Boolean(watchTab && isStreamingWatchUrl(watchTab.url || '')),
        netflixUrl: watchTab ? watchTab.url : null,
        platform: watchTab ? getPlatformName(watchTab.url || '') : null,
      });
    });
    return true;
  }

  if (msg.type === 'POPUP_GET_STATUS') {
    Promise.all([findAppTabs(), chrome.tabs.query({ url: STREAM_QUERY })]).then(
      ([appTabs, streamTabs]) => {
        const sList = streamTabs || [];
        const watchTab = sList.find((t) => isStreamingWatchUrl(t.url || '')) || sList[0];
        sendResponse({
          appOpen: appTabs.length > 0,
          netflixOpen: sList.length > 0,
          netflixWatchOpen: Boolean(watchTab && isStreamingWatchUrl(watchTab.url || '')),
          platform: watchTab ? getPlatformName(watchTab.url || '') : null,
        });
      }
    );
    return true;
  }

  if (msg.type === 'POPUP_TOGGLE_SIDEBAR') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const active = tabs && tabs[0];
      if (active && active.id && isStreamingUrl(active.url || '')) {
        chrome.tabs.sendMessage(active.id, { type: 'EXT_TOGGLE_SIDEBAR' }).catch(() => {});
      } else {
        sendToNetflixTabs({ type: 'EXT_TOGGLE_SIDEBAR' });
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'POPUP_FOCUS_OR_OPEN_APP') {
    focusOrOpenApp().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'POPUP_FOCUS_OR_OPEN_NETFLIX') {
    chrome.tabs.query({ url: STREAM_QUERY }, (tabs) => {
      const list = tabs || [];
      const watchTab = list.find((t) => isStreamingWatchUrl(t.url || '')) || list[0];
      if (watchTab && watchTab.id) {
        chrome.tabs.update(watchTab.id, { active: true });
        if (typeof watchTab.windowId === 'number') {
          chrome.windows.update(watchTab.windowId, { focused: true }).catch(() => {});
        }
      } else {
        chrome.tabs.create({ url: msg.url || 'https://www.netflix.com' });
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'APP_SYNC_CMD') {
    if (sender.tab && sender.tab.id) void saveAppTab(sender.tab.id, sender.tab.url);
    sendToNetflixTabs({ type: 'EXT_SYNC_CMD', command: msg.command });
    return false;
  }

  if (msg.type === 'APP_OVERLAY_STATE') {
    if (sender.tab && sender.tab.id) void saveAppTab(sender.tab.id, sender.tab.url);
    sendToNetflixTabs({ type: 'EXT_OVERLAY_STATE', state: msg.state });
    return false;
  }

  if (msg.type === 'APP_REACTION') {
    if (sender.tab && sender.tab.id) void saveAppTab(sender.tab.id, sender.tab.url);
    sendToNetflixTabs({ type: 'EXT_REACTION', reaction: msg.reaction });
    return false;
  }

  if (msg.type === 'APP_FOCUS_NETFLIX') {
    chrome.tabs.query({ url: STREAM_QUERY }, (tabs) => {
      const list = tabs || [];
      const watchTab = list.find((t) => isStreamingWatchUrl(t.url || '')) || list[0];
      if (watchTab && watchTab.id) {
        chrome.tabs.update(watchTab.id, { active: true });
        if (typeof watchTab.windowId === 'number') {
          chrome.windows.update(watchTab.windowId, { focused: true }).catch(() => {});
        }
      } else {
        chrome.tabs.create({ url: msg.url || 'https://www.netflix.com' });
      }
    });
    return false;
  }

  if (msg.type === 'NETFLIX_EVENT') {
    void broadcastToApps({ type: 'EXT_NETFLIX_EVENT', event: msg.event });
    return false;
  }

  if (msg.type === 'NETFLIX_CHAT_SEND') {
    void broadcastToApps({ type: 'EXT_CHAT_SEND', text: msg.text });
    return false;
  }

  if (msg.type === 'NETFLIX_REACTION_SEND') {
    void broadcastToApps({ type: 'EXT_REACTION_SEND', emoji: msg.emoji });
    return false;
  }

  if (msg.type === 'NETFLIX_REQUEST_STATE') {
    void broadcastToApps({ type: 'EXT_REQUEST_STATE' });
    return false;
  }

  if (msg.type === 'NETFLIX_CREATE_PARTY') {
    findAppTabs().then((tabs) => {
      if (tabs.length > 0) {
        void broadcastToApps({
          type: 'EXT_CREATE_PARTY',
          url: msg.url,
          title: msg.title,
        });
      } else {
        void focusOrOpenApp();
      }
    });
    return false;
  }

  if (msg.type === 'NETFLIX_POLICY_TOGGLE') {
    void broadcastToApps({
      type: 'EXT_POLICY_TOGGLE',
      controlPolicy: msg.controlPolicy,
    });
    return false;
  }

  if (msg.type === 'NETFLIX_RESYNC') {
    void broadcastToApps({
      type: 'EXT_RESYNC',
      currentTime: msg.currentTime,
      isPlaying: msg.isPlaying,
      playbackRate: msg.playbackRate,
      url: msg.url,
      title: msg.title,
    });
    return false;
  }

  if (msg.type === 'NETFLIX_CALL_ACTION') {
    void broadcastToApps({
      type: 'EXT_CALL_ACTION',
      action: msg.action,
    });
    return false;
  }

  if (msg.type === 'NETFLIX_FOCUS_APP') {
    void focusOrOpenApp();
    return false;
  }

  return false;
});
