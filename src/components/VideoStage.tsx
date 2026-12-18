import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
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
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MediaDescriptor, PeerRole, ReactionBurst } from '../types/teleparty';

interface VideoStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  media: MediaDescriptor;
  remoteMediaStream: MediaStream | null;
  localBroadcastStream: MediaStream | null;
  canControlPlayback: boolean;
  role: PeerRole;
  reactions: ReactionBurst[];
  onEmitSync: (
    action: 'play' | 'pause' | 'seek' | 'rate',
    overrideState?: { isPlaying: boolean; currentTime: number; playbackRate: number }
  ) => void;
  remoteSyncCommand: {
    isPlaying: boolean;
    currentTime: number;
    playbackRate: number;
    action: string;
    nonce: number;
  } | null;
  onSendReaction: (emoji: string) => void;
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
  onToggleVideoCallQuick: () => void;
}

const REACTION_EMOJIS = ['👏', '😂', '😮', '🔥', '❤️'];

const SAMPLE_VIDEOS = [
  {
    title: 'Big Buck Bunny (Blender Open Movie)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  },
  {
    title: 'Sintel Trailer (Blender Open Movie)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
  },
];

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
  reactions,
  onEmitSync,
  remoteSyncCommand,
  onSendReaction,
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

  const activeStream = remoteMediaStream || localBroadcastStream;
  const isLiveStream = Boolean(activeStream);
  const isYouTube = media.mode === 'youtube' && Boolean(media.url);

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

  // Apply remote sync commands to YouTube iframe when in YouTube mode
  useEffect(() => {
    if (!isYouTube || !remoteSyncCommand) return;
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
  }, [isYouTube, remoteSyncCommand]);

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

    if (isYouTube) {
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
  }, [activeStream, isYouTube, localBroadcastStream, media.mode, media.url, remoteMediaStream, role, videoRef]);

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
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleSkip = (deltaSec: number) => {
    if (!canControlPlayback || isLiveStream) return;
    const baseTime = isYouTube ? currentTime : videoRef.current?.currentTime || 0;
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
      {/* Main 16:9 Cinema Stage */}
      <div
        ref={stageContainerRef}
        className="relative w-full aspect-video overflow-hidden rounded-xl border border-white/[0.08] bg-[#050607]"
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
        {media.mode !== 'none' && !showMediaChooser && !isYouTube && (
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

        {/* Mobile/iOS Unmute Banner when autoplay forced muted playback */}
        {needsUnmuteTap && media.mode !== 'none' && !isYouTube && (
          <button
            type="button"
            onClick={toggleMute}
            className="absolute top-4 right-4 z-20 inline-flex items-center gap-2 rounded-lg border border-[#E5A93B]/50 bg-[#0B0C0E]/90 px-3.5 py-2 text-xs font-semibold text-[#E5A93B] hover:bg-[#131519] cursor-pointer min-h-[40px]"
          >
            <VolumeX className="h-4 w-4" />
            <span>Tap to Unmute Audio</span>
          </button>
        )}

        {/* Empty State or Media Chooser Overlay */}
        {(media.mode === 'none' || showMediaChooser) && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center overflow-y-auto bg-[#0B0C0E]/92 p-4 sm:p-8 backdrop-blur-sm">
            <div className="w-full max-w-2xl space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F4F4F5] text-balance">
                    Choose a peer-to-peer media source
                  </h2>
                  <p className="mt-1 text-sm text-[#9CA3AF]">
                    Stream directly over WebRTC or synchronize playback timestamps across Android, iOS, Mac, and Windows.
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

              {/* URL Input */}
              <form onSubmit={handleUrlSubmit} className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Paste YouTube link or direct MP4/WebM URL (https://...)"
                    className="w-full rounded-lg border border-white/[0.12] bg-[#131519] py-2.5 pl-9 pr-3 text-sm text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none min-h-[44px]"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                >
                  Load URL
                </button>
              </form>

              {/* Quick Actions Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-start gap-2 rounded-lg border border-white/[0.1] bg-[#131519] p-4 text-left hover:border-white/[0.22] hover:bg-[#191C22] transition-colors cursor-pointer min-h-[44px]"
                >
                  <FolderOpen className="h-5 w-5 text-[#E5A93B]" />
                  <div>
                    <div className="text-sm font-semibold text-[#F4F4F5]">Local Video File</div>
                    <div className="mt-0.5 text-xs text-[#9CA3AF]">
                      MP4, WebM, MOV from phone or laptop
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleStartScreenShare}
                  disabled={!supportsScreenShare}
                  className={`flex flex-col items-start gap-2 rounded-lg border border-white/[0.1] bg-[#131519] p-4 text-left transition-colors min-h-[44px] ${
                    supportsScreenShare
                      ? 'hover:border-white/[0.22] hover:bg-[#191C22] cursor-pointer'
                      : 'opacity-50 cursor-not-allowed'
                  }`}
                >
                  <MonitorUp className="h-5 w-5 text-[#E5A93B]" />
                  <div>
                    <div className="text-sm font-semibold text-[#F4F4F5]">Broadcast Screen</div>
                    <div className="mt-0.5 text-xs text-[#9CA3AF]">
                      {supportsScreenShare
                        ? 'Share a browser tab or window live'
                        : 'Desktop browsers only (mobile can watch)'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleStartDemoReel}
                  className="flex flex-col items-start gap-2 rounded-lg border border-white/[0.1] bg-[#131519] p-4 text-left hover:border-white/[0.22] hover:bg-[#191C22] transition-colors cursor-pointer min-h-[44px]"
                >
                  <Film className="h-5 w-5 text-[#E5A93B]" />
                  <div>
                    <div className="text-sm font-semibold text-[#F4F4F5]">Offline Test Reel</div>
                    <div className="mt-0.5 text-xs text-[#9CA3AF]">
                      Built-in P2P sync stream, zero files needed
                    </div>
                  </div>
                </button>
              </div>

              {/* Public CORS-ready sample URLs + Invite nudge */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3 text-xs text-[#9CA3AF]">
                <div className="flex flex-wrap items-center gap-2">
                  <span>Sample clips:</span>
                  {SAMPLE_VIDEOS.map((sample) => (
                    <button
                      key={sample.url}
                      type="button"
                      onClick={() => void onLoadUrl(sample.url, sample.title).then(() => setShowMediaChooser(false))}
                      className="text-[#F4F4F5] underline decoration-white/25 underline-offset-4 hover:text-[#E5A93B] hover:decoration-[#E5A93B] cursor-pointer py-1"
                    >
                      {sample.title.split(' (')[0]}
                    </button>
                  ))}
                </div>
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
      </div>
    </div>
  );
};
