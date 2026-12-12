import { useEffect, useState } from 'react';
import { Volume2, VolumeX, LogOut, Clock } from 'lucide-react';
import type { GamePhase } from '../shared/types';
import { soundFx } from '../utils/soundFx';

interface WardHudProps {
  roomCode?: string;
  phase?: GamePhase;
  currentRound?: number;
  totalRounds?: number;
  phaseEndsAt?: number | null;
  connected: boolean;
  onLeaveRoom?: () => void;
}

const PHASE_LABELS: Record<GamePhase, string> = {
  LOBBY: 'Ward Lobby',
  POT_SUBMISSION: 'Triage Pot',
  ANSWERING: 'Diagnosis Entry',
  CHECKING: 'Anonymous Review',
  ROUND_SUMMARY: 'Round Vitals',
  GAME_OVER: 'Final Discharge',
};

export function WardHud({
  roomCode,
  phase,
  currentRound = 0,
  totalRounds = 0,
  phaseEndsAt = null,
  connected,
  onLeaveRoom,
}: WardHudProps) {
  const [muted, setMuted] = useState(() => soundFx.isMuted());
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [lastWarnedSec, setLastWarnedSec] = useState<number | null>(null);

  useEffect(() => {
    if (!phaseEndsAt) {
      setSecondsLeft(null);
      setLastWarnedSec(null);
      return;
    }

    const update = () => {
      const diff = Math.max(0, Math.ceil((phaseEndsAt - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff > 0 && diff <= 10 && diff !== lastWarnedSec) {
        setLastWarnedSec(diff);
        soundFx.playTickWarning();
      }
    };

    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [phaseEndsAt, lastWarnedSec]);

  const toggleMute = () => {
    const next = !muted;
    soundFx.setMuted(next);
    setMuted(next);
    if (!next) soundFx.playClick();
  };

  const formattedTimer =
    secondsLeft !== null
      ? `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`
      : null;

  return (
    <header className="w-full border-b-2 border-[#2f5668] bg-[#102129] px-4 py-3 sm:px-6">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-arcade text-lg sm:text-xl text-[#10b981] whitespace-nowrap">
            MedPsychic
          </span>
        </div>

        {/* Zone 2: Clean Unboxed Game Telemetry */}
        <div className="hidden md:flex items-center gap-3 text-sm text-[#93b3be] whitespace-nowrap">
          {roomCode ? (
            <>
              <span className="font-mono-tabular font-semibold text-[#eef6f4]">
                Room {roomCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>{phase ? PHASE_LABELS[phase] : 'Ward'}</span>
              {currentRound > 0 && totalRounds > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    Round {currentRound} / {totalRounds}
                  </span>
                </>
              )}
              {formattedTimer !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono-tabular font-bold ${
                      secondsLeft !== null && secondsLeft <= 10
                        ? 'text-[#ef4444]'
                        : 'text-[#f59e0b]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    {formattedTimer}
                  </span>
                </>
              )}
            </>
          ) : (
            <span>{connected ? 'LAN Relay Ready' : 'Connecting to LAN...'}</span>
          )}
        </div>

        {/* Zone 3: Primary Audio & Exit Controls */}
        <div className="flex items-center gap-3 shrink-0">
          {formattedTimer !== null && (
            <span
              className={`md:hidden inline-flex items-center gap-1 font-mono-tabular text-xs font-bold ${
                secondsLeft !== null && secondsLeft <= 10 ? 'text-[#ef4444]' : 'text-[#f59e0b]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {formattedTimer}
            </span>
          )}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute 8-bit sound effects' : 'Mute 8-bit sound effects'}
            className="pixel-btn inline-flex items-center gap-1.5 bg-[#1e3744] px-3 py-1.5 text-xs font-semibold text-[#eef6f4] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#93b3be]" /> : <Volume2 className="w-4 h-4 text-[#10b981]" />}
            <span className="hidden sm:inline">{muted ? 'Muted' : 'Sound On'}</span>
          </button>
          {roomCode && onLeaveRoom && (
            <button
              type="button"
              onClick={() => {
                soundFx.playClick();
                onLeaveRoom();
              }}
              className="pixel-btn inline-flex items-center gap-1.5 bg-[#2a1d22] px-3 py-1.5 text-xs font-semibold text-[#fca5a5] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Leave</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
