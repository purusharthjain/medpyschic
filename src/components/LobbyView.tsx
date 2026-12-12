import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Copy,
  Check,
  Upload,
  Play,
  Users,
  FileArchive,
  AlertTriangle,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { RoomConfig, RoomStateView, DeckPayload } from '../shared/types';
import { parseApkgFile } from '../utils/apkgParser';
import { DoctorAvatar } from './DoctorAvatar';
import { soundFx } from '../utils/soundFx';

interface LobbyViewProps {
  roomState: RoomStateView;
  errorMessage: string | null;
  onUpdateConfig: (config: RoomConfig) => void;
  onUploadDeck: (deck: DeckPayload) => void;
  onStartGame: () => void;
}

export function LobbyView({
  roomState,
  errorMessage,
  onUpdateConfig,
  onUploadDeck,
  onStartGame,
}: LobbyViewProps) {
  const { roomCode, config, deckSummary, lanUrls, players, me } = roomState;
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [selectedLanBase, setSelectedLanBase] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hostname = window.location.hostname;
  const isLoopback = hostname === 'localhost' || hostname === '127.0.0.1';

  // Only swap localhost -> real Wi-Fi LAN IP when running locally; otherwise use current origin
  const defaultBaseUrl =
    isLoopback && lanUrls.length > 0 ? lanUrls[0] : window.location.origin;

  const activeBaseUrl =
    selectedLanBase && lanUrls.includes(selectedLanBase)
      ? selectedLanBase
      : defaultBaseUrl;

  const shareUrl = `${activeBaseUrl}/?room=${roomCode}`;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 160,
      margin: 1,
      color: {
        dark: '#0d1b22',
        light: '#f4f7f5',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const handleCopyShareLink = async () => {
    soundFx.playClick();
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard fallback not critical
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setParsing(true);
    try {
      const parsed = await parseApkgFile(file);
      soundFx.playPotDrop();
      onUploadDeck(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse .apkg file.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const eligibleTags = deckSummary
    ? deckSummary.tags.filter((t) => t.count >= config.cardsPerRound)
    : [];
  const idealUniqueTagsNeeded = Math.max(2, players.length) * config.totalRounds;
  const canStart =
    me.isHost &&
    players.length >= 2 &&
    deckSummary !== null &&
    eligibleTags.length >= players.length;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      {(errorMessage || parseError) && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-3 border-2 border-[#ef4444] bg-[#2c1418] px-4 py-3 text-sm text-[#fecaca]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#ef4444]" />
          <span>{parseError || errorMessage}</span>
        </div>
      )}

      {/* Room Banner & Same-Wi-Fi Join Strip + QR Code */}
      <section className="pixel-panel mb-6 p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#93b3be]">
              <Wifi className="h-3.5 w-3.5 text-[#10b981]" />
              <span>Same-Wi-Fi Room Code</span>
            </div>

            <div className="mt-1 flex flex-wrap items-baseline gap-4">
              <span className="font-arcade text-3xl sm:text-4xl tracking-widest text-[#f59e0b]">
                {roomCode}
              </span>
              <span className="text-sm text-[#b4cdd6] font-mono-tabular">
                {players.length} / 6 Doctors Joined
              </span>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="border-2 border-[#274654] bg-[#0b171e] px-3.5 py-2 font-mono-tabular text-xs text-[#b4cdd6] truncate max-w-md">
                {shareUrl}
              </div>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="pixel-btn inline-flex items-center justify-center gap-2 bg-[#1e3744] px-4 py-2 text-xs font-semibold text-[#eef6f4] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-4 w-4 text-[#10b981]" />
                    <span>Copied Link</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#38bdf8]" />
                    <span>Copy Join Link</span>
                  </>
                )}
              </button>
            </div>

            {isLoopback && lanUrls.length > 1 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#93b3be]">
                <span>Wi-Fi Adapter:</span>
                {lanUrls.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setSelectedLanBase(url);
                    }}
                    className={`border px-2 py-0.5 font-mono-tabular text-xs cursor-pointer ${
                      activeBaseUrl === url
                        ? 'border-[#10b981] bg-[#14302d] text-[#eef6f4]'
                        : 'border-[#274654] bg-[#0b171e] text-[#93b3be] hover:text-[#eef6f4]'
                    }`}
                  >
                    {url.replace(/^https?:\/\//, '')}
                  </button>
                ))}
              </div>
            )}

            <p className="mt-2.5 text-xs text-[#93b3be]">
              Have teammates on the same Wi-Fi scan the QR code or open the join link and enter{' '}
              <span className="font-mono-tabular font-semibold text-[#f59e0b]">{roomCode}</span>.
            </p>
          </div>

          {qrDataUrl && (
            <div className="flex shrink-0 flex-col items-center border-2 border-[#2f5668] bg-[#f4f7f5] p-2.5 self-start lg:self-center">
              <img
                src={qrDataUrl}
                alt={`QR code to join MedPsychic room ${roomCode}`}
                referrerPolicy="no-referrer"
                className="h-28 w-28 sm:h-32 sm:w-32 pixelated"
              />
              <span className="mt-1 font-mono-tabular text-[11px] font-bold text-[#0d1b22]">
                Scan To Join
              </span>
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Connected Roster (Up to 6 Doctors) */}
        <section className="pixel-panel flex flex-col justify-between p-5 sm:p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between border-b-2 border-[#23414f] pb-3">
              <h2 className="font-arcade text-base text-[#eef6f4] flex items-center gap-2">
                <Users className="h-4 w-4 text-[#10b981]" />
                Ward Roster
              </h2>
              <span className="font-mono-tabular text-xs text-[#93b3be]">
                Min 2 · Max 6
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {Array.from({ length: 6 }).map((_, slotIdx) => {
                const p = players[slotIdx];
                if (!p) {
                  return (
                    <div
                      key={`empty-${slotIdx}`}
                      className="flex items-center gap-3 border-2 border-dashed border-[#244250] bg-[#0e1d24] px-3.5 py-2.5 text-xs text-[#5d808f]"
                    >
                      <div className="h-10 w-10 border border-[#244250] bg-[#0a1419]" />
                      <span>Open Bay {slotIdx + 1} — Waiting for player...</span>
                    </div>
                  );
                }

                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-3 border-2 px-3.5 py-2.5 ${
                      p.id === me.id
                        ? 'border-[#10b981] bg-[#163136]'
                        : 'border-[#2f5668] bg-[#12242d]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <DoctorAvatar avatarId={p.avatarId} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#eef6f4] truncate">
                          {p.name}
                          {p.id === me.id ? ' (You)' : ''}
                        </p>
                        <p className="text-xs text-[#93b3be]">
                          {p.isHost ? 'Host Physician' : 'Resident'} ·{' '}
                          {p.connected ? 'Online' : 'Reconnecting'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="mt-4 text-xs text-[#93b3be]">
            No sign-in needed. Devices on the same network join directly with room code{' '}
            <span className="font-mono-tabular font-semibold text-[#f59e0b]">{roomCode}</span>.
          </p>
        </section>

        {/* Right: Anki .apkg Deck Upload & Match Settings */}
        <section className="pixel-panel flex flex-col justify-between p-5 sm:p-6 lg:col-span-7">
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b-2 border-[#23414f] pb-3">
              <h2 className="font-arcade text-base text-[#eef6f4] flex items-center gap-2">
                <FileArchive className="h-4 w-4 text-[#f59e0b]" />
                Anki Deck &amp; Shift Rules
              </h2>
              <span className="font-mono-tabular text-xs text-[#93b3be]">
                {config.totalRounds} Rounds · {config.cardsPerRound} Cards ·{' '}
                {config.timerSeconds === 0 ? 'No Timer' : `${config.timerSeconds}s`}
              </span>
            </div>

            {me.isHost ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="lobby-rounds"
                    className="block text-xs font-semibold text-[#93b3be] mb-1"
                  >
                    Rounds
                  </label>
                  <select
                    id="lobby-rounds"
                    value={config.totalRounds}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, totalRounds: Number(e.target.value) })
                    }
                    className="w-full border-2 border-[#2f5668] bg-[#0b171e] px-3 py-2 font-mono-tabular text-sm text-[#eef6f4]"
                  >
                    {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="lobby-cards"
                    className="block text-xs font-semibold text-[#93b3be] mb-1"
                  >
                    Cards / Round
                  </label>
                  <select
                    id="lobby-cards"
                    value={config.cardsPerRound}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, cardsPerRound: Number(e.target.value) })
                    }
                    className="w-full border-2 border-[#2f5668] bg-[#0b171e] px-3 py-2 font-mono-tabular text-sm text-[#eef6f4]"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="lobby-timer"
                    className="block text-xs font-semibold text-[#93b3be] mb-1"
                  >
                    Round Timer
                  </label>
                  <select
                    id="lobby-timer"
                    value={config.timerSeconds}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, timerSeconds: Number(e.target.value) })
                    }
                    className="w-full border-2 border-[#2f5668] bg-[#0b171e] px-3 py-2 font-mono-tabular text-sm text-[#eef6f4]"
                  >
                    <option value={0}>Off</option>
                    <option value={60}>60s</option>
                    <option value={90}>90s</option>
                    <option value={120}>120s</option>
                    <option value={180}>180s</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="border-2 border-[#244250] bg-[#0d1d24] px-4 py-3 text-sm text-[#b4cdd6]">
                The Host sets the deck, round count ({config.totalRounds}), cards per round (
                {config.cardsPerRound}), and timer (
                {config.timerSeconds === 0 ? 'Off' : `${config.timerSeconds}s`}).
              </div>
            )}

            {me.isHost && (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".apkg"
                  onChange={handleFileChange}
                  className="hidden"
                  id="apkg-upload"
                />
                <label
                  htmlFor="apkg-upload"
                  className="flex cursor-pointer flex-col items-center justify-center border-2 border-dashed border-[#3c6c82] bg-[#0e1f27] p-6 text-center transition-colors hover:border-[#10b981] hover:bg-[#132933]"
                >
                  <Upload className="mb-2 h-7 w-7 text-[#10b981]" />
                  <span className="text-sm font-semibold text-[#eef6f4]">
                    {parsing
                      ? 'Unpacking SQLite & Cloze Cards...'
                      : deckSummary
                        ? `Replace Anki Deck (${deckSummary.name})`
                        : 'Upload Anki Deck (.apkg)'}
                  </span>
                  <span className="mt-1 text-xs text-[#93b3be]">
                    Parsed locally in your browser. Supports Basic &amp; Cloze deletion cards.
                  </span>
                </label>
              </div>
            )}

            {deckSummary ? (
              <div className="border-2 border-[#2f5668] bg-[#0c1b22] p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold text-sm text-[#eef6f4]">{deckSummary.name}</p>
                  <p className="font-mono-tabular text-xs text-[#93b3be]">
                    {deckSummary.totalCards} Cards · {eligibleTags.length} Eligible Tags (
                    {idealUniqueTagsNeeded} ideal for unique hands)
                  </p>
                </div>

                <div className="mt-3 max-h-44 overflow-y-auto border-t border-[#1e3744] pt-2.5 divide-y divide-[#172d38]">
                  {deckSummary.tags.slice(0, 30).map((t) => {
                    const ok = t.count >= config.cardsPerRound;
                    return (
                      <div
                        key={t.name}
                        className="flex items-center justify-between py-1.5 text-xs"
                      >
                        <span
                          className={
                            ok ? 'text-[#d4e7ec] truncate pr-3' : 'text-[#6c8a96] truncate pr-3'
                          }
                        >
                          {t.name}
                        </span>
                        <span
                          className={`font-mono-tabular shrink-0 ${
                            ok ? 'text-[#10b981]' : 'text-[#ef4444]'
                          }`}
                        >
                          {t.count} {t.count === 1 ? 'card' : 'cards'}
                        </span>
                      </div>
                    );
                  })}
                  {deckSummary.tags.length > 30 && (
                    <p className="pt-2 text-xs text-[#93b3be]">
                      +{deckSummary.tags.length - 30} more tags loaded
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="border-2 border-[#23414f] bg-[#0c1b22] p-5 text-center text-sm text-[#93b3be]">
                {me.isHost
                  ? 'Upload an Anki .apkg file to distribute tags to players.'
                  : 'Waiting for the Host to upload an Anki .apkg deck...'}
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t-2 border-[#23414f]">
            {me.isHost ? (
              <button
                type="button"
                disabled={!canStart || parsing}
                onClick={() => {
                  soundFx.playCardDeal();
                  onStartGame();
                }}
                className="pixel-btn inline-flex w-full items-center justify-center gap-2 bg-[#10b981] py-3.5 font-arcade text-sm uppercase tracking-wider text-[#051812] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Play className="h-4 w-4" />
                <span>
                  {players.length < 2
                    ? 'Need At Least 2 Players'
                    : !deckSummary
                      ? 'Upload .apkg Deck First'
                      : eligibleTags.length < players.length
                        ? `Need ${players.length} Tags With ≥ ${config.cardsPerRound} Cards`
                        : 'Start Shift'}
                </span>
              </button>
            ) : (
              <p className="text-center font-arcade text-xs text-[#f59e0b]">
                Standing By For Host To Start Shift...
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
