export type PeerRole = 'host' | 'guest';

export type ControlPolicy = 'host-only' | 'everyone';

export type MediaMode =
  | 'none'
  | 'url'
  | 'youtube'
  | 'netflix'
  | 'prime'
  | 'hotstar'
  | 'local-file'
  | 'screen-share'
  | 'demo-reel'
  | 'remote-stream';

export interface MediaDescriptor {
  mode: MediaMode;
  title: string;
  url?: string;
  isBroadcastingStream: boolean;
  streamId?: string;
}

export interface PeerInfo {
  id: string;
  name: string;
  color: string;
  role: PeerRole;
  connectionState: RTCPeerConnectionState;
  dataChannelState: RTCDataChannelState | 'none';
  rttMs: number | null;
  driftMs: number | null;
}

export interface CallParticipant {
  peerId: string;
  name: string;
  color: string;
  camOn: boolean;
  micOn: boolean;
  active: boolean;
  streamId?: string;
  stream: MediaStream | null;
  isSelf?: boolean;
}

export interface PendingInviteSlot {
  slotId: string;
  inviteToken: string;
  inviteUrl: string;
  createdAt: number;
  status: 'waiting-answer' | 'connecting' | 'connected' | 'failed';
  error?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface ReactionBurst {
  id: string;
  emoji: string;
  senderName: string;
  xPercent: number;
  createdAt: number;
}

export interface SyncLogEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  detail: string;
}

export interface SignalEnvelope {
  v: 1;
  kind: 'offer' | 'answer';
  sdp: string;
  peerId: string;
  name: string;
  color: string;
  roomName: string;
  slotId: string;
}

export interface StreamOwnerMeta {
  streamId: string;
  purpose: 'broadcast' | 'call';
  peerId: string;
  peerName: string;
  peerColor: string;
  camOn?: boolean;
  micOn?: boolean;
}

export type DataChannelPacket =
  | {
      type: 'hello';
      peerId: string;
      name: string;
      color: string;
      role: PeerRole;
    }
  | {
      type: 'roster:update';
      roomName: string;
      controlPolicy: ControlPolicy;
      peers: PeerInfo[];
      media: MediaDescriptor;
    }
  | {
      type: 'policy:update';
      controlPolicy: ControlPolicy;
    }
  | {
      type: 'media:announce';
      media: MediaDescriptor;
      senderName: string;
    }
  | {
      type: 'call:state';
      peerId: string;
      name: string;
      color: string;
      camOn: boolean;
      micOn: boolean;
      active: boolean;
      streamId?: string;
    }
  | {
      type: 'sync:state';
      isPlaying: boolean;
      currentTime: number;
      playbackRate: number;
      sentAtWall: number;
      seq: number;
      senderId: string;
      senderName: string;
      action: 'play' | 'pause' | 'seek' | 'rate' | 'heartbeat' | 'cue';
    }
  | {
      type: 'chat:msg';
      message: ChatMessage;
    }
  | {
      type: 'chat:typing';
      senderId: string;
      senderName: string;
      isTyping: boolean;
    }
  | {
      type: 'reaction:burst';
      reaction: ReactionBurst;
    }
  | {
      type: 'ping';
      t0: number;
      sentAtWall: number;
    }
  | {
      type: 'pong';
      t0: number;
      echoWall: number;
      respondedAtWall: number;
    }
  | {
      type: 'renegotiate:offer';
      sdp: string;
      streamDirectory?: StreamOwnerMeta[];
    }
  | {
      type: 'renegotiate:answer';
      sdp: string;
    };

export interface LocalTabRoom {
  roomId: string;
  roomName: string;
  hostName: string;
  peerCount: number;
  updatedAt: number;
}
