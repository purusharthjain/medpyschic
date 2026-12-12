import { useEffect } from 'react';
import { Trophy, ArrowRight, RotateCcw } from 'lucide-react';
import type { RoomStateView } from '../shared/types';
import { DoctorAvatar } from './DoctorAvatar';
import { soundFx } from '../utils/soundFx';

interface RoundSummaryAndGameOverProps {
  roomState: RoomStateView;
  onNextRound: () => void;
  onPlayAgain: () => void;
}

export function RoundSummaryAndGameOver({
  roomState,
  onNextRound,
  onPlayAgain,
}: RoundSummaryAndGameOverProps) {
  const { phase, players, me, currentRound, config, roundSummary } = roomState;
  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);
  const topScore = sortedPlayers[0]?.score ?? 0;
  const winners = sortedPlayers.filter((p) => p.score === topScore);

  useEffect(() => {
    if (phase === 'GAME_OVER') {
      soundFx.playVictory();
    }
  }, [phase]);

  if (phase === 'GAME_OVER') {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-10">
        <section className="pixel-panel p-6 sm:p-8 text-center">
          <Trophy className="mx-auto mb-3 h-12 w-12 text-[#f59e0b]" />
          <p className="font-arcade text-xs text-[#10b981]">
            Shift Complete · {config.totalRounds} Rounds Finished
          </p>
          <h1 className="mt-2 font-arcade text-2xl sm:text-3xl text-[#eef6f4] text-balance">
            {winners.length > 1
              ? `Co-Chiefs Of Medicine: ${winners.map((w) => w.name).join(' & ')}`
              : `Chief Of Medicine: ${winners[0]?.name || 'Doctor'}`}
          </h1>
          <p className="mt-2 font-mono-tabular text-sm text-[#f59e0b]">
            Winning Score: {topScore} pts
          </p>

          {/* Final Ward Standings Table */}
          <div className="mt-8 overflow-x-auto border-2 border-[#2f5668] bg-[#0d1c24] text-left">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b-2 border-[#2f5668] bg-[#132630] text-xs text-[#93b3be]">
                  <th className="px-4 py-3 font-semibold">Rank</th>
                  <th className="px-4 py-3 font-semibold">Doctor</th>
                  {Array.from({ length: config.totalRounds }).map((_, rIdx) => (
                    <th key={rIdx} className="px-3 py-3 text-right font-mono-tabular font-semibold">
                      R{rIdx + 1}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#eef6f4]">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1d3642]">
                {sortedPlayers.map((p, idx) => (
                  <tr
                    key={p.id}
                    className={p.id === me.id ? 'bg-[#153135]' : 'hover:bg-[#10222b]'}
                  >
                    <td className="px-4 py-3 font-mono-tabular font-bold text-[#f59e0b]">
                      #{idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <DoctorAvatar avatarId={p.avatarId} size="sm" />
                        <span className="font-semibold text-[#eef6f4]">
                          {p.name}
                          {p.id === me.id ? ' (You)' : ''}
                        </span>
                      </div>
                    </td>
                    {Array.from({ length: config.totalRounds }).map((_, rIdx) => (
                      <td
                        key={rIdx}
                        className="px-3 py-3 text-right font-mono-tabular text-[#b4cdd6]"
                      >
                        {p.roundScores[rIdx] ?? 0}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#10b981]">
                      {p.score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-8 flex justify-center">
            {me.isHost ? (
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  onPlayAgain();
                }}
                className="pixel-btn inline-flex items-center gap-2 bg-[#10b981] px-8 py-3.5 font-arcade text-sm uppercase tracking-wider text-[#051812] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </button>
            ) : (
              <p className="font-arcade text-xs text-[#93b3be]">
                Waiting for Host to start a new shift...
              </p>
            )}
          </div>
        </section>
      </main>
    );
  }

  // ROUND_SUMMARY view
  const isFinalRound = currentRound >= config.totalRounds;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Reveal Breakdown */}
        <section className="pixel-panel p-5 sm:p-7 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#23414f] pb-4">
            <div>
              <p className="font-arcade text-xs text-[#10b981]">
                Round {currentRound} of {config.totalRounds} Complete
              </p>
              <h1 className="mt-1 font-arcade text-xl sm:text-2xl text-[#eef6f4]">
                Case Reveal &amp; Points Awarded
              </h1>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {roundSummary.map((entry, idx) => (
              <div
                key={`${entry.tagName}-${idx}`}
                className="border-2 border-[#2f5668] bg-[#0e1e26] p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#23414f] pb-2.5">
                  <div className="text-sm">
                    <span className="font-semibold text-[#eef6f4]">{entry.respondentName}</span>{' '}
                    <span className="text-[#93b3be]">answered</span>{' '}
                    <span className="font-semibold text-[#f59e0b] break-all">
                      {entry.tagName}
                    </span>{' '}
                    <span className="text-xs text-[#93b3be]">
                      (checked by {entry.tagOwnerName})
                    </span>
                  </div>
                  <span className="font-mono-tabular text-sm font-bold text-[#10b981]">
                    +{entry.totalPointsAwarded} / {entry.maxPoints} pts
                  </span>
                </div>

                <div className="mt-3 space-y-2.5">
                  {entry.cards.map((c, cIdx) => (
                    <div
                      key={cIdx}
                      className="grid grid-cols-1 gap-2 border border-[#203a47] bg-[#12252f] p-3 text-xs sm:grid-cols-12"
                    >
                      <div className="sm:col-span-5">
                        <p className="text-[#93b3be] line-clamp-2">{c.prompt}</p>
                        <p className="mt-1 font-semibold text-[#a7f3d0]">
                          Key: {c.referenceAnswer}
                        </p>
                      </div>
                      <div className="sm:col-span-5">
                        <p className="text-[#93b3be]">Typed Answer:</p>
                        <p className="mt-0.5 font-medium text-[#eef6f4]">{c.typedAnswer}</p>
                      </div>
                      <div className="sm:col-span-2 flex items-center sm:justify-end">
                        <span
                          className={`font-mono-tabular font-bold ${
                            c.points === 1
                              ? 'text-[#10b981]'
                              : c.points === 0.5
                                ? 'text-[#f59e0b]'
                                : 'text-[#ef4444]'
                          }`}
                        >
                          {c.points} pt
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-4 border-t-2 border-[#23414f]">
            {me.isHost ? (
              <button
                type="button"
                onClick={() => {
                  soundFx.playCardDeal();
                  onNextRound();
                }}
                className="pixel-btn inline-flex w-full items-center justify-center gap-2 bg-[#10b981] py-3.5 font-arcade text-sm uppercase tracking-wider text-[#051812] cursor-pointer"
              >
                <span>{isFinalRound ? 'View Final Discharge' : 'Start Next Round'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <p className="text-center font-arcade text-xs text-[#f59e0b]">
                Waiting for Host to advance to {isFinalRound ? 'Final Results' : 'Next Round'}...
              </p>
            )}
          </div>
        </section>

        {/* Right: Current Ward Leaderboard */}
        <aside className="pixel-panel p-5 sm:p-6 lg:col-span-4">
          <h2 className="font-arcade text-sm text-[#eef6f4] border-b-2 border-[#23414f] pb-3">
            Ward Standings
          </h2>
          <div className="mt-4 space-y-2.5">
            {sortedPlayers.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 border-2 px-3 py-2.5 ${
                  p.id === me.id
                    ? 'border-[#10b981] bg-[#163136]'
                    : 'border-[#274654] bg-[#0f2028]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-tabular text-xs font-bold text-[#f59e0b] w-5">
                    #{idx + 1}
                  </span>
                  <DoctorAvatar avatarId={p.avatarId} size="sm" />
                  <p className="text-xs font-semibold text-[#eef6f4] truncate">
                    {p.name}
                    {p.id === me.id ? ' (You)' : ''}
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-[#10b981] shrink-0">
                  {p.score} pts
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
