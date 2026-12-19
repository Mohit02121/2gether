let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/** Unlock Web Audio context on first user tap/click so iOS/iPadOS & Chrome allow notification chimes. */
export function unlockNotificationAudio(): void {
  getAudioContext();
}

/** Soft pleasant two-note chime for incoming chat messages. */
export function playMessageChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [
      { freq: 587.33, start: 0, dur: 0.14 }, // D5
      { freq: 880, start: 0.1, dur: 0.22 }, // A5
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.09, now + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }
  } catch {
    // ignore Web Audio restriction
  }
}

/** Show optional native browser notification when the tab is hidden and user granted permission. */
export function showBrowserChatNotification(senderName: string, text: string): void {
  try {
    if (
      typeof document === 'undefined' ||
      !document.hidden ||
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }
    const n = new Notification(`${senderName} · Teleparty Plus`, {
      body: text.slice(0, 120),
      tag: 'tp-plus-chat',
    });
    window.setTimeout(() => n.close(), 4000);
  } catch {
    // ignore unsupported Notification API
  }
}

export function requestBrowserNotificationPermission(): void {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }
  } catch {
    // ignore
  }
}
