/* The lessons, in the order to take them. Every position and answer here is checked against the rules and Stockfish by test/lessons.test.ts. */

import type { DrillId } from './drills.ts';

export interface Show {
  kind: 'show';
  text: string;
  fen: string;
  /** Whose side of the board you sit on. White unless given. */
  view?: 'b';
  /** Arrows such as "f3c6". */
  arrows?: string[];
  /** Squares to ring. */
  squares?: string[];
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
  /** A won position in FINISHES that practises it better than a drill. */
  finish?: string;
  steps: Step[];
}

export const LESSON_GROUPS: { name: string; lessons: Lesson[] }[] = [
  {
    name: 'Keep your pieces',
    lessons: [
      {
        id: 'worth',
        name: 'What pieces are worth',
        line: 'Pawn\u00a01, knight\u00a03, bishop\u00a03, rook\u00a05, queen\u00a09',
        drill: 'free',
        steps: [
          {
            kind: 'tap',
            ask: 'Every square has a name. Letters go across and numbers go up. Tap the knight on f3.',
            fen: '4k3/8/2n2n2/8/8/2N2N2/8/4K3 w - - 0 1',
            answers: ['f3'],
            why: 'Column f, row 3. The coach will use these names.',
            hint: 'Find the letter f along the bottom, then go up to row 3.'
          },
          {
            kind: 'show',
            text: 'A <b>pawn</b> is worth 1. A <b>knight</b> or <b>bishop</b> is worth 3. A <b>rook</b> is worth 5, and the <b>queen</b> 9. Use these numbers to judge every trade.',
            fen: '7k/8/8/8/PNBRQ3/8/8/6K1 w - - 0 1'
          },
          {
            kind: 'choice',
            ask: 'You take a bishop, and their pawn takes your rook. Is that a good trade?',
            fen: '6k1/5ppp/4p3/3b4/8/8/5PPP/3R2K1 w - - 0 1',
            arrows: ['d1d5', 'e6d5'],
            options: ['Yes', 'No'],
            answer: 1,
            why: 'You get 3 and give 5.', hint: 'A bishop is worth 3. What is a rook worth?'
          },
          {
            kind: 'move',
            ask: 'Your knight can take two pieces. Take the one worth more.',
            fen: '7k/2r2ppp/5n2/3N4/8/8/5PPP/6K1 w - - 0 1',
            answers: ['d5c7'],
            why: 'The rook is worth 5 and nothing guards it.', hint: 'A rook is worth 5 and a knight 3.'
          }
        ]
      },
      {
        id: 'loose',
        name: 'Loose pieces',
        line: 'Loose pieces get taken',
        drill: 'safe',
        steps: [
          {
            kind: 'show',
            text: 'A piece is <b>loose</b> when no teammate guards it. Here the black knight is loose, and your bishop is aiming at it.',
            fen: '6k1/5ppp/2n5/8/8/5B2/5PPP/6K1 w - - 0 1',
            arrows: ['f3c6']
          },
          { kind: 'move', ask: 'Your queen can take two pieces. Only one is loose. Take it.', fen: '6k1/2p2ppp/3b4/8/2n5/3Q4/5PPP/6K1 w - - 0 1', answers: ['d3c4'], why: 'Nothing guards the knight. The pawn on c7 guards the bishop.', hint: 'Look for the piece that no black teammate guards.' },
          {
            kind: 'tap',
            ask: 'Now look at your own side. Tap the white piece that is loose and under attack.',
            fen: '4r1k1/5ppp/8/8/4N3/8/5PPP/3R2K1 w - - 0 1',
            answers: ['e4'],
            why: 'The rook on e8 attacks your knight, and nothing guards it.', hint: 'Follow the black rook down its column.'
          }
        ]
      },
      {
        id: 'answers',
        name: 'Four ways to save a piece',
        line: 'Take, block, guard, run',
        drill: 'safe',
        steps: [
          {
            kind: 'show',
            text: 'Your knight is attacked. You can <b>take</b> the attacker, <b>block</b> its path, <b>guard</b> the piece, or <b>run</b>. Check them in that order.',
            fen: '4r1k1/5ppp/8/8/4N3/8/5PPP/3R2K1 w - - 0 1',
            arrows: ['e8e4']
          },
          {
            kind: 'move',
            ask: 'Their bishop attacks your queen. Take it for free.',
            fen: 'r2qkbnr/ppp2ppp/2np4/4p3/2B1P1b1/7P/PPPP1PP1/RNBQK1NR w KQkq - 1 5',
            answers: ['h3g4', 'd1g4'],
            why: 'Nothing guards the bishop.',
            hint: 'The bishop is on g4. What can reach it?'
          },
          {
            kind: 'move',
            ask: 'You are Black and in check. Block with a pawn that also attacks the bishop.',
            fen: 'rnbqkbnr/ppp2ppp/3p4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 3',
            view: 'b',
            answers: ['c7c6'],
            why: 'One move, two jobs.',
            hint: 'Put a pawn on c6.'
          },
          {
            kind: 'move',
            ask: 'Guard the knight with a pawn.',
            fen: '4r1k1/5ppp/8/8/4N3/8/5PPP/3R2K1 w - - 0 1',
            answers: ['f2f3'],
            why: 'If the rook takes your knight, your pawn takes the rook.',
            hint: 'A pawn guards the squares diagonally in front of it.'
          }
        ]
      },
      {
        id: 'count',
        name: 'Counting trades',
        line: 'Count before you capture',
        drill: 'count',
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
            why: 'You won a pawn worth 1 and lost a knight worth 3.', hint: 'You win 1, then you lose a knight worth 3.'
          },
          {
            kind: 'choice',
            ask: 'You attack the knight twice. A pawn guards it once. Take it?',
            fen: '6k1/5ppp/3p4/4n3/8/5N2/1B3PPP/6K1 w - - 0 1',
            arrows: ['f3e5', 'b2e5', 'd6e5'],
            options: ['Take', 'Leave'],
            answer: 0,
            why: 'You win a knight, lose a knight, then win a pawn. You are 1 ahead.', hint: 'Follow all three arrows: knight takes, pawn takes, bishop takes.'
          },
          {
            kind: 'choice',
            ask: 'Your queen can take a guarded rook. Take it?',
            fen: '6k1/2p2ppp/3r4/8/8/3Q4/5PPP/6K1 w - - 0 1',
            arrows: ['d3d6', 'c7d6'],
            options: ['Take', 'Leave'],
            answer: 1,
            why: 'You would win 5 and lose 9.', hint: 'A rook is 5. What do you lose when the pawn takes back?'
          }
        ]
      },
      {
        id: 'routine',
        name: 'Threat? Check or capture? Safe?',
        line: 'Threat? Check or capture? Safe?',
        drill: 'blunder',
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
            why: 'You saw what they wanted before making your own plan.', hint: 'Guard f7 again, or block the queen.'
          },
          {
            kind: 'show',
            text: 'Next, <b>Check or capture?</b> Look at every check, every capture and every threat. Last, <b>Safe?</b> Check what they can take after your move.',
            fen: '6k1/5ppp/8/1q6/8/2N5/5PPP/6K1 w - - 0 1',
            arrows: ['c3b5']
          },
          { kind: 'move', ask: 'Is there a check or a capture that wins something?', fen: '6k1/5ppp/8/1q6/8/2N5/5PPP/6K1 w - - 0 1', answers: ['c3b5'], why: 'A capture that wins a queen.', hint: 'Which capture wins the most?' }
        ]
      }
    ]
  },
  {
    name: 'Checkmate',
    lessons: [
      {
        id: 'mates',
        name: 'Basic checkmates',
        line: 'Take away every escape',
        drill: 'mate',
        steps: [
          {
            kind: 'show',
            text: 'Checkmate needs two jobs: one piece <b>gives check</b> and something <b>covers the escape squares</b>. The rook on a7 already covers the whole seventh row.',
            fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1',
            arrows: ['a7h7', 'b1b8']
          },
          { kind: 'move', ask: 'Give checkmate with the other rook.', fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1', answers: ['b1b8'], why: 'One rook checks and the other covers the way out.', hint: 'Go all the way up to the last row.' },
          { kind: 'move', ask: 'Give checkmate with the queen. Your king can protect her.', fen: '7k/8/5K2/6Q1/8/8/8/8 w - - 0 1', answers: ['g5g7'], why: 'The king guards the queen, so she can stand right next to theirs.', hint: 'Put her right in front of their king, next to yours.' },
          {
            kind: 'move',
            ask: 'The queen and bishop work together. Give checkmate.',
            fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
            answers: ['h5f7'],
            why: 'The bishop guards the queen, so the king can\'t take her.', hint: 'Look at the pawn next to their king that both of them attack.'
          }
        ]
      },
      {
        id: 'two-rooks',
        name: 'Checkmate with two rooks',
        line: 'Take turns, one row at a time',
        drill: 'mate',
        finish: 'two-rooks',
        steps: [
          {
            kind: 'show',
            text: 'Two rooks push a king to the edge like a <b>ladder</b>. One rook holds a row. The other gives check on the next one.',
            fen: '8/8/8/4k3/R7/1R6/8/6K1 w - - 0 1',
            arrows: ['a4h4', 'b3b5']
          },
          {
            kind: 'move',
            ask: 'The rook on a4 holds row 4. Give check on row 5.',
            fen: '8/8/8/4k3/R7/1R6/8/6K1 w - - 0 1',
            answers: ['b3b5'],
            why: 'Their king has to go up a row.',
            hint: 'Move the lower rook past the other one.'
          },
          {
            kind: 'move',
            ask: 'Now the other rook. Check on the next row.',
            fen: '8/8/4k3/1R6/R7/8/8/6K1 w - - 0 1',
            answers: ['a4a6'],
            why: 'The rooks take turns.',
            hint: 'The king is on row 6.'
          },
          {
            kind: 'move',
            ask: 'Their king attacks your rook. Slide it far away along its row.',
            fen: '2k5/1R6/R7/8/8/8/8/6K1 w - - 0 1',
            answers: ['b7h7', 'b7g7', 'b7f7'],
            why: "It still holds row 7, and the king can't reach it.",
            hint: 'Stay on row 7 and go to the far side.'
          },
          {
            kind: 'move',
            ask: 'Finish it.',
            fen: '2k5/7R/6R1/8/8/8/8/6K1 w - - 0 1',
            answers: ['g6g8'],
            why: 'Row 8 is checked and row 7 is held.',
            hint: 'Give check on the last row.'
          }
        ]
      },
      {
        id: 'queen-mate',
        name: 'Checkmate with the queen',
        line: 'Trap him, walk your king up, finish',
        drill: 'mate',
        finish: 'queen',
        steps: [
          {
            kind: 'show',
            text: "A queen can't give checkmate alone. She <b>traps the king</b> on the edge, then <b>your king walks up</b> to help.",
            fen: '7k/4Q3/8/8/8/8/8/K7 w - - 0 1',
            arrows: ['e7h7', 'a1b2']
          },
          {
            kind: 'move',
            ask: 'The black king is stuck on the last row. Bring your king closer.',
            fen: '7k/4Q3/8/8/8/8/8/K7 w - - 0 1',
            answers: ['a1b2', 'a1a2', 'a1b1'],
            why: 'Your queen stays put and keeps him trapped.',
            hint: 'Leave the queen where she is. Move your king.'
          },
          {
            kind: 'choice',
            ask: 'Your queen goes to b6. What happens?',
            fen: 'k7/8/8/8/1Q6/8/8/K7 w - - 0 1',
            arrows: ['b4b6'],
            options: ['Checkmate', 'A draw'],
            answer: 1,
            why: 'No check and no legal move. That is stalemate.',
            hint: 'Would the king be in check?'
          },
          {
            kind: 'move',
            ask: 'Give checkmate.',
            fen: 'k7/2Q5/1K6/8/8/8/8/8 w - - 0 1',
            answers: ['c7a7', 'c7b7', 'c7c8', 'c7d8'],
            why: 'Your king guards the way out.',
            hint: 'Your king covers a7 and b7. Give check.'
          },
          {
            kind: 'move',
            ask: 'A rook can do it too. Give checkmate.',
            fen: '4k3/8/4K3/8/8/8/8/R7 w - - 0 1',
            answers: ['a1a8'],
            why: 'The kings face each other, so yours covers the way out.',
            hint: 'Go to the last row.'
          }
        ]
      },
      {
        id: 'backrank',
        name: 'Back-row checkmate',
        line: 'Open a window',
        drill: 'mate',
        steps: [
          {
            kind: 'show',
            text: 'After castling, your own pawns can shut your king in. A rook or queen on the <b>back row</b> is then checkmate.',
            fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
            arrows: ['d1d8']
          },
          { kind: 'move', ask: 'Give checkmate on the back row.', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', answers: ['d1d8'], why: 'The pawns on f7, g7 and h7 block their own king.', hint: 'Go all the way up the open column.' },
          {
            kind: 'move',
            ask: 'Now the rook on d8 threatens you. Open a window with the pawn on the edge.',
            fen: '3r2k1/5ppp/8/8/4N3/8/5PPP/6K1 w - - 0 1',
            answers: ['h2h3', 'h2h4'],
            why: 'Your king can step out, so the check on d1 is no longer checkmate.', hint: 'Use the pawn on h2.'
          }
        ]
      },
      {
        id: 'free',
        name: 'Is it really free?',
        line: 'Free? Ask why',
        drill: 'free',
        steps: [
          {
            kind: 'choice',
            ask: 'The pawn on a5 has no guard. Take it?',
            fen: '3r2k1/5ppp/8/p7/8/8/5PPP/R5K1 w - - 0 1',
            arrows: ['a1a5'],
            options: ['Take', 'Leave'],
            answer: 1,
            why: 'Your rook would leave the back row. Then rook to d1 is checkmate.',
            hint: 'What is your rook on a1 guarding?'
          },
          {
            kind: 'show',
            text: 'Your rook has a job: it <b>guards the back row</b>. Before you take something free, ask what your piece is leaving behind.',
            fen: '3r2k1/5ppp/8/R7/8/8/5PPP/6K1 b - - 0 1',
            arrows: ['d8d1']
          },
          {
            kind: 'move',
            ask: 'First give your king a way out.',
            fen: '3r2k1/5ppp/8/p7/8/8/5PPP/R5K1 w - - 0 1',
            answers: ['h2h3', 'h2h4', 'g2g3', 'g2g4', 'f2f3', 'f2f4', 'g1f1'],
            why: 'Now your rook is free to go hunting.',
            hint: 'Move a pawn in front of your king.'
          }
        ]
      }
    ]
  },
  {
    name: 'Start well',
    lessons: [
      {
        id: 'opening',
        name: 'The first ten moves',
        line: 'Centre, pieces, castle',
        drill: 'blunder',
        steps: [
          {
            kind: 'show',
            text: 'Do three jobs in the opening. Put a pawn in the <b>centre</b>, the four middle squares. Bring out your <b>knights and bishops</b>, then <b>castle</b>.',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            arrows: ['e2e4', 'g1f3', 'f1c4'],
            squares: ['d4', 'e4', 'd5', 'e5']
          },
          { kind: 'move', ask: 'Put a pawn in the centre, two squares forward.', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', answers: ['e2e4', 'd2d4'], why: 'It takes space and lets your pieces out.', hint: 'Move the pawn in front of your king or your queen.' },
          { kind: 'move', ask: 'Bring out a knight that attacks their pawn.', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', answers: ['g1f3'], why: 'A new piece and a threat in one move.', hint: 'Their pawn is on e5. Which knight can reach a square that attacks it?' },
          { kind: 'move', ask: 'Hide your king.', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', answers: ['e1g1'], why: 'Move the king two squares towards the rook to castle.', hint: 'Move the king two squares towards the rook on h1.' }
        ]
      },
      {
        id: 'scholar',
        name: 'Stop the four-move checkmate',
        line: 'Guard f7, then chase the queen',
        drill: 'threat',
        steps: [
          {
            kind: 'show',
            text: 'White often rushes the <b>queen and bishop</b> at f7, next to your king. You are Black. Meet each threat and you come out ahead.',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
            view: 'b',
            arrows: ['h5f7', 'c4f7']
          },
          {
            kind: 'move',
            ask: 'The queen attacks your pawn on e5. Guard it with a knight.',
            fen: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2',
            view: 'b',
            answers: ['b8c6'],
            why: 'The pawn is safe and a new piece is out.',
            hint: 'Which knight can reach c6?'
          },
          {
            kind: 'tap',
            ask: 'Which of your pawns do the queen and the bishop both attack?',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
            view: 'b',
            answers: ['f7'],
            why: 'Only your king guards it.',
            hint: 'Follow the bishop from c4 and the queen from h5. Where do they meet?'
          },
          {
            kind: 'move',
            ask: 'Block the queen and attack her with a pawn.',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
            view: 'b',
            answers: ['g7g6'],
            why: 'She has to move again.',
            hint: 'Which pawn can step between h5 and f7?'
          },
          {
            kind: 'move',
            ask: 'She threatens f7 again. Block her with a knight.',
            fen: 'r1bqkbnr/pppp1p1p/2n3p1/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 1 4',
            view: 'b',
            answers: ['g8f6'],
            why: 'You have two pieces out. White has moved the queen twice.',
            hint: 'She looks down the f column. Put a knight in it.'
          }
        ]
      },
      {
        id: 'black',
        name: 'Playing Black',
        line: 'Same three jobs',
        drill: 'blunder',
        steps: [
          {
            kind: 'move',
            ask: 'White starts with a centre pawn. Take your share of the centre.',
            fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
            view: 'b',
            answers: ['e7e5'],
            why: 'Now both sides hold the centre.',
            hint: 'Move the pawn in front of your king two squares.'
          },
          {
            kind: 'move',
            ask: 'Their knight attacks your pawn. Guard it with a new piece.',
            fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
            view: 'b',
            answers: ['b8c6'],
            why: 'One move, two jobs.',
            hint: 'Which knight can guard e5?'
          },
          {
            kind: 'move',
            ask: 'Bring out another piece towards the middle.',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
            view: 'b',
            answers: ['g8f6', 'f8c5'],
            why: 'You are nearly ready to castle.',
            hint: 'Your king side still has a knight and a bishop at home.'
          },
          {
            kind: 'move',
            ask: 'The knight and bishop both hit f7. Block the bishop with a pawn.',
            fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
            view: 'b',
            answers: ['d7d5'],
            why: "The bishop's path is closed, and your pawn attacks it.",
            hint: 'Put a pawn on d5.'
          },
          {
            kind: 'move',
            ask: 'White took your pawn, and now it attacks your knight. Move the knight so that it attacks their bishop.',
            fen: 'r1bqkb1r/ppp2ppp/2n2n2/3Pp1N1/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 0 5',
            view: 'b',
            answers: ['c6a5'],
            why: 'Your knight is safe, and their bishop has to deal with it.',
            hint: 'The bishop is on c4. Which knight square on the edge attacks it?'
          },
          {
            kind: 'move',
            ask: 'Hide your king.',
            fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 5',
            view: 'b',
            answers: ['e8g8'],
            why: 'All three jobs are done.',
            hint: 'Move the king two squares towards the rook on h8.'
          }
        ]
      }
    ]
  },
  {
    name: 'Win pieces',
    lessons: [
      {
        id: 'fork',
        name: 'Forks',
        line: 'One move, two targets',
        drill: 'fork',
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
            why: 'The king must move, then you take the rook.', hint: 'Which knight square attacks both e8 and a8?'
          },
          {
            kind: 'move',
            ask: 'Pawns can fork too. Attack two pieces with one pawn.',
            fen: '6k1/5ppp/2n1b3/8/3PP3/8/5PPP/6K1 w - - 0 1',
            answers: ['d4d5'],
            why: 'The pawn hits the knight and the bishop, and your other pawn guards it.', hint: 'A pawn attacks one square to each side in front of it.'
          }
        ]
      },
      {
        id: 'pin',
        name: 'Pins',
        line: 'Pinned pieces are stuck',
        drill: 'pin',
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
            why: 'It can\'t run away, so the pawn wins it.', hint: 'Push a pawn so that it attacks c6.'
          },
          {
            kind: 'tap',
            ask: 'Now you are the one who is pinned. Tap the white piece that is shielding your queen.',
            fen: 'r2q1rk1/ppp2ppp/2np1n2/2b1p2b/2B1P3/2PP1N1P/PP1N1PP1/R1BQ1RK1 w - - 1 9',
            answers: ['f3'],
            why: 'If that knight moves, the bishop on h5 takes your queen.', hint: 'Follow the bishop on h5 towards your queen.'
          }
        ]
      },
      {
        id: 'skewer',
        name: 'Look behind the piece',
        line: 'Look behind the piece',
        drill: 'mixed',
        steps: [
          {
            kind: 'show',
            text: 'Pieces often stand in a line. Attack the front one, and when it moves you <b>take what was behind it</b>.',
            fen: '4q3/8/8/4k3/8/8/6PP/R5K1 w - - 0 1',
            arrows: ['a1e1', 'e1e8']
          },
          {
            kind: 'move',
            ask: 'Check the king and win the queen behind it.',
            fen: '4q3/8/8/4k3/8/8/6PP/R5K1 w - - 0 1',
            answers: ['a1e1'],
            why: 'The king has to move, then you take the queen.',
            hint: 'The king and queen are both on the e column.'
          },
          {
            kind: 'move',
            ask: 'Same idea with a bishop.',
            fen: 'q7/8/2k5/8/8/8/4B1PP/6K1 w - - 0 1',
            answers: ['e2f3'],
            why: 'The king has to step off the diagonal.',
            hint: 'Which diagonal do the king and queen share?'
          },
          {
            kind: 'move',
            ask: 'Move the knight so that your rook gives check and the knight attacks the queen.',
            fen: '4k3/q4ppp/8/4N3/8/8/5PPP/4R1K1 w - - 0 1',
            answers: ['e5c6'],
            why: 'They must answer the check, so you win the queen.',
            hint: 'Which knight square attacks a7?'
          },
          {
            kind: 'move',
            ask: 'The knight guards the bishop on d5. Take the guard first.',
            fen: '6k1/5ppp/5n2/3b2B1/8/8/5PPP/3R2K1 w - - 0 1',
            answers: ['g5f6'],
            why: 'When the pawn takes back, your rook takes the bishop.',
            hint: 'Your bishop can take the knight.'
          }
        ]
      }
    ]
  },
  {
    name: 'Play the whole game',
    lessons: [
      {
        id: 'ahead',
        name: 'Winning when ahead',
        line: 'Up pieces? Swap pieces',
        drill: 'count',
        finish: 'queen-up',
        steps: [
          {
            kind: 'show',
            text: 'When you are ahead, <b>even swaps help you</b>. Fewer pieces means fewer ways for them to fight back. Here you have an extra rook.',
            fen: '6k1/2p2ppp/3q4/8/8/3Q4/5PPP/3R2K1 w - - 0 1',
            arrows: ['d3d6', 'c7d6']
          },
          { kind: 'move', ask: 'Swap the queens.', fen: '6k1/2p2ppp/3q4/8/8/3Q4/5PPP/3R2K1 w - - 0 1', answers: ['d3d6'], why: 'With the queens gone, your extra rook decides the game.', hint: 'Your queen can take theirs.' },
          {
            kind: 'choice',
            ask: 'Careful at the end. It is Black\'s move, and Black has no legal move. What is this?',
            fen: '7k/5Q2/8/8/8/8/8/K7 b - - 0 1',
            options: ['Checkmate', 'A draw'],
            answer: 1,
            why: 'The king is not in check, so this is stalemate. Always leave them a move until you can give check.', hint: 'Is the black king in check right now?'
          }
        ]
      },
      {
        id: 'plan',
        name: 'Making a plan',
        line: 'Wake your laziest piece',
        drill: 'mixed',
        steps: [
          {
            kind: 'show',
            text: 'Some positions have no threats and nothing to take. Then find your <b>laziest piece</b> and give it a better square. Rooks love a line with no pawns on it.',
            fen: '4r1k1/pp3ppp/2p5/8/8/2P5/PP3PPP/R5K1 w - - 0 1',
            arrows: ['a1d1']
          },
          { kind: 'move', ask: 'Put the rook on the open line next to the middle.', fen: '4r1k1/pp3ppp/2p5/8/8/2P5/PP3PPP/R5K1 w - - 0 1', answers: ['a1d1'], why: 'From d1 the rook looks all the way up the board.', hint: 'Which column near the middle has no pawns at all?' },
          {
            kind: 'tap',
            ask: 'Tap a white knight or bishop that has not moved yet.',
            fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7',
            answers: ['b1', 'c1'],
            why: 'With no threats to answer, wake one of these next.', hint: 'Look along your first row.'
          }
        ]
      },
      {
        id: 'endgame',
        name: 'Simple endgames',
        line: 'King up, pawns go',
        drill: 'mixed',
        finish: 'pawn',
        steps: [
          {
            kind: 'show',
            text: 'With few pieces left, checkmate is unlikely, so your <b>king comes out to fight</b>. Walk it in front of your pawn to clear the way.',
            fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
            arrows: ['e6f6', 'e6d6']
          },
          { kind: 'move', ask: 'Step aside with your king so that the pawn can advance.', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', answers: ['e6d6', 'e6f6'], why: 'Your king now guards the squares the pawn needs.', hint: 'Your king stands in the way. Move it to d6 or f6.' },
          { kind: 'move', ask: 'Their king is too far away. Run!', fen: '8/5k2/8/P7/8/8/8/6K1 w - - 0 1', answers: ['a5a6'], why: 'The pawn needs three moves, and the king needs more.', hint: 'Push the pawn.' },
          {
            kind: 'choice',
            ask: 'Black to move. Can their king catch the pawn?',
            fen: '8/8/8/P4k2/8/8/8/6K1 b - - 0 1',
            arrows: ['a5a8'],
            options: ['Yes', 'No'],
            answer: 1,
            why: 'Draw a square from the pawn to the last row. The king cannot step inside it, so the pawn wins the race.',
            hint: 'Count: the pawn needs three moves to become a queen.'
          },
          {
            kind: 'choice',
            ask: 'Now their king is one step closer. Can it catch the pawn?',
            fen: '8/8/8/P3k3/8/8/8/6K1 b - - 0 1',
            arrows: ['a5a8'],
            options: ['Yes', 'No'],
            answer: 0,
            why: 'King to d6 steps inside the square, and it gets there in time.',
            hint: 'Try king to d6, then race.'
          },
          { kind: 'move', ask: 'Finish the job.', fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', answers: ['e7e8q'], why: 'A pawn that reaches the last row becomes a queen.', hint: 'One more step.' }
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
