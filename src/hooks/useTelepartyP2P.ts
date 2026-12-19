import Peer, { DataConnection } from 'peerjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { decodeSignalToken, encodeSignalToken } from '../lib/compression';
import { createDemoReelStream, DemoReelHandle } from '../lib/demoReel';
import { extractStreamingWatchInfo, isStreamingMode, STREAMING_PLATFORM_META } from '../lib/streaming';
import { generateRoomCode, isValidRoomCode, sanitizeRoomCode, toPeerJsRoomId } from '../lib/roomCode';
import { extractYouTubeVideoId } from '../lib/youtube';
import {
  CallParticipant,
  ChatMessage,
  ControlPolicy,
  DataChannelPacket,
  LocalTabRoom,
  MediaDescriptor,
  PeerInfo,
  PeerRole,
  PendingInviteSlot,
  ReactionBurst,
  StreamOwnerMeta,
  SyncLogEntry,
} from '../types/teleparty';

export interface TurnConfig {
  url: string;
  username: string;
  credential: string;
}

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
];

export function loadTurnConfig(): TurnConfig {
  try {
    const raw = localStorage.getItem('tp_plus_turn');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TurnConfig>;
      return {
        url: parsed.url || '',
        username: parsed.username || '',
        credential: parsed.credential || '',
      };
    }
  } catch {
    // ignore
  }
  return { url: '', username: '', credential: '' };
}

function buildIceConfiguration(turn?: TurnConfig): RTCConfiguration {
  const servers: RTCIceServer[] = [...DEFAULT_STUN_SERVERS];
  const activeTurn = turn || loadTurnConfig();
  if (activeTurn.url.trim()) {
    servers.push({
      urls: activeTurn.url.trim(),
      username: activeTurn.username.trim() || undefined,
      credential: activeTurn.credential.trim() || undefined,
    });
  }
  return { iceServers: servers };
}

function summarizeSdpCandidates(sdp: string): string {
  const lines = sdp.split('\n').filter((l) => l.startsWith('a=candidate:'));
  let host = 0;
  let srflx = 0;
  let relay = 0;
  for (const line of lines) {
    if (line.includes(' typ host')) host++;
    else if (line.includes(' typ srflx')) srflx++;
    else if (line.includes(' typ relay')) relay++;
  }
  return `host:${host} · stun:${srflx} · relay:${relay}`;
}

const PEER_COLORS = ['#E5A93B', '#60A5FA', '#34D399', '#F472B6', '#A78BFA', '#FB923C'];
const LOCAL_SIGNAL_CHANNEL = 'teleparty-plus-local-signal';

function randomId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PEER_COLORS[hash % PEER_COLORS.length];
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2600): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    let softTimer: number | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onStateChange);
      pc.removeEventListener('icecandidate', onCandidate);
      clearTimeout(hardTimer);
      if (softTimer !== null) clearTimeout(softTimer);
      resolve();
    };
    const onStateChange = () => {
      if (pc.iceGatheringState === 'complete') {
        finish();
      }
    };
    const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
      if (ev.candidate === null) {
        finish();
      } else if (
        (ev.candidate.type === 'srflx' || ev.candidate.type === 'relay') &&
        softTimer === null
      ) {
        // Public STUN candidate received; allow 350ms for any extra candidates then settle
        softTimer = window.setTimeout(finish, 350);
      }
    };
    const hardTimer = window.setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onStateChange);
    pc.addEventListener('icecandidate', onCandidate);
  });
}

interface InternalPeerConn {
  slotId: string;
  peerId: string;
  name: string;
  color: string;
  role: PeerRole;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  rttMs: number | null;
  driftMs: number | null;
  clockOffsetMs: number;
  makingOffer: boolean;
  pendingRenegotiate: boolean;
  broadcastSenders: RTCRtpSender[];
  callSenders: RTCRtpSender[];
  forwardedCallSenders: Map<string, RTCRtpSender[]>; // remotePeerId -> senders
}

