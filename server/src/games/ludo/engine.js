/**
 * Ludo engine — pure rules, no I/O.
 *
 * Board: standard 52-square path + 6 safe "home-stretch" squares per color.
 * Players: 2–4. Colors assigned in order: RED, GREEN, YELLOW, BLUE.
 * Each player has 4 pieces that start in their YARD (off-board, position=-1).
 *
 * Positions:
 *   -1          = yard (not yet entered)
 *    0–51        = main track (shared, 0 = RED start, etc.)
 *   100–105      = red home stretch
 *   200–205      = green home stretch
 *   300–305      = yellow home stretch
 *   400–405      = blue home stretch
 *   999          = home (finished)
 *
 * Entry squares: RED=0, GREEN=13, YELLOW=26, BLUE=39
 * Safe squares (no capture): 0,8,13,21,26,34,39,47 (all entry + midpoints)
 * Home stretch entry: RED=50, GREEN=11, YELLOW=24, BLUE=37
 *   (the piece moves off the main track into the stretch at these squares)
 *
 * Turn flow:
 *   1. Roll dice (1–6).
 *   2. If roll=6: may bring a piece out of yard OR move; then roll again (bonus).
 *   3. If all pieces in yard and roll≠6: turn ends, no move.
 *   4. Landing on opponent: send it back to yard (unless safe square).
 *   5. Land on own piece: form a "block" (opponents cannot pass).
 *   6. All 4 pieces reach home → player wins.
 */

const COLORS = ['red', 'green', 'yellow', 'blue'];

// Entry squares on the main ring (0–51)
const ENTRY = { red: 0, green: 13, yellow: 26, blue: 39 };

// Square just before the home stretch
const STRETCH_ENTRY = { red: 50, green: 11, yellow: 24, blue: 37 };

// Home-stretch base index
const STRETCH_BASE = { red: 100, green: 200, yellow: 300, blue: 400 };

// Safe squares on the main ring
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// Home position
const HOME = 999;

const RING_SIZE = 52;

// ─── helpers ──────────────────────────────────────────────────────────────────

function rollDice() {
  return Math.floor(Math.random() * 6) + 1;
}

function isHomeStretch(pos, color) {
  const base = STRETCH_BASE[color];
  return pos >= base && pos < base + 6;
}

function isMain(pos) {
  return pos >= 0 && pos < RING_SIZE;
}

/**
 * Advance a piece from its current position by `steps` for `color`.
 * Returns new position, or null if the move is invalid (overshoot home).
 */
function advancePos(pos, color, steps) {
  if (pos === HOME) return null; // already home

  const base = STRETCH_BASE[color];
  const stretchEntry = STRETCH_ENTRY[color];

  // In the home stretch
  if (isHomeStretch(pos, color)) {
    const stretchIdx = pos - base; // 0–5
    const newStretch = stretchIdx + steps;
    if (newStretch === 5) return HOME;      // exactly home
    if (newStretch > 5)  return null;       // overshoot — invalid
    return base + newStretch;
  }

  // In the yard
  if (pos === -1) return null; // must roll 6 to leave yard

  // On the main ring
  const entryPoint = ENTRY[color];
  // Distance from entry point, going forward
  const distFromEntry = (pos - entryPoint + RING_SIZE) % RING_SIZE;
  const newDist = distFromEntry + steps;

  if (newDist < RING_SIZE - 1) {
    // Still on main ring
    return (entryPoint + newDist) % RING_SIZE;
  } else {
    // Entering or traversing the home stretch
    // The home stretch starts after STRETCH_ENTRY for this color
    // A piece reaches stretch when distFromEntry passes (stretchEntry - entryPoint + RING_SIZE) % RING_SIZE
    const distToStretch = (stretchEntry - entryPoint + RING_SIZE) % RING_SIZE + 1;
    const stepsIntoStretch = newDist - distToStretch;
    if (stepsIntoStretch < 0) {
      // Not yet at stretch
      return (entryPoint + newDist) % RING_SIZE;
    }
    if (stepsIntoStretch === 5) return HOME;
    if (stepsIntoStretch > 5)  return null;
    return base + stepsIntoStretch;
  }
}

function allHome(pieces) {
  return pieces.every(p => p === HOME);
}

// ─── game creation ────────────────────────────────────────────────────────────

function newGame(playerIds) {
  const n = playerIds.length;
  if (n < 2 || n > 4) throw new Error('Ludo needs 2–4 players');

  const colors = COLORS.slice(0, n);
  const colorOf = {};
  const pieces = {}; // color → [pos, pos, pos, pos]

  for (let i = 0; i < n; i++) {
    colorOf[playerIds[i]] = colors[i];
    pieces[colors[i]] = [-1, -1, -1, -1];
  }

  return {
    playerIds: [...playerIds],
    colorOf,
    pieces,
    turnIndex: 0,
    dice: null,         // current roll (null = not yet rolled this turn)
    bonusRoll: false,   // earned a re-roll (from 6)
    winner: null,
    log: [`Ludo started. Players: ${playerIds.join(', ')}`],
  };
}

// ─── queries ──────────────────────────────────────────────────────────────────

function currentPlayer(state) {
  return state.playerIds[state.turnIndex];
}

