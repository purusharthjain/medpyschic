import { useEffect, useState, type FormEvent } from 'react';
import { Check, Minus, X, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import type { RoomStateView } from '../shared/types';
import { DoctorAvatar } from './DoctorAvatar';
import { soundFx } from '../utils/soundFx';

interface CheckingViewProps {
  roomState: RoomStateView;
  onSubmitGrades: (grades: Array<{ itemId: string; points: 0 | 0.5 | 1 }>) => void;
  onForceAdvanceChecking: () => void;
}

export function CheckingView({
  roomState,
  onSubmitGrades,
  onForceAdvanceChecking,
}: CheckingViewProps) {
  const { me, players, currentRound, config } = roomState;
  const items = me.checkingItems;
  const myStatus = players.find((p) => p.id === me.id);
  const alreadySubmitted = Boolean(myStatus?.hasSubmittedGrades);

  const [grades, setGrades] = useState<Record<string, 0 | 0.5 | 1 | null>>({});

  useEffect(() => {
    const initial: Record<string, 0 | 0.5 | 1 | null> = {};
    for (const item of items) {
      initial[item.itemId] = item.points;
    }
    setGrades(initial);
  }, [currentRound, items]);

  const setItemGrade = (itemId: string, pts: 0 | 0.5 | 1) => {
    soundFx.playGrade(pts);
    setGrades((prev) => ({ ...prev, [itemId]: pts }));
  };

  const allGraded =
    items.length > 0 &&
    items.every((item) => {
      const val = grades[item.itemId];
      return val === 0 || val === 0.5 || val === 1;
    });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!allGraded || alreadySubmitted) return;
    soundFx.playPotDrop();
    onSubmitGrades(
      items.map((item) => ({
        itemId: item.itemId,
        points: grades[item.itemId] as 0 | 0.5 | 1,
      }))
    );
  };

  const verifiedCount = players.filter((p) => p.hasSubmittedGrades).length;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left / Main: Blind Peer Checking */}
        <section className="pixel-panel p-5 sm:p-7 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#23414f] pb-4">
            <div>
              <p className="font-arcade text-xs text-[#38bdf8]">
                Round {currentRound} of {config.totalRounds} · Blind Verification
              </p>
              <h1 className="mt-1 font-arcade text-lg sm:text-2xl text-[#eef6f4] break-all">
                Your Pot Tag: {me.checkingTag || 'Submitted Tag'}
              </h1>
            </div>
            <p className="font-mono-tabular text-xs text-[#93b3be]">
              {verifiedCount} / {players.length} Verified
            </p>
          </div>

          <p className="mt-3 text-sm text-[#b4cdd6]">
            Author identity is hidden. Compare the{' '}
            <span className="font-semibold text-[#eef6f4]">Anonymous Resident</span> response
            against the Anki reference answer and award 1, 0.5, or 0 points.
          </p>

          {alreadySubmitted ? (
            <div className="mt-6 border-2 border-[#10b981] bg-[#112a29] p-6 text-center">
              <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-[#10b981]" />
              <p className="font-arcade text-base text-[#eef6f4]">Verification Recorded</p>
              <p className="mt-2 text-sm text-[#a7d7ca]">
                Waiting for the remaining tag owners to finish grading...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-6">
              {items.map((item, idx) => {
                const selectedPts = grades[item.itemId];
                return (
                  <article key={item.itemId} className="pixel-chart-paper p-4 sm:p-5">
                    <div className="flex items-center justify-between border-b border-[#c5d4cf] pb-2 mb-3">
                      <span className="font-mono-tabular text-xs font-bold text-[#2b4d59]">
                        Card {idx + 1} of {items.length}
                      </span>
                      <span className="text-xs font-semibold text-[#476b75]">
                        Author: Anonymous Resident
                      </span>
                    </div>

                    <p className="whitespace-pre-line text-sm font-medium text-[#2b4d59]">
                      {item.prompt}
                    </p>

                    {item.imageDataUrl && (
                      <div className="mt-3 border border-[#b6c9c2] bg-white p-2 inline-block">
                        <img
                          src={item.imageDataUrl}
                          alt={`Medical reference for verification card ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="max-h-44 w-auto object-contain"
                        />
                      </div>
                    )}

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="border-2 border-[#93b8b0] bg-white p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#0f766e]">
                          Official Anki Answer
                        </p>
                        <p className="mt-1 whitespace-pre-line text-sm font-semibold text-[#112229]">
                          {item.referenceAnswer}
                        </p>
                        {item.extra && (
                          <p className="mt-2 border-t border-[#e2ece9] pt-2 whitespace-pre-line text-xs text-[#4b6a70]">
                            {item.extra}
                          </p>
                        )}
                      </div>

                      <div className="border-2 border-[#c2b28f] bg-[#fffdf7] p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#92400e]">
                          Anonymous Resident Typed
                        </p>
                        <p className="mt-1 whitespace-pre-line text-sm font-semibold text-[#1f2937]">
                          {item.typedAnswer.trim() ? item.typedAnswer : '(Blank — no answer submitted)'}
                        </p>
                      </div>
                    </div>

                    {/* 3-Tier Grading Buttons */}
                    <div className="mt-4 grid grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setItemGrade(item.itemId, 1)}
                        className={`inline-flex items-center justify-center gap-1.5 border-2 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                          selectedPts === 1
                            ? 'border-[#065f46] bg-[#10b981] text-[#041d15]'
                            : 'border-[#a7c2ba] bg-white text-[#1f3d44] hover:border-[#10b981]'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                        <span>Correct (1)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setItemGrade(item.itemId, 0.5)}
                        className={`inline-flex items-center justify-center gap-1.5 border-2 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                          selectedPts === 0.5
                            ? 'border-[#92400e] bg-[#f59e0b] text-[#1c1002]'
                            : 'border-[#a7c2ba] bg-white text-[#1f3d44] hover:border-[#f59e0b]'
                        }`}
                      >
                        <Minus className="h-4 w-4" />
                        <span>Partial (0.5)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setItemGrade(item.itemId, 0)}
                        className={`inline-flex items-center justify-center gap-1.5 border-2 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                          selectedPts === 0
                            ? 'border-[#991b1b] bg-[#ef4444] text-white'
                            : 'border-[#a7c2ba] bg-white text-[#1f3d44] hover:border-[#ef4444]'
                        }`}
                      >
                        <X className="h-4 w-4" />
                        <span>Wrong (0)</span>
                      </button>
                    </div>
                  </article>
                );
              })}

              <button
                type="submit"
                disabled={!allGraded}
                className="pixel-btn inline-flex w-full items-center justify-center gap-2 bg-[#38bdf8] py-3.5 font-arcade text-sm uppercase tracking-wider text-[#061824] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{allGraded ? 'Confirm Grades' : 'Grade All Cards To Continue'}</span>
              </button>
            </form>
          )}
        </section>

        {/* Right: Grading Progress & Host Safety Override */}
        <aside className="pixel-panel p-5 sm:p-6 lg:col-span-4 space-y-4">
          <h2 className="font-arcade text-sm text-[#eef6f4] border-b-2 border-[#23414f] pb-3">
            Verification Progress
          </h2>
          <div className="space-y-2.5">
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
                      {p.score} pts
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                    p.hasSubmittedGrades ? 'text-[#10b981]' : 'text-[#38bdf8]'
                  }`}
                >
                  {p.hasSubmittedGrades ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Checked</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4" />
                      <span>Checking</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>

          {me.isHost && verifiedCount < players.length && (
            <div className="border-t-2 border-[#23414f] pt-4">
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  onForceAdvanceChecking();
                }}
                className="pixel-btn w-full bg-[#2a1d22] py-2.5 text-xs font-semibold text-[#fca5a5] cursor-pointer"
              >
                Force Complete Unfinished Checks
              </button>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
