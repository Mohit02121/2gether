import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Link2,
  Maximize2,
  MonitorUp,
  Pause,
  PhoneOff,
  PictureInPicture2,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Timer,
  Tv,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { downloadNetflixExtensionZip } from '../lib/netflixExtensionZip';
import {
  extractStreamingWatchInfo,
  isStreamingMode,
  STREAMING_PLATFORM_META,
} from '../lib/streaming';
import {
  CallParticipant,
  ChatMessage,
  ControlPolicy,
  MediaDescriptor,
  PeerInfo,
  PeerRole,
  ReactionBurst,
} from '../types/cowatch';
import { FloatingCallCards } from './FloatingCallCards';

interface VideoStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  media: MediaDescriptor;
  remoteMediaStream: MediaStream | null;
  localBroadcastStream: MediaStream | null;
  canControlPlayback: boolean;
  role: PeerRole;
  roomActive?: boolean;
  roomCode?: string;
  controlPolicy?: ControlPolicy;
  peers?: PeerInfo[];
  inviteUrl?: string;
  reactions: ReactionBurst[];
  messages?: ChatMessage[];
  roomName?: string;
  peerCount?: number;
  onEmitSync: (
    action: 'play' | 'pause' | 'seek' | 'rate' | 'cue',
    overrideState?: { isPlaying: boolean; currentTime: number; playbackRate: number }
  ) => void;
  onExternalPlaybackSnapshot?: (snap: {
    isPlaying?: boolean;
    currentTime?: number;
    playbackRate?: number;
  }) => void;
  onStreamingWidgetState?: (active: boolean) => void;
  remoteSyncCommand: {
    isPlaying: boolean;
    currentTime: number;
    playbackRate: number;
    action: string;
    nonce: number;
  } | null;
  onSendReaction: (emoji: string) => void;
  onSendChat?: (text: string) => void;
  onCreatePartyFromNetflix?: (url: string, title?: string) => Promise<void>;
  onUpdateControlPolicy?: (policy: ControlPolicy) => void;
  onLoadUrl: (url: string, title?: string) => Promise<void>;
  onLoadFile: (file: File) => Promise<void>;
  onStartScreenShare: () => Promise<void>;
  onStartDemoReel: () => Promise<void>;
  onBroadcastFileStream: () => Promise<void>;
  onStopBroadcast: () => Promise<void>;
  onOpenConnect: () => void;
  showMediaChooser: boolean;
  setShowMediaChooser: (open: boolean) => void;
  isInCall: boolean;
  selfId?: string;
  selfColor?: string;
  displayName?: string;
  localCallStream?: MediaStream | null;
  isCamOn?: boolean;
  isMicOn?: boolean;
  remoteCallParticipants?: CallParticipant[];
  onToggleMic?: () => void;
  onToggleCam?: () => Promise<void>;
  onStartCall?: (withVideo: boolean) => Promise<void>;
  onLeaveCall?: () => Promise<void>;
  callError?: string | null;
  onDismissCallError?: () => void;
  onToggleVideoCallQuick: () => void;
}

const REACTION_EMOJIS = ['👏', '😂', '😮', '🔥', '❤️'];