/** Returns all moves available for the current player given the current dice roll. */
function availableMoves(state) {
  const pid = currentPlayer(state);
  const color = state.colorOf[pid];
  const myPieces = state.pieces[color];
  const roll = state.dice;
  if (!roll) return [];

  const moves = [];

  for (let i = 0; i < 4; i++) {
    const pos = myPieces[i];
    if (pos === HOME) continue;

    if (pos === -1) {
      // Can only leave yard on a 6
      if (roll === 6) {
        moves.push({ pieceIndex: i, from: -1, to: ENTRY[color], type: 'enter' });
      }
    } else {
      const to = advancePos(pos, color, roll);
      if (to === null) continue; // overshoot

      // Check if occupied by own piece (can't stack further — already a block; still move)
      moves.push({ pieceIndex: i, from: pos, to, type: to === HOME ? 'home' : 'move' });
    }
  }

  return moves;
}

function viewFor(state, viewerId) {
  const turnPid = currentPlayer(state);
  return {
    playerIds: state.playerIds,
    colorOf: state.colorOf,
    pieces: state.pieces,
    turnPlayerId: turnPid,
    dice: state.dice,
    bonusRoll: state.bonusRoll,
    winner: state.winner,
    log: state.log.slice(-40),
    availableMoves: turnPid === viewerId ? availableMoves(state) : [],
  };
}

// ─── actions ─────────────────────────────────────────────────────────────────

function rollDiceAction(state, playerId) {
  if (state.winner) return { error: 'Game is over' };
  if (currentPlayer(state) !== playerId) return { error: 'Not your turn' };
  if (state.dice !== null) return { error: 'Already rolled — make your move' };

  const roll = rollDice();
  state.dice = roll;
  state.log.push(`${playerId} rolled a ${roll}`);

  // Check if no moves available
  const moves = availableMoves(state);
  if (moves.length === 0) {
    state.log.push(`${playerId} has no moves — skipping.`);
    state.dice = null;
    if (roll !== 6) {
      advanceTurn(state);
    }
    // If rolled 6 with no moves still: shouldn't happen (entering from yard), but skip
  }

  return { state, roll, moves: availableMoves(state) };
}

function movePiece(state, playerId, pieceIndex) {
  if (state.winner) return { error: 'Game is over' };
  if (currentPlayer(state) !== playerId) return { error: 'Not your turn' };
  if (state.dice === null) return { error: 'Roll the dice first' };

  const color = state.colorOf[playerId];
  const myPieces = state.pieces[color];
  const roll = state.dice;
  const moves = availableMoves(state);
  const move = moves.find(m => m.pieceIndex === pieceIndex);
  if (!move) return { error: 'Invalid move for this piece' };

  const from = move.from;
  const to = move.to;

  // Execute the move
  myPieces[pieceIndex] = to;

  if (to === HOME) {
    state.log.push(`${playerId}'s piece ${pieceIndex + 1} reached HOME!`);
  } else {
    state.log.push(`${playerId} moved piece ${pieceIndex + 1} from ${from} to ${to}`);
  }

  // Capture: check if any opponent piece is on `to` (non-safe main ring square)
  if (isMain(to) && !SAFE.has(to)) {
    for (const opColor of COLORS) {
      if (opColor === color) continue;
      const opPieces = state.pieces[opColor];
      if (!opPieces) continue;
      for (let j = 0; j < 4; j++) {
        if (opPieces[j] === to) {
          opPieces[j] = -1;
          const opId = state.playerIds[state.playerIds.findIndex(pid => state.colorOf[pid] === opColor)];
          state.log.push(`${playerId} captured ${opId}'s piece — sent back to yard!`);
        }
      }
    }
  }

  // Win check
  if (allHome(myPieces)) {
    state.winner = playerId;
    state.log.push(`${playerId} wins — all pieces home!`);
    return { state };
  }

  // Bonus roll on 6
  const earnedBonus = roll === 6;
  state.dice = null;

  if (earnedBonus) {
    state.bonusRoll = true;
    state.log.push(`${playerId} rolled a 6 — bonus roll!`);
  } else {
    state.bonusRoll = false;
    advanceTurn(state);
  }

  return { state, captured: false };
}

function advanceTurn(state) {
  const n = state.playerIds.length;
  state.turnIndex = (state.turnIndex + 1) % n;
  state.dice = null;
  state.bonusRoll = false;
}

// ─── ELO (shared with Matatu) ─────────────────────────────────────────────────

function updateElo(players, winnerId) {
  const K = 32;
  const out = {};
  for (const p of players) {
    let delta = 0, count = 0;
    for (const o of players) {
      if (o.id === p.id) continue;
      const exp = 1 / (1 + Math.pow(10, (o.rating - p.rating) / 400));
      const actual = p.id === winnerId ? 1 : 0;
      delta += K * (actual - exp);
      count++;
    }
    out[p.id] = Math.round(p.rating + (count ? delta / count : 0));
  }
  return out;
}

module.exports = {
  newGame, rollDiceAction, movePiece, availableMoves,
  currentPlayer, viewFor, updateElo,
  COLORS, ENTRY, SAFE, HOME, STRETCH_BASE,
};
