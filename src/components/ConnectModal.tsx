import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Hash, LogOut, Plus, RefreshCw, Share2, X } from 'lucide-react';
import { TurnConfig } from '../hooks/useTelepartyP2P';
import { formatRoomCode, isValidRoomCode, sanitizeRoomCode } from '../lib/roomCode';
import { LocalTabRoom, PeerRole, PendingInviteSlot } from '../types/teleparty';

interface ConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: PeerRole;
  roomName: string;
  setRoomName: (name: string) => void;
  displayName: string;
  setDisplayName: (name: string) => void;
  roomActive: boolean;
  roomCode: string;
  roomCodeStatus: 'idle' | 'opening' | 'ready' | 'joining' | 'error';
  inviteSlots: PendingInviteSlot[];
  guestReturnToken: string;
  guestConnectionState: RTCPeerConnectionState | 'idle';
  localTabRooms: LocalTabRoom[];
  initialRoomCode?: string;
  initialInviteToken?: string;
  iceDiagnostic: string;
  turnConfig: TurnConfig;
  onUpdateTurnConfig: (cfg: TurnConfig) => void;
  onCreatePartyWithCode: (customRoomName?: string, desiredCode?: string) => Promise<string>;
  onJoinWithRoomCode: (code: string) => Promise<void>;
  onCreateParty: (customRoomName?: string) => Promise<PendingInviteSlot>;
  onCreateAdditionalInvite: () => Promise<PendingInviteSlot>;
  onAcceptReturnToken: (token: string, slotId?: string) => Promise<void>;
  onJoinWithInviteToken: (token: string) => Promise<string>;
  onJoinLocalTabRoom: (roomId: string) => void;
  onDisconnect: () => Promise<void>;
}

