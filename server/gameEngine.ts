import crypto from 'node:crypto';
import type {
  AssignedCardPrompt,
  AvatarId,
  ClientMessage,
  DeckPayload,
  DeckSummary,
  GamePhase,
  GradingItem,
  ParsedCard,
  PlayerPublic,
  RoomConfig,
  RoomStateView,
  RoundReviewItem,
  ServerMessage,
} from '../src/shared/types.ts';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

interface InternalPlayer {
  id: string;
  reconnectToken: string;
  name: string;
  avatarId: AvatarId;
  isHost: boolean;
  connected: boolean;
  score: number;
  roundScores: number[];
  handTags: string[];
  submittedPotTag: string | null;
  hasSubmittedGrades: boolean;
}

interface InternalAssignmentCard {
  itemId: string;
  cardIndex: number;
  cardId: string;
  prompt: string;
  referenceAnswer: string;
  extra?: string;
  imageDataUrl?: string;
  isCloze: boolean;
  draftAnswer: string;
  typedAnswer: string | null;
  points: 0 | 0.5 | 1 | null;
}

interface InternalAssignment {
  respondentId: string;
  tagOwnerId: string;
  tagName: string;
  cards: InternalAssignmentCard[];
  submittedAnswers: boolean;
  submittedGrades: boolean;
}

interface Room {
  roomCode: string;
  phase: GamePhase;
  config: RoomConfig;
  deck: DeckPayload | null;
  deckSummary: DeckSummary | null;
  players: InternalPlayer[];
  currentRound: number;
  usedCardIds: Set<string>;
  assignments: InternalAssignment[];
  roundSummary: RoundReviewItem[];
  phaseEndsAt: number | null;
  timerHandle: ReturnType<typeof setTimeout> | null;
  cleanupHandle: ReturnType<typeof setTimeout> | null;
}

export interface ClientConnection {
  send: (msg: ServerMessage) => void;
  roomCode: string | null;
  playerId: string | null;
}

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a derangement permutation of [0 .. n-1] so that pi[i] !== i for all i.
 * Guarantees no player receives the tag they submitted to the pot.
 */
function generateDerangementIndices(n: number): number[] {
  if (n < 2) return [0];
  const base = Array.from({ length: n }, (_, i) => i);

  // Rejection sampling produces a perfectly uniform derangement quickly for n <= 6
  for (let attempt = 0; attempt < 64; attempt++) {
    const candidate = shuffleArray(base);
    if (candidate.every((val, idx) => val !== idx)) {
      return candidate;
    }
  }

  // Deterministic Sattolo single-cycle fallback
  const arr = [...base];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * i);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function clampConfig(config: RoomConfig): RoomConfig {
  const totalRounds = Math.max(1, Math.min(10, Math.round(config.totalRounds || 3)));
  const cardsPerRound = Math.max(1, Math.min(5, Math.round(config.cardsPerRound || 2)));
  const allowedTimers = new Set([0, 60, 90, 120, 180]);
  const timerSeconds = allowedTimers.has(config.timerSeconds) ? config.timerSeconds : 0;
  return { totalRounds, cardsPerRound, timerSeconds };
}

export class GameEngine {
  private rooms = new Map<string, Room>();
  private connections = new Map<string, ClientConnection>(); // playerId -> ClientConnection
  private lanUrls: string[] = [];

  setLanUrls(urls: string[]): void {
    this.lanUrls = urls;
  }

