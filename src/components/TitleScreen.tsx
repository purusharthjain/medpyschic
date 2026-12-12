import { useEffect, useState, type FormEvent } from 'react';
import { Stethoscope, Users, Clock, Layers } from 'lucide-react';
import type { AvatarId, RoomConfig } from '../shared/types';
import { DOCTOR_AVATARS, HERO_WARD_IMAGE } from '../utils/avatars';
import { DoctorAvatar } from './DoctorAvatar';
import { soundFx } from '../utils/soundFx';

interface TitleScreenProps {
  connected: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  onCreateRoom: (playerName: string, avatarId: AvatarId, config: RoomConfig) => void;
  onJoinRoom: (roomCode: string, playerName: string, avatarId: AvatarId) => void;
}

const TIMER_OPTIONS = [
  { label: 'Off', value: 0 },
  { label: '60s', value: 60 },
  { label: '90s', value: 90 },
  { label: '120s', value: 120 },
  { label: '180s', value: 180 },
];

export function TitleScreen({
  connected,
  errorMessage,
  onDismissError,
  onCreateRoom,
  onJoinRoom,
}: TitleScreenProps) {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [playerName, setPlayerName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>('resident');
  const [totalRounds, setTotalRounds] = useState(3);
  const [cardsPerRound, setCardsPerRound] = useState(2);
  const [timerSeconds, setTimerSeconds] = useState(90);
  const [heroFailed, setHeroFailed] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramRoom = params.get('room');
    if (paramRoom) {
      setRoomCode(paramRoom.toUpperCase().slice(0, 4));
      setMode('join');
    }
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    soundFx.playClick();
    onDismissError();
    if (mode === 'create') {
      onCreateRoom(playerName, avatarId, {
        totalRounds,
        cardsPerRound,
        timerSeconds,
      });
    } else {
      onJoinRoom(roomCode, playerName, avatarId);
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left Column: 16-bit Hospital Ward Monitor & Game Rules */}
        <section className="pixel-panel flex flex-col justify-between p-5 sm:p-7 lg:col-span-6">
          <div>
            <div className="relative mb-5 overflow-hidden border-2 border-[#2f5668] bg-[#0a161c] aspect-video">
              {!heroFailed ? (
                <img
                  src={HERO_WARD_IMAGE}
                  alt="16-bit retro hospital triage station with emerald vital monitors"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroFailed(true)}
                  className="h-full w-full object-cover pixelated"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#0d1f28] p-6 text-center">
                  <Stethoscope className="mb-3 h-12 w-12 text-[#10b981]" />
                  <p className="font-arcade text-lg text-[#eef6f4]">MedPsychic Ward</p>
                </div>
              )}
              <div className="crt-scanlines absolute inset-0" />
            </div>

            <h1 className="font-arcade text-2xl sm:text-3xl leading-tight text-[#eef6f4] text-balance">
              Diagnosis By Triage Pot
            </h1>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#b4cdd6]">
              Host uploads an Anki <span className="font-mono-tabular text-[#eef6f4]">.apkg</span>{' '}
              deck on your local Wi-Fi. Up to 6 doctors trade subject tags through a blind pot,
              type answers under pressure, and verify each other anonymously.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 border-t-2 border-[#23414f] pt-5 sm:grid-cols-3">
            <div>
              <p className="font-arcade text-xs text-[#10b981]">01. Tag Pot</p>
              <p className="mt-1 text-xs leading-relaxed text-[#93b3be]">
                Each round, pick one tag from your hand to drop in the pot.
              </p>
            </div>
            <div>
              <p className="font-arcade text-xs text-[#f59e0b]">02. Recall</p>
              <p className="mt-1 text-xs leading-relaxed text-[#93b3be]">
                Receive a peer&apos;s tag and type answers for assigned cards.
              </p>
            </div>
            <div>
              <p className="font-arcade text-xs text-[#38bdf8]">03. Check</p>
              <p className="mt-1 text-xs leading-relaxed text-[#93b3be]">
                Verify anonymous answers written for your tag: 0, 0.5, or 1 pt.
              </p>
            </div>
          </div>
        </section>

        {/* Right Column: Room Entry Console */}
        <section className="pixel-panel flex flex-col justify-between p-5 sm:p-7 lg:col-span-6">
          <form onSubmit={handleSubmit} className="flex flex-1 flex-col justify-between gap-5">
            <div className="space-y-5">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-2 bg-[#0d1b22] p-1.5 border-2 border-[#23414f]">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    onDismissError();
                    setMode('create');
                  }}
                  className={`py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'create'
                      ? 'bg-[#10b981] text-[#071411]'
                      : 'text-[#93b3be] hover:text-[#eef6f4]'
                  }`}
                >
                  Create Room (Host)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    onDismissError();
                    setMode('join');
                  }}
                  className={`py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'join'
                      ? 'bg-[#f59e0b] text-[#1a1103]'
                      : 'text-[#93b3be] hover:text-[#eef6f4]'
                  }`}
                >
                  Join Room
                </button>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="border-2 border-[#ef4444] bg-[#2c1418] px-4 py-3 text-sm text-[#fecaca]"
                >
                  {errorMessage}
                </div>
              )}

              {/* Doctor Name & Optional Room Code */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className={mode === 'create' ? 'sm:col-span-2' : ''}>
                  <label
                    htmlFor="doctor-name"
                    className="block text-xs font-semibold text-[#93b3be] mb-1.5"
                  >
                    Doctor Name
                  </label>
                  <input
                    id="doctor-name"
                    type="text"
                    maxLength={20}
                    required
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Dr. Patel"
                    className="w-full border-2 border-[#2f5668] bg-[#0b171e] px-3.5 py-2.5 text-sm text-[#eef6f4] placeholder:text-[#5b7c8a] focus:border-[#10b981] focus:outline-none"
                  />
                </div>

                {mode === 'join' && (
                  <div>
                    <label
                      htmlFor="room-code"
                      className="block text-xs font-semibold text-[#93b3be] mb-1.5"
                    >
                      4-Letter Room Code
                    </label>
                    <input
                      id="room-code"
                      type="text"
                      maxLength={4}
                      required
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                      placeholder="WARD"
                      className="w-full border-2 border-[#2f5668] bg-[#0b171e] px-3.5 py-2.5 font-mono-tabular text-base font-bold uppercase tracking-widest text-[#f59e0b] placeholder:text-[#5b7c8a] focus:border-[#f59e0b] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* 16-Bit Avatar Selection */}
              <div>
                <p className="text-xs font-semibold text-[#93b3be] mb-2">
                  Select Character Sprite
                </p>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                  {DOCTOR_AVATARS.map((av) => {
                    const selected = avatarId === av.id;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => {
                          soundFx.playClick();
                          setAvatarId(av.id);
                        }}
                        className={`flex flex-col items-center gap-1.5 border-2 p-2 transition-transform cursor-pointer ${
                          selected
                            ? 'border-[#10b981] bg-[#1b3839] -translate-y-0.5'
                            : 'border-[#274654] bg-[#0f2028] hover:border-[#4b7c92]'
                        }`}
                      >
                        <DoctorAvatar avatarId={av.id} size="sm" />
                        <span className="text-[11px] font-medium text-[#d4e7ec] truncate max-w-full">
                          {av.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Host Room Rules Configuration */}
              {mode === 'create' && (
                <div className="space-y-4 border-t-2 border-[#23414f] pt-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="rounds-select"
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#93b3be] mb-1.5"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#10b981]" />
                        Rounds (Tags Per Player)
                      </label>
                      <select
                        id="rounds-select"
                        value={totalRounds}
                        onChange={(e) => setTotalRounds(Number(e.target.value))}
                        className="w-full border-2 border-[#2f5668] bg-[#0b171e] px-3 py-2 font-mono-tabular text-sm text-[#eef6f4] focus:border-[#10b981] focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'Round' : 'Rounds'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="cards-select"
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#93b3be] mb-1.5"
                      >
                        <Users className="w-3.5 h-3.5 text-[#f59e0b]" />
                        Cards Per Round
                      </label>
                      <select
                        id="cards-select"
                        value={cardsPerRound}
                        onChange={(e) => setCardsPerRound(Number(e.target.value))}
                        className="w-full border-2 border-[#2f5668] bg-[#0b171e] px-3 py-2 font-mono-tabular text-sm text-[#eef6f4] focus:border-[#10b981] focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'Card' : 'Cards'}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#93b3be] mb-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#38bdf8]" />
                      Countdown Timer Per Round
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {TIMER_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            soundFx.playClick();
                            setTimerSeconds(opt.value);
                          }}
                          className={`border-2 py-2 font-mono-tabular text-xs font-semibold cursor-pointer ${
                            timerSeconds === opt.value
                              ? 'border-[#38bdf8] bg-[#153447] text-[#eef6f4]'
                              : 'border-[#274654] bg-[#0b171e] text-[#93b3be] hover:text-[#eef6f4]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!connected}
              className={`pixel-btn w-full py-3.5 font-arcade text-sm uppercase tracking-wider cursor-pointer disabled:opacity-50 ${
                mode === 'create'
                  ? 'bg-[#10b981] text-[#051812]'
                  : 'bg-[#f59e0b] text-[#1c1102]'
              }`}
            >
              {!connected
                ? 'Connecting to LAN...'
                : mode === 'create'
                  ? 'Create Room'
                  : 'Join Room'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
