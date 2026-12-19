import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minus,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { CallParticipant } from '../types/cowatch';

interface CardLayout {
  x: number; // px from left of stage
  y: number; // px from top of stage
  width: number; // px (height derives from 16:9 + header)
  minimized: boolean;
}

const SIZE_PRESETS = [160, 224, 308];
const MIN_WIDTH = 132;
const MAX_WIDTH = 460;

interface FloatingCallCardItemProps {
  participant: CallParticipant;
  layout: CardLayout;
  stageRef: React.RefObject<HTMLDivElement | null>;
  onUpdateLayout: (peerId: string, next: Partial<CardLayout>) => void;
  onToggleMic?: () => void;
  onToggleCam?: () => Promise<void>;
}

const FloatingCallCardItem: React.FC<FloatingCallCardItemProps> = ({
  participant,
  layout,
  stageRef,
  onUpdateLayout,
  onToggleMic,
  onToggleCam,
}) => {
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const dragStateRef = useRef<{
    mode: 'drag' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
  } | null>(null);

  const [audioBlocked, setAudioBlocked] = useState(false);
  const [micSpeaking, setMicSpeaking] = useState(false);

  const trackCount = participant.stream ? participant.stream.getTracks().length : 0;

  useEffect(() => {
    const el = videoElRef.current;
    const stream = participant.stream;
    if (!el) return;

    const tryPlay = () => {
      if (!stream) return;
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.muted = Boolean(participant.isSelf);
      el.play().catch((err) => {
        if (!participant.isSelf && err && err.name === 'NotAllowedError') {
          el.muted = true;
          setAudioBlocked(true);
          void el.play().catch(() => {});
        }
      });
    };

    if (stream) {
      tryPlay();
      stream.addEventListener('addtrack', tryPlay);
      return () => stream.removeEventListener('addtrack', tryPlay);
    }
    el.srcObject = null;
  }, [participant.isSelf, participant.stream, trackCount]);

  useEffect(() => {
    if (!participant.stream || !participant.micOn) {
      setMicSpeaking(false);
      return;
    }
    const audioTracks = participant.stream.getAudioTracks();
    if (audioTracks.length === 0) {
      setMicSpeaking(false);
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let timer = 0;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const src = ctx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const sample = () => {
        analyser.getByteFrequencyData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          if (data[i] > peak) peak = data[i];
        }
        setMicSpeaking(peak > 18);
        timer = window.setTimeout(sample, 160);
      };
      sample();
    } catch {
      // ignore AudioContext restriction
    }

    return () => {
      if (timer) clearTimeout(timer);
      if (ctx) void ctx.close().catch(() => {});
    };
  }, [participant.micOn, participant.stream, trackCount]);

  const handleUnmuteRemote = () => {
    const el = videoElRef.current;
    if (!el) return;
    el.muted = false;
    setAudioBlocked(false);
    void el.play().catch(() => {});
  };

  const clampPosition = (x: number, y: number, w: number) => {
    const stageRect = stageRef.current?.getBoundingClientRect();
    const h = Math.round((w * 9) / 16) + 28;
    if (!stageRect) return { x: Math.max(8, x), y: Math.max(8, y) };
    return {
      x: Math.max(6, Math.min(Math.max(6, stageRect.width - w - 6), x)),
      y: Math.max(6, Math.min(Math.max(6, stageRect.height - h - 6), y)),
    };
  };

  const onHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode: 'drag',
      startX: e.clientX,
      startY: e.clientY,
      origX: layout.x,
      origY: layout.y,
      origW: layout.width,
    };
  };

  const onResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode: 'resize',
      startX: e.clientX,
      startY: e.clientY,
      origX: layout.x,
      origY: layout.y,
      origW: layout.width,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st) return;
    e.stopPropagation();
    if (st.mode === 'drag') {
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      const pos = clampPosition(st.origX + dx, st.origY + dy, layout.width);
      onUpdateLayout(participant.peerId, pos);
    } else {
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      const stageWidth = stageRef.current?.getBoundingClientRect().width || 800;
      const maxAllowed = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, stageWidth - 20));
      const nextW = Math.max(MIN_WIDTH, Math.min(maxAllowed, st.origW + Math.max(dx, dy)));
      const pos = clampPosition(st.origX, st.origY, nextW);
      onUpdateLayout(participant.peerId, { width: Math.round(nextW), x: pos.x, y: pos.y });
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const cycleSize = () => {
    const currentIdx = SIZE_PRESETS.findIndex((p) => Math.abs(p - layout.width) < 35);
    const nextW = SIZE_PRESETS[(currentIdx + 1) % SIZE_PRESETS.length];
    const pos = clampPosition(layout.x, layout.y, nextW);
    onUpdateLayout(participant.peerId, { width: nextW, x: pos.x, y: pos.y });
  };

  const sizeLabel =
    layout.width < 190 ? 'S' : layout.width < 265 ? 'M' : 'L';

  const hasLiveVideo =
    participant.camOn &&
    Boolean(participant.stream && participant.stream.getVideoTracks().length > 0);

  return (
    <>
      {/* Always keep <video> mounted (never display:none) so iPad/iOS keeps playing audio even when minimized */}
      <div
        style={
          layout.minimized
            ? { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none', overflow: 'hidden' }
            : {
                position: 'absolute',
                left: `${layout.x}px`,
                top: `${layout.y}px`,
                width: `${layout.width}px`,
              }
        }
        className={`pointer-events-auto z-30 flex flex-col overflow-hidden rounded-xl border bg-[#0B0C0E]/95 shadow-2xl backdrop-blur-md transition-shadow ${
          micSpeaking
            ? 'border-[#34D399] shadow-[0_0_16px_rgba(52,211,153,0.45)]'
            : 'border-white/[0.18]'
        }`}
      >
        {/* Draggable Top Control Bar */}
        <div
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="flex h-7 cursor-grab touch-none items-center justify-between gap-1.5 border-b border-white/[0.08] bg-[#131519]/95 px-2 text-[11px] active:cursor-grabbing select-none"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: participant.color }}
            />
            <span className="truncate font-semibold text-[#F4F4F5]">
              {participant.isSelf ? 'You' : participant.name}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={cycleSize}
              title="Resize card (S / M / L)"
              aria-label={`Resize ${participant.name} card`}
              className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#E5A93B] hover:bg-white/[0.1] cursor-pointer"
            >
              {sizeLabel}
            </button>
            <button
              type="button"
              onClick={() => onUpdateLayout(participant.peerId, { minimized: true })}
              title="Minimize card"
              aria-label={`Minimize ${participant.name} card`}
              className="rounded p-0.5 text-[#9CA3AF] hover:bg-white/[0.1] hover:text-[#F4F4F5] cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Video Frame */}
        <div className="relative aspect-video w-full bg-[#090A0D]">
          <video
            ref={videoElRef}
            data-call-video-peer={participant.peerId}
            playsInline
            webkit-playsinline="true"
            autoPlay
            muted={Boolean(participant.isSelf)}
            className={`h-full w-full object-cover ${
              participant.isSelf ? 'scale-x-[-1]' : ''
            } ${hasLiveVideo ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'}`}
          />

          {!hasLiveVideo && (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#101217]">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-[#0B0C0E]"
                style={{ backgroundColor: participant.color }}
              >
                {participant.name.slice(0, 2).toUpperCase()}
              </div>
              <span className="text-[10px] text-[#9CA3AF]">Camera off</span>
            </div>
          )}

          {audioBlocked && !participant.isSelf && !layout.minimized && (
            <button
              type="button"
              onClick={handleUnmuteRemote}
              className="absolute inset-x-2 top-2 z-10 inline-flex items-center justify-center gap-1 rounded bg-[#E5A93B] px-2 py-1 text-[10px] font-semibold text-[#0B0C0E] cursor-pointer"
            >
              <Volume2 className="h-3 w-3" />
              <span>Tap for audio</span>
            </button>
          )}

          {/* Bottom Controls Overlay */}
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2 py-1.5">
            <div className="flex items-center gap-1">
              {participant.isSelf && onToggleMic ? (
                <button
                  type="button"
                  onClick={onToggleMic}
                  aria-label={participant.micOn ? 'Mute mic' : 'Unmute mic'}
                  className={`rounded p-1 cursor-pointer ${
                    participant.micOn
                      ? 'bg-black/45 text-[#F4F4F5] hover:bg-black/70'
                      : 'bg-[#DC2626]/80 text-white'
                  }`}
                >
                  {participant.micOn ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
                </button>
              ) : (
                <span className="inline-flex items-center text-[10px]">
                  {participant.micOn ? (
                    <Mic className={`h-3 w-3 ${micSpeaking ? 'text-[#34D399]' : 'text-[#F4F4F5]'}`} />
                  ) : (
                    <MicOff className="h-3 w-3 text-[#FCA5A5]" />
                  )}
                </span>
              )}

              {participant.isSelf && onToggleCam && (
                <button
                  type="button"
                  onClick={() => void onToggleCam()}
                  aria-label={participant.camOn ? 'Turn off camera' : 'Turn on camera'}
                  className={`rounded p-1 cursor-pointer ${
                    participant.camOn
                      ? 'bg-black/45 text-[#F4F4F5] hover:bg-black/70'
                      : 'bg-[#DC2626]/80 text-white'
                  }`}
                >
                  {participant.camOn ? <Video className="h-3 w-3" /> : <VideoOff className="h-3 w-3" />}
                </button>
              )}
            </div>

            {/* Bottom-right drag-to-resize grip */}
            <div
              onPointerDown={onResizePointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              title="Drag to resize"
              aria-label={`Drag to resize ${participant.name} card`}
              className="flex h-5 w-5 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-[#D1D5DB] hover:text-[#E5A93B]"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

interface FloatingCallCardsProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  selfId: string;
  selfColor: string;
  displayName: string;
  localCallStream: MediaStream | null;
  isInCall: boolean;
  isCamOn: boolean;
  isMicOn: boolean;
  remoteCallParticipants: CallParticipant[];
  onToggleMic: () => void;
  onToggleCam: () => Promise<void>;
}

export const FloatingCallCards: React.FC<FloatingCallCardsProps> = ({
  stageRef,
  selfId,
  selfColor,
  displayName,
  localCallStream,
  isInCall,
  isCamOn,
  isMicOn,
  remoteCallParticipants,
  onToggleMic,
  onToggleCam,
}) => {
  const [layouts, setLayouts] = useState<Record<string, CardLayout>>({});

  const allParticipants: CallParticipant[] = [
    ...(isInCall
      ? [
          {
            peerId: selfId,
            name: displayName,
            color: selfColor,
            camOn: isCamOn,
            micOn: isMicOn,
            active: true,
            stream: localCallStream,
            isSelf: true,
          },
        ]
      : []),
    ...remoteCallParticipants,
  ];

  // Auto-assign clean non-overlapping initial positions for new participants
  useEffect(() => {
    if (allParticipants.length === 0) return;
    setLayouts((prev) => {
      let changed = false;
      const next = { ...prev };
      const stageRect = stageRef.current?.getBoundingClientRect();
      const stageW = stageRect?.width || 760;
      const stageH = stageRect?.height || 430;
      const defaultW = stageW < 420 ? 114 : stageW < 560 ? 138 : 204;
      const defaultH = Math.round((defaultW * 9) / 16) + 28;

      allParticipants.forEach((p, idx) => {
        if (!next[p.peerId]) {
          changed = true;
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          const x = Math.max(6, stageW - (col + 1) * (defaultW + 8));
          const y = Math.max(6, stageH - (row + 1) * (defaultH + 8));
          next[p.peerId] = { x, y, width: defaultW, minimized: false };
        }
      });
      return changed ? next : prev;
    });
  }, [allParticipants.map((p) => p.peerId).join(','), stageRef]);

  // Re-clamp all floating call cards when phone rotates or stage height/width changes
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || typeof ResizeObserver === 'undefined') return;

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 120 || rect.height < 80) return;
      setLayouts((prev) => {
        let changed = false;
        const next: Record<string, CardLayout> = {};
        const maxW = Math.max(108, rect.width - 12);
        for (const [id, lay] of Object.entries(prev)) {
          const w = Math.min(lay.width, maxW);
          const h = Math.round((w * 9) / 16) + 28;
          const x = Math.max(6, Math.min(Math.max(6, rect.width - w - 6), lay.x));
          const y = Math.max(6, Math.min(Math.max(6, rect.height - h - 6), lay.y));
          if (w !== lay.width || x !== lay.x || y !== lay.y) {
            changed = true;
          }
          next[id] = { ...lay, width: w, x, y };
        }
        return changed ? next : prev;
      });
    });

    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [stageRef]);

  if (allParticipants.length === 0) return null;

  const updateLayout = (peerId: string, patch: Partial<CardLayout>) => {
    setLayouts((prev) => {
      const current = prev[peerId] || { x: 16, y: 16, width: 204, minimized: false };
      return { ...prev, [peerId]: { ...current, ...patch } };
    });
  };

  const minimizedParticipants = allParticipants.filter((p) => layouts[p.peerId]?.minimized);

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {/* Minimized Call Card Pills Dock */}
      {minimizedParticipants.length > 0 && (
        <div className="pointer-events-auto absolute top-3 left-3 z-40 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-24px)]">
          {minimizedParticipants.map((p) => (
            <button
              key={p.peerId}
              type="button"
              onClick={() => updateLayout(p.peerId, { minimized: false })}
              title={`Restore ${p.name}'s video card`}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.18] bg-[#0B0C0E]/92 px-2.5 py-1.5 text-[11px] font-medium text-[#F4F4F5] shadow-lg backdrop-blur-md hover:border-[#E5A93B] cursor-pointer"
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: p.color }}
              />
              <span className="max-w-[90px] truncate">{p.isSelf ? 'You' : p.name}</span>
              {p.micOn ? (
                <Mic className="h-3 w-3 text-[#34D399]" />
              ) : (
                <MicOff className="h-3 w-3 text-[#FCA5A5]" />
              )}
              <Maximize2 className="h-3 w-3 text-[#E5A93B]" />
            </button>
          ))}
        </div>
      )}

      {/* Draggable / Resizable Video Call Cards */}
      {allParticipants.map((p) => {
        const layout = layouts[p.peerId] || { x: 16, y: 16, width: 204, minimized: false };
        return (
          <FloatingCallCardItem
            key={p.peerId}
            participant={p}
            layout={layout}
            stageRef={stageRef}
            onUpdateLayout={updateLayout}
            onToggleMic={p.isSelf ? onToggleMic : undefined}
            onToggleCam={p.isSelf ? onToggleCam : undefined}
          />
        );
      })}
    </div>
  );
};
