import React from 'react';
import { MessageSquare, Users } from 'lucide-react';
import ChatPanel from './ChatPanel.jsx';
import ParticipantsPanel from './ParticipantsPanel.jsx';

export default function Sidebar({
  open,
  activeTab,
  onTabChange,
  messages,
  unreadCount,
  participants,
  selfId,
  hostId,
  sharerIds,
  roomId,
  onSendMessage,
  onWatchSharer,
}) {
  if (!open) return null;

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-l border-white/[0.06] bg-[#2b2d31] sm:w-80 lg:w-[340px]">
      {/* Tab switcher */}
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-white/[0.06] px-2">
        <button
          type="button"
          onClick={() => onTabChange('chat')}
          className={`relative flex flex-1 items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-semibold transition ${
            activeTab === 'chat'
              ? 'bg-[#383a40] text-white'
              : 'text-[#949ba4] hover:bg-[#313338] hover:text-[#dbdee1]'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Chat
          {activeTab !== 'chat' && unreadCount > 0 && (
            <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#da373c] px-1 text-[10px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onTabChange('participants')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-semibold transition ${
            activeTab === 'participants'
              ? 'bg-[#383a40] text-white'
              : 'text-[#949ba4] hover:bg-[#313338] hover:text-[#dbdee1]'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Participants
          <span className="rounded-full bg-white/10 px-1.5 py-0 text-[10px] font-semibold">
            {participants.length}
          </span>
        </button>
      </div>

      {/* Tab content */}
      <div className="min-h-0 flex-1">
        {activeTab === 'chat' ? (
          <ChatPanel
            messages={messages}
            selfId={selfId}
            roomId={roomId}
            onSendMessage={onSendMessage}
          />
        ) : (
          <ParticipantsPanel
            participants={participants}
            selfId={selfId}
            hostId={hostId}
            sharerIds={sharerIds}
            onWatchSharer={onWatchSharer}
          />
        )}
      </div>
    </aside>
  );
}