export const ConnectModal: React.FC<ConnectModalProps> = ({
  isOpen,
  onClose,
  role,
  roomName,
  setRoomName,
  displayName,
  setDisplayName,
  roomActive,
  roomCode,
  roomCodeStatus,
  inviteSlots,
  guestReturnToken,
  guestConnectionState,
  localTabRooms,
  initialRoomCode,
  initialInviteToken,
  iceDiagnostic,
  turnConfig,
  onUpdateTurnConfig,
  onCreatePartyWithCode,
  onJoinWithRoomCode,
  onCreateParty,
  onCreateAdditionalInvite,
  onAcceptReturnToken,
  onJoinWithInviteToken,
  onJoinLocalTabRoom,
  onDisconnect,
}) => {
  const [modeTab, setModeTab] = useState<'host' | 'join'>(
    initialRoomCode || initialInviteToken ? 'join' : 'host'
  );
  const [customHostCode, setCustomHostCode] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState(
    initialRoomCode ? sanitizeRoomCode(initialRoomCode) : ''
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showManualFallback, setShowManualFallback] = useState(Boolean(initialInviteToken));
  const [showTurnPanel, setShowTurnPanel] = useState(false);

  const [returnInputs, setReturnInputs] = useState<Record<string, string>>({});
  const [joinTokenInput, setJoinTokenInput] = useState<string>(initialInviteToken || '');
  const processedCodeRef = useRef<string | undefined>(undefined);
  const processedInviteRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (initialRoomCode && processedCodeRef.current !== initialRoomCode) {
      const clean = sanitizeRoomCode(initialRoomCode);
      processedCodeRef.current = initialRoomCode;
      if (isValidRoomCode(clean)) {
        setModeTab('join');
        setJoinCodeInput(clean);
        if (!roomActive) {
          setBusy(true);
          setErrorMsg(null);
          void onJoinWithRoomCode(clean)
            .catch((err) => {
              setErrorMsg(err instanceof Error ? err.message : 'Could not join room code.');
            })
            .finally(() => setBusy(false));
        }
      }
    }
  }, [initialRoomCode, onJoinWithRoomCode, roomActive]);

  useEffect(() => {
    if (initialInviteToken && processedInviteRef.current !== initialInviteToken) {
      processedInviteRef.current = initialInviteToken;
      setModeTab('join');
      setShowManualFallback(true);
      setJoinTokenInput(initialInviteToken);
      if (!roomActive && !guestReturnToken) {
        setBusy(true);
        setErrorMsg(null);
        void onJoinWithInviteToken(initialInviteToken)
          .catch((err) => {
            setErrorMsg(err instanceof Error ? err.message : 'Invalid invite link or code.');
          })
          .finally(() => setBusy(false));
      }
    }
  }, [guestReturnToken, initialInviteToken, onJoinWithInviteToken, roomActive]);

  useEffect(() => {
    if (roomActive && role === 'guest' && guestConnectionState === 'connected' && isOpen) {
      const t = window.setTimeout(() => onClose(), 800);
      return () => clearTimeout(t);
    }
  }, [guestConnectionState, isOpen, onClose, role, roomActive]);

  if (!isOpen) return null;

  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const isLocalhostOrigin =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const shareUrl =
    roomCode && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}#room=${roomCode}`
      : '';

  const copyText = async (key: string, text: string) => {
    setErrorMsg(null);
    let copied = false;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } else {
      setErrorMsg('Auto-copy blocked on this browser. Please select and copy the code manually.');
    }
  };

  const shareText = async (title: string, text: string, url?: string) => {
    if (!canWebShare) return;
    try {
      await navigator.share({ title, text, url });
    } catch {
      // user cancelled share sheet
    }
  };

  const handleCreateRoomCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await onCreatePartyWithCode(roomName, customHostCode || undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoomCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeRoomCode(joinCodeInput);
    if (!isValidRoomCode(clean)) {
      setErrorMsg('Enter a numeric room code (1 to 8 digits).');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await onJoinWithRoomCode(clean);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not join that room code.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualHostStart = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onCreateParty(roomName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create manual invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleNewInvite = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onCreateAdditionalInvite();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate guest invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptReturn = async (slotId: string) => {
    const token = returnInputs[slotId]?.trim();
    if (!token) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await onAcceptReturnToken(token, slotId);
      setReturnInputs((prev) => ({ ...prev, [slotId]: '' }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not pair with guest return code.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinTokenInput.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await onJoinWithInviteToken(joinTokenInput.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid invite link or code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#131519]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 id="connect-modal-title" className="font-display text-lg font-bold text-[#F4F4F5]">
              Watch Party Room Code
            </h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              One numeric code (up to 8 digits) connects iPad, iPhone, Android, Mac &amp; Windows automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-2 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F4F4F5] cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Identity Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-display-name" className="block text-xs font-medium text-[#9CA3AF] mb-1">
                Your Name
              </label>
              <input
                id="modal-display-name"
                type="text"
                maxLength={28}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B0C0E] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#E5A93B] focus:outline-none min-h-[44px]"
              />
            </div>

            {modeTab === 'host' && (
              <div>
                <label htmlFor="modal-room-name" className="block text-xs font-medium text-[#9CA3AF] mb-1">
                  Room Name
                </label>
                <input
                  id="modal-room-name"
                  type="text"
                  maxLength={40}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#0B0C0E] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#E5A93B] focus:outline-none min-h-[44px]"
                />
              </div>
            )}
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0C0E] p-1">
            <button
              type="button"
              onClick={() => {
                setModeTab('host');
                setErrorMsg(null);
              }}
              className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer min-h-[40px] ${
                modeTab === 'host'
                  ? 'bg-[#1D2028] text-[#F4F4F5]'
                  : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
              }`}
            >
              Create Room
            </button>
            <button
              type="button"
              onClick={() => {
                setModeTab('join');
                setErrorMsg(null);
              }}
              className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer min-h-[40px] ${
                modeTab === 'join'
                  ? 'bg-[#1D2028] text-[#F4F4F5]'
                  : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
              }`}
            >
              Join with Code
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-xs sm:text-sm text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}

          {/* HOST FLOW (8-Digit Numeric Code) */}
          {modeTab === 'host' && (
            <div className="space-y-4">
              {!roomActive || role !== 'host' || !roomCode ? (
                <form
                  onSubmit={(e) => void handleCreateRoomCode(e)}
                  className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-4 space-y-4"
                >
                  <div className="space-y-1">
                    <p className="text-sm text-[#F4F4F5] font-medium">
                      Start a room with a single numeric code
                    </p>
                    <p className="text-xs text-[#9CA3AF] leading-relaxed">
                      Leave blank to auto-generate an 8-digit code, or pick your own number (digits only, max 8 digits). Friends simply enter that number—no return code needed!
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={8}
                        value={customHostCode}
                        onChange={(e) => setCustomHostCode(sanitizeRoomCode(e.target.value))}
                        placeholder="Custom code (optional, max 8 digits)"
                        className="w-full rounded-lg border border-white/[0.12] bg-[#131519] py-2.5 pl-9 pr-3 font-mono text-sm tracking-wider text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none min-h-[44px]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-50 cursor-pointer whitespace-nowrap min-h-[44px]"
                    >
                      {busy || roomCodeStatus === 'opening' ? 'Creating Room...' : 'Create Watch Party'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="rounded-lg border border-[#E5A93B]/40 bg-[#0B0C0E] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-[#9CA3AF]">
                      Share this Room Code
                    </span>
                    <span className="text-xs font-medium text-[#34D399]">
                      Live · Waiting for friends
                    </span>
                  </div>

                  <div className="rounded-lg border border-white/[0.1] bg-[#131519] py-5 px-4 text-center">
                    <div
                      aria-label={`Room code ${roomCode}`}
                      className="font-mono text-3xl sm:text-4xl font-bold tracking-[0.18em] text-[#E5A93B] select-all"
                    >
                      {formatRoomCode(roomCode)}
                    </div>
                    <p className="mt-2 text-xs text-[#9CA3AF]">
                      Multiple friends can join at any time using this same code.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText('room-code', roomCode)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2.5 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] cursor-pointer min-h-[42px]"
                    >
                      {copiedKey === 'room-code' ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                      <span>{copiedKey === 'room-code' ? 'Code Copied' : 'Copy Code'}</span>
                    </button>

                    {!isLocalhostOrigin && shareUrl && (
                      <button
                        type="button"
                        onClick={() => void copyText('room-url', shareUrl)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#131519] px-4 py-2.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer min-h-[42px]"
                      >
                        {copiedKey === 'room-url' ? (
                          <Check className="h-4 w-4 text-[#34D399]" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        <span>{copiedKey === 'room-url' ? 'Link Copied' : 'Copy Link'}</span>
                      </button>
                    )}

                    {canWebShare && (
                      <button
                        type="button"
                        onClick={() =>
                          void shareText(
                            `Join ${roomName} on Teleparty Plus`,
                            isLocalhostOrigin
                              ? `Join my Teleparty Plus watch party with room code: ${roomCode}`
                              : `Join my watch party! Room code: ${roomCode}`,
                            isLocalhostOrigin ? undefined : shareUrl
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-4 py-2.5 text-xs font-medium text-[#E5A93B] hover:bg-[#E5A93B]/20 cursor-pointer min-h-[42px]"
                      >
                        <Share2 className="h-4 w-4" />
                        <span>Share</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void onDisconnect()}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-2.5 text-xs font-medium text-[#FCA5A5] hover:bg-white/[0.05] cursor-pointer min-h-[42px]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>End Party</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* JOIN FLOW (8-Digit Numeric Code) */}
          {modeTab === 'join' && (
            <div className="space-y-4">
              {/* Instant Same-Browser Tab Discovery */}
              {localTabRooms.length > 0 && (
                <div className="rounded-lg border border-[#E5A93B]/30 bg-[#E5A93B]/5 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-[#E5A93B]">
                    Party detected in another tab on this device
                  </div>
                  {localTabRooms.map((r) => (
                    <div
                      key={r.roomId}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-medium text-[#F4F4F5]">{r.roomName}</span>
                        <span className="text-[#9CA3AF]"> · Hosted by {r.hostName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinLocalTabRoom(r.roomId)}
                        className="rounded-lg bg-[#E5A93B] px-3.5 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] cursor-pointer min-h-[38px]"
                      >
                        1-Click Connect
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => void handleJoinRoomCode(e)}
                className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-5 space-y-4"
              >
                <div className="space-y-1">
                  <label htmlFor="join-room-code" className="block text-sm font-medium text-[#F4F4F5]">
                    Enter Room Code (numbers only, max 8 digits)
                  </label>
                  <p className="text-xs text-[#9CA3AF]">
                    Ask the Host for their numeric code and join in one tap—no return code needed.
                  </p>
                </div>

                <input
                  id="join-room-code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  autoComplete="one-time-code"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(sanitizeRoomCode(e.target.value))}
                  placeholder="48291034"
                  className="w-full rounded-lg border border-white/[0.14] bg-[#131519] py-3.5 px-4 text-center font-mono text-2xl sm:text-3xl font-bold tracking-[0.2em] text-[#F4F4F5] placeholder:text-[#4B5563] focus:border-[#E5A93B] focus:outline-none min-h-[58px]"
                />

                <button
                  type="submit"
                  disabled={busy || !isValidRoomCode(sanitizeRoomCode(joinCodeInput))}
                  className="w-full rounded-lg bg-[#E5A93B] px-5 py-3 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-40 cursor-pointer min-h-[46px]"
                >
                  {busy || roomCodeStatus === 'joining'
                    ? `Connecting to room ${formatRoomCode(joinCodeInput)}...`
                    : 'Join Watch Party'}
                </button>

                {roomActive && role === 'guest' && (
                  <p className="text-center text-xs font-medium text-[#34D399]">
                    {guestConnectionState === 'connected'
                      ? 'Connected to party!'
                      : 'Establishing direct WebRTC link...'}
                  </p>
                )}
              </form>
            </div>
          )}

          {/* Optional Collapsed Manual Fallback (Offline / Strict Firewalls) */}
          <div className="border-t border-white/[0.08] pt-3 space-y-3">
            <button
              type="button"
              onClick={() => setShowManualFallback(!showManualFallback)}
              className="flex w-full items-center justify-between gap-2 text-xs text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer py-1"
            >
              <span>Offline / Manual Code Fallback (TP1: two-step handshake)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showManualFallback ? 'rotate-180' : ''}`}
              />
            </button>

            {showManualFallback && (
              <div className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-3.5 space-y-3 text-xs">
                {modeTab === 'host' ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#9CA3AF]">
                        Only use this if a strict firewall blocks automatic room codes.
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void (roomActive && inviteSlots.length > 0
                            ? handleNewInvite()
                            : handleManualHostStart())
                        }
                        className="inline-flex items-center gap-1 rounded border border-white/[0.14] px-3 py-1.5 text-xs text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Generate Manual Slot</span>
                      </button>
                    </div>

                    {inviteSlots.map((slot, idx) => (
                      <div key={slot.slotId} className="space-y-2 border-t border-white/[0.08] pt-2.5">
                        <div className="flex justify-between">
                          <span className="font-semibold text-[#F4F4F5]">
                            Slot #{inviteSlots.length - idx}
                          </span>
                          <span className="text-[#E5A93B]">{slot.status}</span>
                        </div>
                        <textarea
                          readOnly
                          rows={2}
                          value={slot.inviteToken}
                          onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                          className="w-full rounded border border-white/[0.1] bg-[#131519] p-2 font-mono text-[11px] text-[#F4F4F5]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void copyText(`tok-${slot.slotId}`, slot.inviteToken)}
                            className="rounded bg-[#E5A93B] px-3 py-1.5 text-[11px] font-semibold text-[#0B0C0E] cursor-pointer"
                          >
                            {copiedKey === `tok-${slot.slotId}` ? 'Copied' : 'Copy Code'}
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={returnInputs[slot.slotId] || ''}
                            onChange={(e) =>
                              setReturnInputs((prev) => ({ ...prev, [slot.slotId]: e.target.value }))
                            }
                            placeholder="Paste guest return code (TP1:...)"
                            className="flex-1 rounded border border-white/[0.1] bg-[#131519] px-2.5 py-1.5 font-mono text-[11px] text-[#F4F4F5]"
                          />
                          <button
                            type="button"
                            disabled={busy || !(returnInputs[slot.slotId] || '').trim()}
                            onClick={() => void handleAcceptReturn(slot.slotId)}
                            className="rounded bg-[#E5A93B] px-3 py-1.5 text-[11px] font-semibold text-[#0B0C0E] disabled:opacity-40 cursor-pointer"
                          >
                            Connect
                          </button>
                        </div>
                      </div>
                    ))}
                  </>
                ) : (
                  <form onSubmit={(e) => void handleManualJoinSubmit(e)} className="space-y-2.5">
                    <textarea
                      rows={2}
                      value={joinTokenInput}
                      onChange={(e) => setJoinTokenInput(e.target.value)}
                      placeholder="Paste manual TP1:... offer code"
                      className="w-full rounded border border-white/[0.1] bg-[#131519] p-2 font-mono text-[11px] text-[#F4F4F5]"
                    />
                    <button
                      type="submit"
                      disabled={busy || !joinTokenInput.trim()}
                      className="rounded bg-[#E5A93B] px-3 py-1.5 text-[11px] font-semibold text-[#0B0C0E] disabled:opacity-40 cursor-pointer"
                    >
                      Generate Return Code
                    </button>
                    {guestReturnToken && (
                      <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                        <textarea
                          readOnly
                          rows={2}
                          value={guestReturnToken}
                          onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                          className="w-full rounded border border-white/[0.1] bg-[#131519] p-2 font-mono text-[11px] text-[#F4F4F5]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void copyText('guest-return', guestReturnToken)}
                            className="rounded bg-[#E5A93B] px-3 py-1.5 text-[11px] font-semibold text-[#0B0C0E] cursor-pointer"
                          >
                            {copiedKey === 'guest-return' ? 'Copied' : 'Copy Return Code'}
                          </button>
                          {guestConnectionState === 'failed' && (
                            <button
                              type="button"
                              onClick={() => void onJoinWithInviteToken(joinTokenInput.trim())}
                              className="inline-flex items-center gap-1 rounded border border-[#FCA5A5]/40 px-2.5 py-1.5 text-[11px] text-[#FCA5A5] cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>Retry</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </form>
                )}
              </div>
            )}

            {/* Diagnostics & Optional TURN Relay */}
            <button
              type="button"
              onClick={() => setShowTurnPanel(!showTurnPanel)}
              className="flex w-full items-center justify-between gap-2 text-xs text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer py-1"
            >
              <span>
                Network &amp; Firewall Relay (Optional TURN)
                {iceDiagnostic && (
                  <span className="ml-2 font-mono text-[11px] text-[#6B7280]">
                    · {iceDiagnostic}
                  </span>
                )}
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showTurnPanel ? 'rotate-180' : ''}`}
              />
            </button>

            {showTurnPanel && (
              <div className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-3.5 space-y-3 text-xs">
                <p className="text-[#9CA3AF] leading-relaxed">
                  Public STUN servers work across most networks without configuration. If strict corporate firewalls or mobile CGNAT block direct connections, paste free TURN relay credentials (for example from{' '}
                  <span className="text-[#F4F4F5] font-mono">metered.ca/tools/openrelay</span>) before creating/joining:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={turnConfig.url}
                    onChange={(e) => onUpdateTurnConfig({ ...turnConfig, url: e.target.value })}
                    placeholder="turn:global.relay.metered.ca:443?transport=tcp"
                    className="rounded border border-white/[0.1] bg-[#131519] px-2.5 py-2 font-mono text-[11px] text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={turnConfig.username}
                    onChange={(e) => onUpdateTurnConfig({ ...turnConfig, username: e.target.value })}
                    placeholder="TURN username"
                    className="rounded border border-white/[0.1] bg-[#131519] px-2.5 py-2 font-mono text-[11px] text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none"
                  />
                  <input
                    type="password"
                    value={turnConfig.credential}
                    onChange={(e) => onUpdateTurnConfig({ ...turnConfig, credential: e.target.value })}
                    placeholder="TURN credential"
                    className="rounded border border-white/[0.1] bg-[#131519] px-2.5 py-2 font-mono text-[11px] text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