function detectUrlPreview(raw: string): { label: string; color: string; hint: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const stream = extractStreamingWatchInfo(trimmed);
  if (stream) {
    const meta = STREAMING_PLATFORM_META[stream.platform];
    return {
      label: `${meta.label} detected`,
      color: meta.accentColor,
      hint: 'Auto-links with cowatch Extension on desktop or 3-2-1 Sync Cue on iPad.',
    };
  }
  if (/youtube\.com|youtu\.be/i.test(trimmed)) {
    return {
      label: 'YouTube detected',
      color: '#FF0000',
      hint: 'Plays embedded right inside the cowatch stage in sync.',
    };
  }
  try {
    new URL(trimmed);
    return {
      label: 'Direct Video URL',
      color: '#E5A93B',
      hint: 'Plays directly with frame-accurate WebRTC sync.',
    };
  } catch {
    return null;
  }
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  videoRef,
  media,
  remoteMediaStream,
  localBroadcastStream,
  canControlPlayback,
  role,
  roomActive = false,
  roomCode = '',
  controlPolicy = 'everyone',
  peers = [],
  inviteUrl = '',
  reactions,
  messages = [],
  roomName = 'cowatch',
  peerCount = 1,
  onEmitSync,
  onExternalPlaybackSnapshot,
  onStreamingWidgetState,
  remoteSyncCommand,
  onSendReaction,
  onSendChat,
  onCreatePartyFromNetflix,
  onUpdateControlPolicy,
  onLoadUrl,
  onLoadFile,
  onStartScreenShare,
  onStartDemoReel,
  onBroadcastFileStream,
  onStopBroadcast,
  onOpenConnect,
  showMediaChooser,
  setShowMediaChooser,
  isInCall,
  selfId = 'self',
  selfColor = '#E5A93B',
  displayName = 'You',
  localCallStream = null,
  isCamOn = false,
  isMicOn = false,
  remoteCallParticipants = [],
  onToggleMic = () => {},
  onToggleCam = async () => {},
  onStartCall,
  onLeaveCall,
  callError,
  onDismissCallError,
  onToggleVideoCallQuick,
}) => {
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const youtubeIframeRef = useRef<HTMLIFrameElement>(null);
  const lastRemoteYouTubeAtRef = useRef<number>(0);
  const lastYouTubeStateRef = useRef<number>(-1);
  const currentTimeRef = useRef<number>(0);
  const playbackRateRef = useRef<number>(1);
  const suppressAutoLoadSyncUntilRef = useRef<number>(0);
  const lastForwardedReactionIdRef = useRef<string | null>(null);
  const triggerFramePumpRef = useRef<(() => void) | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [urlInput, setUrlInput] = useState('');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [needsUnmuteTap, setNeedsUnmuteTap] = useState(false);
  const [netflixExtConnected, setNetflixExtConnected] = useState(false);
  const [netflixTabOpen, setNetflixTabOpen] = useState(false);
  const [netflixDetectedTitle, setNetflixDetectedTitle] = useState<string>('');
  const [syncCueBanner, setSyncCueBanner] = useState<string | null>(null);
  const [cueTimeInput, setCueTimeInput] = useState<string>('00:00');
  const [soundAlerts, setSoundAlerts] = useState<boolean>(true);
  const [copiedChromeSettings, setCopiedChromeSettings] = useState(false);
  const [copiedHttpsCmd, setCopiedHttpsCmd] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const activeStream = remoteMediaStream || localBroadcastStream;
  const isLiveStream = Boolean(activeStream);
  const isYouTube = media.mode === 'youtube' && Boolean(media.url);
  const activeStreamingPlatform = isStreamingMode(media.mode) ? media.mode : null;
  const isNetflix = Boolean(activeStreamingPlatform);
  const platformMeta = activeStreamingPlatform
    ? STREAMING_PLATFORM_META[activeStreamingPlatform]
    : STREAMING_PLATFORM_META.netflix;

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);
  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  const supportsScreenShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  const supportsCaptureStream = (() => {
    const v = videoRef.current as (HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    }) | null;
    if (!v) {
      return typeof HTMLVideoElement !== 'undefined' && 'captureStream' in HTMLVideoElement.prototype;
    }
    return typeof v.captureStream === 'function' || typeof v.mozCaptureStream === 'function';
  })();

  const sendYouTubeCommand = (func: string, args: unknown[] = []) => {
    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  };

  const getAndroidBridge = () =>
    (window as unknown as {
      CowatchAndroid?: {
        sendSyncCommand?: (json: string) => void;
        duckMedia?: (factor: number, durationMs: number) => void;
        openStreamUrl?: (url: string) => void;
        isAndroidNative?: () => boolean;
      };
    }).CowatchAndroid;

  const sendNetflixCommand = (command: {
    action?: string;
    isPlaying?: boolean;
    currentTime?: number;
    playbackRate?: number;
  }) => {
    const androidBridge = getAndroidBridge();
    if (androidBridge?.sendSyncCommand) {
      try {
        androidBridge.sendSyncCommand(JSON.stringify(command));
      } catch {
        // ignore native bridge errors
      }
    }
    window.postMessage(
      {
        channel: 'cowatch-bridge',
        dir: 'app-to-ext',
        type: 'SYNC_CMD',
        command,
      },
      '*'
    );
  };

  const playBeep = (freq: number, durationMs = 110) => {
    if (!soundAlerts) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
    } catch {
      // ignore AudioContext restriction
    }
  };

  const parseTimestampInput = (raw: string): number => {
    const parts = raw.trim().split(':').map((n) => Number(n));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return currentTime;
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return currentTime;
  };

  const startSyncCueCountdown = (targetTime: number) => {
    setCurrentTime(targetTime);
    setSyncCueBanner(`3 · Scrub ${platformMeta.shortLabel} to ${formatTime(targetTime)}`);
    playBeep(440, 100);
    window.setTimeout(() => {
      setSyncCueBanner(`2 · Ready at ${formatTime(targetTime)}...`);
      playBeep(440, 100);
    }, 1000);
    window.setTimeout(() => {
      setSyncCueBanner('1 · Finger on Play...');
      playBeep(440, 100);
    }, 2000);
    window.setTimeout(() => {
      setSyncCueBanner(`GO! Tap Play on ${platformMeta.shortLabel} now (${formatTime(targetTime)})`);
      playBeep(880, 220);
      setIsPlaying(true);
      window.setTimeout(() => setSyncCueBanner(null), 3500);
    }, 3000);
  };

  const handleStartSyncCue = () => {
    if (!canControlPlayback) return;
    const parsedTime = parseTimestampInput(cueTimeInput);
    setCurrentTime(parsedTime);
    setCueTimeInput(formatTime(parsedTime));
    onEmitSync('cue', {
      isPlaying: true,
      currentTime: parsedTime,
      playbackRate,
    });
    startSyncCueCountdown(parsedTime);
  };

  // Build and push full party state into the docked Netflix sidebar
  const pushOverlayState = () => {
    window.postMessage(
      {
        channel: 'cowatch-bridge',
        dir: 'app-to-ext',
        type: 'OVERLAY_STATE',
        state: {
          roomName,
          roomActive,
          roomCode,
          role,
          controlPolicy,
          peerCount,
          inviteUrl,
          platform: activeStreamingPlatform || 'netflix',
          selfId,
          peers: peers.map((p) => ({
            id: p.id,
            name: p.name,
            color: p.color,
            role: p.role,
            connectionState: p.connectionState,
            rttMs: p.rttMs,
          })),
          messages: messages.slice(-40).map((m) => ({
            id: m.id,
            senderId: m.senderId,
            senderName: m.senderName,
            senderColor: m.senderColor,
            text: m.text,
            timestamp: m.timestamp,
            isSystem: m.isSystem,
          })),
        },
      },
      '*'
    );
  };

  // Mark document for Netflix Sync Bridge extension & listen to extension events
  useEffect(() => {
    document.documentElement.dataset.cowatch = '1';

    const pingExtension = () => {
      window.postMessage({ channel: 'cowatch-bridge', dir: 'app-to-ext', type: 'PING' }, '*');
    };

    const onBridgeMessage = (ev: MessageEvent) => {
      if (ev.source !== window || !ev.data || ev.data.channel !== 'cowatch-bridge') return;
      if (ev.data.dir !== 'ext-to-app') return;

      if (ev.data.type === 'BRIDGE_STATUS' && ev.data.status) {
        const watchOpen = Boolean(ev.data.status.netflixWatchOpen);
        setNetflixExtConnected(true);
        setNetflixTabOpen(Boolean(ev.data.status.netflixOpen));
        if (onStreamingWidgetState) onStreamingWidgetState(watchOpen);
        pushOverlayState();
        if (triggerFramePumpRef.current) triggerFramePumpRef.current();
      }

      if (ev.data.type === 'NETFLIX_REQUEST_STATE') {
        setNetflixExtConnected(true);
        setNetflixTabOpen(true);
        if (onStreamingWidgetState) onStreamingWidgetState(true);
        pushOverlayState();
        const snap = bridgeCallStateRef.current;
        window.postMessage(
          {
            channel: 'cowatch-bridge',
            dir: 'app-to-ext',
            type: 'CALL_STATE',
            isInCall: snap.isInCall,
            participants: snap.participants.map((p) => ({
              peerId: p.peerId,
              name: p.name,
              color: p.color,
              camOn: p.camOn,
              micOn: p.micOn,
              isSelf: Boolean(p.isSelf),
            })),
          },
          '*'
        );
        if (triggerFramePumpRef.current) triggerFramePumpRef.current();
      }

      if (ev.data.type === 'NETFLIX_CHAT_SEND' && typeof ev.data.text === 'string' && onSendChat) {
        onSendChat(ev.data.text);
      }

      if (ev.data.type === 'NETFLIX_REACTION_SEND' && typeof ev.data.emoji === 'string') {
        onSendReaction(ev.data.emoji);
      }

      if (ev.data.type === 'NETFLIX_POLICY_TOGGLE' && onUpdateControlPolicy) {
        const nextPolicy = ev.data.controlPolicy === 'host-only' ? 'host-only' : 'everyone';
        onUpdateControlPolicy(nextPolicy);
      }

      if (ev.data.type === 'NETFLIX_CALL_ACTION' && typeof ev.data.action === 'string') {
        const act = ev.data.action;
        if (act === 'toggle-mic') {
          onToggleMic();
        } else if (act === 'toggle-cam') {
          void onToggleCam();
        } else if (act === 'join-video' && !isInCall && onStartCall) {
          void onStartCall(true).catch(() => {});
        } else if (act === 'join-voice' && !isInCall && onStartCall) {
          void onStartCall(false).catch(() => {});
        } else if (act === 'leave' && isInCall && onLeaveCall) {
          void onLeaveCall();
        }
      }

      if (ev.data.type === 'NETFLIX_CREATE_PARTY') {
        setNetflixExtConnected(true);
        setNetflixTabOpen(true);
        const detectedFromUrl = typeof ev.data.url === 'string' ? extractStreamingWatchInfo(ev.data.url) : null;
        const url = typeof ev.data.url === 'string' && ev.data.url ? ev.data.url : 'https://www.netflix.com';
        const title =
          typeof ev.data.title === 'string' && ev.data.title
            ? ev.data.title
            : detectedFromUrl
              ? `${detectedFromUrl.label} Watch Party`
              : 'Streaming Watch Party';
        if (onCreatePartyFromNetflix) {
          void onCreatePartyFromNetflix(url, title);
        } else {
          void onLoadUrl(url, title);
          onOpenConnect();
        }
      }

      if (ev.data.type === 'NETFLIX_RESYNC') {
        setNetflixExtConnected(true);
        setNetflixTabOpen(true);
        const targetTime = typeof ev.data.currentTime === 'number' ? ev.data.currentTime : currentTimeRef.current;
        const targetPlaying = typeof ev.data.isPlaying === 'boolean' ? ev.data.isPlaying : false;
        const targetRate = typeof ev.data.playbackRate === 'number' ? ev.data.playbackRate : playbackRateRef.current;
        if (!isNetflix && typeof ev.data.url === 'string' && extractStreamingWatchInfo(ev.data.url)) {
          void onLoadUrl(ev.data.url, ev.data.title);
        }
        if (canControlPlayback) {
          onEmitSync('seek', {
            isPlaying: targetPlaying,
            currentTime: targetTime,
            playbackRate: targetRate,
          });
        }
      }

      if (ev.data.type === 'NETFLIX_EVENT' && ev.data.event) {
        setNetflixExtConnected(true);
        setNetflixTabOpen(true);
        const evt = ev.data.event as {
          action?: 'play' | 'pause' | 'seek' | 'rate' | 'tick';
          isPlaying?: boolean;
          currentTime?: number;
          duration?: number;
          playbackRate?: number;
          title?: string;
          url?: string;
        };
        if (evt.title && evt.title.trim()) {
          setNetflixDetectedTitle(evt.title.trim());
        }
        if (typeof evt.currentTime === 'number' && Number.isFinite(evt.currentTime)) {
          setCurrentTime(evt.currentTime);
        }
        if (typeof evt.duration === 'number' && evt.duration > 0) {
          setDuration(evt.duration);
        }
        if (typeof evt.isPlaying === 'boolean') {
          setIsPlaying(evt.isPlaying);
        }
        if (typeof evt.playbackRate === 'number') {
          setPlaybackRate(evt.playbackRate);
        }

        if (onExternalPlaybackSnapshot) {
          onExternalPlaybackSnapshot({
            isPlaying: typeof evt.isPlaying === 'boolean' ? evt.isPlaying : undefined,
            currentTime:
              typeof evt.currentTime === 'number' && Number.isFinite(evt.currentTime)
                ? evt.currentTime
                : undefined,
            playbackRate: typeof evt.playbackRate === 'number' ? evt.playbackRate : undefined,
          });
        }

        const detectedStream = evt.url ? extractStreamingWatchInfo(evt.url) : null;

        // Auto-activate streaming mode if user presses play/pause/seek on Netflix/Prime/Hotstar while no media is loaded
        if (
          media.mode === 'none' &&
          detectedStream &&
          evt.action &&
          evt.action !== 'tick'
        ) {
          void onLoadUrl(evt.url!, evt.title || detectedStream.label);
        }

        if (
          (isNetflix || (media.mode === 'none' && Boolean(detectedStream))) &&
          canControlPlayback &&
          evt.action &&
          evt.action !== 'tick' &&
          typeof evt.isPlaying === 'boolean' &&
          typeof evt.currentTime === 'number'
        ) {
          onEmitSync(evt.action, {
            isPlaying: evt.isPlaying,
            currentTime: evt.currentTime,
            playbackRate: evt.playbackRate || playbackRateRef.current,
          });
        }
      }
    };

    const win = window as unknown as {
      __COWATCH_ANDROID_EVENT__?: (evt: {
        action?: 'play' | 'pause' | 'seek' | 'rate' | 'tick';
        isPlaying?: boolean;
        currentTime?: number;
        duration?: number;
        playbackRate?: number;
        title?: string;
        url?: string;
      }) => void;
    };

    const androidBridge = getAndroidBridge();
    if (androidBridge?.isAndroidNative?.()) {
      setNetflixExtConnected(true);
      setNetflixTabOpen(true);
      if (onStreamingWidgetState) onStreamingWidgetState(true);
    }

    win.__COWATCH_ANDROID_EVENT__ = (evt) => {
      if (!evt || typeof evt !== 'object') return;
      setNetflixExtConnected(true);
      setNetflixTabOpen(true);
      window.postMessage(
        {
          channel: 'cowatch-bridge',
          dir: 'ext-to-app',
          type: 'NETFLIX_EVENT',
          event: evt,
        },
        '*'
      );
    };

    window.addEventListener('message', onBridgeMessage);
    return () => {
      window.removeEventListener('message', onBridgeMessage);
      delete win.__COWATCH_ANDROID_EVENT__;
    };
  }, [
    canControlPlayback,
    controlPolicy,
    inviteUrl,
    isInCall,
    isNetflix,
    media.mode,
    messages,
    onCreatePartyFromNetflix,
    onEmitSync,
    onExternalPlaybackSnapshot,
    onLeaveCall,
    onLoadUrl,
    onOpenConnect,
    onSendChat,
    onSendReaction,
    onStartCall,
    onStreamingWidgetState,
    onToggleCam,
    onToggleMic,
    onUpdateControlPolicy,
    peerCount,
    peers,
    role,
    roomActive,
    roomCode,
    roomName,
  ]);

  // Keep extension bridge alive with a steady ping timer that doesn't reset on every chat message
  useEffect(() => {
    const pingExtension = () => {
      window.postMessage({ channel: 'cowatch-bridge', dir: 'app-to-ext', type: 'PING' }, '*');
    };
    pingExtension();
    const pingTimer = window.setInterval(pingExtension, isNetflix ? 2500 : 5000);
    return () => window.clearInterval(pingTimer);
  }, [isNetflix]);

  // Forward live room chat, peer roster, room code & status into Netflix sidebar whenever updated
  useEffect(() => {
    if (!netflixExtConnected) return;
    pushOverlayState();
  }, [
    controlPolicy,
    inviteUrl,
    messages,
    netflixExtConnected,
    peerCount,
    peers,
    role,
    roomActive,
    roomCode,
    roomName,
    selfId,
    activeStreamingPlatform,
  ]);

  // Forward incoming emoji reactions directly onto the Netflix video tab HUD
  useEffect(() => {
    if (!netflixExtConnected || reactions.length === 0) return;
    const newest = reactions[reactions.length - 1];
    if (newest.id === lastForwardedReactionIdRef.current) return;
    lastForwardedReactionIdRef.current = newest.id;
    window.postMessage(
      {
        channel: 'cowatch-bridge',
        dir: 'app-to-ext',
        type: 'REACTION_OUT',
        reaction: { emoji: newest.emoji, senderName: newest.senderName },
      },
      '*'
    );
  }, [netflixExtConnected, reactions]);

  // Keep latest call participants in a ref so the background Worker frame loop never restarts on every state tick
  const bridgeCallStateRef = useRef<{
    isInCall: boolean;
    participants: CallParticipant[];
  }>({ isInCall: false, participants: [] });

  useEffect(() => {
    const list: CallParticipant[] = [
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
    bridgeCallStateRef.current = { isInCall, participants: list };

    if (!netflixExtConnected) return;
    window.postMessage(
      {
        channel: 'cowatch-bridge',
        dir: 'app-to-ext',
        type: 'CALL_STATE',
        isInCall,
        participants: list.map((p) => ({
          peerId: p.peerId,
          name: p.name,
          color: p.color,
          camOn: p.camOn,
          micOn: p.micOn,
          isSelf: Boolean(p.isSelf),
        })),
      },
      '*'
    );
  }, [
    displayName,
    isCamOn,
    isInCall,
    isMicOn,
    localCallStream,
    netflixExtConnected,
    remoteCallParticipants,
    selfColor,
    selfId,
  ]);

  // Stream live compact JPEG frames (+ voice level) from cowatch tab to the Netflix/Prime/Hotstar widget
  // Uses a tiny Web Worker interval so Chrome does NOT throttle frames while the cowatch tab is in the background
  useEffect(() => {
    if (!netflixExtConnected) return;
    const hasParticipants = isInCall || remoteCallParticipants.length > 0;
    if (!hasParticipants) return;

    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 108;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Offscreen DOM-mounted container so Chrome keeps decoding fallback <video> elements in background tabs
    const fallbackBox = document.createElement('div');
    fallbackBox.setAttribute('aria-hidden', 'true');
    fallbackBox.style.position = 'fixed';
    fallbackBox.style.left = '-9999px';
    fallbackBox.style.top = '0';
    fallbackBox.style.width = '4px';
    fallbackBox.style.height = '4px';
    fallbackBox.style.opacity = '0.001';
    fallbackBox.style.pointerEvents = 'none';
    fallbackBox.style.overflow = 'hidden';
    document.body.appendChild(fallbackBox);

    const videoMap = new Map<string, { el: HTMLVideoElement; stream: MediaStream | null }>();
    const analyserMap = new Map<
      string,
      {
        trackId: string;
        audioCtx: AudioContext;
        analyser: AnalyserNode;
        data: Uint8Array<ArrayBuffer>;
      }
    >();

    const cleanupParticipantResources = (activeIds: Set<string>) => {
      for (const [id, entry] of videoMap.entries()) {
        if (!activeIds.has(id)) {
          entry.el.pause();
          entry.el.srcObject = null;
          entry.el.remove();
          videoMap.delete(id);
        }
      }
      for (const [id, entry] of analyserMap.entries()) {
        if (!activeIds.has(id)) {
          void entry.audioCtx.close().catch(() => {});
          analyserMap.delete(id);
        }
      }
    };

    const sampleSpeaking = (p: CallParticipant): boolean => {
      if (!p.stream || !p.micOn) return false;
      const track = p.stream.getAudioTracks()[0];
      if (!track || track.readyState !== 'live') return false;
      let entry = analyserMap.get(p.peerId);
      if (!entry || entry.trackId !== track.id) {
        if (entry) {
          void entry.audioCtx.close().catch(() => {});
        }
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return false;
          const audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
          const src = audioCtx.createMediaStreamSource(new MediaStream([track]));
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          entry = {
            trackId: track.id,
            audioCtx,
            analyser,
            data: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
          };
          analyserMap.set(p.peerId, entry);
        } catch {
          return false;
        }
      }
      try {
        entry.analyser.getByteFrequencyData(entry.data);
        let peak = 0;
        for (let i = 0; i < entry.data.length; i++) {
          if (entry.data[i] > peak) peak = entry.data[i];
        }
        return peak > 18;
      } catch {
        return false;
      }
    };

    const pumpFrames = () => {
      const snap = bridgeCallStateRef.current;
      const activeIds = new Set<string>();
      const payload: Array<{
        peerId: string;
        name: string;
        color: string;
        camOn: boolean;
        micOn: boolean;
        isSelf: boolean;
        speaking: boolean;
        frame: string | null;
      }> = [];

      for (const p of snap.participants) {
        activeIds.add(p.peerId);
        let frame: string | null = null;
        const hasVideoTrack =
          p.camOn && Boolean(p.stream && p.stream.getVideoTracks().some((t) => t.readyState === 'live'));

        if (hasVideoTrack && p.stream) {
          // Prefer the live DOM-mounted <video> from FloatingCallCards to avoid duplicate decoders and background throttling
          let el = document.querySelector(
            `video[data-call-video-peer="${CSS.escape ? CSS.escape(p.peerId) : p.peerId}"]`
          ) as HTMLVideoElement | null;

          if (!el || el.srcObject !== p.stream) {
            let vEntry = videoMap.get(p.peerId);
            if (!vEntry) {
              const hiddenEl = document.createElement('video');
              hiddenEl.muted = true;
              hiddenEl.playsInline = true;
              hiddenEl.autoplay = true;
              hiddenEl.style.width = '4px';
              hiddenEl.style.height = '4px';
              fallbackBox.appendChild(hiddenEl);
              vEntry = { el: hiddenEl, stream: null };
              videoMap.set(p.peerId, vEntry);
            }
            if (vEntry.stream !== p.stream) {
              vEntry.stream = p.stream;
              vEntry.el.srcObject = p.stream;
              void vEntry.el.play().catch(() => {});
            }
            el = vEntry.el;
          }

          if (el && el.readyState >= 2 && el.videoWidth > 0 && el.videoHeight > 0) {
            try {
              const targetRatio = canvas.width / canvas.height;
              const srcRatio = el.videoWidth / el.videoHeight;
              let sx = 0;
              let sy = 0;
              let sw = el.videoWidth;
              let sh = el.videoHeight;
              if (srcRatio > targetRatio) {
                sw = el.videoHeight * targetRatio;
                sx = (el.videoWidth - sw) / 2;
              } else {
                sh = el.videoWidth / targetRatio;
                sy = (el.videoHeight - sh) / 2;
              }
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.save();
              if (p.isSelf) {
                ctx.translate(canvas.width, 0);
                ctx.scale(-1, 1);
              }
              ctx.drawImage(el, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
              ctx.restore();
              frame = canvas.toDataURL('image/jpeg', 0.5);
            } catch {
              frame = null;
            }
          }
        }

        payload.push({
          peerId: p.peerId,
          name: p.name,
          color: p.color,
          camOn: hasVideoTrack,
          micOn: p.micOn,
          isSelf: Boolean(p.isSelf),
          speaking: sampleSpeaking(p),
          frame,
        });
      }

      cleanupParticipantResources(activeIds);

      window.postMessage(
        {
          channel: 'cowatch-bridge',
          dir: 'app-to-ext',
          type: 'CALL_FRAME',
          isInCall: snap.isInCall,
          participants: payload,
        },
        '*'
      );
    };

    triggerFramePumpRef.current = pumpFrames;
    pumpFrames();

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let fallbackTimer: number | null = null;

    try {
      const code = 'const id = setInterval(() => postMessage(1), 180); onmessage = () => clearInterval(id);';
      workerUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
      worker = new Worker(workerUrl);
      worker.onmessage = pumpFrames;
    } catch {
      fallbackTimer = window.setInterval(pumpFrames, 200);
    }

    return () => {
      if (triggerFramePumpRef.current === pumpFrames) {
        triggerFramePumpRef.current = null;
      }
      if (worker) {
        worker.postMessage('stop');
        worker.terminate();
      }
      if (workerUrl) URL.revokeObjectURL(workerUrl);
      if (fallbackTimer !== null) window.clearInterval(fallbackTimer);
      cleanupParticipantResources(new Set());
      fallbackBox.remove();
    };
  }, [isInCall, netflixExtConnected, remoteCallParticipants.length]);

  // Tick local Netflix remote clock when in Sync Cue mode without extension
  useEffect(() => {
    if (!isNetflix || !isPlaying || netflixExtConnected) return;
    const timer = window.setInterval(() => {
      setCurrentTime((t) => t + playbackRateRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [isNetflix, isPlaying, netflixExtConnected]);

  // Apply remote sync commands to YouTube iframe or Netflix Bridge Extension
  useEffect(() => {
    if (!remoteSyncCommand) return;
    if (isYouTube) {
      lastRemoteYouTubeAtRef.current = performance.now();
      sendYouTubeCommand('seekTo', [remoteSyncCommand.currentTime, true]);
      if (remoteSyncCommand.isPlaying) {
        lastYouTubeStateRef.current = 1;
        sendYouTubeCommand('playVideo');
        setIsPlaying(true);
      } else {
        lastYouTubeStateRef.current = 2;
        sendYouTubeCommand('pauseVideo');
        setIsPlaying(false);
      }
    } else if (isNetflix) {
      if (remoteSyncCommand.action === 'cue') {
        startSyncCueCountdown(remoteSyncCommand.currentTime);
      } else if (remoteSyncCommand.action === 'pause') {
        playBeep(330, 140);
        setSyncCueBanner(`Partner paused at ${formatTime(remoteSyncCommand.currentTime)} — Pause ${platformMeta.shortLabel}`);
        window.setTimeout(() => setSyncCueBanner(null), 3500);
      } else if (remoteSyncCommand.action === 'play') {
        playBeep(660, 140);
        setSyncCueBanner(`Partner resumed at ${formatTime(remoteSyncCommand.currentTime)} — Press Play`);
        window.setTimeout(() => setSyncCueBanner(null), 3200);
      } else if (remoteSyncCommand.action === 'seek') {
        playBeep(520, 120);
        setSyncCueBanner(`Partner jumped to ${formatTime(remoteSyncCommand.currentTime)} — Scrub ${platformMeta.shortLabel}`);
        window.setTimeout(() => setSyncCueBanner(null), 3500);
      }
      sendNetflixCommand({
        action: remoteSyncCommand.action,
        isPlaying: remoteSyncCommand.isPlaying,
        currentTime: remoteSyncCommand.currentTime,
        playbackRate: remoteSyncCommand.playbackRate,
      });
      setCurrentTime(remoteSyncCommand.currentTime);
      setCueTimeInput(formatTime(remoteSyncCommand.currentTime));
      setIsPlaying(remoteSyncCommand.isPlaying);
      setPlaybackRate(remoteSyncCommand.playbackRate);
    }
  }, [isNetflix, isYouTube, remoteSyncCommand]);

  // Listen to YouTube iframe postMessage state/time updates and emit sync on user clicks inside iframe
  useEffect(() => {
    if (!isYouTube) return;
    const onMessage = (ev: MessageEvent) => {
      if (typeof ev.data !== 'string') return;
      try {
        const parsed = JSON.parse(ev.data) as {
          event?: string;
          info?: { playerState?: number; currentTime?: number; duration?: number };
        };
        if (parsed.event === 'infoDelivery' && parsed.info) {
          const nextTime =
            typeof parsed.info.currentTime === 'number'
              ? parsed.info.currentTime
              : currentTimeRef.current;
          if (typeof parsed.info.currentTime === 'number') {
            setCurrentTime(parsed.info.currentTime);
          }
          if (typeof parsed.info.duration === 'number' && parsed.info.duration > 0) {
            setDuration(parsed.info.duration);
          }
          if (typeof parsed.info.playerState === 'number') {
            const st = parsed.info.playerState;
            const playing = st === 1;
            setIsPlaying(playing);
            setIsBuffering(st === 3);

            const prevSt = lastYouTubeStateRef.current;
            if ((st === 1 || st === 2) && st !== prevSt) {
              lastYouTubeStateRef.current = st;
              if (performance.now() - lastRemoteYouTubeAtRef.current > 800) {
                onEmitSync(playing ? 'play' : 'pause', {
                  isPlaying: playing,
                  currentTime: nextTime,
                  playbackRate: playbackRateRef.current,
                });
              }
            }
          }
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isYouTube, onEmitSync]);

  // Bind srcObject or src URL to <video> and auto-start playback cleanly
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setMediaError(null);

    if (isYouTube || isNetflix) {
      video.pause();
      video.srcObject = null;
      video.removeAttribute('src');
      video.load();
      setIsBuffering(false);
      return;
    }

    if (activeStream) {
      if (video.srcObject !== activeStream) {
        video.srcObject = activeStream;
        video.removeAttribute('src');
        if (localBroadcastStream && !remoteMediaStream) {
          video.muted = true;
          setIsMuted(true);
        }
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          setNeedsUnmuteTap(true);
          void video.play().catch(() => {});
        });
      }
    } else if (media.url && (media.mode === 'url' || media.mode === 'local-file')) {
      video.srcObject = null;
      if (video.src !== media.url) {
        if (role === 'guest') {
          // Wait for Host's initial sync:state instead of echoing Guest's auto-start at t=0
          suppressAutoLoadSyncUntilRef.current = performance.now() + 2500;
        }
        video.src = media.url;
        setIsBuffering(true);
        video.load();
        video
          .play()
          .then(() => {
            setIsBuffering(false);
          })
          .catch((err) => {
            if (err && (err.name === 'NotAllowedError' || String(err).includes('play()'))) {
              video.muted = true;
              setIsMuted(true);
              setNeedsUnmuteTap(true);
              video
                .play()
                .then(() => {
                  setIsBuffering(false);
                })
                .catch(() => setIsBuffering(false));
            } else {
              setIsBuffering(false);
            }
          });
      }
    } else {
      video.srcObject = null;
      video.removeAttribute('src');
      video.load();
      setIsBuffering(false);
      setIsPlaying(false);
    }
  }, [activeStream, isNetflix, isYouTube, localBroadcastStream, media.mode, media.url, remoteMediaStream, role, videoRef]);

  // Sync local UI state AND emit P2P sync on all native <video> play/pause/seeked events
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
      if (video.muted && remoteMediaStream) {
        setNeedsUnmuteTap(true);
      }
      if (
        media.mode !== 'none' &&
        !isYouTube &&
        performance.now() >= suppressAutoLoadSyncUntilRef.current
      ) {
        onEmitSync('play');
      }
    };
    const onPause = () => {
      setIsPlaying(false);
      if (
        media.mode !== 'none' &&
        !isYouTube &&
        performance.now() >= suppressAutoLoadSyncUntilRef.current
      ) {
        onEmitSync('pause');
      }
    };
    const onSeeked = () => {
      if (
        media.mode !== 'none' &&
        !isYouTube &&
        performance.now() >= suppressAutoLoadSyncUntilRef.current
      ) {
        onEmitSync('seek');
      }
    };
    const onWaiting = () => setIsBuffering(true);
    const onCanPlay = () => setIsBuffering(false);
    const onTimeUpdate = () => setCurrentTime(video.currentTime || 0);
    const onDurationChange = () => setDuration(video.duration || 0);
    const onVolumeChange = () => {
      setVolume(video.volume);
      setIsMuted(video.muted);
      if (!video.muted) {
        setNeedsUnmuteTap(false);
      }
    };
    const onRateChange = () => setPlaybackRate(video.playbackRate || 1);
    const onError = () => {
      setIsBuffering(false);
      if (media.mode === 'url' || media.mode === 'local-file') {
        setMediaError(
          media.mode === 'local-file'
            ? 'This video codec is not supported by your browser. Try an MP4/WebM/H.264 file or use Screen Share.'
            : 'Could not load this video URL. Ensure it is a direct MP4/WebM link (or YouTube link), or use Local File / Offline Test Reel.'
        );
      }
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('playing', onCanPlay);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('durationchange', onDurationChange);
    video.addEventListener('volumechange', onVolumeChange);
    video.addEventListener('ratechange', onRateChange);
    video.addEventListener('error', onError);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('playing', onCanPlay);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('volumechange', onVolumeChange);
      video.removeEventListener('ratechange', onRateChange);
      video.removeEventListener('error', onError);
    };
  }, [isYouTube, media.mode, onEmitSync, remoteMediaStream, videoRef]);

  const togglePlay = () => {
    if (!canControlPlayback || media.mode === 'none') return;
    suppressAutoLoadSyncUntilRef.current = 0;
    if (isYouTube) {
      if (isPlaying) {
        lastRemoteYouTubeAtRef.current = performance.now();
        lastYouTubeStateRef.current = 2;
        sendYouTubeCommand('pauseVideo');
        setIsPlaying(false);
        onEmitSync('pause', { isPlaying: false, currentTime, playbackRate });
      } else {
        lastRemoteYouTubeAtRef.current = performance.now();
        lastYouTubeStateRef.current = 1;
        sendYouTubeCommand('playVideo');
        setIsPlaying(true);
        onEmitSync('play', { isPlaying: true, currentTime, playbackRate });
      }
      return;
    }
    if (isNetflix) {
      const nextPlaying = !isPlaying;
      sendNetflixCommand({
        action: nextPlaying ? 'play' : 'pause',
        isPlaying: nextPlaying,
        currentTime,
        playbackRate,
      });
      setIsPlaying(nextPlaying);
      onEmitSync(nextPlaying ? 'play' : 'pause', {
        isPlaying: nextPlaying,
        currentTime,
        playbackRate,
      });
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {
        video.muted = true;
        setIsMuted(true);
        setNeedsUnmuteTap(true);
        void video.play().catch(() => {});
      });
    } else {
      video.pause();
    }
  };

  const handleSeek = (nextTime: number) => {
    if (!canControlPlayback || isLiveStream) return;
    suppressAutoLoadSyncUntilRef.current = 0;
    if (isYouTube) {
      sendYouTubeCommand('seekTo', [nextTime, true]);
      setCurrentTime(nextTime);
      onEmitSync('seek', { isPlaying, currentTime: nextTime, playbackRate });
      return;
    }
    if (isNetflix) {
      sendNetflixCommand({
        action: 'seek',
        isPlaying,
        currentTime: nextTime,
        playbackRate,
      });
      setCurrentTime(nextTime);
      onEmitSync('seek', { isPlaying, currentTime: nextTime, playbackRate });
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleSkip = (deltaSec: number) => {
    if (!canControlPlayback || isLiveStream) return;
    const baseTime = isYouTube || isNetflix ? currentTime : videoRef.current?.currentTime || 0;
    const maxTime = duration || baseTime + Math.abs(deltaSec);
    const clamped = Math.max(0, Math.min(maxTime, baseTime + deltaSec));
    handleSeek(clamped);
  };

  const toggleMute = () => {
    if (isYouTube) {
      sendYouTubeCommand(isMuted ? 'unMute' : 'mute');
      setIsMuted(!isMuted);
      return;
    }
    if (isNetflix) return;
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
    if (!video.muted) {
      setNeedsUnmuteTap(false);
    }
  };

  const handleVolumeChange = (val: number) => {
    if (isYouTube) {
      sendYouTubeCommand('setVolume', [Math.round(val * 100)]);
      setVolume(val);
      setIsMuted(val === 0);
      return;
    }
    if (isNetflix) return;
    const video = videoRef.current;
    if (!video) return;
    video.volume = val;
    if (val > 0 && video.muted) {
      video.muted = false;
    }
    setVolume(val);
    setIsMuted(video.muted);
  };

  const handleRateChange = (rate: number) => {
    if (!canControlPlayback || isLiveStream) return;
    if (isYouTube) {
      sendYouTubeCommand('setPlaybackRate', [rate]);
      setPlaybackRate(rate);
      onEmitSync('rate', { isPlaying, currentTime, playbackRate: rate });
      return;
    }
    if (isNetflix) {
      sendNetflixCommand({
        action: 'rate',
        isPlaying,
        currentTime,
        playbackRate: rate,
      });
      setPlaybackRate(rate);
      onEmitSync('rate', { isPlaying, currentTime, playbackRate: rate });
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = rate;
    setPlaybackRate(rate);
    onEmitSync('rate');
  };

  const toggleFullscreen = async () => {
    const container = stageContainerRef.current;
    const video = videoRef.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    }) | null;

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }

    if (container?.requestFullscreen) {
      await container.requestFullscreen().catch(() => {});
    } else if (video?.webkitEnterFullscreen) {
      // iOS Safari native fullscreen fallback
      video.webkitEnterFullscreen();
    }
  };

  const togglePiP = async () => {
    const video = videoRef.current as (HTMLVideoElement & {
      requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
    }) | null;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (video.requestPictureInPicture) {
        await video.requestPictureInPicture();
      }
    } catch {
      // ignore unsupported PiP
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setMediaError(null);
    await onLoadUrl(urlInput.trim());
    setShowMediaChooser(false);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaError(null);
    await onLoadFile(file);
    setShowMediaChooser(false);
    e.target.value = '';
  };

  const handleStartScreenShare = async () => {
    setMediaError(null);
    try {
      await onStartScreenShare();
      setShowMediaChooser(false);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to start screen share.');
    }
  };

  const handleStartDemoReel = async () => {
    setMediaError(null);
    try {
      await onStartDemoReel();
      setShowMediaChooser(false);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to start calibration reel.');
    }
  };

  const handleBroadcastFile = async () => {
    setMediaError(null);
    try {
      await onBroadcastFileStream();
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to broadcast local video element.');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Main 16:9 Cinema Stage (expands cleanly on mobile for URL picker & streaming hub) */}
      <div
        ref={stageContainerRef}
        className={`relative w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#050607] ${
          media.mode === 'none' || showMediaChooser || isNetflix
            ? 'min-h-[380px] sm:aspect-video'
            : 'aspect-video'
        }`}
      >
        {isYouTube ? (
          <iframe
            ref={youtubeIframeRef}
            title={media.title}
            src={`https://www.youtube.com/embed/${media.url}?enablejsapi=1&autoplay=1&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            onLoad={() => {
              // Subscribe to YouTube infoDelivery events
              youtubeIframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'listening' }),
                '*'
              );
              if (remoteSyncCommand) {
                const pendingCmd = remoteSyncCommand;
                window.setTimeout(() => {
                  lastRemoteYouTubeAtRef.current = performance.now();
                  sendYouTubeCommand('seekTo', [pendingCmd.currentTime, true]);
                  if (pendingCmd.isPlaying) {
                    lastYouTubeStateRef.current = 1;
                    sendYouTubeCommand('playVideo');
                    setIsPlaying(true);
                  } else {
                    lastYouTubeStateRef.current = 2;
                    sendYouTubeCommand('pauseVideo');
                    setIsPlaying(false);
                  }
                }, 450);
              }
            }}
            className="h-full w-full border-0"
          />
        ) : isNetflix ? (
          <div className="flex min-h-[380px] sm:h-full w-full flex-col justify-between overflow-y-auto bg-[#090A0D] p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2.5">
                <Tv className="h-5 w-5" style={{ color: platformMeta.accentColor }} />
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-[#F4F4F5]">
                    {netflixDetectedTitle || media.title}
                  </h3>
                  <p className="text-xs text-[#9CA3AF]">
                    iPad &amp; Cross-Device {platformMeta.shortLabel} Watch Party — zero extensions required.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setSoundAlerts((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#131519] px-2.5 py-1.5 text-xs text-[#F4F4F5] hover:border-white/[0.25] cursor-pointer"
                >
                  {soundAlerts ? <Volume2 className="h-3.5 w-3.5 text-[#E5A93B]" /> : <VolumeX className="h-3.5 w-3.5 text-[#9CA3AF]" />}
                  <span>{soundAlerts ? 'Beep Cues On' : 'Beep Cues Off'}</span>
                </button>
              </div>
            </div>

            {syncCueBanner && (
              <div className="my-2.5 rounded-lg border border-[#E5A93B]/60 bg-[#E5A93B]/15 px-4 py-3 text-center font-display text-sm sm:text-base font-bold text-[#E5A93B]">
                {syncCueBanner}
              </div>
            )}

            <div className="my-3 grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Option 1: iPad Native App / Split-View 3-2-1 Sync Cue */}
              <div className="rounded-lg border border-[#E5A93B]/30 bg-[#131519] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#F4F4F5]">
                      1. iPad App 3-2-1 Sync Cue
                    </span>
                    <span className="text-[11px] font-mono text-[#34D399]">iPad ↔ iPad / Mac</span>
                  </div>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">
                    Open the <strong className="text-[#F4F4F5]">{platformMeta.shortLabel} app</strong> in iPad Split View (or PiP) alongside this page. Enter the starting time below, scrub {platformMeta.shortLabel} there, and tap <strong className="text-[#F4F4F5]">3-2-1 Sync</strong> so both devices tap Play on the beep!
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    aria-label="Start timestamp"
                    value={cueTimeInput}
                    onChange={(e) => setCueTimeInput(e.target.value)}
                    placeholder="00:00"
                    className="w-20 rounded-lg border border-white/[0.14] bg-[#0B0C0E] px-2.5 py-2 font-mono text-xs text-center text-[#F4F4F5] focus:border-[#E5A93B] focus:outline-none min-h-[38px]"
                  />
                  <button
                    type="button"
                    disabled={!canControlPlayback}
                    onClick={handleStartSyncCue}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3.5 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-45 cursor-pointer min-h-[38px]"
                  >
                    <Timer className="h-3.5 w-3.5" />
                    <span>Start 3-2-1 Sync</span>
                  </button>
                  <a
                    href={media.url || platformMeta.homeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.09] min-h-[38px]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#E5A93B]" />
                    <span>Open {platformMeta.shortLabel}</span>
                  </a>
                </div>
              </div>

              {/* Option 2: Live Stream from Desktop Host to iPad */}
              <div className="rounded-lg border border-white/[0.1] bg-[#131519] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#F4F4F5]">
                      2. Watch Host Stream Inside iPad
                    </span>
                    <span className="text-[11px] font-mono text-[#9CA3AF]">Single Screen</span>
                  </div>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">
                    {supportsScreenShare
                      ? `Streaming from your Mac/PC? Turn off Graphics Acceleration in Chrome settings so video isn’t black, then share your ${platformMeta.shortLabel} tab + audio so iPad guests watch right here.`
                      : `If your Host is on a Mac/Windows laptop, ask them to tap Broadcast Tab—${platformMeta.shortLabel} plays right here inside your iPad browser alongside Chat & Video Call.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {supportsScreenShare ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleStartScreenShare()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.09] cursor-pointer min-h-[38px]"
                      >
                        <MonitorUp className="h-3.5 w-3.5 text-[#E5A93B]" />
                        <span>Broadcast {platformMeta.shortLabel} Tab</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const ta = document.createElement('textarea');
                          ta.value = 'chrome://settings/system';
                          ta.style.position = 'fixed';
                          ta.style.left = '-9999px';
                          document.body.appendChild(ta);
                          ta.select();
                          try {
                            document.execCommand('copy');
                            setCopiedChromeSettings(true);
                            window.setTimeout(() => setCopiedChromeSettings(false), 1600);
                          } catch {
                            // ignore
                          }
                          document.body.removeChild(ta);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 py-2 text-[11px] text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer min-h-[38px]"
                      >
                        {copiedChromeSettings ? <Check className="h-3 w-3 text-[#34D399]" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedChromeSettings ? 'Copied Chrome settings' : 'Copy Chrome settings'}</span>
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-[#E5A93B]">
                      {netflixExtConnected && netflixTabOpen
                        ? 'Linked & synced live'
                        : 'Ready to receive Host video stream automatically'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="text-xs text-[#9CA3AF] border-t border-white/[0.08] pt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  {isPlaying
                    ? 'Synced Clock Running — tap Play/Pause or +/-10s below to cue your partner.'
                    : 'Paused — tap Start 3-2-1 Sync above or Play below.'}
                </span>
                {supportsScreenShare && (
                  netflixExtConnected ? (
                    <span className="font-medium text-[#34D399]">
                      {netflixTabOpen ? '· Desktop Bridge Active' : '· Desktop Bridge Ready'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => downloadNetflixExtensionZip()}
                      className="inline-flex items-center gap-1 text-[#E5A93B] hover:underline cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      <span>Desktop Bridge (.zip)</span>
                    </button>
                  )
                )}
              </div>
              <span className="font-mono text-sm font-semibold text-[#F4F4F5]">
                Party Clock: {formatTime(currentTime)}
              </span>
            </div>
          </div>
        ) : (
          <video
            ref={videoRef}
            playsInline
            webkit-playsinline="true"
            preload="auto"
            onClick={togglePlay}
            className={`h-full w-full object-contain ${media.mode === 'none' ? 'hidden' : 'block'} cursor-pointer`}
          />
        )}

        {/* Visible Buffering / Center Play / Stage Error Overlay */}
        {media.mode !== 'none' && !showMediaChooser && !isYouTube && !isNetflix && (
          <>
            {mediaError ? (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0C0E]/90 p-6 text-center backdrop-blur-sm">
                <p className="max-w-md text-sm text-[#FCA5A5]">{mediaError}</p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleStartDemoReel()}
                    className="rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] cursor-pointer min-h-[40px]"
                  >
                    Run Offline Test Reel
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMediaChooser(true)}
                    className="rounded-lg border border-white/[0.14] px-4 py-2 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer min-h-[40px]"
                  >
                    Choose Another Source
                  </button>
                </div>
              </div>
            ) : isBuffering ? (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/35">
                <div className="rounded-lg border border-white/[0.12] bg-[#0B0C0E]/85 px-4 py-2 text-xs font-medium text-[#F4F4F5]">
                  Loading video stream...
                </div>
              </div>
            ) : !isPlaying && !isLiveStream ? (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Play video"
                className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 hover:bg-black/20 transition-colors cursor-pointer"
              >
                <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#E5A93B] text-[#0B0C0E] shadow-lg">
                  <Play className="h-7 w-7 translate-x-0.5" />
                </span>
              </button>
            ) : null}
          </>
        )}

        {/* Floating Reactions Overlay */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {reactions.map((r) => (
            <div
              key={r.id}
              style={{ left: `${r.xPercent}%` }}
              className="animate-reaction-float absolute bottom-16 flex flex-col items-center gap-0.5"
            >
              <span className="text-2xl sm:text-3xl drop-shadow">{r.emoji}</span>
              <span className="text-[11px] font-medium text-white/80 drop-shadow">{r.senderName}</span>
            </div>
          ))}
        </div>

        {/* Resizable, Draggable, Minimizable Video Call Cards floating over the movie stage */}
        <FloatingCallCards
          stageRef={stageContainerRef}
          selfId={selfId}
          selfColor={selfColor}
          displayName={displayName}
          localCallStream={localCallStream}
          isInCall={isInCall}
          isCamOn={isCamOn}
          isMicOn={isMicOn}
          remoteCallParticipants={remoteCallParticipants}
          onToggleMic={onToggleMic}
          onToggleCam={onToggleCam}
        />

        {/* Mobile/iOS Unmute Banner when autoplay forced muted playback */}
        {needsUnmuteTap && media.mode !== 'none' && !isYouTube && !isNetflix && (
          <button
            type="button"
            onClick={toggleMute}
            className="absolute top-4 right-4 z-20 inline-flex items-center gap-2 rounded-lg border border-[#E5A93B]/50 bg-[#0B0C0E]/90 px-3.5 py-2 text-xs font-semibold text-[#E5A93B] hover:bg-[#131519] cursor-pointer min-h-[40px]"
          >
            <VolumeX className="h-4 w-4" />
            <span>Tap to Unmute Audio</span>
          </button>
        )}

        {/* Empty State or Media Chooser Overlay — ONLY URL & Local Video */}
        {(media.mode === 'none' || showMediaChooser) && (
          <div className="relative sm:absolute sm:inset-0 z-10 flex min-h-[380px] sm:min-h-0 flex-col items-center justify-start sm:justify-center overflow-y-auto bg-[#0B0C0E]/94 p-4 sm:p-8 backdrop-blur-sm">
            <div className="w-full max-w-xl space-y-4 sm:space-y-5 my-auto">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F4F4F5] text-balance">
                    Watch together on cowatch
                  </h2>
                  <p className="mt-1 text-sm text-[#9CA3AF]">
                    Choose a <strong className="text-[#F4F4F5]">URL</strong> or a <strong className="text-[#F4F4F5]">Local Video</strong>. Netflix, Amazon Prime Video, and Hotstar links are detected automatically.
                  </p>
                </div>
                {media.mode !== 'none' && (
                  <button
                    type="button"
                    onClick={() => setShowMediaChooser(false)}
                    className="rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer shrink-0 min-h-[36px]"
                  >
                    Back to Video
                  </button>
                )}
              </div>

              {mediaError && (
                <div className="rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-xs sm:text-sm text-[#FCA5A5]">
                  {mediaError}
                </div>
              )}

              {/* Option 1: URL (Auto-detects Netflix / Prime Video / Hotstar / YouTube / MP4) */}
              <div className="rounded-xl border border-white/[0.1] bg-[#131519] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
                    <Link2 className="h-4 w-4 text-[#E5A93B]" />
                    <span>1. Paste a Video or Streaming URL</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#9CA3AF]">Auto-detect</span>
                </div>

                <form onSubmit={handleUrlSubmit} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://www.netflix.com/watch/... or Prime / Hotstar / YouTube / MP4"
                    className="flex-1 rounded-lg border border-white/[0.12] bg-[#0B0C0E] px-3 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none min-h-[44px]"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                  >
                    Load URL
                  </button>
                </form>

                {(() => {
                  const preview = detectUrlPreview(urlInput);
                  if (preview) {
                    return (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold text-white"
                          style={{ backgroundColor: preview.color }}
                        >
                          {preview.label}
                        </span>
                        <span className="text-[#9CA3AF]">{preview.hint}</span>
                      </div>
                    );
                  }
                  return (
                    <p className="text-[11px] text-[#9CA3AF]">
                      Automatically detects <strong className="text-[#F4F4F5]">Netflix</strong>, <strong className="text-[#F4F4F5]">Amazon Prime Video</strong>, <strong className="text-[#F4F4F5]">Hotstar / JioHotstar</strong>, <strong className="text-[#F4F4F5]">YouTube</strong>, or direct MP4/WebM links.
                    </p>
                  );
                })()}
              </div>

              {/* Option 2: Local Video File */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-between gap-4 rounded-xl border border-white/[0.1] bg-[#131519] p-4 text-left hover:border-[#E5A93B]/50 hover:bg-[#191C22] transition-colors cursor-pointer min-h-[44px]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E5A93B]/15 text-[#E5A93B] shrink-0">
                    <FolderOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#F4F4F5]">2. Local Video File</div>
                    <div className="mt-0.5 text-xs text-[#9CA3AF]">
                      Pick an MP4, WebM, or MOV file from your laptop, phone, or iPad.
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#E5A93B] whitespace-nowrap shrink-0">
                  Browse →
                </span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#9CA3AF]">
                <a
                  href="#extension"
                  onClick={() => setShowMediaChooser(false)}
                  className="inline-flex items-center gap-1.5 text-[#F4F4F5] hover:text-[#E5A93B] transition-colors"
                >
                  <Download className="h-3.5 w-3.5 text-[#E5A93B]" />
                  <span>Get cowatch Extension for desktop Netflix / Prime / Hotstar</span>
                </a>
                <button
                  type="button"
                  onClick={onOpenConnect}
                  className="text-[#E5A93B] font-medium hover:underline cursor-pointer py-1"
                >
                  Connect peers →
                </button>
              </div>
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={handleFilePick}
          className="hidden"
        />
      </div>

      {/* Custom Synchronized Control Deck */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131519] p-3 sm:p-4">
        {/* Scrub Bar */}
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-[#9CA3AF] w-12 shrink-0">
            {isLiveStream ? 'LIVE' : formatTime(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Seek video timeline"
            min={0}
            max={isLiveStream ? 100 : duration || 100}
            step={0.25}
            value={isLiveStream ? 100 : currentTime}
            disabled={!canControlPlayback || isLiveStream || media.mode === 'none'}
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-white/[0.12] accent-[#E5A93B] disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="font-mono text-xs tabular-nums text-[#9CA3AF] w-12 text-right shrink-0">
            {isLiveStream ? 'P2P' : formatTime(duration)}
          </span>
        </div>

        {/* Control Buttons Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={togglePlay}
              disabled={!canControlPlayback || media.mode === 'none'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="inline-flex items-center justify-center rounded-lg bg-[#E5A93B] p-2.5 text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer min-h-[42px] min-w-[42px]"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>

            {!isLiveStream && (
              <>
                <button
                  type="button"
                  onClick={() => handleSkip(-10)}
                  disabled={!canControlPlayback || media.mode === 'none'}
                  aria-label="Rewind 10 seconds"
                  className="inline-flex items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 text-[#F4F4F5] hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer min-h-[42px] min-w-[42px]"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSkip(10)}
                  disabled={!canControlPlayback || media.mode === 'none'}
                  aria-label="Forward 10 seconds"
                  className="inline-flex items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 text-[#F4F4F5] hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer min-h-[42px] min-w-[42px]"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
              </>
            )}

            {/* Volume */}
            <div className="flex items-center gap-1.5 pl-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="inline-flex items-center justify-center rounded-lg p-2 text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer min-h-[42px] min-w-[42px]"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="hidden sm:block h-1.5 w-20 cursor-pointer appearance-none rounded bg-white/[0.14] accent-[#E5A93B]"
              />
            </div>

            {!isLiveStream && (
              <select
                aria-label="Playback speed"
                value={playbackRate}
                disabled={!canControlPlayback || media.mode === 'none'}
                onChange={(e) => handleRateChange(Number(e.target.value))}
                className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] px-2.5 py-2 font-mono text-xs tabular-nums text-[#F4F4F5] focus:border-[#E5A93B] focus:outline-none disabled:opacity-40 cursor-pointer min-h-[42px]"
              >
                {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}x
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Reactions + Media Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0B0C0E] px-1.5 py-1">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendReaction(emoji)}
                  aria-label={`Send ${emoji} reaction`}
                  className="rounded px-1.5 py-1 text-base hover:bg-white/[0.08] active:scale-110 transition-transform cursor-pointer min-h-[34px] min-w-[34px]"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleVideoCallQuick}
              aria-label={isInCall ? 'Leave video call' : 'Join video call'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap min-h-[42px] ${
                isInCall
                  ? 'border-[#DC2626]/40 bg-[#DC2626]/15 text-[#FCA5A5] hover:bg-[#DC2626]/25'
                  : 'border-white/[0.08] bg-white/[0.03] text-[#F4F4F5] hover:bg-white/[0.08]'
              }`}
            >
              {isInCall ? (
                <>
                  <PhoneOff className="h-3.5 w-3.5" />
                  <span>End Call</span>
                </>
              ) : (
                <>
                  <Video className="h-3.5 w-3.5 text-[#E5A93B]" />
                  <span>Video Call</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={togglePiP}
              aria-label="Picture in Picture"
              className="hidden sm:inline-flex items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer min-h-[42px] min-w-[42px]"
            >
              <PictureInPicture2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Fullscreen"
              className="inline-flex items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer min-h-[42px] min-w-[42px]"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clean Unboxed Media Metadata + Source Switcher Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs text-[#9CA3AF]">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-medium text-[#F4F4F5] truncate max-w-[260px] sm:max-w-[380px]">
              {media.title}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {media.isBroadcastingStream
                ? 'Live WebRTC Stream'
                : media.mode === 'none'
                  ? 'Ready'
                  : 'Timestamp Sync'}
            </span>
            {!canControlPlayback && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#E5A93B]">Host controls playback</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {role === 'host' &&
              media.mode === 'local-file' &&
              !media.isBroadcastingStream &&
              supportsCaptureStream && (
                <button
                  type="button"
                  onClick={handleBroadcastFile}
                  className="inline-flex items-center gap-1.5 font-medium text-[#E5A93B] hover:underline cursor-pointer py-1"
                >
                  <Radio className="h-3.5 w-3.5" />
                  <span>Stream file over WebRTC</span>
                </button>
              )}

            {localBroadcastStream && (
              <button
                type="button"
                onClick={() => void onStopBroadcast()}
                className="font-medium text-[#FCA5A5] hover:underline cursor-pointer py-1"
              >
                Stop broadcast
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowMediaChooser(!showMediaChooser)}
              className="font-medium text-[#F4F4F5] hover:text-[#E5A93B] transition-colors cursor-pointer py-1"
            >
              {showMediaChooser ? 'Close source picker' : 'Switch media'}
            </button>
          </div>
        </div>

        {/* Inline Video/Mic HTTPS Error Guidance when user clicks Video Call on plain HTTP LAN IP */}
        {callError && (
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2.5 text-xs text-[#FCA5A5]">
            <div className="space-y-1.5 flex-1 min-w-[220px]">
              <p>{callError}</p>
              {typeof window !== 'undefined' && !window.isSecureContext && (
                <div className="flex flex-wrap items-center gap-2 text-[#F4F4F5]">
                  <code className="rounded bg-[#0B0C0E] px-2 py-1 font-mono text-[11px] text-[#E5A93B]">
                    {`cloudflared tunnel --url http://localhost:${window.location.port || '3000'}`}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      const cmd = `cloudflared tunnel --url http://localhost:${window.location.port || '3000'}`;
                      const ta = document.createElement('textarea');
                      ta.value = cmd;
                      ta.style.position = 'fixed';
                      ta.style.left = '-9999px';
                      document.body.appendChild(ta);
                      ta.select();
                      try {
                        document.execCommand('copy');
                        setCopiedHttpsCmd(true);
                        window.setTimeout(() => setCopiedHttpsCmd(false), 1600);
                      } catch {
                        // ignore
                      }
                      document.body.removeChild(ta);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-white/[0.14] px-2 py-1 text-[11px] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {copiedHttpsCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedHttpsCmd ? 'Copied' : 'Copy HTTPS command'}</span>
                  </button>
                </div>
              )}
            </div>
            {onDismissCallError && (
              <button
                type="button"
                onClick={onDismissCallError}
                aria-label="Dismiss error"
                className="rounded p-1 text-[#FCA5A5] hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
