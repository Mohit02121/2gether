(function () {
  const appStatusEl = document.getElementById('app-status');
  const netflixStatusEl = document.getElementById('netflix-status');
  const toggleSidebarBtn = document.getElementById('toggle-sidebar-btn');
  const focusAppBtn = document.getElementById('focus-app-btn');
  const focusNetflixBtn = document.getElementById('focus-netflix-btn');

  function refreshStatus() {
    chrome.runtime.sendMessage({ type: 'POPUP_GET_STATUS' }, (resp) => {
      if (chrome.runtime.lastError || !resp) {
        if (appStatusEl) {
          appStatusEl.textContent = 'Reload page';
          appStatusEl.className = 'status warn';
        }
        return;
      }

      if (appStatusEl) {
        if (resp.appOpen) {
          appStatusEl.textContent = 'Connected';
          appStatusEl.className = 'status ok';
        } else {
          appStatusEl.textContent = 'Not open';
          appStatusEl.className = 'status warn';
        }
      }

      if (netflixStatusEl) {
        const siteName = resp.platform || 'Streaming';
        if (resp.netflixWatchOpen) {
          netflixStatusEl.textContent = `${siteName} ready`;
          netflixStatusEl.className = 'status ok';
        } else if (resp.netflixOpen) {
          netflixStatusEl.textContent = `${siteName} · open video`;
          netflixStatusEl.className = 'status warn';
        } else {
          netflixStatusEl.textContent = 'Not open';
          netflixStatusEl.className = 'status warn';
        }
      }
    });
  }

  if (toggleSidebarBtn) {
    toggleSidebarBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'POPUP_TOGGLE_SIDEBAR' }, () => {
        window.close();
      });
    });
  }

  if (focusAppBtn) {
    focusAppBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'POPUP_FOCUS_OR_OPEN_APP' }, () => {
        window.close();
      });
    });
  }

  if (focusNetflixBtn) {
    focusNetflixBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'POPUP_FOCUS_OR_OPEN_NETFLIX' }, () => {
        window.close();
      });
    });
  }

  refreshStatus();
})();