export function useTelepartyP2P(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const [selfId] = useState(() => randomId('peer'));
  const [displayName, setDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('tp_plus_name') || 'Viewer ' + Math.floor(100 + Math.random() * 899);
    } catch {
      return 'Viewer';
    }
  });
  const [selfColor] = useState(() => pickColor(selfId));

  const [role, setRole] = useState<PeerRole>('host');
  const [roomName, setRoomName] = useState<string>('Friday Screening Room');
  const [roomActive, setRoomActive] = useState<boolean>(false);
  const [controlPolicy, setControlPolicy] = useState<ControlPolicy>('everyone');

  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [roomCode, setRoomCode] = useState<string>('');
  const [roomCodeStatus, setRoomCodeStatus] = useState<'idle' | 'opening' | 'ready' | 'joining' | 'error'>('idle');
  const [inviteSlots, setInviteSlots] = useState<PendingInviteSlot[]>([]);
  const [guestReturnToken, setGuestReturnToken] = useState<string>('');
  const [guestConnectionState, setGuestConnectionState] = useState<RTCPeerConnectionState | 'idle'>('idle');
  const [localTabRooms, setLocalTabRooms] = useState<LocalTabRoom[]>([]);

  const [media, setMedia] = useState<MediaDescriptor>({
    mode: 'none',
    title: 'No media loaded',
    isBroadcastingStream: false,
  });
  const [remoteMediaStream, setRemoteMediaStream] = useState<MediaStream | null>(null);
  const [localBroadcastStream, setLocalBroadcastStream] = useState<MediaStream | null>(null);

  // P2P Video / Voice Call state
  const [localCallStream, setLocalCallStream] = useState<MediaStream | null>(null);
  const [isInCall, setIsInCall] = useState<boolean>(false);
  const [isCamOn, setIsCamOn] = useState<boolean>(false);
  const [isMicOn, setIsMicOn] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [remoteCallParticipants, setRemoteCallParticipants] = useState<CallParticipant[]>([]);
  const [callError, setCallError] = useState<string | null>(null);
  const [iceDiagnostic, setIceDiagnostic] = useState<string>('');
  const [turnConfig, setTurnConfig] = useState<TurnConfig>(() => loadTurnConfig());

  const updateTurnConfig = useCallback((next: TurnConfig) => {
    setTurnConfig(next);
    try {
      localStorage.setItem('tp_plus_turn', JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingPeers, setTypingPeers] = useState<Record<string, string>>({});
  const [reactions, setReactions] = useState<ReactionBurst[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [lastDriftMs, setLastDriftMs] = useState<number | null>(null);

  // Refs for low-latency callbacks without stale closures
  const connectionsRef = useRef<Map<string, InternalPeerConn>>(new Map());
  const roleRef = useRef<PeerRole>(role);
  const roomNameRef = useRef<string>(roomName);
  const roomActiveRef = useRef<boolean>(roomActive);
  const displayNameRef = useRef<string>(displayName);
  const controlPolicyRef = useRef<ControlPolicy>(controlPolicy);
  const mediaRef = useRef<MediaDescriptor>(media);
  const localBroadcastStreamRef = useRef<MediaStream | null>(localBroadcastStream);
  const localCallStreamRef = useRef<MediaStream | null>(localCallStream);
  const isInCallRef = useRef<boolean>(isInCall);
  const isCamOnRef = useRef<boolean>(isCamOn);
  const isMicOnRef = useRef<boolean>(isMicOn);
  const demoReelRef = useRef<DemoReelHandle | null>(null);

  const streamDirectoryRef = useRef<Map<string, StreamOwnerMeta>>(new Map());
  const remoteCallMapRef = useRef<Map<string, CallParticipant>>(new Map());

  const seqRef = useRef<number>(0);
  const lastRemoteSeqRef = useRef<number>(0);
  const remoteSyncGuardUntilRef = useRef<number>(0);
  const remoteSeekTargetRef = useRef<{ time: number; until: number } | null>(null);
  const pendingRemoteSyncRef = useRef<{
    packet: Extract<DataChannelPacket, { type: 'sync:state' }>;
    clockOffsetMs: number;
    rttMs: number | null;
  } | null>(null);
  const playbackSnapshotRef = useRef<{ isPlaying: boolean; currentTime: number; playbackRate: number }>({
    isPlaying: false,
    currentTime: 0,
    playbackRate: 1,
  });
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const localRoomIdRef = useRef<string>(randomId('room'));
  const signalPeerRef = useRef<Peer | null>(null);
  const [remoteSyncCommand, setRemoteSyncCommand] = useState<{
    isPlaying: boolean;
    currentTime: number;
    playbackRate: number;
    action: string;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);
  useEffect(() => {
    roomNameRef.current = roomName;
  }, [roomName]);
  useEffect(() => {
    roomActiveRef.current = roomActive;
  }, [roomActive]);
  useEffect(() => {
    displayNameRef.current = displayName;
    try {
      localStorage.setItem('tp_plus_name', displayName);
    } catch {
      // ignore storage failure
    }
  }, [displayName]);
  useEffect(() => {
    controlPolicyRef.current = controlPolicy;
  }, [controlPolicy]);
  useEffect(() => {
    mediaRef.current = media;
  }, [media]);
  useEffect(() => {
    localBroadcastStreamRef.current = localBroadcastStream;
  }, [localBroadcastStream]);
  useEffect(() => {
    localCallStreamRef.current = localCallStream;
  }, [localCallStream]);
  useEffect(() => {
    isInCallRef.current = isInCall;
  }, [isInCall]);
  useEffect(() => {
    isCamOnRef.current = isCamOn;
  }, [isCamOn]);
  useEffect(() => {
    isMicOnRef.current = isMicOn;
  }, [isMicOn]);

  const flushRemoteCallParticipants = useCallback(() => {
    setRemoteCallParticipants(
      Array.from(remoteCallMapRef.current.values()).filter((p) => p.active)
    );
  }, []);

  const appendSyncLog = useCallback((actor: string, action: string, detail: string) => {
    setSyncLogs((prev) => [
      {
        id: randomId('log'),
        timestamp: Date.now(),
        actor,
        action,
        detail,
      },
      ...prev.slice(0, 39),
    ]);
  }, []);

  const appendSystemMessage = useCallback((text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: randomId('sys'),
        senderId: 'system',
        senderName: 'Party',
        senderColor: '#9CA3AF',
        text,
        timestamp: Date.now(),
        isSystem: true,
      },
    ]);
  }, []);

  const buildPeerRoster = useCallback((): PeerInfo[] => {
    const list: PeerInfo[] = [
      {
        id: selfId,
        name: displayNameRef.current,
        color: selfColor,
        role: roleRef.current,
        connectionState: 'connected',
        dataChannelState: 'open',
        rttMs: 0,
        driftMs: 0,
      },
    ];
    connectionsRef.current.forEach((entry) => {
      list.push({
        id: entry.peerId,
        name: entry.name,
        color: entry.color,
        role: entry.role,
        connectionState: entry.pc.connectionState,
        dataChannelState: entry.dc ? entry.dc.readyState : 'none',
        rttMs: entry.rttMs,
        driftMs: entry.driftMs,
      });
    });
    return list;
  }, [selfColor, selfId]);

  const sendPacket = useCallback((dc: RTCDataChannel | null, packet: DataChannelPacket) => {
    if (dc && dc.readyState === 'open') {
      try {
        dc.send(JSON.stringify(packet));
      } catch {
        // ignore closed channel race
      }
    }
  }, []);

  const broadcastPacket = useCallback(
    (packet: DataChannelPacket, excludeSlotId?: string) => {
      connectionsRef.current.forEach((entry, slotId) => {
        if (excludeSlotId && slotId === excludeSlotId) return;
        sendPacket(entry.dc, packet);
      });
    },
    [sendPacket]
  );

  // Build stream ownership directory for any outgoing renegotiation offer
  const buildLocalStreamDirectory = useCallback((): StreamOwnerMeta[] => {
    const list: StreamOwnerMeta[] = [];
    if (localBroadcastStreamRef.current) {
      list.push({
        streamId: localBroadcastStreamRef.current.id,
        purpose: 'broadcast',
        peerId: selfId,
        peerName: displayNameRef.current,
        peerColor: selfColor,
      });
    }
    if (localCallStreamRef.current && isInCallRef.current) {
      list.push({
        streamId: localCallStreamRef.current.id,
        purpose: 'call',
        peerId: selfId,
        peerName: displayNameRef.current,
        peerColor: selfColor,
        camOn: isCamOnRef.current,
        micOn: isMicOnRef.current,
      });
    }
    // Include forwarded guest call streams when Host
    if (roleRef.current === 'host') {
      remoteCallMapRef.current.forEach((p) => {
        if (p.active && p.streamId) {
          list.push({
            streamId: p.streamId,
            purpose: 'call',
            peerId: p.peerId,
            peerName: p.name,
            peerColor: p.color,
            camOn: p.camOn,
            micOn: p.micOn,
          });
        }
      });
    }
    return list;
  }, [selfColor, selfId]);

  const renegotiateEntry = useCallback(
    async (entry: InternalPeerConn) => {
      if (!entry.dc || entry.dc.readyState !== 'open') {
        entry.pendingRenegotiate = true;
        return;
      }
      if (entry.makingOffer || entry.pc.signalingState !== 'stable') {
        entry.pendingRenegotiate = true;
        return;
      }
      try {
        entry.pendingRenegotiate = false;
        entry.makingOffer = true;
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        if (entry.pc.localDescription) {
          sendPacket(entry.dc, {
            type: 'renegotiate:offer',
            sdp: entry.pc.localDescription.sdp,
            streamDirectory: buildLocalStreamDirectory(),
          });
        }
      } catch {
        // Retry once signaling returns to stable if tracks changed
        entry.pendingRenegotiate = true;
      } finally {
        entry.makingOffer = false;
      }
    },
    [buildLocalStreamDirectory, sendPacket]
  );

  const drainPendingRenegotiation = useCallback(
    (entry: InternalPeerConn) => {
      if (
        entry.pendingRenegotiate &&
        !entry.makingOffer &&
        entry.pc.signalingState === 'stable' &&
        entry.dc &&
        entry.dc.readyState === 'open'
      ) {
        window.setTimeout(() => {
          if (
            entry.pendingRenegotiate &&
            !entry.makingOffer &&
            entry.pc.signalingState === 'stable'
          ) {
            void renegotiateEntry(entry);
          }
        }, 40);
      }
    },
    [renegotiateEntry]
  );

  const findStreamOwnerByStreamId = useCallback((streamId: string): StreamOwnerMeta | undefined => {
    const direct = streamDirectoryRef.current.get(streamId);
    if (direct) return direct;
    for (const p of remoteCallMapRef.current.values()) {
      if (p.streamId === streamId) {
        return {
          streamId,
          purpose: 'call',
          peerId: p.peerId,
          peerName: p.name,
          peerColor: p.color,
          camOn: p.camOn,
          micOn: p.micOn,
        };
      }
    }
    return undefined;
  }, []);

  const syncPeersState = useCallback(() => {
    if (roleRef.current === 'host') {
      const roster = buildPeerRoster();
      setPeers(roster);
      broadcastPacket({
        type: 'roster:update',
        roomName: roomNameRef.current,
        controlPolicy: controlPolicyRef.current,
        peers: roster,
        media: mediaRef.current,
      });
    } else {
      setPeers((prev) => {
        const entry = Array.from(connectionsRef.current.values())[0];
        if (!entry) return prev;
        setGuestConnectionState(entry.pc.connectionState);
        return prev;
      });
    }
  }, [broadcastPacket, buildPeerRoster]);

  // Apply remote sync state to local <video> (or YouTube iframe) safely without triggering echo loops
  const applyRemoteSync = useCallback(
    (packet: Extract<DataChannelPacket, { type: 'sync:state' }>, clockOffsetMs: number, rttMs: number | null) => {
      if (packet.senderId === selfId) return;
      lastRemoteSeqRef.current = packet.seq;

      const oneWaySec = rttMs !== null ? rttMs / 2000 : 0.04;
      const elapsedSinceSend = Math.max(0, (Date.now() - (packet.sentAtWall + clockOffsetMs)) / 1000);
      const targetTime = packet.isPlaying
        ? packet.currentTime + (oneWaySec + Math.min(elapsedSinceSend, 1.5)) * packet.playbackRate
        : packet.currentTime;

      if (packet.action !== 'heartbeat') {
        remoteSyncGuardUntilRef.current = performance.now() + 900;
      }
      playbackSnapshotRef.current = {
        isPlaying: packet.isPlaying,
        currentTime: targetTime,
        playbackRate: packet.playbackRate,
      };

      if (mediaRef.current.mode === 'youtube' || isStreamingMode(mediaRef.current.mode)) {
        setRemoteSyncCommand({
          isPlaying: packet.isPlaying,
          currentTime: targetTime,
          playbackRate: packet.playbackRate,
          action: packet.action,
          nonce: Date.now() + Math.random(),
        });
        if (packet.action !== 'heartbeat') {
          const label = isStreamingMode(mediaRef.current.mode)
            ? STREAMING_PLATFORM_META[mediaRef.current.mode].shortLabel
            : 'YouTube';
          appendSyncLog(packet.senderName, packet.action, `${label} t=${targetTime.toFixed(1)}s`);
        }
        return;
      }

      const video = videoRef.current;
      if (!video) return;

      const isLiveStream = Boolean(video.srcObject);

      // If video has not loaded metadata yet (e.g. just received media:announce), queue sync for loadedmetadata
      if (!isLiveStream && video.readyState < 1) {
        pendingRemoteSyncRef.current = { packet, clockOffsetMs, rttMs };
        return;
      }
      pendingRemoteSyncRef.current = null;

      const driftSec = isLiveStream ? 0 : video.currentTime - targetTime;
      const driftMs = Math.round(driftSec * 1000);
      setLastDriftMs(driftMs);

      if (!isLiveStream) {
        if (packet.action === 'seek' || Math.abs(driftSec) > 0.45) {
          if (Number.isFinite(targetTime) && targetTime >= 0) {
            remoteSeekTargetRef.current = { time: targetTime, until: performance.now() + 2000 };
            video.currentTime = targetTime;
          }
          video.playbackRate = packet.playbackRate;
        } else if (packet.isPlaying && Math.abs(driftSec) > 0.14) {
          const nudge = driftSec > 0 ? 0.96 : 1.04;
          video.playbackRate = Number((packet.playbackRate * nudge).toFixed(2));
        } else if (Math.abs(video.playbackRate - packet.playbackRate) > 0.01) {
          video.playbackRate = packet.playbackRate;
        }
      }

      if (packet.isPlaying && video.paused) {
        video.play().catch((err) => {
          if (err && (err.name === 'NotAllowedError' || String(err).includes('play()'))) {
            video.muted = true;
            video.play().catch(() => {});
          }
        });
      } else if (!packet.isPlaying && !video.paused) {
        video.pause();
      }

      if (packet.action !== 'heartbeat') {
        appendSyncLog(
          packet.senderName,
          packet.action,
          isLiveStream ? 'Stream state synced' : `t=${packet.currentTime.toFixed(1)}s (drift ${driftMs}ms)`
        );
      }
    },
    [appendSyncLog, selfId, videoRef]
  );

  // Flush queued remote sync as soon as <video> loads metadata
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onLoadedMetadata = () => {
      const pending = pendingRemoteSyncRef.current;
      if (pending) {
        pendingRemoteSyncRef.current = null;
        applyRemoteSync(pending.packet, pending.clockOffsetMs, pending.rttMs);
      }
    };
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    return () => video.removeEventListener('loadedmetadata', onLoadedMetadata);
  }, [applyRemoteSync, videoRef]);

  // Attach or detach local cinema broadcast stream across all active peers
  const pushBroadcastStreamToPeers = useCallback(
    async (stream: MediaStream | null) => {
      const entries = Array.from(connectionsRef.current.values());
      for (const entry of entries) {
        entry.broadcastSenders.forEach((sender) => {
          try {
            entry.pc.removeTrack(sender);
          } catch {
            // ignore
          }
        });
        entry.broadcastSenders = [];
        if (stream) {
          stream.getTracks().forEach((track) => {
            entry.broadcastSenders.push(entry.pc.addTrack(track, stream));
          });
        }
        await renegotiateEntry(entry);
      }
    },
    [renegotiateEntry]
  );

  // Attach or detach local webcam/mic call stream across all active peers
  const pushCallStreamToPeers = useCallback(
    async (stream: MediaStream | null) => {
      const entries = Array.from(connectionsRef.current.values());
      const desiredTrackIds = new Set(stream ? stream.getTracks().map((t) => t.id) : []);
      for (const entry of entries) {
        let changed = false;
        const keptSenders: RTCRtpSender[] = [];
        for (const sender of entry.callSenders) {
          const trackId = sender.track?.id;
          if (stream && trackId && desiredTrackIds.has(trackId)) {
            keptSenders.push(sender);
          } else {
            try {
              entry.pc.removeTrack(sender);
              changed = true;
            } catch {
              // ignore
            }
          }
        }
        if (stream) {
          const existingTrackIds = new Set(
            keptSenders.map((s) => s.track?.id).filter((id): id is string => Boolean(id))
          );
          for (const track of stream.getTracks()) {
            if (!existingTrackIds.has(track.id)) {
              try {
                keptSenders.push(entry.pc.addTrack(track, stream));
                changed = true;
              } catch {
                // ignore
              }
            }
          }
        }
        entry.callSenders = keptSenders;
        if (changed) {
          await renegotiateEntry(entry);
        }
      }
    },
    [renegotiateEntry]
  );

  // Forward a Guest's call stream tracks to all other Guests (Host Hub multi-party call)
  const forwardGuestCallToOtherPeers = useCallback(
    async (sourceSlotId: string, meta: CallParticipant, stream: MediaStream) => {
      if (roleRef.current !== 'host') return;
      const liveTracks = stream.getTracks().filter((t) => t.readyState === 'live');
      const liveTrackIds = new Set(liveTracks.map((t) => t.id));
      const entries = Array.from(connectionsRef.current.values());
      for (const other of entries) {
        if (other.slotId === sourceSlotId) continue;
        if (other.peerId === meta.peerId) continue;
        const existingSenders = other.forwardedCallSenders.get(meta.peerId) || [];
        const keptSenders: RTCRtpSender[] = [];
        let changed = false;
        for (const s of existingSenders) {
          const tId = s.track?.id;
          if (tId && liveTrackIds.has(tId)) {
            keptSenders.push(s);
          } else {
            try {
              other.pc.removeTrack(s);
              changed = true;
            } catch {
              // ignore
            }
          }
        }
        const alreadySentIds = new Set(
          keptSenders.map((s) => s.track?.id).filter((id): id is string => Boolean(id))
        );
        for (const track of liveTracks) {
          if (!alreadySentIds.has(track.id)) {
            try {
              keptSenders.push(other.pc.addTrack(track, stream));
              changed = true;
            } catch {
              // ignore
            }
          }
        }
        other.forwardedCallSenders.set(meta.peerId, keptSenders);
        if (changed) {
          await renegotiateEntry(other);
        }
      }
    },
    [renegotiateEntry]
  );

  const removeForwardedGuestCall = useCallback(
    async (peerId: string) => {
      if (roleRef.current !== 'host') return;
      const entries = Array.from(connectionsRef.current.values());
      for (const other of entries) {
        const existing = other.forwardedCallSenders.get(peerId);
        if (existing && existing.length > 0) {
          existing.forEach((s) => {
            try {
              other.pc.removeTrack(s);
            } catch {
              // ignore
            }
          });
          other.forwardedCallSenders.delete(peerId);
          await renegotiateEntry(other);
        }
      }
    },
    [renegotiateEntry]
  );

  // Wire up incoming DataChannel messages for a peer connection
  const attachDataChannelHandlers = useCallback(
    (entry: InternalPeerConn, dc: RTCDataChannel) => {
      entry.dc = dc;

      dc.onopen = () => {
        sendPacket(dc, {
          type: 'hello',
          peerId: selfId,
          name: displayNameRef.current,
          color: selfColor,
          role: roleRef.current,
        });

        setInviteSlots((prev) =>
          prev.map((s) => (s.slotId === entry.slotId ? { ...s, status: 'connected' } : s))
        );

        // Announce our current call state if we are already in a call
        if (isInCallRef.current && localCallStreamRef.current) {
          sendPacket(dc, {
            type: 'call:state',
            peerId: selfId,
            name: displayNameRef.current,
            color: selfColor,
            camOn: isCamOnRef.current,
            micOn: isMicOnRef.current,
            active: true,
            streamId: localCallStreamRef.current.id,
          });
        }

        if (roleRef.current === 'host') {
          // If Host already has forwarded remote call peers, announce them and forward tracks
          remoteCallMapRef.current.forEach((p) => {
            if (p.active && p.peerId !== entry.peerId) {
              sendPacket(dc, {
                type: 'call:state',
                peerId: p.peerId,
                name: p.name,
                color: p.color,
                camOn: p.camOn,
                micOn: p.micOn,
                active: true,
                streamId: p.streamId,
              });
              if (p.stream && !entry.forwardedCallSenders.has(p.peerId)) {
                const newSenders: RTCRtpSender[] = [];
                p.stream.getTracks().forEach((track) => {
                  if (track.readyState === 'live') {
                    newSenders.push(entry.pc.addTrack(track, p.stream!));
                  }
                });
                if (newSenders.length > 0) {
                  entry.forwardedCallSenders.set(p.peerId, newSenders);
                  void renegotiateEntry(entry);
                }
              }
            }
          });

          syncPeersState();
          const video = videoRef.current;
          if (mediaRef.current.mode !== 'none') {
            sendPacket(dc, {
              type: 'media:announce',
              media: mediaRef.current,
              senderName: displayNameRef.current,
            });
            const isExtStream = isStreamingMode(mediaRef.current.mode) || mediaRef.current.mode === 'youtube';
            sendPacket(dc, {
              type: 'sync:state',
              isPlaying: isExtStream
                ? playbackSnapshotRef.current.isPlaying
                : video
                  ? !video.paused
                  : playbackSnapshotRef.current.isPlaying,
              currentTime: isExtStream
                ? playbackSnapshotRef.current.currentTime
                : video
                  ? video.currentTime || 0
                  : playbackSnapshotRef.current.currentTime,
              playbackRate: isExtStream
                ? playbackSnapshotRef.current.playbackRate
                : video
                  ? video.playbackRate || 1
                  : playbackSnapshotRef.current.playbackRate,
              sentAtWall: Date.now(),
              seq: ++seqRef.current,
              senderId: selfId,
              senderName: displayNameRef.current,
              action: 'heartbeat',
            });
          }
          drainPendingRenegotiation(entry);
        }
      };

      dc.onclose = () => {
        if (remoteCallMapRef.current.has(entry.peerId)) {
          remoteCallMapRef.current.delete(entry.peerId);
          flushRemoteCallParticipants();
          void removeForwardedGuestCall(entry.peerId);
        }
        if (roleRef.current === 'host') {
          appendSystemMessage(`${entry.name} disconnected.`);
          connectionsRef.current.delete(entry.slotId);
          syncPeersState();
        } else {
          setGuestConnectionState('disconnected');
          appendSystemMessage('Disconnected from party host.');
        }
      };

      dc.onmessage = async (event) => {
        let packet: DataChannelPacket;
        try {
          packet = JSON.parse(event.data) as DataChannelPacket;
        } catch {
          return;
        }

        switch (packet.type) {
          case 'hello': {
            const isFirstHello = entry.peerId !== packet.peerId || entry.name === 'Connecting peer...';
            entry.peerId = packet.peerId;
            entry.name = packet.name;
            entry.color = packet.color;
            entry.role = packet.role;
            if (isFirstHello) {
              appendSystemMessage(`${packet.name} joined the party.`);
              appendSyncLog(packet.name, 'joined', 'WebRTC DataChannel open');
            }
            if (roleRef.current === 'host') {
              syncPeersState();
            }
            break;
          }

          case 'roster:update': {
            if (roleRef.current === 'guest') {
              setRoomName(packet.roomName);
              setControlPolicy(packet.controlPolicy);
              setPeers(packet.peers);
              if (
                packet.media.mode !== 'none' &&
                packet.media.mode !== 'local-file' &&
                (packet.media.mode !== mediaRef.current.mode ||
                  packet.media.url !== mediaRef.current.url) &&
                !packet.media.isBroadcastingStream
              ) {
                setMedia(packet.media);
              } else if (packet.media.isBroadcastingStream && mediaRef.current.mode !== 'remote-stream') {
                setMedia({
                  mode: 'remote-stream',
                  title: packet.media.title,
                  isBroadcastingStream: true,
                  streamId: packet.media.streamId,
                });
              }
            }
            break;
          }

          case 'policy:update': {
            setControlPolicy(packet.controlPolicy);
            appendSystemMessage(
              packet.controlPolicy === 'host-only'
                ? 'Playback controls restricted to Host.'
                : 'Everyone in the party can control playback.'
            );
            break;
          }

          case 'media:announce': {
            if (packet.media.streamId) {
              streamDirectoryRef.current.set(packet.media.streamId, {
                streamId: packet.media.streamId,
                purpose: 'broadcast',
                peerId: entry.peerId,
                peerName: packet.senderName,
                peerColor: entry.color,
              });
            }
            if (packet.media.isBroadcastingStream) {
              setMedia({
                mode: 'remote-stream',
                title: packet.media.title,
                isBroadcastingStream: true,
                streamId: packet.media.streamId,
              });
            } else if (packet.media.mode === 'local-file') {
              // Do not overwrite our own local blob URL when peer picks their matching local file
              if (mediaRef.current.mode !== 'local-file') {
                setRemoteMediaStream(null);
                setMedia(packet.media);
              }
            } else {
              setRemoteMediaStream(null);
              setMedia(packet.media);
            }
            appendSystemMessage(`${packet.senderName} loaded "${packet.media.title}".`);
            appendSyncLog(packet.senderName, 'media', packet.media.title);
            if (roleRef.current === 'host') {
              broadcastPacket(packet, entry.slotId);
            }
            break;
          }

          case 'call:state': {
            if (packet.peerId === selfId) return;
            if (packet.streamId) {
              streamDirectoryRef.current.set(packet.streamId, {
                streamId: packet.streamId,
                purpose: 'call',
                peerId: packet.peerId,
                peerName: packet.name,
                peerColor: packet.color,
                camOn: packet.camOn,
                micOn: packet.micOn,
              });
            }
            if (!packet.active) {
              remoteCallMapRef.current.delete(packet.peerId);
              flushRemoteCallParticipants();
              if (roleRef.current === 'host') {
                void removeForwardedGuestCall(packet.peerId);
                broadcastPacket(packet, entry.slotId);
              }
            } else {
              let prev = remoteCallMapRef.current.get(packet.peerId);
              // Reconcile any entry that arrived via ontrack before call:state populated streamDirectory
              if (packet.streamId) {
                for (const [k, existing] of remoteCallMapRef.current.entries()) {
                  if (k !== packet.peerId && existing.streamId === packet.streamId) {
                    if (!prev?.stream && existing.stream) {
                      prev = existing;
                    }
                    remoteCallMapRef.current.delete(k);
                  }
                }
              }
              const updated: CallParticipant = {
                peerId: packet.peerId,
                name: packet.name,
                color: packet.color,
                camOn: packet.camOn,
                micOn: packet.micOn,
                active: true,
                streamId: packet.streamId || prev?.streamId,
                stream: prev?.stream || null,
              };
              remoteCallMapRef.current.set(packet.peerId, updated);
              flushRemoteCallParticipants();
              if (roleRef.current === 'host') {
                broadcastPacket(packet, entry.slotId);
                if (updated.stream) {
                  void forwardGuestCallToOtherPeers(entry.slotId, updated, updated.stream);
                }
              }
            }
            break;
          }

          case 'sync:state': {
            if (
              roleRef.current === 'host' &&
              controlPolicyRef.current === 'host-only' &&
              entry.role !== 'host'
            ) {
              return;
            }
            applyRemoteSync(packet, entry.clockOffsetMs, entry.rttMs);
            if (roleRef.current === 'host') {
              broadcastPacket(packet, entry.slotId);
            }
            break;
          }

          case 'chat:msg': {
            setMessages((prev) => {
              if (prev.some((m) => m.id === packet.message.id)) return prev;
              return [...prev, packet.message];
            });
            if (roleRef.current === 'host') {
              broadcastPacket(packet, entry.slotId);
            }
            break;
          }

          case 'chat:typing': {
            setTypingPeers((prev) => {
              const next = { ...prev };
              if (packet.isTyping) {
                next[packet.senderId] = packet.senderName;
              } else {
                delete next[packet.senderId];
              }
              return next;
            });
            if (roleRef.current === 'host') {
              broadcastPacket(packet, entry.slotId);
            }
            break;
          }

          case 'reaction:burst': {
            setReactions((prev) => [...prev.slice(-18), packet.reaction]);
            if (roleRef.current === 'host') {
              broadcastPacket(packet, entry.slotId);
            }
            break;
          }

          case 'ping': {
            sendPacket(dc, {
              type: 'pong',
              t0: packet.t0,
              echoWall: packet.sentAtWall,
              respondedAtWall: Date.now(),
            });
            break;
          }

          case 'pong': {
            const rtt = Math.max(1, Math.round(performance.now() - packet.t0));
            const estimatedRemoteNow = packet.respondedAtWall + rtt / 2;
            entry.rttMs = rtt;
            entry.clockOffsetMs = Date.now() - estimatedRemoteNow;
            if (roleRef.current === 'host') {
              syncPeersState();
            } else {
              setPeers((prev) =>
                prev.map((p) => (p.role === 'host' ? { ...p, rttMs: rtt } : p))
              );
            }
            break;
          }

          case 'renegotiate:offer': {
            if (packet.streamDirectory) {
              packet.streamDirectory.forEach((meta) => {
                streamDirectoryRef.current.set(meta.streamId, meta);
                if (meta.purpose === 'call' && meta.peerId !== selfId) {
                  // Reconcile any mis-keyed participant entry that shares this streamId
                  let existingStream: MediaStream | null = null;
                  for (const [k, p] of remoteCallMapRef.current.entries()) {
                    if (p.streamId === meta.streamId && k !== meta.peerId) {
                      if (p.stream) existingStream = p.stream;
                      remoteCallMapRef.current.delete(k);
                    }
                  }
                  const cur = remoteCallMapRef.current.get(meta.peerId);
                  if (existingStream || cur) {
                    remoteCallMapRef.current.set(meta.peerId, {
                      peerId: meta.peerId,
                      name: meta.peerName,
                      color: meta.peerColor,
                      camOn: meta.camOn ?? cur?.camOn ?? Boolean(existingStream?.getVideoTracks().length),
                      micOn: meta.micOn ?? cur?.micOn ?? Boolean(existingStream?.getAudioTracks().length),
                      active: true,
                      streamId: meta.streamId,
                      stream: cur?.stream || existingStream,
                    });
                    flushRemoteCallParticipants();
                  }
                }
              });
            }
            const isPolite = roleRef.current === 'guest';
            const offerCollision = entry.makingOffer || entry.pc.signalingState !== 'stable';
            const ignoreOffer = !isPolite && offerCollision;
            if (ignoreOffer) {
              entry.pendingRenegotiate = true;
              return;
            }
            try {
              if (offerCollision && isPolite && entry.pc.signalingState === 'have-local-offer') {
                await entry.pc.setLocalDescription({ type: 'rollback' });
              }
              await entry.pc.setRemoteDescription({ type: 'offer', sdp: packet.sdp });
              const answer = await entry.pc.createAnswer();
              await entry.pc.setLocalDescription(answer);
              if (entry.pc.localDescription) {
                sendPacket(dc, {
                  type: 'renegotiate:answer',
                  sdp: entry.pc.localDescription.sdp,
                });
              }
              drainPendingRenegotiation(entry);
            } catch {
              entry.pendingRenegotiate = true;
              drainPendingRenegotiation(entry);
            }
            break;
          }

          case 'renegotiate:answer': {
            try {
              if (entry.pc.signalingState === 'have-local-offer') {
                await entry.pc.setRemoteDescription({ type: 'answer', sdp: packet.sdp });
              }
            } catch {
              // ignore
            } finally {
              drainPendingRenegotiation(entry);
            }
            break;
          }
        }
      };
    },
    [
      appendSyncLog,
      appendSystemMessage,
      applyRemoteSync,
      broadcastPacket,
      drainPendingRenegotiation,
      flushRemoteCallParticipants,
      forwardGuestCallToOtherPeers,
      removeForwardedGuestCall,
      renegotiateEntry,
      selfColor,
      selfId,
      sendPacket,
      syncPeersState,
      videoRef,
    ]
  );

  // Create a peer connection entry for Host or Guest
  const createPeerEntry = useCallback(
    (slotId: string, peerRole: PeerRole): InternalPeerConn => {
      const pc = new RTCPeerConnection(buildIceConfiguration());
      const entry: InternalPeerConn = {
        slotId,
        peerId: randomId('pending'),
        name: 'Connecting peer...',
        color: '#9CA3AF',
        role: peerRole,
        pc,
        dc: null,
        rttMs: null,
        driftMs: null,
        clockOffsetMs: 0,
        makingOffer: false,
        pendingRenegotiate: false,
        broadcastSenders: [],
        callSenders: [],
        forwardedCallSenders: new Map(),
      };

      pc.onconnectionstatechange = () => {
        if (roleRef.current === 'guest') {
          setGuestConnectionState(pc.connectionState);
        }
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setInviteSlots((prev) =>
            prev.map((s) =>
              s.slotId === slotId && s.status !== 'connected'
                ? { ...s, status: 'failed', error: 'ICE connection failed. Try generating a fresh invite.' }
                : s
            )
          );
        }
        syncPeersState();
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track]);
        const dirMeta = findStreamOwnerByStreamId(stream.id);

        const isBroadcast =
          dirMeta?.purpose === 'broadcast' ||
          (mediaRef.current.streamId && mediaRef.current.streamId === stream.id) ||
          (mediaRef.current.isBroadcastingStream && dirMeta?.purpose !== 'call');

        if (isBroadcast) {
          setRemoteMediaStream(stream);
          setMedia((prev) => ({
            mode: 'remote-stream',
            title: prev.title && prev.title !== 'No media loaded' ? prev.title : 'Host Live Broadcast',
            isBroadcastingStream: true,
            streamId: stream.id,
          }));
          return;
        }

        // Otherwise this is a Peer Video / Voice Call stream
        const targetPeerId = dirMeta?.peerId || entry.peerId;
        if (targetPeerId === selfId) return;
        const targetName = dirMeta?.peerName || entry.name;
        const targetColor = dirMeta?.peerColor || entry.color;

        const existing = remoteCallMapRef.current.get(targetPeerId);
        const updated: CallParticipant = {
          peerId: targetPeerId,
          name: targetName,
          color: targetColor,
          camOn: dirMeta?.camOn ?? existing?.camOn ?? stream.getVideoTracks().length > 0,
          micOn: dirMeta?.micOn ?? existing?.micOn ?? stream.getAudioTracks().length > 0,
          active: true,
          streamId: stream.id,
          stream,
        };
        remoteCallMapRef.current.set(targetPeerId, updated);
        flushRemoteCallParticipants();

        // Listen for track removal / ending so participant tile updates cleanly
        event.track.onended = () => {
          const cur = remoteCallMapRef.current.get(targetPeerId);
          if (cur && cur.stream) {
            const hasLive = cur.stream.getTracks().some((t) => t.readyState === 'live');
            if (!hasLive) {
              remoteCallMapRef.current.delete(targetPeerId);
              flushRemoteCallParticipants();
            }
          }
        };

        // If Host, forward this guest's call stream to any other connected guests
        if (roleRef.current === 'host' && targetPeerId !== selfId) {
          void forwardGuestCallToOtherPeers(entry.slotId, updated, stream);
        }
      };

      connectionsRef.current.set(slotId, entry);
      return entry;
    },
    [findStreamOwnerByStreamId, flushRemoteCallParticipants, forwardGuestCallToOtherPeers, selfId, syncPeersState]
  );

  // Attach any active local broadcast & call streams before generating an offer
  const attachActiveLocalStreamsToEntry = useCallback((entry: InternalPeerConn) => {
    if (localBroadcastStreamRef.current) {
      localBroadcastStreamRef.current.getTracks().forEach((track) => {
        entry.broadcastSenders.push(entry.pc.addTrack(track, localBroadcastStreamRef.current!));
      });
    }
    if (localCallStreamRef.current && isInCallRef.current) {
      localCallStreamRef.current.getTracks().forEach((track) => {
        entry.callSenders.push(entry.pc.addTrack(track, localCallStreamRef.current!));
      });
    }
  }, []);

  // Start hosting a new watch party
  const createPartyRoom = useCallback(
    async (customRoomName?: string): Promise<PendingInviteSlot> => {
      if (customRoomName?.trim()) {
        setRoomName(customRoomName.trim());
        roomNameRef.current = customRoomName.trim();
      }
      setRole('host');
      roleRef.current = 'host';
      setRoomActive(true);
      roomActiveRef.current = true;
      setRemoteMediaStream(null);
      setPeers([
        {
          id: selfId,
          name: displayNameRef.current,
          color: selfColor,
          role: 'host',
          connectionState: 'connected',
          dataChannelState: 'open',
          rttMs: 0,
          driftMs: 0,
        },
      ]);

      const slotId = randomId('slot');
      const entry = createPeerEntry(slotId, 'guest');
      attachActiveLocalStreamsToEntry(entry);

      const dc = entry.pc.createDataChannel('teleparty-sync', { ordered: true });
      attachDataChannelHandlers(entry, dc);

      const offer = await entry.pc.createOffer();
      const gatherPromise = waitForIceGathering(entry.pc);
      await entry.pc.setLocalDescription(offer);
      await gatherPromise;

      const sdp = entry.pc.localDescription!.sdp;
      setIceDiagnostic(summarizeSdpCandidates(sdp));

      const token = await encodeSignalToken({
        v: 1,
        kind: 'offer',
        sdp,
        peerId: selfId,
        name: displayNameRef.current,
        color: selfColor,
        roomName: roomNameRef.current,
        slotId,
      });

      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const inviteUrl = `${baseUrl}#join=${encodeURIComponent(token)}`;
      const slot: PendingInviteSlot = {
        slotId,
        inviteToken: token,
        inviteUrl,
        createdAt: Date.now(),
        status: 'waiting-answer',
      };
      setInviteSlots((prev) => [slot, ...prev]);
      appendSystemMessage(`Party "${roomNameRef.current}" created. Share an invite link to connect peers.`);
      return slot;
    },
    [appendSystemMessage, attachActiveLocalStreamsToEntry, attachDataChannelHandlers, createPeerEntry, selfColor, selfId]
  );

  // Create an additional guest invite slot while hosting
  const createAdditionalInvite = useCallback(async (): Promise<PendingInviteSlot> => {
    const slotId = randomId('slot');
    const entry = createPeerEntry(slotId, 'guest');
    attachActiveLocalStreamsToEntry(entry);

    const dc = entry.pc.createDataChannel('teleparty-sync', { ordered: true });
    attachDataChannelHandlers(entry, dc);

    const offer = await entry.pc.createOffer();
    const gatherPromise = waitForIceGathering(entry.pc);
    await entry.pc.setLocalDescription(offer);
    await gatherPromise;

    const sdp = entry.pc.localDescription!.sdp;
    setIceDiagnostic(summarizeSdpCandidates(sdp));

    const token = await encodeSignalToken({
      v: 1,
      kind: 'offer',
      sdp,
      peerId: selfId,
      name: displayNameRef.current,
      color: selfColor,
      roomName: roomNameRef.current,
      slotId,
    });

    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const inviteUrl = `${baseUrl}#join=${encodeURIComponent(token)}`;
    const slot: PendingInviteSlot = {
      slotId,
      inviteToken: token,
      inviteUrl,
      createdAt: Date.now(),
      status: 'waiting-answer',
    };
    setInviteSlots((prev) => [slot, ...prev]);
    return slot;
  }, [attachActiveLocalStreamsToEntry, attachDataChannelHandlers, createPeerEntry, selfColor, selfId]);

  // Host accepts a Guest's Return Code
  const acceptGuestReturnToken = useCallback(async (rawToken: string, targetSlotId?: string) => {
    const envelope = await decodeSignalToken(rawToken);
    if (envelope.kind !== 'answer') {
      throw new Error('Expected a Guest Return Code (answer), but received an Invite Offer.');
    }

    const slotIdToUse =
      targetSlotId ||
      (connectionsRef.current.has(envelope.slotId) ? envelope.slotId : undefined) ||
      Array.from(connectionsRef.current.keys()).find((id) => {
        const c = connectionsRef.current.get(id);
        return c && !c.pc.currentRemoteDescription;
      });

    if (!slotIdToUse) {
      throw new Error('No matching open invite slot found. Create a new guest invite first.');
    }

    const entry = connectionsRef.current.get(slotIdToUse);
    if (!entry) {
      throw new Error('Invite slot expired or closed.');
    }

    entry.peerId = envelope.peerId;
    entry.name = envelope.name;
    entry.color = envelope.color;

    setInviteSlots((prev) =>
      prev.map((s) => (s.slotId === slotIdToUse ? { ...s, status: 'connecting', error: undefined } : s))
    );

    await entry.pc.setRemoteDescription({ type: 'answer', sdp: envelope.sdp });
  }, []);

  // Guest joins using Host's Invite Link or Invite Code
  const joinWithInviteToken = useCallback(
    async (rawToken: string): Promise<string> => {
      const envelope = await decodeSignalToken(rawToken);
      if (envelope.kind !== 'offer') {
        throw new Error('Expected a Host Invite Link or Code (offer), but received an answer token.');
      }

      connectionsRef.current.forEach((c) => c.pc.close());
      connectionsRef.current.clear();
      remoteCallMapRef.current.clear();
      flushRemoteCallParticipants();

      setRole('guest');
      roleRef.current = 'guest';
      setRoomName(envelope.roomName || 'Watch Party');
      roomNameRef.current = envelope.roomName || 'Watch Party';
      setRoomActive(true);
      roomActiveRef.current = true;
      setGuestConnectionState('connecting');

      const entry = createPeerEntry(envelope.slotId, 'host');
      entry.peerId = envelope.peerId;
      entry.name = envelope.name;
      entry.color = envelope.color;

      entry.pc.ondatachannel = (ev) => {
        attachDataChannelHandlers(entry, ev.channel);
      };

      await entry.pc.setRemoteDescription({ type: 'offer', sdp: envelope.sdp });

      // Attach Guest's call stream if already in call before answering
      if (localCallStreamRef.current && isInCallRef.current) {
        localCallStreamRef.current.getTracks().forEach((track) => {
          entry.callSenders.push(entry.pc.addTrack(track, localCallStreamRef.current!));
        });
      }

      const answer = await entry.pc.createAnswer();
      const gatherPromise = waitForIceGathering(entry.pc);
      await entry.pc.setLocalDescription(answer);
      await gatherPromise;

      const sdp = entry.pc.localDescription!.sdp;
      setIceDiagnostic(summarizeSdpCandidates(sdp));

      const returnToken = await encodeSignalToken({
        v: 1,
        kind: 'answer',
        sdp,
        peerId: selfId,
        name: displayNameRef.current,
        color: selfColor,
        roomName: envelope.roomName,
        slotId: envelope.slotId,
      });

      setGuestReturnToken(returnToken);
      setPeers([
        {
          id: envelope.peerId,
          name: envelope.name,
          color: envelope.color,
          role: 'host',
          connectionState: 'connecting',
          dataChannelState: 'connecting',
          rttMs: null,
          driftMs: null,
        },
        {
          id: selfId,
          name: displayNameRef.current,
          color: selfColor,
          role: 'guest',
          connectionState: 'connected',
          dataChannelState: 'open',
          rttMs: 0,
          driftMs: 0,
        },
      ]);

      return returnToken;
    },
    [attachDataChannelHandlers, createPeerEntry, flushRemoteCallParticipants, selfColor, selfId]
  );

  const destroySignalPeer = useCallback(() => {
    if (signalPeerRef.current) {
      try {
        signalPeerRef.current.destroy();
      } catch {
        // ignore
      }
      signalPeerRef.current = null;
    }
  }, []);

  // Host creates a room identified by a single numeric code (1–8 digits) via automatic PeerJS signaling
  const createPartyWithRoomCode = useCallback(
    async (customRoomName?: string, desiredCode?: string): Promise<string> => {
      if (customRoomName?.trim()) {
        setRoomName(customRoomName.trim());
        roomNameRef.current = customRoomName.trim();
      }
      const cleanedCustom = desiredCode ? sanitizeRoomCode(desiredCode) : '';
      if (desiredCode && desiredCode.trim() !== '' && !isValidRoomCode(cleanedCustom)) {
        throw new Error('Room code must be numbers only (1 to 8 digits).');
      }

      destroySignalPeer();
      connectionsRef.current.forEach((c) => c.pc.close());
      connectionsRef.current.clear();
      remoteCallMapRef.current.clear();
      flushRemoteCallParticipants();

      setRole('host');
      roleRef.current = 'host';
      setRoomCodeStatus('opening');

      const openPeerForCode = (code: string): Promise<Peer> =>
        new Promise((resolve, reject) => {
          const peer = new Peer(toPeerJsRoomId(code), { debug: 0 });
          let settled = false;
          const timer = window.setTimeout(() => {
            if (settled) return;
            settled = true;
            try {
              peer.destroy();
            } catch {
              // ignore
            }
            reject(new Error('Signaling server timed out. Check your internet or use the Manual Fallback below.'));
          }, 10000);

          peer.on('open', () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(peer);
          });

          peer.on('error', (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try {
              peer.destroy();
            } catch {
              // ignore
            }
            reject(err);
          });
        });

      let chosenCode = cleanedCustom || generateRoomCode();
      let hostPeer: Peer | null = null;
      const maxAttempts = cleanedCustom ? 1 : 3;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          hostPeer = await openPeerForCode(chosenCode);
          break;
        } catch (err) {
          const errType = (err as { type?: string })?.type;
          if (errType === 'unavailable-id') {
            if (cleanedCustom) {
              setRoomCodeStatus('error');
              throw new Error(`Room code ${chosenCode} is already in use. Choose another number.`);
            }
            chosenCode = generateRoomCode();
            continue;
          }
          setRoomCodeStatus('error');
          throw new Error(
            err instanceof Error
              ? err.message
              : 'Could not reach room signaling service. Try again or use Manual Fallback.'
          );
        }
      }

      if (!hostPeer) {
        setRoomCodeStatus('error');
        throw new Error('Could not allocate an available 8-digit room code. Please try again.');
      }

      signalPeerRef.current = hostPeer;
      setRoomCode(chosenCode);
      setRoomCodeStatus('ready');
      setRoomActive(true);
      roomActiveRef.current = true;
      setRemoteMediaStream(null);
      setPeers([
        {
          id: selfId,
          name: displayNameRef.current,
          color: selfColor,
          role: 'host',
          connectionState: 'connected',
          dataChannelState: 'open',
          rttMs: 0,
          driftMs: 0,
        },
      ]);

      hostPeer.on('connection', (conn: DataConnection) => {
        const slotId = randomId('slot');
        const entry = createPeerEntry(slotId, 'guest');
        attachActiveLocalStreamsToEntry(entry);

        const dc = entry.pc.createDataChannel('teleparty-sync', { ordered: true });
        attachDataChannelHandlers(entry, dc);

        conn.on('data', async (raw) => {
          const msg = raw as {
            type?: string;
            peerId?: string;
            name?: string;
            color?: string;
            sdp?: string;
            slotId?: string;
          };
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'tp:join-request') {
            try {
              if (msg.peerId) entry.peerId = msg.peerId;
              if (msg.name) entry.name = msg.name;
              if (msg.color) entry.color = msg.color;

              const offer = await entry.pc.createOffer();
              const gatherPromise = waitForIceGathering(entry.pc);
              await entry.pc.setLocalDescription(offer);
              await gatherPromise;

              const sdp = entry.pc.localDescription!.sdp;
              setIceDiagnostic(summarizeSdpCandidates(sdp));

              conn.send({
                type: 'tp:offer',
                slotId,
                sdp,
                peerId: selfId,
                name: displayNameRef.current,
                color: selfColor,
                roomName: roomNameRef.current,
              });
            } catch {
              // ignore transient offer error
            }
          } else if (msg.type === 'tp:answer' && msg.sdp) {
            try {
              if (msg.peerId) entry.peerId = msg.peerId;
              if (msg.name) entry.name = msg.name;
              if (msg.color) entry.color = msg.color;
              await entry.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
              window.setTimeout(() => {
                try {
                  conn.close();
                } catch {
                  // ignore
                }
              }, 2000);
            } catch {
              // ignore transient answer error
            }
          }
        });
      });

      hostPeer.on('error', () => {
        // Non-fatal post-open signaling warnings
      });

      appendSystemMessage(`Party "${roomNameRef.current}" ready. Share Room Code: ${chosenCode}`);
      return chosenCode;
    },
    [
      appendSystemMessage,
      attachActiveLocalStreamsToEntry,
      attachDataChannelHandlers,
      createPeerEntry,
      destroySignalPeer,
      flushRemoteCallParticipants,
      selfColor,
      selfId,
    ]
  );

  // Guest joins a room automatically using only the Host's 1–8 digit numeric code
  const joinWithRoomCode = useCallback(
    async (rawCode: string): Promise<void> => {
      const code = sanitizeRoomCode(rawCode);
      if (!isValidRoomCode(code)) {
        throw new Error('Please enter a valid numeric room code (1 to 8 digits).');
      }

      destroySignalPeer();
      connectionsRef.current.forEach((c) => c.pc.close());
      connectionsRef.current.clear();
      remoteCallMapRef.current.clear();
      flushRemoteCallParticipants();

      setRole('guest');
      roleRef.current = 'guest';
      setRoomCode(code);
      setRoomCodeStatus('joining');
      setGuestConnectionState('connecting');

      await new Promise<void>((resolve, reject) => {
        const guestPeer = new Peer({ debug: 0 });
        signalPeerRef.current = guestPeer;
        let settled = false;
        let activeEntry: InternalPeerConn | null = null;

        const fail = (message: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutId);
          setRoomCodeStatus('error');
          setGuestConnectionState('failed');
          destroySignalPeer();
          reject(new Error(message));
        };

        const timeoutId = window.setTimeout(() => {
          fail(`Could not reach room ${code}. Double-check the number and make sure the Host's party is open.`);
        }, 12000);

        guestPeer.on('error', (err) => {
          const errType = (err as { type?: string })?.type;
          if (errType === 'peer-unavailable') {
            fail(`Room code ${code} not found. Check the digits and confirm the Host's room is active.`);
          } else {
            fail(
              err instanceof Error
                ? err.message
                : 'Unable to connect to room signaling service. Try again or use Manual Fallback.'
            );
          }
        });

        guestPeer.on('open', () => {
          const conn = guestPeer.connect(toPeerJsRoomId(code), { reliable: true });

          conn.on('open', () => {
            conn.send({
              type: 'tp:join-request',
              peerId: selfId,
              name: displayNameRef.current,
              color: selfColor,
            });
          });

          conn.on('data', async (raw) => {
            const msg = raw as {
              type?: string;
              slotId?: string;
              sdp?: string;
              peerId?: string;
              name?: string;
              color?: string;
              roomName?: string;
            };
            if (!msg || msg.type !== 'tp:offer' || !msg.sdp || !msg.slotId) return;

            try {
              setRoomName(msg.roomName || 'Watch Party');
              roomNameRef.current = msg.roomName || 'Watch Party';
              setRoomActive(true);
              roomActiveRef.current = true;

              const entry = createPeerEntry(msg.slotId, 'host');
              activeEntry = entry;
              entry.peerId = msg.peerId || 'host';
              entry.name = msg.name || 'Host';
              entry.color = msg.color || '#E5A93B';

              entry.pc.ondatachannel = (ev) => {
                attachDataChannelHandlers(entry, ev.channel);
                const prevOpen = ev.channel.onopen;
                ev.channel.onopen = (openEv) => {
                  if (typeof prevOpen === 'function') {
                    prevOpen.call(ev.channel, openEv);
                  }
                  // Direct WebRTC DataChannel is now open; close temporary signaling socket
                  window.setTimeout(() => {
                    destroySignalPeer();
                  }, 1500);
                };
              };

              await entry.pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });

              if (localCallStreamRef.current && isInCallRef.current) {
                localCallStreamRef.current.getTracks().forEach((track) => {
                  entry.callSenders.push(entry.pc.addTrack(track, localCallStreamRef.current!));
                });
              }

              const answer = await entry.pc.createAnswer();
              const gatherPromise = waitForIceGathering(entry.pc);
              await entry.pc.setLocalDescription(answer);
              await gatherPromise;

              const answerSdp = entry.pc.localDescription!.sdp;
              setIceDiagnostic(summarizeSdpCandidates(answerSdp));

              conn.send({
                type: 'tp:answer',
                slotId: msg.slotId,
                sdp: answerSdp,
                peerId: selfId,
                name: displayNameRef.current,
                color: selfColor,
              });

              setPeers([
                {
                  id: entry.peerId,
                  name: entry.name,
                  color: entry.color,
                  role: 'host',
                  connectionState: 'connecting',
                  dataChannelState: 'connecting',
                  rttMs: null,
                  driftMs: null,
                },
                {
                  id: selfId,
                  name: displayNameRef.current,
                  color: selfColor,
                  role: 'guest',
                  connectionState: 'connected',
                  dataChannelState: 'open',
                  rttMs: 0,
                  driftMs: 0,
                },
              ]);

              if (!settled) {
                settled = true;
                clearTimeout(timeoutId);
                setRoomCodeStatus('ready');
                resolve();
              }
            } catch (err) {
              if (activeEntry) {
                activeEntry.pc.close();
              }
              fail(err instanceof Error ? err.message : 'Failed to complete WebRTC handshake.');
            }
          });

          conn.on('error', () => {
            fail(`Could not connect to room ${code}.`);
          });
        });
      });
    },
    [
      attachDataChannelHandlers,
      createPeerEntry,
      destroySignalPeer,
      flushRemoteCallParticipants,
      selfColor,
      selfId,
    ]
  );

  // Same-browser tab discovery & 1-click WebRTC auto-handshake via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(LOCAL_SIGNAL_CHANNEL);
    broadcastChannelRef.current = bc;

    bc.onmessage = async (event) => {
      const data = event.data as
        | { type: 'room:announce'; roomId: string; roomName: string; hostName: string; peerCount: number }
        | { type: 'local:join-request'; targetRoomId: string; requesterId: string }
        | { type: 'local:offer'; requesterId: string; token: string }
        | { type: 'local:answer'; targetRoomId: string; slotId: string; token: string };

      if (!data) return;

      if (data.type === 'room:announce' && data.roomId !== localRoomIdRef.current) {
        setLocalTabRooms((prev) => {
          const filtered = prev.filter((r) => r.roomId !== data.roomId && Date.now() - r.updatedAt < 5000);
          return [
            ...filtered,
            {
              roomId: data.roomId,
              roomName: data.roomName,
              hostName: data.hostName,
              peerCount: data.peerCount,
              updatedAt: Date.now(),
            },
          ];
        });
      }

      if (
        data.type === 'local:join-request' &&
        roomActiveRef.current &&
        roleRef.current === 'host' &&
        data.targetRoomId === localRoomIdRef.current
      ) {
        const slot = await createAdditionalInvite();
        bc.postMessage({
          type: 'local:offer',
          requesterId: data.requesterId,
          token: slot.inviteToken,
        });
      }

      if (data.type === 'local:offer' && data.requesterId === selfId) {
        const returnToken = await joinWithInviteToken(data.token);
        const decoded = await decodeSignalToken(data.token);
        bc.postMessage({
          type: 'local:answer',
          targetRoomId: '',
          slotId: decoded.slotId,
          token: returnToken,
        });
      }

      if (data.type === 'local:answer' && roomActiveRef.current && roleRef.current === 'host') {
        if (connectionsRef.current.has(data.slotId)) {
          await acceptGuestReturnToken(data.token, data.slotId);
        }
      }
    };

    const announceInterval = window.setInterval(() => {
      if (roomActiveRef.current && roleRef.current === 'host') {
        bc.postMessage({
          type: 'room:announce',
          roomId: localRoomIdRef.current,
          roomName: roomNameRef.current,
          hostName: displayNameRef.current,
          peerCount: connectionsRef.current.size + 1,
        });
      }
      setLocalTabRooms((prev) => prev.filter((r) => Date.now() - r.updatedAt < 5000));
    }, 1500);

    return () => {
      clearInterval(announceInterval);
      bc.close();
      broadcastChannelRef.current = null;
    };
  }, [acceptGuestReturnToken, createAdditionalInvite, joinWithInviteToken, selfId]);

  const joinLocalTabRoom = useCallback(
    (targetRoomId: string) => {
      broadcastChannelRef.current?.postMessage({
        type: 'local:join-request',
        targetRoomId,
        requesterId: selfId,
      });
    },
    [selfId]
  );

  // Periodic RTT ping/pong and playback heartbeat
  useEffect(() => {
    const interval = window.setInterval(() => {
      connectionsRef.current.forEach((entry) => {
        if (entry.dc && entry.dc.readyState === 'open') {
          sendPacket(entry.dc, {
            type: 'ping',
            t0: performance.now(),
            sentAtWall: Date.now(),
          });
        }
      });

      const video = videoRef.current;
      const isExternalPlayer =
        isStreamingMode(mediaRef.current.mode) || mediaRef.current.mode === 'youtube';
      if (roleRef.current === 'host' && mediaRef.current.mode !== 'none') {
        if (isExternalPlayer && playbackSnapshotRef.current.isPlaying) {
          broadcastPacket({
            type: 'sync:state',
            isPlaying: true,
            currentTime: playbackSnapshotRef.current.currentTime,
            playbackRate: playbackSnapshotRef.current.playbackRate || 1,
            sentAtWall: Date.now(),
            seq: ++seqRef.current,
            senderId: selfId,
            senderName: displayNameRef.current,
            action: 'heartbeat',
          });
        } else if (video && !video.paused && !video.srcObject) {
          broadcastPacket({
            type: 'sync:state',
            isPlaying: true,
            currentTime: video.currentTime,
            playbackRate: video.playbackRate,
            sentAtWall: Date.now(),
            seq: ++seqRef.current,
            senderId: selfId,
            senderName: displayNameRef.current,
            action: 'heartbeat',
          });
        }
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [broadcastPacket, selfId, sendPacket, videoRef]);

  const updateExternalPlaybackSnapshot = useCallback(
    (snap: { isPlaying?: boolean; currentTime?: number; playbackRate?: number }) => {
      playbackSnapshotRef.current = {
        isPlaying:
          typeof snap.isPlaying === 'boolean'
            ? snap.isPlaying
            : playbackSnapshotRef.current.isPlaying,
        currentTime:
          typeof snap.currentTime === 'number' && Number.isFinite(snap.currentTime)
            ? snap.currentTime
            : playbackSnapshotRef.current.currentTime,
        playbackRate:
          typeof snap.playbackRate === 'number' && Number.isFinite(snap.playbackRate)
            ? snap.playbackRate
            : playbackSnapshotRef.current.playbackRate,
      };
    },
    []
  );

  const clearCallError = useCallback(() => setCallError(null), []);

  // --- VIDEO / VOICE CALL CONTROLS ---
  const startCall = useCallback(
    async (withVideo: boolean) => {
      setCallError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        const isPlainHttp = typeof window !== 'undefined' && !window.isSecureContext;
        const activePort = (typeof window !== 'undefined' && window.location.port) || '3000';
        const msg = isPlainHttp
          ? `Camera & microphone require HTTPS (currently opened on ${window.location.origin}). Movie playback & chat still work over HTTP, or run "cloudflared tunnel --url http://localhost:${activePort}" on your computer for instant HTTPS on all devices.`
          : 'Camera and microphone access is unavailable in this browser.';
        setCallError(msg);
        throw new Error(msg);
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: withVideo
            ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } }
            : false,
        });
      } catch (err) {
        if (withVideo) {
          // Graceful fallback: try audio-only if camera hardware is missing/busy
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true },
              video: false,
            });
            withVideo = false;
          } catch (audioErr) {
            const msg =
              audioErr instanceof Error
                ? audioErr.message
                : 'Microphone/camera permission denied.';
            setCallError(msg);
            throw new Error(msg);
          }
        } else {
          const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
          setCallError(msg);
          throw new Error(msg);
        }
      }

      // Stop any previous call stream
      if (localCallStreamRef.current) {
        localCallStreamRef.current.getTracks().forEach((t) => t.stop());
      }

      const camEnabled = stream.getVideoTracks().length > 0;
      const micEnabled = stream.getAudioTracks().length > 0;

      localCallStreamRef.current = stream;
      setLocalCallStream(stream);
      isInCallRef.current = true;
      setIsInCall(true);
      isCamOnRef.current = camEnabled;
      setIsCamOn(camEnabled);
      isMicOnRef.current = micEnabled;
      setIsMicOn(micEnabled);
      setFacingMode('user');

      broadcastPacket({
        type: 'call:state',
        peerId: selfId,
        name: displayNameRef.current,
        color: selfColor,
        camOn: camEnabled,
        micOn: micEnabled,
        active: true,
        streamId: stream.id,
      });

      await pushCallStreamToPeers(stream);
      appendSystemMessage(camEnabled ? 'Joined P2P video call.' : 'Joined P2P voice call.');
    },
    [appendSystemMessage, broadcastPacket, pushCallStreamToPeers, selfColor, selfId]
  );

  const leaveCall = useCallback(async () => {
    setCallError(null);
    if (localCallStreamRef.current) {
      localCallStreamRef.current.getTracks().forEach((t) => t.stop());
      localCallStreamRef.current = null;
      setLocalCallStream(null);
    }
    isInCallRef.current = false;
    setIsInCall(false);
    isCamOnRef.current = false;
    setIsCamOn(false);
    isMicOnRef.current = false;
    setIsMicOn(false);

    broadcastPacket({
      type: 'call:state',
      peerId: selfId,
      name: displayNameRef.current,
      color: selfColor,
      camOn: false,
      micOn: false,
      active: false,
    });

    await pushCallStreamToPeers(null);
    appendSystemMessage('Left P2P call.');
  }, [appendSystemMessage, broadcastPacket, pushCallStreamToPeers, selfColor, selfId]);

  const toggleMicrophone = useCallback(() => {
    const stream = localCallStreamRef.current;
    if (!stream) return;
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    const next = !isMicOnRef.current;
    audioTracks.forEach((t) => {
      t.enabled = next;
    });
    isMicOnRef.current = next;
    setIsMicOn(next);
    broadcastPacket({
      type: 'call:state',
      peerId: selfId,
      name: displayNameRef.current,
      color: selfColor,
      camOn: isCamOnRef.current,
      micOn: next,
      active: true,
      streamId: stream.id,
    });
  }, [broadcastPacket, selfColor, selfId]);

  const toggleCamera = useCallback(async () => {
    const stream = localCallStreamRef.current;
    if (!stream) return;
    setCallError(null);
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length > 0) {
      const next = !isCamOnRef.current;
      videoTracks.forEach((t) => {
        t.enabled = next;
      });
      isCamOnRef.current = next;
      setIsCamOn(next);
      broadcastPacket({
        type: 'call:state',
        peerId: selfId,
        name: displayNameRef.current,
        color: selfColor,
        camOn: next,
        micOn: isMicOnRef.current,
        active: true,
        streamId: stream.id,
      });
    } else {
      // User started voice-only; upgrade to video by capturing camera track
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 640 }, height: { ideal: 360 } },
        });
        const newVideoTrack = camStream.getVideoTracks()[0];
        if (newVideoTrack) {
          stream.addTrack(newVideoTrack);
          isCamOnRef.current = true;
          setIsCamOn(true);
          broadcastPacket({
            type: 'call:state',
            peerId: selfId,
            name: displayNameRef.current,
            color: selfColor,
            camOn: true,
            micOn: isMicOnRef.current,
            active: true,
            streamId: stream.id,
          });
          await pushCallStreamToPeers(stream);
        }
      } catch (err) {
        setCallError(err instanceof Error ? err.message : 'Unable to access camera.');
      }
    }
  }, [broadcastPacket, facingMode, pushCallStreamToPeers, selfColor, selfId]);

  const switchCamera = useCallback(async () => {
    const stream = localCallStreamRef.current;
    if (!stream || !isCamOnRef.current) return;
    setCallError(null);
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newCam = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: nextMode }, width: { ideal: 640 }, height: { ideal: 360 } },
      });
      const newTrack = newCam.getVideoTracks()[0];
      if (!newTrack) return;

      const oldTracks = stream.getVideoTracks();
      oldTracks.forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      stream.addTrack(newTrack);

      // Replace track directly on all active RTCRtpSenders with zero renegotiation
      connectionsRef.current.forEach((entry) => {
        entry.callSenders.forEach((sender) => {
          if (sender.track?.kind === 'video') {
            void sender.replaceTrack(newTrack);
          }
        });
      });

      setFacingMode(nextMode);
      // Force React to refresh preview stream reference
      setLocalCallStream(new MediaStream(stream.getTracks()));
    } catch {
      setCallError('Only one camera was detected on this device.');
    }
  }, [facingMode]);

  // Emit local video state change to peers
  const emitVideoSync = useCallback(
    (
      action: 'play' | 'pause' | 'seek' | 'rate' | 'cue',
      overrideState?: { isPlaying: boolean; currentTime: number; playbackRate: number }
    ) => {
      const now = performance.now();
      const video = videoRef.current;

      // Suppress echo seeked events triggered asynchronously by applyRemoteSync
      if (
        action === 'seek' &&
        !overrideState &&
        remoteSeekTargetRef.current &&
        now < remoteSeekTargetRef.current.until &&
        video &&
        Math.abs(video.currentTime - remoteSeekTargetRef.current.time) < 1.2
      ) {
        remoteSeekTargetRef.current = null;
        return;
      }

      if (now < remoteSyncGuardUntilRef.current) return;
      if (roleRef.current === 'guest' && controlPolicyRef.current === 'host-only') return;

      const isPlaying = overrideState ? overrideState.isPlaying : Boolean(video && !video.paused);
      const currentTime = overrideState ? overrideState.currentTime : video?.currentTime || 0;
      const playbackRate = overrideState ? overrideState.playbackRate : video?.playbackRate || 1;

      if (!overrideState && !video) return;

      playbackSnapshotRef.current = { isPlaying, currentTime, playbackRate };

      broadcastPacket({
        type: 'sync:state',
        isPlaying,
        currentTime,
        playbackRate,
        sentAtWall: Date.now(),
        seq: ++seqRef.current,
        senderId: selfId,
        senderName: displayNameRef.current,
        action,
      });

      appendSyncLog(
        displayNameRef.current,
        action,
        video?.srcObject ? 'Live broadcast sync' : `t=${currentTime.toFixed(1)}s`
      );
    },
    [appendSyncLog, broadcastPacket, selfId, videoRef]
  );

  // Stop active local MediaStream or demo reel
  const stopLocalBroadcast = useCallback(async () => {
    if (demoReelRef.current) {
      demoReelRef.current.stop();
      demoReelRef.current = null;
    }
    if (localBroadcastStreamRef.current) {
      localBroadcastStreamRef.current.getTracks().forEach((t) => t.stop());
      setLocalBroadcastStream(null);
      localBroadcastStreamRef.current = null;
      await pushBroadcastStreamToPeers(null);
    }
  }, [pushBroadcastStreamToPeers]);

  const loadVideoUrl = useCallback(
    async (url: string, title?: string) => {
      await stopLocalBroadcast();
      setRemoteMediaStream(null);
      const trimmed = url.trim();
      const ytId = extractYouTubeVideoId(trimmed);
      const streamInfo = ytId ? null : extractStreamingWatchInfo(trimmed);

      const nextMedia: MediaDescriptor = ytId
        ? {
            mode: 'youtube',
            title: title?.trim() || `YouTube Video (${ytId})`,
            url: ytId,
            isBroadcastingStream: false,
          }
        : streamInfo
          ? {
              mode: streamInfo.platform,
              title:
                title?.trim() ||
                (streamInfo.id === 'home'
                  ? streamInfo.label
                  : `${streamInfo.shortLabel} Title #${streamInfo.id}`),
              url: streamInfo.url,
              isBroadcastingStream: false,
            }
          : {
              mode: 'url',
              title: title?.trim() || trimmed.split('/').pop() || 'Shared Video Stream',
              url: trimmed,
              isBroadcastingStream: false,
            };

      setMedia(nextMedia);
      broadcastPacket({
        type: 'media:announce',
        media: nextMedia,
        senderName: displayNameRef.current,
      });
      appendSystemMessage(`Loaded "${nextMedia.title}".`);
    },
    [appendSystemMessage, broadcastPacket, stopLocalBroadcast]
  );

  const loadLocalFile = useCallback(
    async (file: File, broadcastOverWebRTC = false) => {
      await stopLocalBroadcast();
      setRemoteMediaStream(null);
      const objectUrl = URL.createObjectURL(file);
      const nextMedia: MediaDescriptor = {
        mode: 'local-file',
        title: file.name,
        url: objectUrl,
        isBroadcastingStream: broadcastOverWebRTC,
      };
      setMedia(nextMedia);
      broadcastPacket({
        type: 'media:announce',
        media: {
          mode: broadcastOverWebRTC ? 'remote-stream' : 'local-file',
          title: file.name,
          isBroadcastingStream: broadcastOverWebRTC,
        },
        senderName: displayNameRef.current,
      });
      appendSystemMessage(
        broadcastOverWebRTC
          ? `Broadcasting "${file.name}" directly to peers over WebRTC.`
          : `Loaded local file "${file.name}". Peers can load the same file to sync timestamps.`
      );
    },
    [appendSystemMessage, broadcastPacket, stopLocalBroadcast]
  );

  const broadcastCurrentVideoElement = useCallback(async () => {
    const video = videoRef.current as (HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    }) | null;
    if (!video) return;

    const captureFn = video.captureStream || video.mozCaptureStream;
    if (!captureFn) {
      throw new Error('This browser does not support HTMLVideoElement.captureStream(). Use Screen Share or URL sync.');
    }

    const stream = captureFn.call(video);
    setLocalBroadcastStream(stream);
    localBroadcastStreamRef.current = stream;

    const nextMedia: MediaDescriptor = {
      ...mediaRef.current,
      isBroadcastingStream: true,
      streamId: stream.id,
    };
    setMedia(nextMedia);
    broadcastPacket({
      type: 'media:announce',
      media: nextMedia,
      senderName: displayNameRef.current,
    });
    await pushBroadcastStreamToPeers(stream);
    appendSystemMessage('Now streaming local video frames directly over WebRTC.');
  }, [appendSystemMessage, broadcastPacket, pushBroadcastStreamToPeers, videoRef]);

  const startScreenShare = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Screen sharing is not supported in this browser.');
    }
    await stopLocalBroadcast();
    setRemoteMediaStream(null);
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 60 } },
      audio: true,
    });

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        void stopLocalBroadcast();
      };
    }

    setLocalBroadcastStream(stream);
    localBroadcastStreamRef.current = stream;
    const nextMedia: MediaDescriptor = {
      mode: 'screen-share',
      title: `${displayNameRef.current}'s Screen Share`,
      isBroadcastingStream: true,
      streamId: stream.id,
    };
    setMedia(nextMedia);
    broadcastPacket({
      type: 'media:announce',
      media: nextMedia,
      senderName: displayNameRef.current,
    });
    await pushBroadcastStreamToPeers(stream);
    appendSystemMessage('Started P2P WebRTC screen broadcast.');
  }, [appendSystemMessage, broadcastPacket, pushBroadcastStreamToPeers, stopLocalBroadcast]);

  const startDemoReel = useCallback(async () => {
    await stopLocalBroadcast();
    setRemoteMediaStream(null);
    const handle = createDemoReelStream();
    demoReelRef.current = handle;
    setLocalBroadcastStream(handle.stream);
    localBroadcastStreamRef.current = handle.stream;
    const nextMedia: MediaDescriptor = {
      mode: 'demo-reel',
      title: 'cowatch Calibration Reel (Offline WebRTC Stream)',
      isBroadcastingStream: true,
      streamId: handle.stream.id,
    };
    setMedia(nextMedia);
    broadcastPacket({
      type: 'media:announce',
      media: nextMedia,
      senderName: displayNameRef.current,
    });
    await pushBroadcastStreamToPeers(handle.stream);
    appendSystemMessage('Started built-in procedural cinema calibration reel.');
  }, [appendSystemMessage, broadcastPacket, pushBroadcastStreamToPeers, stopLocalBroadcast]);

  const sendChatMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const msg: ChatMessage = {
        id: randomId('msg'),
        senderId: selfId,
        senderName: displayNameRef.current,
        senderColor: selfColor,
        text: trimmed,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, msg]);
      broadcastPacket({ type: 'chat:msg', message: msg });
    },
    [broadcastPacket, selfColor, selfId]
  );

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      broadcastPacket({
        type: 'chat:typing',
        senderId: selfId,
        senderName: displayNameRef.current,
        isTyping,
      });
    },
    [broadcastPacket, selfId]
  );

  const sendReaction = useCallback(
    (emoji: string) => {
      const reaction: ReactionBurst = {
        id: randomId('react'),
        emoji,
        senderName: displayNameRef.current,
        xPercent: 12 + Math.random() * 76,
        createdAt: Date.now(),
      };
      setReactions((prev) => [...prev.slice(-18), reaction]);
      broadcastPacket({ type: 'reaction:burst', reaction });
    },
    [broadcastPacket]
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setReactions((prev) => prev.filter((r) => now - r.createdAt < 2600));
    }, 800);
    return () => clearInterval(timer);
  }, []);

  const updateControlPolicy = useCallback(
    (policy: ControlPolicy) => {
      if (roleRef.current !== 'host') return;
      setControlPolicy(policy);
      controlPolicyRef.current = policy;
      broadcastPacket({ type: 'policy:update', controlPolicy: policy });
      appendSystemMessage(
        policy === 'host-only'
          ? 'Playback controls set to Host-only.'
          : 'Playback controls opened to everyone.'
      );
    },
    [appendSystemMessage, broadcastPacket]
  );

  const disconnectParty = useCallback(async () => {
    destroySignalPeer();
    await leaveCall();
    await stopLocalBroadcast();
    connectionsRef.current.forEach((c) => c.pc.close());
    connectionsRef.current.clear();
    remoteCallMapRef.current.clear();
    flushRemoteCallParticipants();
    setRoomCode('');
    setRoomCodeStatus('idle');
    setInviteSlots([]);
    setGuestReturnToken('');
    setGuestConnectionState('idle');
    setRemoteMediaStream(null);
    setRoomActive(false);
    setPeers([]);
    setMedia({ mode: 'none', title: 'No media loaded', isBroadcastingStream: false });
    appendSystemMessage('Left watch party.');
  }, [appendSystemMessage, destroySignalPeer, flushRemoteCallParticipants, leaveCall, stopLocalBroadcast]);

  useEffect(() => {
    return () => {
      destroySignalPeer();
      if (demoReelRef.current) {
        demoReelRef.current.stop();
      }
      if (localCallStreamRef.current) {
        localCallStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      connectionsRef.current.forEach((c) => c.pc.close());
      connectionsRef.current.clear();
    };
  }, [destroySignalPeer]);

  const canControlPlayback = role === 'host' || controlPolicy === 'everyone';

  return {
    selfId,
    selfColor,
    displayName,
    setDisplayName,
    role,
    roomName,
    setRoomName,
    roomActive,
    controlPolicy,
    updateControlPolicy,
    canControlPlayback,
    peers,
    roomCode,
    roomCodeStatus,
    inviteSlots,
    guestReturnToken,
    guestConnectionState,
    localTabRooms,
    media,
    remoteMediaStream,
    localBroadcastStream,
    localCallStream,
    isInCall,
    isCamOn,
    isMicOn,
    remoteCallParticipants,
    callError,
    clearCallError,
    iceDiagnostic,
    turnConfig,
    updateTurnConfig,
    startCall,
    leaveCall,
    toggleCamera,
    toggleMicrophone,
    switchCamera,
    messages,
    typingPeers,
    reactions,
    syncLogs,
    lastDriftMs,
    remoteSyncCommand,
    createPartyWithRoomCode,
    joinWithRoomCode,
    createPartyRoom,
    createAdditionalInvite,
    acceptGuestReturnToken,
    joinWithInviteToken,
    joinLocalTabRoom,
    emitVideoSync,
    updateExternalPlaybackSnapshot,
    loadVideoUrl,
    loadLocalFile,
    broadcastCurrentVideoElement,
    startScreenShare,
    startDemoReel,
    stopLocalBroadcast,
    sendChatMessage,
    sendTyping,
    sendReaction,
    disconnectParty,
  };
}
