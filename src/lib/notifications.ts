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

/** Active ducking state so overlapping messages never leave video volume stuck at 50%. */
const savedMediaVolumes = new WeakMap<HTMLMediaElement, number>();
const duckedElements = new Set<HTMLMediaElement>();
let restoreDuckTimer: number | null = null;

function duckPageMedia(factor = 0.5, durationMs = 1050): void {
  try {
    const androidBridge = (window as unknown as {
      CowatchAndroid?: { duckMedia?: (factor: number, durationMs: number) => void };
    }).CowatchAndroid;
    if (androidBridge?.duckMedia) {
      androidBridge.duckMedia(factor, durationMs);
    }
    const mediaList = Array.from(document.querySelectorAll('video, audio')) as HTMLMediaElement[];
    for (const el of mediaList) {
      if (el.muted || el.paused) continue;
      if (!duckedElements.has(el)) {
        savedMediaVolumes.set(el, el.volume);
        duckedElements.add(el);
        el.volume = Math.max(0, Math.min(1, el.volume * factor));
      }
    }
    if (restoreDuckTimer !== null) {
      window.clearTimeout(restoreDuckTimer);
    }
    restoreDuckTimer = window.setTimeout(() => {
      for (const el of Array.from(duckedElements)) {
        const orig = savedMediaVolumes.get(el);
        if (typeof orig === 'number' && Number.isFinite(orig)) {
          el.volume = orig;
        }
        savedMediaVolumes.delete(el);
        duckedElements.delete(el);
      }
      restoreDuckTimer = null;
    }, durationMs);
  } catch {
    // ignore media access errors
  }
}

/** Loud, clear notification chime with automatic 50% ducking of show volume while playing. */
export function playMessageChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  duckPageMedia(0.5, 1050);

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.85, now);

    // Subtle limiter/compressor so the louder chime stays crisp without distortion
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, now);
    compressor.knee.setValueAtTime(12, now);
    compressor.ratio.setValueAtTime(8, now);
    master.connect(compressor);
    compressor.connect(ctx.destination);

    const notes = [
      { freq: 587.33, start: 0, dur: 0.22, gain: 0.55 }, // D5
      { freq: 880.0, start: 0.14, dur: 0.28, gain: 0.65 }, // A5
      { freq: 1174.66, start: 0.28, dur: 0.48, gain: 0.55 }, // D6
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      const overtoneGain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(note.freq * 2, now + note.start);

      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);

      overtoneGain.gain.setValueAtTime(0.22, now + note.start);

      osc.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(master);

      osc.start(now + note.start);
      overtone.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.03);
      overtone.stop(now + note.start + note.dur + 0.03);
    }
  } catch {
    // ignore Web Audio restriction
  }
}

const notifiedBrowserMsgIds = new Set<string>();

/** Show optional native browser notification when the tab is hidden and user granted permission. */
export function showBrowserChatNotification(
  senderName: string,
  text: string,
  msgId?: string
): void {
  try {
    if (msgId && notifiedBrowserMsgIds.has(msgId)) return;
    if (
      typeof document === 'undefined' ||
      !document.hidden ||
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }
    if (msgId) {
      notifiedBrowserMsgIds.add(msgId);
      if (notifiedBrowserMsgIds.size > 200) {
        const first = notifiedBrowserMsgIds.values().next().value;
        if (first) notifiedBrowserMsgIds.delete(first);
      }
    }
    const title = `${senderName} · cowatch`;
    const options: NotificationOptions = {
      body: text.slice(0, 120),
      icon: '/pwa-192x192.png',
      tag: msgId ? `cowatch-chat-${msgId}` : 'cowatch-chat',
    };

    const tryFallback = () => {
      try {
        const n = new Notification(title, options);
        window.setTimeout(() => n.close(), 4000);
      } catch {
        // Android Chrome blocks direct new Notification() outside a service worker
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (reg && typeof reg.showNotification === 'function') {
            return reg.showNotification(title, options);
          }
          tryFallback();
          return undefined;
        })
        .catch(() => {
          tryFallback();
        });
    } else {
      tryFallback();
    }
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
