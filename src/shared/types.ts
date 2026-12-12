export type GamePhase =
  | 'LOBBY'
  | 'POT_SUBMISSION'
  | 'ANSWERING'
  | 'CHECKING'
  | 'ROUND_SUMMARY'
  | 'GAME_OVER';

export type AvatarId =
  | 'resident'
  | 'surgeon'
  | 'nurse'
  | 'chief'
  | 'psychic'
  | 'pharmacist';

export interface RoomConfig {
  totalRounds: number;
  cardsPerRound: number;
  timerSeconds: number; // 0 = Off, else 60 | 90 | 120 | 180
}

export interface ParsedCard {
  id: string;
  prompt: string;
  answer: string;
  extra?: string;
  imageDataUrl?: string;
  isCloze: boolean;
}

export interface DeckPayload {
  name: string;
  tagsMap: Record<string, ParsedCard[]>;
}

export interface DeckSummary {
  name: string;
  totalCards: number;
  tags: Array<{ name: string; count: number }>;
}

export interface PlayerPublic {
  id: string;
  name: string;
  avatarId: AvatarId;
  isHost: boolean;
  connected: boolean;
  score: number;
  roundScores: number[];
  hasSubmittedPot: boolean;
  hasSubmittedAnswers: boolean;
  hasSubmittedGrades: boolean;
  remainingTagCount: number;
}

export interface AssignedCardPrompt {
  cardIndex: number;
  cardId: string;
  prompt: string;
  imageDataUrl?: string;
  isCloze: boolean;
}

export interface GradingItem {
  itemId: string;
  cardIndex: number;
  prompt: string;
  referenceAnswer: string;
  extra?: string;
  imageDataUrl?: string;
  typedAnswer: string;
  points: 0 | 0.5 | 1 | null;
}

export interface RoundReviewCard {
  prompt: string;
  referenceAnswer: string;
  typedAnswer: string;
  points: 0 | 0.5 | 1;
}

export interface RoundReviewItem {
  tagName: string;
  tagOwnerId: string;
  tagOwnerName: string;
  respondentId: string;
  respondentName: string;
  totalPointsAwarded: number;
  maxPoints: number;
  cards: RoundReviewCard[];
}

export interface PlayerPrivateView {
  id: string;
  name: string;
  avatarId: AvatarId;
  isHost: boolean;
  handTags: string[];
  submittedPotTag: string | null;
  assignedTag: string | null;
  assignedCards: AssignedCardPrompt[];
  savedDraftAnswers: string[];
  checkingTag: string | null;
  checkingItems: GradingItem[];
}

export interface RoomStateView {
  roomCode: string;
  phase: GamePhase;
  config: RoomConfig;
  deckSummary: DeckSummary | null;
  lanUrls: string[];
  players: PlayerPublic[];
  me: PlayerPrivateView;
  currentRound: number;
  potSubmittedCount: number;
  phaseEndsAt: number | null;
  roundSummary: RoundReviewItem[];
}

export type ClientMessage =
  | {
      type: 'room:create';
      playerName: string;
      avatarId: AvatarId;
      config: RoomConfig;
    }
  | {
      type: 'room:join';
      roomCode: string;
      playerName: string;
      avatarId: AvatarId;
    }
  | {
      type: 'room:rejoin';
      roomCode: string;
      playerId: string;
      reconnectToken: string;
    }
  | {
      type: 'host:update_config';
      config: RoomConfig;
    }
  | {
      type: 'host:upload_deck';
      deck: DeckPayload;
    }
  | {
      type: 'host:start_game';
    }
  | {
      type: 'player:submit_pot_tag';
      tagName: string;
    }
  | {
      type: 'player:draft_answers';
      answers: string[];
    }
  | {
      type: 'player:submit_answers';
      answers: string[];
    }
  | {
      type: 'player:submit_grades';
      grades: Array<{ itemId: string; points: 0 | 0.5 | 1 }>;
    }
  | {
      type: 'host:force_advance_checking';
    }
  | {
      type: 'host:next_round';
    }
  | {
      type: 'host:play_again';
    }
  | {
      type: 'room:leave';
    };

export type ServerMessage =
  | {
      type: 'session:joined';
      roomCode: string;
      playerId: string;
      reconnectToken: string;
    }
  | {
      type: 'room:state';
      state: RoomStateView;
    }
  | {
      type: 'room:error';
      message: string;
    }
  | {
      type: 'room:closed';
      reason: string;
    };
