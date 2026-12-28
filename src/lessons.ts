/* The twelve lessons. Every position and answer here is checked against the rules and Stockfish by test/lessons.test.ts. */

import type { DrillId } from './drills.ts';

export interface Show {
  kind: 'show';
  text: string;
  fen: string;
  /** Whose side of the board you sit on. White unless given. */
  view?: 'b';
  /** Arrows such as "f3c6". */
  arrows?: string[];
}
export interface Choice {
  kind: 'choice';
  ask: string;
  fen: string;
  view?: 'b';
  arrows?: string[];
  options: string[];
  answer: number;
  why: string;
  /** Help after a wrong answer. */
  hint?: string;
}
export interface Tap {
  kind: 'tap';
  ask: string;
  fen: string;
  view?: 'b';
  answers: string[];
  why: string;
  /** Help after a wrong answer. */
  hint?: string;
}
export interface MoveTask {
  kind: 'move';
  ask: string;
  fen: string;
  view?: 'b';
  answers: string[];
  why: string;
  /** Help after a wrong answer. */
  hint?: string;
}
export type Step = Show | Choice | Tap | MoveTask;

export interface Lesson {
  id: string;
  name: string;
  /** The line to remember. */
  line: string;
  /** The drill that practises it. */
  drill?: DrillId;
  steps: Step[];
}

