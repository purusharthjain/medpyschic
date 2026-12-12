import { useState } from 'react';
import { FlaskConical, CheckCircle2, Clock } from 'lucide-react';
import type { RoomStateView } from '../shared/types';
import { DoctorAvatar } from './DoctorAvatar';
import { soundFx } from '../utils/soundFx';

interface PotSubmissionViewProps {
  roomState: RoomStateView;
  onSubmitPotTag: (tagName: string) => void;
}

export function PotSubmissionView({ roomState, onSubmitPotTag }: PotSubmissionViewProps) {
  const { me, players, currentRound, config, deckSummary, potSubmittedCount } = roomState;
  const [selectedTag, setSelectedTag] = useState<string | null>(me.handTags[0] ?? null);

  const tagCountMap = new Map<string, number>();
  for (const t of deckSummary?.tags || []) {
    tagCountMap.set(t.name, t.count);
  }

  const alreadySubmitted = me.submittedPotTag !== null;

  const handleDropInPot = () => {
    if (!selectedTag || alreadySubmitted) return;
    soundFx.playPotDrop();
    onSubmitPotTag(selectedTag);
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left / Main: Triage Pot & Tag Hand */}
        <section className="pixel-panel p-5 sm:p-7 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#23414f] pb-4">
            <div>
              <p className="font-arcade text-xs text-[#f59e0b]">
                Round {currentRound} of {config.totalRounds}
              </p>
              <h1 className="mt-1 font-arcade text-xl sm:text-2xl text-[#eef6f4]">
                Select A Tag For The Triage Pot
              </h1>
            </div>
            <p className="font-mono-tabular text-xs text-[#93b3be]">
              {potSubmittedCount} / {players.length} Submitted
            </p>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-[#b4cdd6]">
            Choose one subject tag from your remaining hand to drop into the pot. Everyone
            will receive a random peer&apos;s tag (never your own), answer{' '}
            <span className="font-mono-tabular font-semibold text-[#eef6f4]">
              {config.cardsPerRound}
            </span>{' '}
            cards, and return those answers to you for blind checking.
          </p>

          {alreadySubmitted ? (
            <div className="mt-6 border-2 border-[#10b981] bg-[#112a29] p-6 text-center">
              <FlaskConical className="mx-auto mb-3 h-10 w-10 text-[#10b981]" />
              <p className="font-arcade text-base text-[#eef6f4]">
                Tag Placed In Pot: {me.submittedPotTag}
              </p>
              <p className="mt-2 text-sm text-[#a7d7ca]">
                Waiting for the remaining doctors to drop their tags before shuffling...
              </p>
            </div>
          ) : (
            <>
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {me.handTags.map((tag) => {
                  const isSelected = selectedTag === tag;
                  const cardCount = tagCountMap.get(tag) ?? 0;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        soundFx.playClick();
                        setSelectedTag(tag);
                      }}
                      className={`flex flex-col items-start justify-between gap-1.5 border-2 p-4 text-left transition-transform cursor-pointer ${
                        isSelected
                          ? 'border-[#f59e0b] bg-[#2a2819] -translate-y-0.5'
                          : 'border-[#2f5668] bg-[#102129] hover:border-[#538ba3]'
                      }`}
                    >
                      <span className="text-sm font-semibold text-[#eef6f4] break-all">
                        {tag}
                      </span>
                      <span className="font-mono-tabular text-xs text-[#93b3be]">
                        {cardCount} cards in deck
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 pt-4 border-t-2 border-[#23414f]">
                <button
                  type="button"
                  disabled={!selectedTag}
                  onClick={handleDropInPot}
                  className="pixel-btn inline-flex w-full items-center justify-center gap-2 bg-[#f59e0b] py-3.5 font-arcade text-sm uppercase tracking-wider text-[#1a1102] cursor-pointer disabled:opacity-45"
                >
                  <FlaskConical className="h-4 w-4" />
                  <span>Drop Tag In Pot</span>
                </button>
              </div>
            </>
          )}
        </section>

        {/* Right: Live Ward Status & Standings */}
        <aside className="pixel-panel p-5 sm:p-6 lg:col-span-4">
          <h2 className="font-arcade text-sm text-[#eef6f4] border-b-2 border-[#23414f] pb-3">
            Ward Triage Status
          </h2>
          <div className="mt-4 space-y-2.5">
            {players.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 border-2 border-[#274654] bg-[#0f2028] px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <DoctorAvatar avatarId={p.avatarId} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#eef6f4] truncate">
                      {p.name}
                      {p.id === me.id ? ' (You)' : ''}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#93b3be]">
                      {p.score} pts · {p.remainingTagCount} tags left
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                    p.hasSubmittedPot ? 'text-[#10b981]' : 'text-[#f59e0b]'
                  }`}
                >
                  {p.hasSubmittedPot ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Ready</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4" />
                      <span>Picking</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
