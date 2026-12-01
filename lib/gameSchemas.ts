export interface ThisOrThatState {
  promptIndex: number;
  picks: Record<string, string>; // userId -> "optionA" | "optionB"
  revealed: boolean;
  scoreMatches: number;
  totalPlayed: number;
  version: number;
  updatedAt?: any;
}

export interface TruthOrDareState {
  currentTurnUid: string;
  choice: "truth" | "dare" | null;
  cardText: string | null;
  cardIndex: number;
  completedTurns: number;
  version: number;
  updatedAt?: any;
}

export interface CompatibilityQuizState {
  answers: Record<string, Record<number, number>>; // userId -> (questionIndex -> optionIndex)
  completed: Record<string, boolean>; // userId -> boolean
  compatibilityScore: number | null;
  version: number;
  updatedAt?: any;
}

export interface SketchAndGuessState {
  drawerUid: string;
  guesserUid: string;
  secretWord: string;
  wordIndex: number;
  guesses: { userId: string; text: string; time: string; isCorrect: boolean }[];
  isSolved: boolean;
  score: number;
  version: number;
  updatedAt?: any;
}

export interface TicTacToeState {
  board: (string | null)[]; // 9 cells
  currentTurnUid: string;
  winner: string | null; // userId or "draw"
  scores: Record<string, number>; // userId -> win count
  version: number;
  updatedAt?: any;
}

export interface ConnectFourState {
  grid: (string | null)[]; // 42 flat cells (6 rows x 7 cols)
  currentTurnUid: string;
  winner: string | null;
  scores: Record<string, number>;
  version: number;
  updatedAt?: any;
}

export interface SnakesLaddersState {
  positions: Record<string, number>; // userId -> position (1..100)
  currentTurnUid: string;
  lastDiceRoll: number | null;
  winner: string | null;
  version: number;
  updatedAt?: any;
}

export interface NeverHaveIEverState {
  statementIndex: number;
  raisedHands: Record<string, boolean>; // userId -> boolean
  bothRaisedCount: number;
  bothRaisedRecorded?: boolean;
  version: number;
  updatedAt?: any;
}