export const LESSON_GROUPS: { name: string; lessons: Lesson[] }[] = [
  {
    name: "Don't lose pieces",
    lessons: [
      {
        id: 'worth',
        name: 'What pieces are worth',
        line: '1, 3, 3, 5, 9',
        steps: [
          {
            kind: 'show',
            text: 'A <b>pawn</b> is worth 1. A <b>knight</b> or <b>bishop</b> is worth 3. A <b>rook</b> is worth 5, and the <b>queen</b> 9. Use these numbers to judge every trade.',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
          },
          {
            kind: 'choice',
            ask: 'You give up a rook. You get a bishop and a pawn. Is that a good trade?',
            fen: '6k1/5ppp/4p3/3b4/8/8/5PPP/3R2K1 w - - 0 1',
            arrows: ['d1d5', 'e6d5'],
            options: ['Yes', 'No'],
            answer: 1,
            why: 'You give 5 and get 3 + 1 = 4.'
          },
          {
            kind: 'move',
            ask: 'Your knight can take two pieces. Take the one worth more.',
            fen: '7k/2r2ppp/5n2/3N4/8/8/5PPP/6K1 w - - 0 1',
            answers: ['d5c7'],
            why: 'The rook is worth 5 and nothing guards it.'
          }
        ]
      },
      {
        id: 'loose',
        name: 'Loose pieces',
        line: 'Loose pieces get taken',
        steps: [
          {
            kind: 'show',
            text: 'A piece is <b>loose</b> when no teammate guards it. Here the black knight is loose, and your bishop is aiming at it.',
            fen: '6k1/5ppp/2n5/8/8/5B2/5PPP/6K1 w - - 0 1',
            arrows: ['f3c6']
          },
          { kind: 'move', ask: 'Take the loose piece.', fen: '6k1/5ppp/2n5/8/8/5B2/5PPP/6K1 w - - 0 1', answers: ['f3c6'], why: 'A free knight is worth 3.' },
          {
            kind: 'tap',
            ask: 'Now look at your own side. Tap the white piece that is loose and under attack.',
            fen: '4r1k1/5ppp/8/8/4N3/8/5PPP/3R2K1 w - - 0 1',
            answers: ['e4'],
            why: 'The rook on e8 attacks your knight, and nothing guards it.'
          }
        ]
      },
      {
        id: 'count',
        name: 'Counting trades',
        line: 'Count before you capture',
        steps: [
          {
            kind: 'show',
            text: 'The pawn on e5 looks free, but the knight on c6 <b>guards</b> it. Before you capture, add up what each side would take.',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
            arrows: ['f3e5', 'c6e5']
          },
          {
            kind: 'choice',
            ask: 'Your knight takes the pawn, and their knight takes back. How did you do?',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
            arrows: ['f3e5', 'c6e5'],
            options: ['Won 1', 'Even', 'Lost 2'],
            answer: 2,
            why: 'You won a pawn worth 1 and lost a knight worth 3.'
          },
          {
            kind: 'choice',
            ask: 'You attack the knight twice. A pawn guards it once. Take it?',
            fen: '6k1/5ppp/3p4/4n3/8/5N2/1B3PPP/6K1 w - - 0 1',
            arrows: ['f3e5', 'b2e5', 'd6e5'],
            options: ['Take', 'Leave'],
            answer: 0,
            why: 'You win a knight, lose a knight, then win a pawn. You are 1 ahead.'
          },
          {
            kind: 'choice',
            ask: 'Your queen can take a guarded rook. Take it?',
            fen: '6k1/2p2ppp/3r4/8/8/3Q4/5PPP/6K1 w - - 0 1',
            arrows: ['d3d6', 'c7d6'],
            options: ['Take', 'Leave'],
            answer: 1,
            why: 'You would win 5 and lose 9.'
          }
        ]
      },
      {
        id: 'routine',
        name: 'Threat? Forcing? Safe?',
        line: 'Threat? Forcing? Safe?',
        steps: [
          {
            kind: 'show',
            text: 'Ask three questions before every move. First, <b>Threat?</b> What does their last move want? Here the white queen and bishop both aim at f7.',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
            view: 'b',
            arrows: ['h5f7', 'c4f7']
          },
          {
            kind: 'move',
            ask: 'You are Black. Stop the checkmate on f7.',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
            view: 'b',
            answers: ['g7g6', 'd8e7', 'd8f6', 'g8h6'],
            why: 'You saw what they wanted before making your own plan.'
          },
          {
            kind: 'show',
            text: 'Next, <b>Forcing?</b> Look for checks, captures and threats. Last, <b>Safe?</b> Check what they can take after your move.',
            fen: '6k1/5ppp/8/1q6/8/2N5/5PPP/6K1 w - - 0 1',
            arrows: ['c3b5']
          },
          { kind: 'move', ask: 'Find the forcing move.', fen: '6k1/5ppp/8/1q6/8/2N5/5PPP/6K1 w - - 0 1', answers: ['c3b5'], why: 'A capture that wins a queen.' }
        ]
      }
    ]
  },
  {
    name: 'Win something',
    lessons: [
      {
        id: 'fork',
        name: 'Forks',
        line: 'One move, two targets',
        steps: [
          {
            kind: 'show',
            text: 'A <b>fork</b> attacks two things at once. They can only save one. Knights are the best at it.',
            fen: 'r3k3/ppN2ppp/8/8/8/8/PP3PPP/4K3 b - - 0 1',
            arrows: ['c7e8', 'c7a8']
          },
          {
            kind: 'move',
            ask: 'Fork the king and the rook.',
            fen: 'r3k3/pp3ppp/8/1N6/8/8/PP3PPP/4K3 w - - 0 1',
            answers: ['b5c7'],
            why: 'The king must move, then you take the rook.'
          },
          {
            kind: 'move',
            ask: 'Pawns can fork too. Attack two pieces with one pawn.',
            fen: '6k1/5ppp/2n1b3/8/3PP3/8/5PPP/6K1 w - - 0 1',
            answers: ['d4d5'],
            why: 'The pawn hits the knight and the bishop, and your other pawn guards it.'
          }
        ]
      },
      {
        id: 'pin',
        name: 'Pins',
        line: 'Pinned pieces are stuck',
        steps: [
          {
            kind: 'show',
            text: 'A piece is <b>pinned</b> when something bigger stands behind it. The knight on c6 can\'t move, because that would leave the king in check.',
            fen: '4k3/pp3ppp/2n5/1B6/3P4/8/PP3PPP/4K3 w - - 0 1',
            arrows: ['b5e8']
          },
          {
            kind: 'move',
            ask: 'The knight is stuck. Attack it with something small.',
            fen: '4k3/pp3ppp/2n5/1B6/3P4/8/PP3PPP/4K3 w - - 0 1',
            answers: ['d4d5'],
            why: 'It can\'t run away, so the pawn wins it.'
          },
          {
            kind: 'tap',
            ask: 'Now you are the one who is pinned. Tap the white piece that is shielding your queen.',
            fen: 'r2q1rk1/ppp2ppp/2np1n2/2b1p2b/2B1P3/2PP1N1P/PP1N1PP1/R1BQ1RK1 w - - 1 9',
            answers: ['f3'],
            why: 'If that knight moves, the bishop on h5 takes your queen.'
          }
        ]
      },
      {
        id: 'mates',
        name: 'Basic checkmates',
        line: 'Take away every escape',
        steps: [
          {
            kind: 'show',
            text: 'Checkmate needs two jobs: one piece <b>gives check</b> and something <b>covers the escape squares</b>. The rook on a7 already covers the whole seventh row.',
            fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1',
            arrows: ['a7h7', 'b1b8']
          },
          { kind: 'move', ask: 'Give checkmate with the other rook.', fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1', answers: ['b1b8'], why: 'One rook checks and the other covers the way out.' },
          { kind: 'move', ask: 'Give checkmate with the queen. Your king can protect her.', fen: '7k/8/5K2/6Q1/8/8/8/8 w - - 0 1', answers: ['g5g7'], why: 'The king guards the queen, so she can stand right next to theirs.' },
          {
            kind: 'move',
            ask: 'The queen and bishop work together. Give checkmate.',
            fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
            answers: ['h5f7'],
            why: 'The bishop guards the queen, so the king can\'t take her.'
          }
        ]
      },
      {
        id: 'backrank',
        name: 'Back-row checkmate',
        line: 'Open a window',
        steps: [
          {
            kind: 'show',
            text: 'After castling, your own pawns can shut your king in. A rook or queen on the <b>back row</b> is then checkmate.',
            fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
            arrows: ['d1d8']
          },
          { kind: 'move', ask: 'Give checkmate on the back row.', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', answers: ['d1d8'], why: 'The pawns on f7, g7 and h7 block their own king.' },
          {
            kind: 'move',
            ask: 'Now the rook on d8 threatens you. Open a window with the pawn on the edge.',
            fen: '3r2k1/5ppp/8/8/4N3/8/5PPP/6K1 w - - 0 1',
            answers: ['h2h3', 'h2h4'],
            why: 'Your king can step out, so the check on d1 is no longer checkmate.'
          }
        ]
      }
    ]
  },
  {
    name: 'Play a whole game',
    lessons: [
      {
        id: 'opening',
        name: 'The first ten moves',
        line: 'Centre, pieces, castle',
        steps: [
          {
            kind: 'show',
            text: 'Do three jobs in the opening. Put a pawn in the <b>centre</b>, bring out your <b>knights and bishops</b>, then <b>castle</b>.',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            arrows: ['e2e4', 'g1f3', 'f1c4']
          },
          { kind: 'move', ask: 'Put a pawn in the centre, two squares forward.', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', answers: ['e2e4', 'd2d4'], why: 'It takes space and lets your pieces out.' },
          { kind: 'move', ask: 'Bring out a knight that attacks their pawn.', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', answers: ['g1f3'], why: 'A new piece and a threat in one move.' },
          { kind: 'move', ask: 'Hide your king.', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', answers: ['e1g1'], why: 'Move the king two squares towards the rook to castle.' }
        ]
      },
      {
        id: 'plan',
        name: 'Making a plan',
        line: 'Wake your laziest piece',
        steps: [
          {
            kind: 'show',
            text: 'Some positions have no threats and nothing to take. Then find your <b>laziest piece</b> and give it a better square. Rooks love a line with no pawns on it.',
            fen: '4r1k1/pp3ppp/2p5/8/8/2P5/PP3PPP/R5K1 w - - 0 1',
            arrows: ['a1d1']
          },
          { kind: 'move', ask: 'Put the rook on the open line next to the middle.', fen: '4r1k1/pp3ppp/2p5/8/8/2P5/PP3PPP/R5K1 w - - 0 1', answers: ['a1d1'], why: 'From d1 the rook looks all the way up the board.' },
          {
            kind: 'tap',
            ask: 'Tap a white knight or bishop that is still asleep at home.',
            fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7',
            answers: ['b1', 'c1'],
            why: 'With no threats to answer, wake one of these next.'
          }
        ]
      },
      {
        id: 'ahead',
        name: 'Winning when ahead',
        line: 'Up pieces? Swap pieces',
        steps: [
          {
            kind: 'show',
            text: 'When you are ahead, <b>even swaps help you</b>. Fewer pieces means fewer ways for them to fight back. Here you have an extra rook.',
            fen: '6k1/2p2ppp/3q4/8/8/3Q4/5PPP/3R2K1 w - - 0 1',
            arrows: ['d3d6', 'c7d6']
          },
          { kind: 'move', ask: 'Swap the queens.', fen: '6k1/2p2ppp/3q4/8/8/3Q4/5PPP/3R2K1 w - - 0 1', answers: ['d3d6'], why: 'With the queens gone, your extra rook decides the game.' },
          {
            kind: 'choice',
            ask: 'Careful at the end. It is Black\'s move, and Black has no legal move. What is this?',
            fen: '7k/5Q2/8/8/8/8/8/K7 b - - 0 1',
            options: ['Checkmate', 'A draw'],
            answer: 1,
            why: 'The king is not in check, so this is stalemate. Always leave them a move until you can give check.'
          }
        ]
      },
      {
        id: 'endgame',
        name: 'Simple endgames',
        line: 'King up, pawns go',
        steps: [
          {
            kind: 'show',
            text: 'With few pieces left, checkmate is unlikely, so your <b>king comes out to fight</b>. Walk it in front of your pawn to clear the way.',
            fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
            arrows: ['e6f6', 'e6d6']
          },
          { kind: 'move', ask: 'Step aside with your king so that the pawn can advance.', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', answers: ['e6d6', 'e6f6'], why: 'Your king now guards the squares the pawn needs.' },
          { kind: 'move', ask: 'Their king is too far away. Run!', fen: '8/5k2/8/P7/8/8/8/6K1 w - - 0 1', answers: ['a5a6'], why: 'The pawn needs three moves, and the king needs more.' },
          { kind: 'move', ask: 'Finish the job.', fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', answers: ['e7e8q'], why: 'A pawn that reaches the last row becomes a queen.' }
        ]
      }
    ]
  }
];

export const LESSONS = LESSON_GROUPS.flatMap(g => g.lessons);

export const RULES: { name: string; text: string }[] = [
  { name: 'Castling', text: 'Move the king two squares towards a rook, and the rook hops over it. Neither may have moved before. The squares between them must be empty, and the king can\'t be in check, pass through check or land in check.' },
  { name: 'Promotion', text: 'A pawn that reaches the last row becomes a queen, rook, bishop or knight. Choose the queen almost every time.' },
  { name: 'En passant', text: 'If a pawn moves two squares and lands beside your pawn, you may capture it as if it had moved one. You must do it on your very next move.' },
  { name: 'Stalemate', text: 'If the player to move has no legal move and is not in check, the game is a draw.' },
  { name: 'Other draws', text: 'The game is also a draw if the same position comes up three times, if fifty moves pass with no capture or pawn move, or if neither side has enough pieces to give checkmate.' }
];