  private generateRoomCode(): string {
    for (let i = 0; i < 100; i++) {
      let code = '';
      for (let c = 0; c < 4; c++) {
        code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    return crypto.randomBytes(2).toString('hex').toUpperCase();
  }

  private clearRoomTimer(room: Room): void {
    if (room.timerHandle) {
      clearTimeout(room.timerHandle);
      room.timerHandle = null;
    }
    room.phaseEndsAt = null;
  }

  private schedulePhaseTimer(room: Room, onExpire: () => void): void {
    this.clearRoomTimer(room);
    if (room.config.timerSeconds <= 0) return;

    const ms = room.config.timerSeconds * 1000;
    room.phaseEndsAt = Date.now() + ms;
    room.timerHandle = setTimeout(() => {
      room.timerHandle = null;
      room.phaseEndsAt = null;
      onExpire();
    }, ms);
  }

  private buildPlayerStateView(room: Room, viewer: InternalPlayer): RoomStateView {
    const publicPlayers: PlayerPublic[] = room.players.map((p) => {
      const assignment = room.assignments.find((a) => a.respondentId === p.id);
      return {
        id: p.id,
        name: p.name,
        avatarId: p.avatarId,
        isHost: p.isHost,
        connected: p.connected,
        score: p.score,
        roundScores: [...p.roundScores],
        hasSubmittedPot: p.submittedPotTag !== null,
        hasSubmittedAnswers: assignment ? assignment.submittedAnswers : false,
        hasSubmittedGrades: p.hasSubmittedGrades,
        remainingTagCount: p.handTags.length,
      };
    });

    const myAssignment = room.assignments.find((a) => a.respondentId === viewer.id);
    const assignedCards: AssignedCardPrompt[] = myAssignment
      ? myAssignment.cards.map((c) => ({
          cardIndex: c.cardIndex,
          cardId: c.cardId,
          prompt: c.prompt,
          imageDataUrl: c.imageDataUrl,
          isCloze: c.isCloze,
        }))
      : [];

    const savedDraftAnswers = myAssignment
      ? myAssignment.cards.map((c) => c.typedAnswer ?? c.draftAnswer ?? '')
      : [];

    // During CHECKING, send items where viewer is the tagOwnerId WITHOUT revealing respondent identity
    const checkingAssignment =
      room.phase === 'CHECKING'
        ? room.assignments.find((a) => a.tagOwnerId === viewer.id)
        : undefined;

    const checkingItems: GradingItem[] = checkingAssignment
      ? checkingAssignment.cards.map((c) => ({
          itemId: c.itemId,
          cardIndex: c.cardIndex,
          prompt: c.prompt,
          referenceAnswer: c.referenceAnswer,
          extra: c.extra,
          imageDataUrl: c.imageDataUrl,
          typedAnswer: c.typedAnswer ?? c.draftAnswer ?? '',
          points: c.points,
        }))
      : [];

    return {
      roomCode: room.roomCode,
      phase: room.phase,
      config: room.config,
      deckSummary: room.deckSummary,
      lanUrls: this.lanUrls,
      players: publicPlayers,
      me: {
        id: viewer.id,
        name: viewer.name,
        avatarId: viewer.avatarId,
        isHost: viewer.isHost,
        handTags: [...viewer.handTags],
        submittedPotTag: viewer.submittedPotTag,
        assignedTag: myAssignment ? myAssignment.tagName : null,
        assignedCards,
        savedDraftAnswers,
        checkingTag: checkingAssignment ? checkingAssignment.tagName : null,
        checkingItems,
      },
      currentRound: room.currentRound,
      potSubmittedCount: room.players.filter((p) => p.submittedPotTag !== null).length,
      phaseEndsAt: room.phaseEndsAt,
      roundSummary: room.phase === 'ROUND_SUMMARY' || room.phase === 'GAME_OVER' ? room.roundSummary : [],
    };
  }

  private broadcastRoom(room: Room): void {
    for (const player of room.players) {
      if (!player.connected) continue;
      const conn = this.connections.get(player.id);
      if (conn) {
        conn.send({
          type: 'room:state',
          state: this.buildPlayerStateView(room, player),
        });
      }
    }
  }

  handleDisconnect(conn: ClientConnection): void {
    if (!conn.roomCode || !conn.playerId) return;
    const room = this.rooms.get(conn.roomCode);
    if (!room) return;

    const player = room.players.find((p) => p.id === conn.playerId);
    if (!player) return;

    // Only clear connection if it's still the active socket for this playerId
    if (this.connections.get(player.id) === conn) {
      this.connections.delete(player.id);
      player.connected = false;
    }

    // In LOBBY, if host disconnects and other players remain, promote next connected player?
    // Actually keep host seat reserved for 5 minutes so refresh works, OR if all disconnected schedule cleanup.
    const anyConnected = room.players.some((p) => p.connected);
    if (!anyConnected) {
      if (room.cleanupHandle) clearTimeout(room.cleanupHandle);
      room.cleanupHandle = setTimeout(() => {
        const latest = this.rooms.get(room.roomCode);
        if (latest && !latest.players.some((p) => p.connected)) {
          this.clearRoomTimer(latest);
          this.rooms.delete(latest.roomCode);
        }
      }, 5 * 60 * 1000);
    }

    this.broadcastRoom(room);
  }

  handleMessage(conn: ClientConnection, msg: ClientMessage): void {
    switch (msg.type) {
      case 'room:create': {
        const cleanName = (msg.playerName || '').trim().slice(0, 20);
        if (!cleanName) {
          conn.send({ type: 'room:error', message: 'Please enter a doctor name.' });
          return;
        }
        const roomCode = this.generateRoomCode();
        const playerId = crypto.randomUUID();
        const reconnectToken = crypto.randomBytes(16).toString('hex');

        const hostPlayer: InternalPlayer = {
          id: playerId,
          reconnectToken,
          name: cleanName,
          avatarId: msg.avatarId || 'resident',
          isHost: true,
          connected: true,
          score: 0,
          roundScores: [],
          handTags: [],
          submittedPotTag: null,
          hasSubmittedGrades: false,
        };

        const room: Room = {
          roomCode,
          phase: 'LOBBY',
          config: clampConfig(msg.config),
          deck: null,
          deckSummary: null,
          players: [hostPlayer],
          currentRound: 0,
          usedCardIds: new Set(),
          assignments: [],
          roundSummary: [],
          phaseEndsAt: null,
          timerHandle: null,
          cleanupHandle: null,
        };

        this.rooms.set(roomCode, room);
        conn.roomCode = roomCode;
        conn.playerId = playerId;
        this.connections.set(playerId, conn);

        conn.send({
          type: 'session:joined',
          roomCode,
          playerId,
          reconnectToken,
        });
        this.broadcastRoom(room);
        return;
      }

      case 'room:join': {
        const code = (msg.roomCode || '').trim().toUpperCase();
        const cleanName = (msg.playerName || '').trim().slice(0, 20);
        if (!cleanName) {
          conn.send({ type: 'room:error', message: 'Please enter a doctor name.' });
          return;
        }
        const room = this.rooms.get(code);
        if (!room) {
          conn.send({ type: 'room:error', message: `Room "${code}" was not found on this LAN.` });
          return;
        }
        if (room.phase !== 'LOBBY') {
          conn.send({ type: 'room:error', message: 'This shift has already started.' });
          return;
        }
        if (room.players.length >= MAX_PLAYERS) {
          conn.send({ type: 'room:error', message: 'Ward is full (maximum 6 players).' });
          return;
        }
        if (room.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
          conn.send({ type: 'room:error', message: 'That doctor name is already taken in this room.' });
          return;
        }

        if (room.cleanupHandle) {
          clearTimeout(room.cleanupHandle);
          room.cleanupHandle = null;
        }

        const playerId = crypto.randomUUID();
        const reconnectToken = crypto.randomBytes(16).toString('hex');
        const newPlayer: InternalPlayer = {
          id: playerId,
          reconnectToken,
          name: cleanName,
          avatarId: msg.avatarId || 'nurse',
          isHost: false,
          connected: true,
          score: 0,
          roundScores: [],
          handTags: [],
          submittedPotTag: null,
          hasSubmittedGrades: false,
        };

        room.players.push(newPlayer);
        conn.roomCode = code;
        conn.playerId = playerId;
        this.connections.set(playerId, conn);

        conn.send({
          type: 'session:joined',
          roomCode: code,
          playerId,
          reconnectToken,
        });
        this.broadcastRoom(room);
        return;
      }

      case 'room:rejoin': {
        const code = (msg.roomCode || '').trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          conn.send({ type: 'room:closed', reason: 'Room session has expired.' });
          return;
        }
        const player = room.players.find(
          (p) => p.id === msg.playerId && p.reconnectToken === msg.reconnectToken
        );
        if (!player) {
          conn.send({ type: 'room:closed', reason: 'Seat no longer exists in this room.' });
          return;
        }
        if (room.cleanupHandle) {
          clearTimeout(room.cleanupHandle);
          room.cleanupHandle = null;
        }
        player.connected = true;
        conn.roomCode = code;
        conn.playerId = player.id;
        this.connections.set(player.id, conn);

        conn.send({
          type: 'session:joined',
          roomCode: code,
          playerId: player.id,
          reconnectToken: player.reconnectToken,
        });
        this.broadcastRoom(room);
        return;
      }

      case 'room:leave': {
        if (!conn.roomCode || !conn.playerId) return;
        const room = this.rooms.get(conn.roomCode);
        if (!room) return;
        const idx = room.players.findIndex((p) => p.id === conn.playerId);
        if (idx === -1) return;
        const leaving = room.players[idx];
        this.connections.delete(leaving.id);
        conn.roomCode = null;
        conn.playerId = null;

        if (room.phase === 'LOBBY') {
          room.players.splice(idx, 1);
          if (room.players.length === 0) {
            this.clearRoomTimer(room);
            this.rooms.delete(room.roomCode);
            return;
          }
          if (leaving.isHost) {
            room.players[0].isHost = true;
          }
          this.broadcastRoom(room);
        } else {
          leaving.connected = false;
          this.broadcastRoom(room);
        }
        return;
      }
    }

    // All remaining actions require an active room & player
    if (!conn.roomCode || !conn.playerId) {
      conn.send({ type: 'room:error', message: 'Not connected to a room.' });
      return;
    }
    const room = this.rooms.get(conn.roomCode);
    if (!room) {
      conn.send({ type: 'room:closed', reason: 'Room no longer exists.' });
      return;
    }
    const player = room.players.find((p) => p.id === conn.playerId);
    if (!player) {
      conn.send({ type: 'room:error', message: 'Player not found in room.' });
      return;
    }

    switch (msg.type) {
      case 'host:update_config': {
        if (!player.isHost || room.phase !== 'LOBBY') return;
        room.config = clampConfig(msg.config);
        this.broadcastRoom(room);
        return;
      }

      case 'host:upload_deck': {
        if (!player.isHost || room.phase !== 'LOBBY') return;
        const rawTagsMap = msg.deck?.tagsMap || {};
        const cleanTagsMap: Record<string, ParsedCard[]> = {};
        let totalCards = 0;

        for (const [tagName, cards] of Object.entries(rawTagsMap)) {
          const cleanTag = tagName.trim();
          if (!cleanTag || !Array.isArray(cards) || cards.length === 0) continue;
          const validCards = cards.filter((c) => c && c.prompt?.trim() && c.answer?.trim());
          if (validCards.length > 0) {
            cleanTagsMap[cleanTag] = validCards;
            totalCards += validCards.length;
          }
        }

        const tagsList = Object.entries(cleanTagsMap)
          .map(([name, cards]) => ({ name, count: cards.length }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

        if (tagsList.length === 0) {
          conn.send({ type: 'room:error', message: 'Uploaded .apkg deck contained no playable cards.' });
          return;
        }

        room.deck = {
          name: (msg.deck?.name || 'Anki Deck').trim().slice(0, 60),
          tagsMap: cleanTagsMap,
        };
        room.deckSummary = {
          name: room.deck.name,
          totalCards,
          tags: tagsList,
        };
        this.broadcastRoom(room);
        return;
      }

      case 'host:start_game': {
        if (!player.isHost || room.phase !== 'LOBBY') return;
        if (room.players.length < MIN_PLAYERS) {
          conn.send({
            type: 'room:error',
            message: `Need at least ${MIN_PLAYERS} doctors in the ward to start.`,
          });
          return;
        }
        if (!room.deck || !room.deckSummary) {
          conn.send({ type: 'room:error', message: 'Upload an Anki .apkg deck first.' });
          return;
        }

        const eligibleTags = room.deckSummary.tags
          .filter((t) => t.count >= room.config.cardsPerRound)
          .map((t) => t.name);

        if (eligibleTags.length < room.players.length) {
          conn.send({
            type: 'room:error',
            message: `Need at least ${room.players.length} tags with ≥ ${room.config.cardsPerRound} cards (found ${eligibleTags.length}). Lower cards per round or pick a larger deck.`,
          });
          return;
        }

        // Reset player scores and deal totalRounds tags to each player
        const totalNeeded = room.players.length * room.config.totalRounds;
        let dealtTagPool: string[] = [];
        if (eligibleTags.length >= totalNeeded) {
          dealtTagPool = shuffleArray(eligibleTags).slice(0, totalNeeded);
        } else {
          // Build round-by-round pools to minimize cross-player overlap
          for (let r = 0; r < room.config.totalRounds; r++) {
            const roundTags = shuffleArray(eligibleTags).slice(0, room.players.length);
            dealtTagPool.push(...roundTags);
          }
          // Reorder into per-player chunks of size totalRounds
          const byPlayer: string[] = [];
          for (let pIdx = 0; pIdx < room.players.length; pIdx++) {
            for (let r = 0; r < room.config.totalRounds; r++) {
              byPlayer.push(dealtTagPool[r * room.players.length + pIdx]);
            }
          }
          dealtTagPool = byPlayer;
        }

        room.players.forEach((p, idx) => {
          p.score = 0;
          p.roundScores = [];
          p.handTags = dealtTagPool.slice(
            idx * room.config.totalRounds,
            (idx + 1) * room.config.totalRounds
          );
          p.submittedPotTag = null;
          p.hasSubmittedGrades = false;
        });

        room.currentRound = 1;
        room.usedCardIds.clear();
        room.assignments = [];
        room.roundSummary = [];

        this.enterPotSubmission(room);
        return;
      }

      case 'player:submit_pot_tag': {
        if (room.phase !== 'POT_SUBMISSION') return;
        if (player.submittedPotTag !== null) return;
        const tagIdx = player.handTags.indexOf(msg.tagName);
        if (tagIdx === -1) {
          conn.send({ type: 'room:error', message: 'Selected tag is not in your hand.' });
          return;
        }

        player.handTags.splice(tagIdx, 1);
        player.submittedPotTag = msg.tagName;

        if (room.players.every((p) => p.submittedPotTag !== null)) {
          this.resolvePotAndStartAnswering(room);
        } else {
          this.broadcastRoom(room);
        }
        return;
      }

      case 'player:draft_answers': {
        if (room.phase !== 'ANSWERING') return;
        const assignment = room.assignments.find((a) => a.respondentId === player.id);
        if (!assignment || assignment.submittedAnswers) return;
        assignment.cards.forEach((c, idx) => {
          if (typeof msg.answers?.[idx] === 'string') {
            c.draftAnswer = msg.answers[idx].slice(0, 1500);
          }
        });
        return;
      }

      case 'player:submit_answers': {
        if (room.phase !== 'ANSWERING') return;
        const assignment = room.assignments.find((a) => a.respondentId === player.id);
        if (!assignment || assignment.submittedAnswers) return;

        assignment.cards.forEach((c, idx) => {
          const val = typeof msg.answers?.[idx] === 'string' ? msg.answers[idx] : c.draftAnswer;
          c.typedAnswer = val.trim().slice(0, 1500);
        });
        assignment.submittedAnswers = true;

        if (room.assignments.every((a) => a.submittedAnswers)) {
          this.enterCheckingPhase(room);
        } else {
          this.broadcastRoom(room);
        }
        return;
      }

      case 'player:submit_grades': {
        if (room.phase !== 'CHECKING') return;
        const assignment = room.assignments.find((a) => a.tagOwnerId === player.id);
        if (!assignment || assignment.submittedGrades) return;

        const gradeMap = new Map<string, 0 | 0.5 | 1>();
        for (const g of msg.grades || []) {
          if (g && (g.points === 0 || g.points === 0.5 || g.points === 1)) {
            gradeMap.set(g.itemId, g.points);
          }
        }

        for (const c of assignment.cards) {
          const pts = gradeMap.get(c.itemId);
          if (pts === undefined) {
            conn.send({
              type: 'room:error',
              message: 'Please grade every card (0, 0.5, or 1 pt) before submitting.',
            });
            return;
          }
          c.points = pts;
        }

        assignment.submittedGrades = true;
        player.hasSubmittedGrades = true;

        if (room.assignments.every((a) => a.submittedGrades)) {
          this.finalizeCheckingAndShowSummary(room);
        } else {
          this.broadcastRoom(room);
        }
        return;
      }

      case 'host:force_advance_checking': {
        if (!player.isHost || room.phase !== 'CHECKING') return;
        for (const assignment of room.assignments) {
          if (!assignment.submittedGrades) {
            for (const c of assignment.cards) {
              if (c.points === null) c.points = 0;
            }
            assignment.submittedGrades = true;
            const owner = room.players.find((p) => p.id === assignment.tagOwnerId);
            if (owner) owner.hasSubmittedGrades = true;
          }
        }
        this.finalizeCheckingAndShowSummary(room);
        return;
      }

      case 'host:next_round': {
        if (!player.isHost || room.phase !== 'ROUND_SUMMARY') return;
        if (room.currentRound >= room.config.totalRounds) {
          room.phase = 'GAME_OVER';
          this.clearRoomTimer(room);
          this.broadcastRoom(room);
          return;
        }
        room.currentRound += 1;
        this.enterPotSubmission(room);
        return;
      }

      case 'host:play_again': {
        if (!player.isHost || room.phase !== 'GAME_OVER') return;
        this.clearRoomTimer(room);
        room.phase = 'LOBBY';
        room.currentRound = 0;
        room.assignments = [];
        room.roundSummary = [];
        room.usedCardIds.clear();
        for (const p of room.players) {
          p.score = 0;
          p.roundScores = [];
          p.handTags = [];
          p.submittedPotTag = null;
          p.hasSubmittedGrades = false;
        }
        this.broadcastRoom(room);
        return;
      }
    }
  }

  private enterPotSubmission(room: Room): void {
    room.phase = 'POT_SUBMISSION';
    room.assignments = [];
    room.roundSummary = [];
    for (const p of room.players) {
      p.submittedPotTag = null;
      p.hasSubmittedGrades = false;
    }

    this.schedulePhaseTimer(room, () => {
      if (room.phase !== 'POT_SUBMISSION') return;
      for (const p of room.players) {
        if (p.submittedPotTag === null && p.handTags.length > 0) {
          p.submittedPotTag = p.handTags.shift()!;
        }
      }
      this.resolvePotAndStartAnswering(room);
    });

    this.broadcastRoom(room);
  }

  private resolvePotAndStartAnswering(room: Room): void {
    this.clearRoomTimer(room);
    if (!room.deck) return;

    const n = room.players.length;
    const pi = generateDerangementIndices(n);
    const assignments: InternalAssignment[] = [];

    for (let i = 0; i < n; i++) {
      const receiver = room.players[i];
      const source = room.players[pi[i]];
      const tagName = source.submittedPotTag || '';
      const pool = room.deck.tagsMap[tagName] || [];

      const fresh = shuffleArray(pool.filter((c) => !room.usedCardIds.has(c.id)));
      const fallback = shuffleArray(pool.filter((c) => room.usedCardIds.has(c.id)));
      const chosen = [...fresh, ...fallback].slice(0, room.config.cardsPerRound);
      for (const c of chosen) {
        room.usedCardIds.add(c.id);
      }

      assignments.push({
        respondentId: receiver.id,
        tagOwnerId: source.id,
        tagName,
        submittedAnswers: false,
        submittedGrades: false,
        cards: chosen.map((c, idx) => ({
          itemId: crypto.randomUUID(),
          cardIndex: idx,
          cardId: c.id,
          prompt: c.prompt,
          referenceAnswer: c.answer,
          extra: c.extra,
          imageDataUrl: c.imageDataUrl,
          isCloze: c.isCloze,
          draftAnswer: '',
          typedAnswer: null,
          points: null,
        })),
      });
    }

    room.assignments = assignments;
    room.phase = 'ANSWERING';

    this.schedulePhaseTimer(room, () => {
      if (room.phase !== 'ANSWERING') return;
      for (const a of room.assignments) {
        if (!a.submittedAnswers) {
          for (const c of a.cards) {
            c.typedAnswer = (c.draftAnswer || '').trim();
          }
          a.submittedAnswers = true;
        }
      }
      this.enterCheckingPhase(room);
    });

    this.broadcastRoom(room);
  }

  private enterCheckingPhase(room: Room): void {
    this.clearRoomTimer(room);
    room.phase = 'CHECKING';
    for (const p of room.players) {
      p.hasSubmittedGrades = false;
    }
    this.broadcastRoom(room);
  }

  private finalizeCheckingAndShowSummary(room: Room): void {
    this.clearRoomTimer(room);
    const summary: RoundReviewItem[] = [];

    for (const a of room.assignments) {
      const owner = room.players.find((p) => p.id === a.tagOwnerId);
      const respondent = room.players.find((p) => p.id === a.respondentId);
      const awarded = a.cards.reduce((sum, c) => sum + (c.points ?? 0), 0);

      if (respondent) {
        respondent.score = Math.round((respondent.score + awarded) * 10) / 10;
        respondent.roundScores.push(awarded);
      }

      summary.push({
        tagName: a.tagName,
        tagOwnerId: a.tagOwnerId,
        tagOwnerName: owner?.name ?? 'Unknown',
        respondentId: a.respondentId,
        respondentName: respondent?.name ?? 'Unknown',
        totalPointsAwarded: awarded,
        maxPoints: a.cards.length,
        cards: a.cards.map((c) => ({
          prompt: c.prompt,
          referenceAnswer: c.referenceAnswer,
          typedAnswer: c.typedAnswer || '(No answer entered)',
          points: c.points ?? 0,
        })),
      });
    }

    room.roundSummary = summary;
    room.phase = 'ROUND_SUMMARY';
    this.broadcastRoom(room);
  }
}
