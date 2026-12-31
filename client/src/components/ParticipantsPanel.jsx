import React from 'react';
import {
  Crown,
  Mic,
  MicOff,
  HeadphoneOff,
  Volume2,
  MonitorUp,
  Eye,
} from 'lucide-react';

export default function ParticipantsPanel({
  participants,
  selfId,
  hostId,
  sharerIds,
  onWatchSharer,
}) {
  const voiceMembers = participants.filter((p) => p.voiceJoined);
  const sharerSet = new Set(sharerIds);

  return (
    <div className="custom-scrollbar flex h-full flex-col gap-4 overflow-y-auto px-3 py-3">
      {/* Voice Channel Summary */}
      <div className="rounded-xl border border-white/[0.06] bg-[#1e1f22]/70 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[#23a559]" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
              Voice Channel
            </span>
          </div>
          <span className="rounded-full bg-[#23a559]/15 px-2 py-0.5 text-[10px] font-semibold text-[#57f287]">
            {voiceMembers.length} active
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[#949ba4]">
          {voiceMembers.length > 0
            ? 'Friends are connected in voice chat.'
            : 'Click the Mic button below to join voice chat.'}
        </p>
      </div>

      {/* Full Participant List */}
      <div>
        <h3 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-[#949ba4]">
          In Room — {participants.length}
        </h3>

        <div className="space-y-1">
          {participants.map((p) => {
            const isSelf = p.id === selfId;
            const isHost = p.id === hostId;
            const isSharing = sharerSet.has(p.id) || p.sharingScreen;
            const isSpeaking = p.voiceJoined && p.speaking && !p.muted && !p.deafened;
            const initial = (p.name || '?').slice(0, 1).toUpperCase();

            return (
              <div
                key={p.id}
                className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition hover:bg-[#313338]"
              >
                {/* Avatar with speaking ring */}
                <div className="relative shrink-0">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white transition-all ${
                      isSpeaking ? 'ring-2 ring-[#23a559] ring-offset-2 ring-offset-[#2b2d31]' : ''
                    }`}
                    style={{ backgroundColor: p.color || '#5865f2' }}
                  >
                    {initial}
                  </div>
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#2b2d31] ${
                      isSpeaking ? 'bg-[#23a559]' : p.voiceJoined ? 'bg-[#57f287]' : 'bg-[#80848e]'
                    }`}
                  />
                </div>

                {/* Name & badges */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-[#f2f3f5]">{p.name}</span>
                    {isSelf && (
                      <span className="shrink-0 rounded bg-white/10 px-1 py-0 text-[9px] font-semibold uppercase text-[#b5bac1]">
                        You
                      </span>
                    )}
                    {isHost && (
                      <Crown
                        className="h-3.5 w-3.5 shrink-0 text-[#f0b232]"
                        title="Room Host"
                      />
                    )}
                  </div>

                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#949ba4]">
                    {isSharing ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#f23f43]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#f23f43]" />
                        LIVE
                      </span>
                    ) : p.voiceJoined ? (
                      <span className={isSpeaking ? 'text-[#57f287]' : 'text-[#949ba4]'}>
                        {isSpeaking ? 'Speaking...' : p.deafened ? 'Deafened' : p.muted ? 'Muted' : 'In Voice'}
                      </span>
                    ) : (
                      <span>Listening</span>
                    )}
                  </div>
                </div>

                {/* Right status icons / actions */}
                <div className="flex shrink-0 items-center gap-1">
                  {isSharing && (
                    <button
                      type="button"
                      onClick={() => onWatchSharer(p.id)}
                      title={`Watch ${p.name}'s screen`}
                      className="flex items-center gap-1 rounded bg-[#da373c]/20 px-1.5 py-1 text-[10px] font-bold uppercase text-[#ff7377] transition hover:bg-[#da373c] hover:text-white"
                    >
                      {isSelf ? <MonitorUp className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                  )}

                  {p.voiceJoined && (
                    <>
                      {p.muted ? (
                        <MicOff className="h-4 w-4 text-[#f23f43]" title="Muted" />
                      ) : (
                        <Mic
                          className={`h-4 w-4 ${isSpeaking ? 'text-[#23a559]' : 'text-[#b5bac1]'}`}
                          title="Mic active"
                        />
                      )}
                      {p.deafened && (
                        <HeadphoneOff className="h-4 w-4 text-[#f23f43]" title="Deafened" />
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
