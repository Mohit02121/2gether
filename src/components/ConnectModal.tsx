import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, LogOut, Plus, RefreshCw, Share2, X } from 'lucide-react';
import { TurnConfig } from '../hooks/useTelepartyP2P';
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
  inviteSlots: PendingInviteSlot[];
  guestReturnToken: string;
  guestConnectionState: RTCPeerConnectionState | 'idle';
  localTabRooms: LocalTabRoom[];
  initialInviteToken?: string;
  iceDiagnostic: string;
  turnConfig: TurnConfig;
  onUpdateTurnConfig: (cfg: TurnConfig) => void;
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
  inviteSlots,
  guestReturnToken,
  guestConnectionState,
  localTabRooms,
  initialInviteToken,
  iceDiagnostic,
  turnConfig,
  onUpdateTurnConfig,
  onCreateParty,
  onCreateAdditionalInvite,
  onAcceptReturnToken,
  onJoinWithInviteToken,
  onJoinLocalTabRoom,
  onDisconnect,
}) => {
  const [modeTab, setModeTab] = useState<'host' | 'join'>(initialInviteToken ? 'join' : 'host');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showTurnPanel, setShowTurnPanel] = useState(false);

  const [returnInputs, setReturnInputs] = useState<Record<string, string>>({});
  const [joinTokenInput, setJoinTokenInput] = useState<string>(initialInviteToken || '');
  const processedInviteRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (initialInviteToken && processedInviteRef.current !== initialInviteToken) {
      processedInviteRef.current = initialInviteToken;
      setModeTab('join');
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
      const t = window.setTimeout(() => onClose(), 900);
      return () => clearTimeout(t);
    }
  }, [guestConnectionState, isOpen, onClose, role, roomActive]);

  if (!isOpen) return null;

  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const isLocalhostOrigin =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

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
      setErrorMsg('Auto-copy blocked on this browser. Select the code in the box below and copy it manually.');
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

  const handleStartHosting = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onCreateParty(roomName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create WebRTC party.');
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

  const handleJoinSubmit = async (e: React.FormEvent) => {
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
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#131519]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 id="connect-modal-title" className="font-display text-lg font-bold text-[#F4F4F5]">
              Zero-Server Peer Connection
            </h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Direct WebRTC handshake across Android, iOS, macOS, and Windows with no backend server.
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
                  Screening Room Name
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
              Host a Party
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
              Join a Party
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-xs sm:text-sm text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}

          {/* HOST FLOW */}
          {modeTab === 'host' && (
            <div className="space-y-4">
              {!roomActive || role !== 'host' ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-4 space-y-3">
                  <p className="text-sm text-[#F4F4F5] font-medium">
                    Create a direct peer-to-peer room
                  </p>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">
                    Your browser generates a self-contained WebRTC invite link. Send it to friends on any device (Android, iOS, Mac, or PC), then paste their short return code to complete the encrypted P2P tunnel.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartHosting}
                    className="w-full sm:w-auto rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-50 cursor-pointer min-h-[44px]"
                  >
                    {busy ? 'Gathering network candidates...' : 'Create Watch Party'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[#9CA3AF]">
                      Guest invite slots ({inviteSlots.length})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleNewInvite}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3.5 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-50 cursor-pointer min-h-[40px]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{busy ? 'Generating...' : 'New Guest Invite'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDisconnect()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-2 text-xs font-medium text-[#FCA5A5] hover:bg-white/[0.05] cursor-pointer min-h-[40px]"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>End Party</span>
                      </button>
                    </div>
                  </div>

                  {inviteSlots.map((slot, idx) => (
                    <div
                      key={slot.slotId}
                      className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#F4F4F5]">
                          Guest Slot #{inviteSlots.length - idx}
                        </span>
                        <span
                          className={
                            slot.status === 'connected'
                              ? 'text-[#34D399]'
                              : slot.status === 'failed'
                                ? 'text-[#FCA5A5]'
                                : 'text-[#E5A93B]'
                          }
                        >
                          {slot.status === 'connected'
                            ? 'Connected P2P'
                            : slot.status === 'connecting'
                              ? 'Establishing ICE connection...'
                              : slot.status === 'failed'
                                ? 'Connection failed'
                                : 'Waiting for guest return code'}
                        </span>
                      </div>

                      {slot.status !== 'connected' && (
                        <>
                          <div className="space-y-2.5">
                            <p className="text-xs text-[#9CA3AF]">
                              1. Send this invite link or code to your friend:
                            </p>

                            {isLocalhostOrigin && (
                              <p className="text-[11px] text-[#E5A93B]">
                                Running on localhost: another phone or remote friend cannot open a localhost link. Use <strong>Copy Invite Code</strong> (and paste on their device), or open this app via your Network IP / HTTPS tunnel URL first.
                              </p>
                            )}

                            <textarea
                              readOnly
                              rows={2}
                              value={slot.inviteToken}
                              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                              aria-label="Invite code"
                              className="w-full rounded-lg border border-white/[0.1] bg-[#131519] p-2.5 font-mono text-[11px] text-[#F4F4F5] focus:border-[#E5A93B] focus:outline-none"
                            />

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => void copyText(`tok-${slot.slotId}`, slot.inviteToken)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] cursor-pointer min-h-[40px]"
                              >
                                {copiedKey === `tok-${slot.slotId}` ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {copiedKey === `tok-${slot.slotId}` ? 'Invite Code Copied' : 'Copy Invite Code'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => void copyText(`url-${slot.slotId}`, slot.inviteUrl)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#131519] px-3 py-2 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer min-h-[40px]"
                              >
                                {copiedKey === `url-${slot.slotId}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#34D399]" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {copiedKey === `url-${slot.slotId}` ? 'Link Copied' : 'Copy Invite Link'}
                                </span>
                              </button>

                              {canWebShare && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void shareText(
                                      `Join ${roomName} on Teleparty Plus`,
                                      isLocalhostOrigin
                                        ? slot.inviteToken
                                        : `Join my peer-to-peer watch party: ${slot.inviteUrl}`,
                                      isLocalhostOrigin ? undefined : slot.inviteUrl
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-3 py-2 text-xs font-medium text-[#E5A93B] hover:bg-[#E5A93B]/20 cursor-pointer min-h-[40px]"
                                >
                                  <Share2 className="h-3.5 w-3.5" />
                                  <span>Share</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="space-y-2 pt-1">
                            <p className="text-xs text-[#9CA3AF]">
                              2. Paste the Return Code your friend sends back:
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={returnInputs[slot.slotId] || ''}
                                onChange={(e) =>
                                  setReturnInputs((prev) => ({
                                    ...prev,
                                    [slot.slotId]: e.target.value,
                                  }))
                                }
                                placeholder="Paste guest return code (TP1:...)"
                                className="flex-1 rounded-lg border border-white/[0.1] bg-[#131519] px-3 py-2 font-mono text-xs text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none min-h-[42px]"
                              />
                              <button
                                type="button"
                                disabled={busy || !(returnInputs[slot.slotId] || '').trim()}
                                onClick={() => void handleAcceptReturn(slot.slotId)}
                                className="rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-40 cursor-pointer whitespace-nowrap min-h-[42px]"
                              >
                                Connect Guest
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                      {slot.status === 'failed' && slot.error && (
                        <div className="rounded border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2 text-xs text-[#FCA5A5]">
                          {slot.error}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* JOIN FLOW */}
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
                onSubmit={handleJoinSubmit}
                className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-4 space-y-3"
              >
                <label htmlFor="join-invite-input" className="block text-xs font-medium text-[#9CA3AF]">
                  1. Paste the Host&apos;s Invite Link or Invite Code
                </label>
                <textarea
                  id="join-invite-input"
                  rows={3}
                  value={joinTokenInput}
                  onChange={(e) => setJoinTokenInput(e.target.value)}
                  placeholder="Paste https://.../#join=TP1:... or TP1:..."
                  className="w-full rounded-lg border border-white/[0.1] bg-[#131519] p-3 font-mono text-xs text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !joinTokenInput.trim()}
                  className="w-full sm:w-auto rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-40 cursor-pointer min-h-[44px]"
                >
                  {busy ? 'Generating Return Code...' : 'Generate Return Code'}
                </button>
              </form>

              {guestReturnToken && (
                <div className="rounded-lg border border-[#E5A93B]/35 bg-[#0B0C0E] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#E5A93B]">
                      2. Almost done — send this Return Code back to the Host
                    </span>
                    <span
                      className={
                        guestConnectionState === 'connected'
                          ? 'text-[#34D399]'
                          : guestConnectionState === 'failed'
                            ? 'text-[#FCA5A5]'
                            : 'text-[#E5A93B]'
                      }
                    >
                      {guestConnectionState === 'connected'
                        ? 'Connected!'
                        : guestConnectionState === 'failed'
                          ? 'Connection failed (check Wi-Fi/NAT)'
                          : 'Waiting for host to paste code'}
                    </span>
                  </div>

                  <p className="text-xs text-[#9CA3AF]">
                    Because there is no central server, the Host must paste this Return Code into their screen to complete the direct peer-to-peer connection.
                  </p>

                  <textarea
                    readOnly
                    rows={3}
                    value={guestReturnToken}
                    onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                    className="w-full rounded-lg border border-white/[0.1] bg-[#131519] p-3 font-mono text-xs text-[#F4F4F5] focus:outline-none"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText('guest-return', guestReturnToken)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] cursor-pointer min-h-[40px]"
                    >
                      {copiedKey === 'guest-return' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedKey === 'guest-return' ? 'Return Code Copied' : 'Copy Return Code'}
                      </span>
                    </button>

                    {canWebShare && (
                      <button
                        type="button"
                        onClick={() =>
                          void shareText('Teleparty Plus Return Code', guestReturnToken)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#131519] px-4 py-2 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer min-h-[40px]"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Share Code</span>
                      </button>
                    )}

                    {guestConnectionState === 'failed' && joinTokenInput.trim() && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setErrorMsg(null);
                          setBusy(true);
                          void onJoinWithInviteToken(joinTokenInput.trim())
                            .catch((err) =>
                              setErrorMsg(err instanceof Error ? err.message : 'Unable to refresh return code.')
                            )
                            .finally(() => setBusy(false));
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5]/40 bg-[#DC2626]/15 px-3.5 py-2 text-xs font-medium text-[#FCA5A5] hover:bg-[#DC2626]/25 cursor-pointer min-h-[40px]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Refresh Return Code</span>
                      </button>
                    )}
                  </div>

                  {guestConnectionState === 'failed' && (
                    <div className="rounded border border-[#DC2626]/40 bg-[#DC2626]/10 p-3 text-xs text-[#FCA5A5] space-y-1">
                      <p className="font-semibold">Peer-to-peer ICE check timed out or was blocked by NAT/Wi-Fi.</p>
                      <p className="text-[#FCA5A5]/90">
                        1. Make sure the Host pastes your Return Code within ~20 seconds (click <strong>Refresh Return Code</strong> for a fresh handshake).
                      </p>
                      <p className="text-[#FCA5A5]/90">
                        2. If both devices are on the same home Wi-Fi or behind strict 4G/5G carrier NAT, configure a free TURN relay below (or use a Cloudflare HTTPS tunnel with one device on mobile data).
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Diagnostics & Optional TURN Relay */}
          <div className="border-t border-white/[0.08] pt-3">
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
              <div className="mt-3 rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-3.5 space-y-3 text-xs">
                <p className="text-[#9CA3AF] leading-relaxed">
                  Public STUN servers work across most networks without configuration. If strict corporate firewalls, same-Wi-Fi routers, or mobile CGNAT block direct connections, paste free TURN relay credentials (for example from{' '}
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
