import React from 'react';
import {
  Tv2,
  MonitorUp,
  Film,
  Users,
  Crown,
  PanelRightClose,
  PanelRightOpen,
  Wifi,
  WifiOff,
  Check,
  Copy,
} from 'lucide-react';

export default function TopBar({
  roomId,
  mode,
  participantCount,
  activeSharersCount,
  isHost,
  connected,
  sidebarOpen,
  theaterMode,
  unreadCount,
  copied,
  onCopyInvite,
  onToggleSidebar,
  onSwitchMode,
}) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#2b2d31] px-3 sm:px-4">
      {/* Left: Brand & Room ID */}
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#5865f2] shadow-md shadow-[#5865f2]/25">
          <Tv2 className="h-4 w-4 text-white" />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="hidden text-sm font-bold tracking-tight text-white sm:inline">
              SyncStream
            </span>
            <span className="hidden text-[#4e5058] sm:inline">/</span>
            <button
              type="button"
              onClick={onCopyInvite}
              title="Click to copy invite link"
              className="group flex items-center gap-1.5 rounded-md bg-[#1e1f22] px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-[#f2f3f5] transition hover:bg-[#3f4147]"
            >
              <span>{roomId}</span>
              {copied ? (
                <Check className="h-3 w-3 text-[#23a559]" />
              ) : (
                <Copy className="h-3 w-3 text-[#949ba4] transition group-hover:text-white" />
              )}
            </button>

            {isHost && (
              <span className="hidden items-center gap-1 rounded-full bg-[#f0b232]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#f0b232] md:inline-flex">
                <Crown className="h-3 w-3" />
                Host
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Center: Segmented Mode Switcher */}
      <div className="hidden items-center rounded-lg bg-[#1e1f22] p-1 md:flex">
        <button
          type="button"
          onClick={() => onSwitchMode('screen')}
          className={`relative flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
            mode === 'screen'
              ? 'bg-[#5865f2] text-white shadow'
              : 'text-[#949ba4] hover:text-[#f2f3f5]'
          }`}
        >
          <MonitorUp className="h-3.5 w-3.5" />
          Screen Share
          {activeSharersCount > 0 && (
            <span
              className={`ml-0.5 inline-flex items-center rounded-full px-1.5 py-0 text-[10px] font-bold uppercase ${
                mode === 'screen' ? 'bg-white/20 text-white' : 'bg-[#da373c] text-white'
              }`}
            >
              Live
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSwitchMode('watch')}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
            mode === 'watch'
              ? 'bg-[#5865f2] text-white shadow'
              : 'text-[#949ba4] hover:text-[#f2f3f5]'
          }`}
        >
          <Film className="h-3.5 w-3.5" />
          Watch Party
        </button>
      </div>

      {/* Right: Connection Status, Count & Sidebar Toggle */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        <div
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
            connected
              ? 'bg-[#23a559]/15 text-[#57f287]'
              : 'bg-[#da373c]/15 text-[#ffb4b6]'
          }`}
          title={connected ? 'Connected to signaling server' : 'Reconnecting...'}
        >
          {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3 animate-pulse" />}
          <span className="hidden sm:inline">{connected ? 'Connected' : 'Reconnecting'}</span>
        </div>

        <div className="flex items-center gap-1 rounded-full bg-[#1e1f22] px-2.5 py-1 text-xs font-medium text-[#dbdee1]">
          <Users className="h-3.5 w-3.5 text-[#949ba4]" />
          <span>{participantCount}</span>
        </div>

        <button
          type="button"
          onClick={onToggleSidebar}
          title={
            theaterMode
              ? 'Exit Theater Mode to show sidebar'
              : sidebarOpen
              ? 'Collapse sidebar'
              : 'Expand sidebar'
          }
          className="relative flex h-8 w-8 items-center justify-center rounded-lg text-[#b5bac1] transition hover:bg-[#3f4147] hover:text-white"
          aria-label="Toggle sidebar"
        >
          {sidebarOpen && !theaterMode ? (
            <PanelRightClose className="h-4 w-4" />
          ) : (
            <PanelRightOpen className="h-4 w-4" />
          )}
          {(!sidebarOpen || theaterMode) && unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#da373c] px-1 text-[10px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
