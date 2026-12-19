import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  Info,
  Monitor,
  Smartphone,
  Tv,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { ConnectModal } from './components/ConnectModal';
import { Header } from './components/Header';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PartySidebar } from './components/PartySidebar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SpecsAndDeployModal } from './components/SpecsAndDeployModal';
import { VideoStage } from './components/VideoStage';
import { useCowatchP2P } from './hooks/useCowatchP2P';
import { downloadCowatchAndroidRaveZip } from './lib/androidRaveZip';
import { downloadCowatchMobileZip } from './lib/mobileAppZip';
import { downloadCowatchExtensionZip } from './lib/netflixExtensionZip';
import { STREAMING_PLATFORM_META, type StreamingPlatform } from './lib/streaming';
import {
  playMessageChime,
  requestBrowserNotificationPermission,
  showBrowserChatNotification,
  unlockNotificationAudio,
} from './lib/notifications';

const BASE_TITLE = 'cowatch — Peer-to-Peer Watch Party';
const SOUND_PREF_KEY = 'cowatch_chat_sound';

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const p2p = useCowatchP2P(videoRef);

  const [connectOpen, setConnectOpen] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [showMediaChooser, setShowMediaChooser] = useState(false);
  const [initialRoomCode, setInitialRoomCode] = useState<string | undefined>(undefined);
  const [initialInviteToken, setInitialInviteToken] = useState<string | undefined>(undefined);

  const [chatSoundEnabled, setChatSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_PREF_KEY);
      return saved !== '0';
    } catch {
      return true;
    }
  });
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatToast, setChatToast] = useState<{
    id: string;
    senderName: string;
    senderColor: string;
    text: string;
  } | null>(null);

  const [streamWidgetActive, setStreamWidgetActive] = useState(false);

  const notifiedMsgIdsRef = useRef<Set<string>>(
    new Set(p2p.messages.map((m) => m.id))
  );
  const toastTimerRef = useRef<number | null>(null);

  const handleToggleChatSound = () => {
    unlockNotificationAudio();
    setChatSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SOUND_PREF_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      if (next) {
        requestBrowserNotificationPermission();
        playMessageChime();
      }
      return next;
    });
  };

  // Unlock Web Audio on first user interaction so iPadOS/iOS & Chrome allow chat chimes
  useEffect(() => {
    const onFirstGesture = () => {
      unlockNotificationAudio();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstGesture);
  }, []);

  // Reset unread count and tab title when user returns to this tab
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) {
        setUnreadCount(0);
        document.title = BASE_TITLE;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.title = BASE_TITLE;
    };
  }, []);

  // Update tab title with unread count while hidden
  useEffect(() => {
    if (unreadCount > 0 && document.hidden) {
      document.title = `(${unreadCount}) New message — cowatch`;
    } else if (!document.hidden) {
      document.title = BASE_TITLE;
    }
  }, [unreadCount]);

  // Play chime + show toast + notify EXACTLY ONCE per incoming chat message
  useEffect(() => {
    if (p2p.messages.length === 0) return;

    const unseenFromOthers = p2p.messages.filter((m) => {
      if (notifiedMsgIdsRef.current.has(m.id)) return false;
      notifiedMsgIdsRef.current.add(m.id);
      return !m.isSystem && m.senderId !== p2p.selfId;
    });

    if (notifiedMsgIdsRef.current.size > 400) {
      const ids = Array.from(notifiedMsgIdsRef.current);
      notifiedMsgIdsRef.current = new Set(ids.slice(-200));
    }

    if (unseenFromOthers.length === 0) return;

    const latestIncoming = unseenFromOthers[unseenFromOthers.length - 1];
    // When user is watching inside the Netflix/Prime/Hotstar tab via the cowatch extension,
    // that visible streaming tab plays the chime & shows the toast once — do NOT double-alert here.
    const handledByStreamingWidget = document.hidden && streamWidgetActive;

    if (!handledByStreamingWidget && chatSoundEnabled) {
      playMessageChime();
    }

    setChatToast({
      id: latestIncoming.id,
      senderName: latestIncoming.senderName,
      senderColor: latestIncoming.senderColor,
      text: latestIncoming.text,
    });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setChatToast(null);
    }, 4200);

    if (document.hidden) {
      setUnreadCount((c) => c + unseenFromOthers.length);
      if (!handledByStreamingWidget) {
        showBrowserChatNotification(
          latestIncoming.senderName,
          latestIncoming.text,
          latestIncoming.id
        );
      }
    }
  }, [chatSoundEnabled, p2p.messages, p2p.selfId, streamWidgetActive]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Auto-detect #room=<digits> or #join=<token> in URL hash across Android, iOS, iPad, and desktop browsers
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#room=')) {
      const code = decodeURIComponent(hash.slice('#room='.length)).replace(/\D/g, '').slice(0, 8);
      if (code) {
        setInitialRoomCode(code);
        setConnectOpen(true);
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    } else if (hash.startsWith('#join=')) {
      const token = decodeURIComponent(hash.slice('#join='.length));
      if (token) {
        setInitialInviteToken(token);
        setConnectOpen(true);
        // Clean hash from address bar without reloading
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    }
  }, []);

  // Desktop keyboard shortcuts (ignored while typing in form controls)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const video = videoRef.current;
      if (!video || p2p.media.mode === 'none') return;

      if (e.code === 'Space') {
        if (!p2p.canControlPlayback) return;
        e.preventDefault();
        if (video.paused) {
          void video.play().catch(() => {});
        } else {
          video.pause();
        }
      } else if (e.key.toLowerCase() === 'm') {
        video.muted = !video.muted;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [p2p]);

  const connectedPeerCount = p2p.peers.filter((p) => p.connectionState === 'connected').length || 1;
  const activeInviteUrl = p2p.roomCode
    ? `${window.location.origin}${window.location.pathname}#room=${p2p.roomCode}`
    : p2p.inviteSlots.find((s) => s.status === 'waiting-answer')?.inviteUrl ||
      p2p.inviteSlots[0]?.inviteUrl ||
      '';

  return (
    <div id="top" className="min-h-screen bg-[#0B0C0E] text-[#F4F4F5] flex flex-col">
      <Header
        onOpenConnect={() => setConnectOpen(true)}
        onOpenMediaModal={() => setShowMediaChooser(true)}
        onOpenSpecsDeploy={() => setSpecsOpen(true)}
        onFocusRoom={() => {
          setConnectOpen(false);
          setSpecsOpen(false);
        }}
        connectedPeerCount={connectedPeerCount}
        roomActive={p2p.roomActive}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px] lg:items-start">
          <VideoStage
            videoRef={videoRef}
            media={p2p.media}
            remoteMediaStream={p2p.remoteMediaStream}
            localBroadcastStream={p2p.localBroadcastStream}
            canControlPlayback={p2p.canControlPlayback}
            role={p2p.role}
            roomActive={p2p.roomActive}
            roomCode={p2p.roomCode}
            controlPolicy={p2p.controlPolicy}
            peers={p2p.peers}
            inviteUrl={activeInviteUrl}
            reactions={p2p.reactions}
            onEmitSync={p2p.emitVideoSync}
            onExternalPlaybackSnapshot={p2p.updateExternalPlaybackSnapshot}
            onStreamingWidgetState={setStreamWidgetActive}
            remoteSyncCommand={p2p.remoteSyncCommand}
            onSendReaction={p2p.sendReaction}
            onSendChat={p2p.sendChatMessage}
            onUpdateControlPolicy={p2p.updateControlPolicy}
            onCreatePartyFromNetflix={async (url, title) => {
              await p2p.loadVideoUrl(url, title || 'Watch Party');
              if (!p2p.roomActive) {
                await p2p.createPartyWithRoomCode(title || p2p.roomName);
              }
            }}
            roomName={p2p.roomName}
            peerCount={connectedPeerCount}
            messages={p2p.messages}
            onLoadUrl={p2p.loadVideoUrl}
            onLoadFile={(file) => p2p.loadLocalFile(file, false)}
            onStartScreenShare={p2p.startScreenShare}
            onStartDemoReel={p2p.startDemoReel}
            onBroadcastFileStream={p2p.broadcastCurrentVideoElement}
            onStopBroadcast={p2p.stopLocalBroadcast}
            onOpenConnect={() => setConnectOpen(true)}
            showMediaChooser={showMediaChooser}
            setShowMediaChooser={setShowMediaChooser}
            isInCall={p2p.isInCall}
            selfId={p2p.selfId}
            selfColor={p2p.selfColor}
            displayName={p2p.displayName}
            localCallStream={p2p.localCallStream}
            isCamOn={p2p.isCamOn}
            isMicOn={p2p.isMicOn}
            remoteCallParticipants={p2p.remoteCallParticipants}
            onToggleMic={p2p.toggleMicrophone}
            onToggleCam={p2p.toggleCamera}
            onStartCall={p2p.startCall}
            onLeaveCall={p2p.leaveCall}
            callError={p2p.callError}
            onDismissCallError={p2p.clearCallError}
            onToggleVideoCallQuick={() => {
              if (p2p.isInCall) {
                void p2p.leaveCall();
              } else {
                void p2p.startCall(true).catch(() => {});
              }
            }}
          />

          <PartySidebar
            roomName={p2p.roomName}
            role={p2p.role}
            roomActive={p2p.roomActive}
            roomCode={p2p.roomCode}
            displayName={p2p.displayName}
            onChangeDisplayName={p2p.setDisplayName}
            controlPolicy={p2p.controlPolicy}
            onUpdateControlPolicy={p2p.updateControlPolicy}
            peers={p2p.peers}
            messages={p2p.messages}
            typingPeers={p2p.typingPeers}
            syncLogs={p2p.syncLogs}
            lastDriftMs={p2p.lastDriftMs}
            onSendChat={p2p.sendChatMessage}
            onSendTyping={p2p.sendTyping}
            onOpenConnect={() => setConnectOpen(true)}
            selfId={p2p.selfId}
            selfColor={p2p.selfColor}
            localCallStream={p2p.localCallStream}
            isInCall={p2p.isInCall}
            isCamOn={p2p.isCamOn}
            isMicOn={p2p.isMicOn}
            remoteCallParticipants={p2p.remoteCallParticipants}
            callError={p2p.callError}
            onStartCall={p2p.startCall}
            onLeaveCall={p2p.leaveCall}
            onToggleCam={p2p.toggleCamera}
            onToggleMic={p2p.toggleMicrophone}
            onSwitchCamera={p2p.switchCamera}
            chatSoundEnabled={chatSoundEnabled}
            onToggleChatSound={handleToggleChatSound}
            floatingCallCardsActive={true}
          />
        </div>

        {/* cowatch for Android & iOS (Installable App + Streaming Apps Hub + Native Capacitor Wrapper) */}
        <section
          id="mobile-app"
          className="mt-6 rounded-2xl border border-white/[0.08] bg-[#131519] p-5 sm:p-6"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <img
                src="/pwa-192x192.png"
                alt="cowatch mobile app icon"
                className="h-14 w-14 rounded-xl object-cover shadow-md shrink-0"
              />
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#E5A93B]">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Android &amp; iOS</span>
                </div>
                <h2 className="mt-0.5 font-display text-lg sm:text-xl font-bold text-[#F4F4F5]">
                  cowatch Mobile App &amp; Streaming Hub
                </h2>
                <p className="mt-1 text-sm text-[#9CA3AF] max-w-2xl">
                  Install cowatch straight to your Android or iPhone/iPad home screen for fullscreen watch parties, floating video call cards, chat chimes, and quick launch into Netflix, Amazon Prime Video, and Hotstar together.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <PWAInstallButton variant="primary" label="Install on Phone" />
              <button
                type="button"
                onClick={() => void downloadCowatchAndroidRaveZip()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5A93B]/60 bg-[#E5A93B]/15 px-4 py-3 text-sm font-semibold text-[#E5A93B] hover:bg-[#E5A93B]/25 transition-colors cursor-pointer min-h-[44px]"
              >
                <Download className="h-4 w-4" />
                <span>Android APK Builder (.zip)</span>
              </button>
              <button
                type="button"
                onClick={() => void downloadCowatchMobileZip()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.14] bg-[#0B0C0E] px-4 py-3 text-sm font-semibold text-[#F4F4F5] hover:border-white/[0.3] transition-colors cursor-pointer min-h-[44px]"
              >
                <Download className="h-4 w-4" />
                <span>iOS / Capacitor (.zip)</span>
              </button>
            </div>
          </div>

          {/* Unified Streaming Apps Launcher Hub */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/[0.07] pt-5">
            {([
              ...(['netflix', 'prime', 'hotstar'] as StreamingPlatform[]).map((platform) => {
                const meta = STREAMING_PLATFORM_META[platform];
                return {
                  id: platform,
                  name:
                    platform === 'prime'
                      ? 'Amazon Prime Video'
                      : platform === 'hotstar'
                        ? 'Hotstar / JioHotstar'
                        : 'Netflix',
                  label: meta.label,
                  homeUrl: meta.homeUrl,
                  accentColor: meta.accentColor,
                  subtitle:
                    platform === 'netflix'
                      ? 'Auto-syncs in desktop extension & Android APK WebView.'
                      : platform === 'prime'
                        ? 'Open Prime Video with synced controls & call cards.'
                        : 'Open Hotstar / JioHotstar with room codes & sync.',
                };
              }),
              {
                id: 'youtube',
                name: 'YouTube',
                label: 'YouTube Watch Party',
                homeUrl: 'https://www.youtube.com',
                accentColor: '#FF0000',
                subtitle: 'Full embedded sync directly on Android, iOS & desktop.',
              },
            ]).map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0C0E] p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.accentColor }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[#F4F4F5] truncate">
                        {item.name}
                      </span>
                    </div>
                    <Tv className="h-4 w-4 text-[#9CA3AF] shrink-0" />
                  </div>
                  <p className="mt-1.5 text-xs text-[#9CA3AF] leading-relaxed">{item.subtitle}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const bridge = (window as unknown as {
                        CowatchAndroid?: { openStreamUrl?: (url: string) => void };
                      }).CowatchAndroid;
                      if (bridge?.openStreamUrl) {
                        bridge.openStreamUrl(item.homeUrl);
                      }
                      void p2p.loadVideoUrl(item.homeUrl, item.label);
                      document.getElementById('top')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="flex-1 inline-flex items-center justify-center rounded-lg border border-white/[0.12] bg-[#131519] px-3 py-2 text-xs font-semibold text-[#F4F4F5] hover:border-[#E5A93B]/60 hover:text-[#E5A93B] transition-colors cursor-pointer min-h-[36px]"
                  >
                    Load in Room
                  </button>
                  <a
                    href={item.homeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90 min-h-[36px]"
                    style={{ backgroundColor: item.accentColor, color: '#FFFFFF' }}
                  >
                    <span>Open</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {/* Transparent Rave-style Android APK + iOS/Web guidance */}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between text-xs text-[#9CA3AF]">
            <div className="flex items-start gap-2 max-w-3xl">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E5A93B]" />
              <p className="leading-relaxed">
                <strong className="text-[#F4F4F5]">Rave-style Android APK:</strong> <code className="font-mono text-[#E5A93B]">cowatch-android-rave.zip</code> runs Netflix, Prime Video, Hotstar, and YouTube inside a Widevine DRM WebView with an injected JS auto-sync bridge, Picture-in-Picture, Desktop UA toggle, 50% audio ducking chimes, and a ready-made GitHub Actions workflow to compile <code className="font-mono text-[#F4F4F5]">app-debug.apk</code> in the cloud. On iOS, FairPlay DRM and Apple policies restrict embedded Netflix browsers, so use Split View + 3-2-1 Sync Cue with the Capacitor project.
              </p>
            </div>
            <span className="text-[11px] text-[#9CA3AF] shrink-0">
              No Android Studio needed via GitHub Actions.
            </span>
          </div>
        </section>

        {/* cowatch Desktop Extension Download & What It Supports */}
        <section
          id="extension"
          className="mt-6 rounded-2xl border border-white/[0.08] bg-[#131519] p-5 sm:p-6"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <img
                src="/assets/aistudio/cowatch_icon_fbd6f390.png"
                alt="cowatch extension icon"
                className="h-14 w-14 rounded-xl object-cover shadow-md shrink-0"
              />
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#F4F4F5]">
                  cowatch Browser Extension (v1.5.3)
                </h2>
                <p className="mt-1 text-sm text-[#9CA3AF] max-w-2xl">
                  Watch directly inside your favorite streaming site with the docked party sidebar, live floating video call cards, chat notifications, and automatic Play / Pause / Seek sync.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-start lg:items-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void downloadCowatchExtensionZip()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E5A93B] px-5 py-3 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] transition-colors cursor-pointer min-h-[44px]"
              >
                <Download className="h-4 w-4" />
                <span>Download Extension (.zip)</span>
              </button>
              <span className="text-[11px] text-[#9CA3AF]">
                Chrome, Edge &amp; Brave (Desktop)
              </span>
            </div>
          </div>

          {/* Supported platforms & features grid */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/[0.07] pt-5">
            <div className="rounded-xl border border-white/[0.07] bg-[#0B0C0E] p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
                <Tv className="h-4 w-4 text-[#E50914]" />
                <span>Streaming Sites</span>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                Auto-detects <strong className="text-[#F4F4F5]">Netflix</strong>, <strong className="text-[#F4F4F5]">Amazon Prime Video</strong>, and <strong className="text-[#F4F4F5]">Hotstar / JioHotstar</strong>.
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#0B0C0E] p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
                <Video className="h-4 w-4 text-[#E5A93B]" />
                <span>Floating Video Cards</span>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                Every caller floats right over the movie — drag, resize (<span className="text-[#F4F4F5]">S/M/L</span> or corner grip), and minimize each card.
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#0B0C0E] p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
                <Volume2 className="h-4 w-4 text-[#34D399]" />
                <span>Smart Sound Alerts</span>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                Loud message chime that lowers the show&apos;s volume to <strong className="text-[#F4F4F5]">50%</strong> until the notification finishes playing.
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#0B0C0E] p-3.5 space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
                <Monitor className="h-4 w-4 text-[#00A8E1]" />
                <span>Synced Controls &amp; Chat</span>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                Docked sidebar inside fullscreen with 8-digit Room Codes, emoji reactions, unread badges, and host-only toggle.
              </p>
            </div>
          </div>

          {/* 3-step install note + iPad note */}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[#9CA3AF]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 text-[#F4F4F5]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399]" />
                1. Unzip <code className="font-mono text-[#E5A93B]">cowatch-extension.zip</code>
              </span>
              <span>2. Open <code className="font-mono text-[#F4F4F5]">chrome://extensions</code> &amp; enable Developer mode</span>
              <span>3. Click <strong className="text-[#F4F4F5]">Load unpacked</strong></span>
            </div>
            <span className="text-[11px] text-[#9CA3AF] shrink-0">
              iPad browsers don&apos;t support extensions — use cowatch directly with 3-2-1 Sync Cue.
            </span>
          </div>
        </section>

        {/* Footer links below main workspace */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-xs text-[#9CA3AF]">
          <div className="flex flex-wrap items-center gap-2">
            <span>cowatch</span>
            <span aria-hidden="true">·</span>
            <span>Direct WebRTC Peer-to-Peer</span>
            <span aria-hidden="true">·</span>
            <span>Android, iOS, iPad, macOS, Windows &amp; Linux</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowMediaChooser(true)}
              className="text-[#F4F4F5] hover:text-[#E5A93B] cursor-pointer py-1 md:hidden"
            >
              Media Sources
            </button>
            <button
              type="button"
              onClick={() => setSpecsOpen(true)}
              className="text-[#F4F4F5] hover:text-[#E5A93B] cursor-pointer py-1"
            >
              Requirements &amp; Deploy Guide
            </button>
          </div>
        </div>
      </main>

      {/* Incoming Chat Message Notification Toast */}
      {chatToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 z-50 flex max-w-xs items-start gap-2.5 rounded-xl border border-[#E5A93B]/55 bg-[#131519]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
        >
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#E5A93B]" />
          <div className="min-w-0 flex-1">
            <div
              className="text-xs font-semibold truncate"
              style={{ color: chatToast.senderColor }}
            >
              {chatToast.senderName}
            </div>
            <p className="mt-0.5 text-xs text-[#F4F4F5] break-words line-clamp-2">
              {chatToast.text}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setChatToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <ConnectModal
        isOpen={connectOpen}
        onClose={() => setConnectOpen(false)}
        role={p2p.role}
        roomName={p2p.roomName}
        setRoomName={p2p.setRoomName}
        displayName={p2p.displayName}
        setDisplayName={p2p.setDisplayName}
        roomActive={p2p.roomActive}
        roomCode={p2p.roomCode}
        roomCodeStatus={p2p.roomCodeStatus}
        inviteSlots={p2p.inviteSlots}
        guestReturnToken={p2p.guestReturnToken}
        guestConnectionState={p2p.guestConnectionState}
        localTabRooms={p2p.localTabRooms}
        initialRoomCode={initialRoomCode}
        initialInviteToken={initialInviteToken}
        iceDiagnostic={p2p.iceDiagnostic}
        turnConfig={p2p.turnConfig}
        onUpdateTurnConfig={p2p.updateTurnConfig}
        onCreatePartyWithCode={p2p.createPartyWithRoomCode}
        onJoinWithRoomCode={p2p.joinWithRoomCode}
        onCreateParty={p2p.createPartyRoom}
        onCreateAdditionalInvite={p2p.createAdditionalInvite}
        onAcceptReturnToken={p2p.acceptGuestReturnToken}
        onJoinWithInviteToken={p2p.joinWithInviteToken}
        onJoinLocalTabRoom={p2p.joinLocalTabRoom}
        onDisconnect={p2p.disconnectParty}
      />

      <SpecsAndDeployModal isOpen={specsOpen} onClose={() => setSpecsOpen(false)} />
      <OfflineIndicator />
    </div>
  );
}
