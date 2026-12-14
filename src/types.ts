export type RoomMode = 'all' | 'instant';
export type RoomStatus = 'lobby' | 'playing' | 'ended';
export type RoundState =
  | 'idle'
  | 'locked'
  | 'armed'
  | 'winner'
  | 'scored'
  | 'wrong'
  | 'ended';

export type ShopItemType = 'skin' | 'avatar' | 'background' | 'effect' | 'frame';

export interface ShopItem {
  id: string;
  type: ShopItemType;
  name: string;
  emoji: string;
  price: number;
  description: string;
  cssClass: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  hasPassword: boolean;
  coins: number;
  coinsEarned: number;
  totalPoints: number;
  gamesPlayed: number;
  roundsWon: number;
  correctAnswers: number;
  buzzCount: number;
  avgMs: number | null;
  bestMs: number | null;
  equipped: {
    skin: string;
    avatar: string;
    background: string;
    effect: string;
    frame: string;
  };
  owned: string[];
  avatarEmoji: string | null;
  skinClass: string;
  backgroundClass: string;
  effectClass: string;
  frameClass: string;
  createdAt: number;
}

export interface Student {
  id: string;
  name: string;
  avatarEmoji: string | null;
  frameClass: string;
  score: number;
  online: boolean;
  ready: boolean;
  joinedAt: number;
}

export interface BuzzEntry {
  studentId: string;
  name: string;
  avatarEmoji: string | null;
  ms: number;
  rank: number;
  points: number;
}

export interface HistoryEntry {
  question: string;
  winnerName: string | null;
  correct: boolean;
  at: number;
}

export interface Round {
  id: number;
  state: RoundState;
  winnerId: string | null;
  winnerName: string | null;
  winnerMs: number | null;
  speedOpen: boolean;
  result: 'correct' | 'wrong' | 'closed' | null;
  excluded: string[];
  buzzes: BuzzEntry[];
}

export interface GameCoinParts {
  participation: number;
  firstCorrect: number;
  fastest: number;
  second: number;
}

export interface GameResultRow {
  studentId: string;
  name: string;
  avatarEmoji: string | null;
  frameClass: string;
  effectClass: string;
  score: number;
  speedPoints: number;
  correctAnswers: number;
  roundsWon: number;
  buzzCount: number;
  bestMs: number | null;
  coinsEarned: number;
  coinParts: GameCoinParts;
  rank: number;
}

export interface FastestPlayer {
  studentId: string;
  name: string;
  avatarEmoji: string | null;
  frameClass: string;
  bestMs: number;
  rank: number;
}

export interface GameResults {
  endedAt: number;
  questionsShown: number;
  rows: GameResultRow[];
  fastest: FastestPlayer[];
}

export interface RoomState {
  code: string;
  teacherName: string;
  gameName: string;
  mode: RoomMode;
  status: RoomStatus;
  paused: boolean;
  students: Student[];
  question: string;
  questionNumber: number;
  questionsShown: number;
  round: Round;
  history: HistoryEntry[];
  results: GameResults | null;
}

export type ServerResponse<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; error?: string; reason?: string };
