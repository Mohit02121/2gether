export interface DemoReelHandle {
  stream: MediaStream;
  stop: () => void;
}

/**
 * Creates a self-contained 30fps procedural cinema test reel MediaStream
 * using Canvas + Web Audio API so P2P WebRTC streaming and sync can be
 * tested with zero external network or file dependencies.
 */
export function createDemoReelStream(): DemoReelHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');

  let rafId = 0;
  const startTime = performance.now();
  let stopped = false;

  const render = (now: number) => {
    if (stopped || !ctx) return;
    const elapsedSec = (now - startTime) / 1000;

    // Deep studio background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    bgGrad.addColorStop(0, '#0B0C0E');
    bgGrad.addColorStop(0.5, '#151821');
    bgGrad.addColorStop(1, '#0F1117');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle film frame grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let x = 80; x < canvas.width; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 80; y < canvas.height; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Orbiting cinema aperture ring & sync sweep hand
    const cx = canvas.width / 2;
    const cy = canvas.height / 2 - 20;
    const radius = 150;

    ctx.strokeStyle = 'rgba(229, 169, 59, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(244, 244, 245, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 36, 0, Math.PI * 2);
    ctx.stroke();

    // Moving sweep arc
    const angle = (elapsedSec * 1.4) % (Math.PI * 2);
    ctx.strokeStyle = '#E5A93B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, angle, angle + Math.PI * 0.45);
    ctx.stroke();

    // Orbiting sync marker
    const dotX = cx + Math.cos(angle) * radius;
    const dotY = cy + Math.sin(angle) * radius;
    ctx.fillStyle = '#E5A93B';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 7, 0, Math.PI * 2);
    ctx.fill();

    // Center live timecode for visual sync verification across peers
    const mins = Math.floor(elapsedSec / 60)
      .toString()
      .padStart(2, '0');
    const secs = Math.floor(elapsedSec % 60)
      .toString()
      .padStart(2, '0');
    const centis = Math.floor((elapsedSec * 100) % 100)
      .toString()
      .padStart(2, '0');

    ctx.fillStyle = '#F4F4F5';
    ctx.font = '600 52px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${mins}:${secs}.${centis}`, cx, cy);

    // Subtle cinema caption
    ctx.fillStyle = '#9CA3AF';
    ctx.font = '500 18px "DM Sans", sans-serif';
    ctx.fillText('TELEPARTY PLUS · P2P LIVE CALIBRATION REEL', cx, cy + 235);

    // Bottom frame progress bar
    const barW = 540;
    const barX = (canvas.width - barW) / 2;
    const barY = canvas.height - 96;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(barX, barY, barW, 4);
    const loopPct = (elapsedSec % 10) / 10;
    ctx.fillStyle = '#E5A93B';
    ctx.fillRect(barX, barY, barW * loopPct, 4);

    rafId = requestAnimationFrame(render);
  };

  rafId = requestAnimationFrame(render);

  const captureFn =
    canvas.captureStream ||
    (canvas as HTMLCanvasElement & { webkitCaptureStream?: (fps?: number) => MediaStream })
      .webkitCaptureStream;
  if (!captureFn) {
    stopped = true;
    cancelAnimationFrame(rafId);
    throw new Error('Canvas captureStream is not supported on this browser.');
  }
  const canvasStream = captureFn.call(canvas, 30);

  // Add subtle gentle WebAudio sine pulse every 2 seconds so audio track sync works too
  let audioCtx: AudioContext | null = null;
  let pulseTimer: number | null = null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }
      const dest = audioCtx.createMediaStreamDestination();
      const playChime = () => {
        if (!audioCtx || stopped) return;
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume();
        }
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.025, audioCtx.currentTime + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.38);
      };
      pulseTimer = window.setInterval(playChime, 2000);
      dest.stream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
    }
  } catch {
    // AudioContext blocked before gesture; video track still streams cleanly
  }

  return {
    stream: canvasStream,
    stop: () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (pulseTimer !== null) {
        clearInterval(pulseTimer);
      }
      canvasStream.getTracks().forEach((t) => t.stop());
      if (audioCtx) {
        void audioCtx.close();
      }
    },
  };
}
