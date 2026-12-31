import React, { useState, useRef, useEffect } from 'react';
import { SendHorizontal, Hash, Info } from 'lucide-react';

function formatTimestamp(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function ChatPanel({ messages, selfId, onSendMessage, roomId }) {
  const [draft, setDraft] = useState('');
  const bottomRef = useRef(null);
  const containerRef = useRef(null);

  // Auto-scroll when near bottom or when own message arrives
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    const lastMsg = messages[messages.length - 1];
    if (isNearBottom || (lastMsg && lastMsg.senderId === selfId) || messages.length <= 3) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, selfId]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft('');
  };

  return (
    <div className="flex h-full flex-col">
      {/* Messages list */}
      <div
        ref={containerRef}
        className="custom-scrollbar flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3"
      >
        <div className="mb-4 rounded-xl border border-white/[0.05] bg-[#313338]/70 p-3 text-center">
          <div className="mx-auto mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-[#5865f2]/20 text-[#5865f2]">
            <Hash className="h-4 w-4" />
          </div>
          <p className="text-xs font-semibold text-[#f2f3f5]">Welcome to #{roomId}</p>
          <p className="mt-0.5 text-[11px] text-[#949ba4]">
            Chat live while watching or gaming together.
          </p>
        </div>

        {messages.map((msg, idx) => {
          if (msg.type === 'system') {
            return (
              <div
                key={msg.id}
                className="flex items-start gap-2 rounded-md bg-white/[0.025] px-2.5 py-1.5 text-[11px] text-[#949ba4] animate-fade-in"
              >
                <Info className="mt-0.5 h-3 w-3 shrink-0 text-[#5865f2]" />
                <span className="flex-1 leading-snug">{msg.text}</span>
                <span className="shrink-0 text-[10px] text-[#6d6f78]">
                  {formatTimestamp(msg.timestamp)}
                </span>
              </div>
            );
          }

          const prev = messages[idx - 1];
          const isGrouped =
            prev &&
            prev.type === 'user' &&
            prev.senderId === msg.senderId &&
            msg.timestamp - prev.timestamp < 2 * 60 * 1000;
          const isSelf = msg.senderId === selfId;
          const initial = (msg.senderName || '?').slice(0, 1).toUpperCase();

          if (isGrouped) {
            return (
              <div key={msg.id} className="group pl-10 pr-1 animate-fade-in">
                <p className="break-words text-sm leading-relaxed text-[#dbdee1]">{msg.text}</p>
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex items-start gap-2.5 pt-1 animate-fade-in">
              <div
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow"
                style={{ backgroundColor: msg.senderColor || '#5865f2' }}
              >
                {initial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span
                    className="truncate text-sm font-semibold"
                    style={{ color: msg.senderColor || '#f2f3f5' }}
                  >
                    {msg.senderName}
                    {isSelf && (
                      <span className="ml-1 text-[10px] font-medium text-[#949ba4]">(you)</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[10px] text-[#6d6f78]">
                    {formatTimestamp(msg.timestamp)}
                  </span>
                </div>
                <p className="mt-0.5 break-words text-sm leading-relaxed text-[#dbdee1]">
                  {msg.text}
                </p>
              </div>
            </div>
          );
        })}

        <div ref={bottomRef} />
      </div>

      {/* Message input */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-white/[0.06] bg-[#2b2d31] p-3"
      >
        <div className="flex items-center gap-2 rounded-lg bg-[#383a40] px-3 py-2 focus-within:ring-2 focus-within:ring-[#5865f2]/50">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            placeholder="Message room..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[#f2f3f5] placeholder-[#949ba4] outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#5865f2] text-white transition hover:bg-[#4752c4] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#6d6f78]"
            aria-label="Send message"
          >
            <SendHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
