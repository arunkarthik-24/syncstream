import React from 'react';
import {
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  MonitorUp,
  MonitorOff,
  Camera,
  Film,
  Link2,
  Check,
  PhoneOff,
  RectangleHorizontal,
  Minimize2,
} from 'lucide-react';

function ControlButton({
  onClick,
  active,
  danger,
  success,
  title,
  label,
  badge,
  children,
}) {
  let colorClass =
    'bg-[#313338] text-[#dbdee1] hover:bg-[#3f4147] hover:text-white border-white/[0.06]';
  if (danger) {
    colorClass = 'bg-[#da373c] text-white hover:bg-[#c03034] border-[#da373c]/60 shadow-lg shadow-[#da373c]/20';
  } else if (success) {
    colorClass = 'bg-[#23a559] text-white hover:bg-[#1e8e4c] border-[#23a559]/60 shadow-lg shadow-[#23a559]/20';
  } else if (active) {
    colorClass = 'bg-[#5865f2] text-white hover:bg-[#4752c4] border-[#5865f2]/60 shadow-lg shadow-[#5865f2]/25';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`group relative flex h-10 items-center justify-center gap-2 rounded-xl border px-2.5 text-xs font-semibold transition active:scale-95 sm:h-11 sm:px-3 ${colorClass}`}
      aria-label={title}
    >
      {children}
      {label && <span className="hidden lg:inline">{label}</span>}
      {badge && (
        <span className="absolute -right-1 -top-1 flex h-4 items-center rounded-full bg-[#da373c] px-1 text-[9px] font-bold uppercase text-white shadow">
          {badge}
        </span>
      )}
    </button>
  );
}

export default function ControlBar({
  voiceJoined,
  muted,
  deafened,
  isSharing,
  canScreenShare = true,
  shareKind,
  mode,
  activeSharersCount,
  theaterMode,
  copied,
  onToggleMic,
  onToggleDeafen,
  onToggleScreenShare,
  onSwitchMode,
  onToggleTheater,
  onCopyInvite,
  onLeaveRoom,
}) {
  const nextMode = mode === 'screen' ? 'watch' : 'screen';

  const shareTitle = isSharing
    ? shareKind === 'camera'
      ? 'Stop Sharing Camera'
      : 'Stop Sharing Screen'
    : canScreenShare
    ? 'Share Screen (60 FPS + Audio)'
    : 'Share Camera (Screen share not supported on mobile)';

  const shareLabel = isSharing
    ? 'Stop Sharing'
    : canScreenShare
    ? 'Share Screen'
    : 'Share Cam';

  return (
    <div className="pointer-events-none fixed bottom-3 left-0 right-0 z-30 flex justify-center px-2 sm:bottom-4 sm:px-3">
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#1e1f22]/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl sm:gap-2 sm:p-2">
        {/* Mic / Voice */}
        <ControlButton
          onClick={onToggleMic}
          danger={voiceJoined && muted}
          success={voiceJoined && !muted}
          title={
            !voiceJoined
              ? 'Join Voice Chat'
              : muted
              ? 'Unmute Microphone'
              : 'Mute Microphone'
          }
          label={!voiceJoined ? 'Join Voice' : muted ? 'Unmute' : 'Mute'}
        >
          {!voiceJoined || muted ? (
            <MicOff className="h-4 w-4" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </ControlButton>

        {/* Deafen */}
        <ControlButton
          onClick={onToggleDeafen}
          danger={deafened}
          title={deafened ? 'Undeafen Audio' : 'Deafen Audio'}
          label={deafened ? 'Undeafen' : 'Deafen'}
        >
          {deafened ? (
            <HeadphoneOff className="h-4 w-4" />
          ) : (
            <Headphones className="h-4 w-4" />
          )}
        </ControlButton>

        <div className="mx-0.5 hidden h-6 w-px bg-white/10 sm:block" />

        {/* Share Screen (or Camera fallback on mobile!) */}
        <ControlButton
          onClick={onToggleScreenShare}
          success={isSharing}
          title={shareTitle}
          label={shareLabel}
        >
          {isSharing ? (
            <MonitorOff className="h-4 w-4" />
          ) : canScreenShare ? (
            <MonitorUp className="h-4 w-4" />
          ) : (
            <Camera className="h-4 w-4" />
          )}
        </ControlButton>

        {/* Switch Mode */}
        <ControlButton
          onClick={() => onSwitchMode(nextMode)}
          active={mode === 'watch'}
          badge={mode === 'watch' && activeSharersCount > 0 ? 'LIVE' : null}
          title={
            mode === 'screen'
              ? 'Switch to Watch Party Mode'
              : 'Switch to Screen Share Mode'
          }
          label={mode === 'screen' ? 'Watch Party' : 'Screen Mode'}
        >
          {mode === 'screen' ? (
            <Film className="h-4 w-4" />
          ) : (
            <MonitorUp className="h-4 w-4" />
          )}
        </ControlButton>

        {/* Theater Mode */}
        <ControlButton
          onClick={onToggleTheater}
          active={theaterMode}
          title={theaterMode ? 'Exit Theater Mode' : 'Theater Mode'}
        >
          {theaterMode ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <RectangleHorizontal className="h-4 w-4" />
          )}
        </ControlButton>

        <div className="mx-0.5 hidden h-6 w-px bg-white/10 sm:block" />

        {/* Copy Invite Link */}
        <ControlButton
          onClick={onCopyInvite}
          success={copied}
          title="Copy Shareable Invite Link"
          label={copied ? 'Copied!' : 'Invite'}
        >
          {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
        </ControlButton>

        {/* Leave Room */}
        <ControlButton
          onClick={onLeaveRoom}
          danger
          title="Leave Room"
          label="Leave"
        >
          <PhoneOff className="h-4 w-4" />
        </ControlButton>
      </div>
    </div>
  );
}
