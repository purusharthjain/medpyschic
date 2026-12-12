import { useEffect, useState, type FormEvent } from 'react';
import { Send, CheckCircle2, Clock } from 'lucide-react';
import type { RoomStateView } from '../shared/types';
import { DoctorAvatar } from './DoctorAvatar';
import { soundFx } from '../utils/soundFx';

interface AnsweringViewProps {
  roomState: RoomStateView;
  onDraftAnswers: (answers: string[]) => void;
  onSubmitAnswers: (answers: string[]) => void;
}

function renderFormattedPrompt(prompt: string) {
  // Highlight Cloze blanks cleanly without pill clutter
  const parts = prompt.split(/(\[[^\]]+\])/g);
  return parts.map((part, i) => {
    if (part.startsWith('[') && part.endsWith(']')) {
      return (
        <span
          key={i}
          className="mx-0.5 inline-block border-b-2 border-[#0d9488] bg-[#d9f3ee] px-1.5 py-0.5 font-mono-tabular font-bold text-[#0f5132]"
        >
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export function AnsweringView({
  roomState,
  onDraftAnswers,
  onSubmitAnswers,
}: AnsweringViewProps) {
  const { me, players, currentRound, config } = roomState;
  const cards = me.assignedCards;
  const myStatus = players.find((p) => p.id === me.id);
  const alreadySubmitted = Boolean(myStatus?.hasSubmittedAnswers);

  const [answers, setAnswers] = useState<string[]>(() =>
    cards.map((_, idx) => me.savedDraftAnswers[idx] || '')
  );

  // Sync initial drafts when round changes
  useEffect(() => {
    setAnswers(cards.map((_, idx) => me.savedDraftAnswers[idx] || ''));
    soundFx.playCardDeal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRound, me.assignedTag]);

  const handleAnswerChange = (idx: number, val: string) => {
    const next = [...answers];
    next[idx] = val;
    setAnswers(next);
    onDraftAnswers(next);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (alreadySubmitted) return;
    soundFx.playPotDrop();
    onSubmitAnswers(answers);
  };

  const submittedCount = players.filter((p) => p.hasSubmittedAnswers).length;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left / Main: Assigned Medical Chart Cards */}
        <section className="pixel-panel p-5 sm:p-7 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#23414f] pb-4">
            <div>
              <p className="font-arcade text-xs text-[#10b981]">
                Round {currentRound} of {config.totalRounds} · Assigned Tag
              </p>
              <h1 className="mt-1 font-arcade text-lg sm:text-2xl text-[#eef6f4] break-all">
                {me.assignedTag || 'Medical Chart'}
              </h1>
            </div>
            <p className="font-mono-tabular text-xs text-[#93b3be]">
              {submittedCount} / {players.length} Submitted
            </p>
          </div>

          {alreadySubmitted ? (
            <div className="mt-6 border-2 border-[#10b981] bg-[#112a29] p-6 text-center">
              <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-[#10b981]" />
              <p className="font-arcade text-base text-[#eef6f4]">
                Diagnosis Chart Submitted
              </p>
              <p className="mt-2 text-sm text-[#a7d7ca]">
                Your answers have been dispatched anonymously to the tag owner. Waiting for
                other doctors...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-6">
              {cards.map((card, idx) => (
                <article key={card.cardId + idx} className="pixel-chart-paper p-4 sm:p-5">
                  <div className="flex items-center justify-between border-b border-[#c5d4cf] pb-2 mb-3">
                    <span className="font-mono-tabular text-xs font-bold text-[#2b4d59]">
                      Chart {idx + 1} of {cards.length}
                    </span>
                    <span className="text-xs font-medium text-[#476b75]">
                      {card.isCloze ? 'Cloze Deletion' : 'Recall Card'}
                    </span>
                  </div>

                  <p className="whitespace-pre-line text-base leading-relaxed font-medium text-[#112229]">
                    {renderFormattedPrompt(card.prompt)}
                  </p>

                  {card.imageDataUrl && (
                    <div className="mt-3 border border-[#b6c9c2] bg-white p-2 inline-block">
                      <img
                        src={card.imageDataUrl}
                        alt={`Medical reference for card ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="max-h-56 w-auto object-contain"
                      />
                    </div>
                  )}

                  <div className="mt-4">
                    <label
                      htmlFor={`answer-input-${idx}`}
                      className="block text-xs font-bold text-[#2b4d59] mb-1.5"
                    >
                      Your Answer
                    </label>
                    <textarea
                      id={`answer-input-${idx}`}
                      rows={2}
                      value={answers[idx] || ''}
                      onChange={(e) => handleAnswerChange(idx, e.target.value)}
                      placeholder="Type your clinical answer..."
                      className="w-full border-2 border-[#84a59d] bg-white px-3.5 py-2.5 text-sm text-[#112229] placeholder:text-[#78968f] focus:border-[#0f766e] focus:outline-none"
                    />
                  </div>
                </article>
              ))}

              <button
                type="submit"
                className="pixel-btn inline-flex w-full items-center justify-center gap-2 bg-[#10b981] py-3.5 font-arcade text-sm uppercase tracking-wider text-[#051812] cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>Submit Answers</span>
              </button>
            </form>
          )}
        </section>

        {/* Right: Ward Completion Roster */}
        <aside className="pixel-panel p-5 sm:p-6 lg:col-span-4">
          <h2 className="font-arcade text-sm text-[#eef6f4] border-b-2 border-[#23414f] pb-3">
            Answering Progress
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
                      {p.score} pts
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                    p.hasSubmittedAnswers ? 'text-[#10b981]' : 'text-[#f59e0b]'
                  }`}
                >
                  {p.hasSubmittedAnswers ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Done</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4" />
                      <span>Typing</span>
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
