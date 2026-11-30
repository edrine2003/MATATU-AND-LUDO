/**
 * Chess engine — wraps chess.js with game state management.
 * chess.js handles all move validation, check/checkmate/stalemate detection.
 *
 * State shape:
 *   {
 *     fen: string,          // FEN string (source of truth)
 *     whiteId: string,      // userId playing white
 *     blackId: string,      // userId playing black
 *     turn: 'w'|'b',
 *     moves: Move[],        // history
 *     status: 'active'|'checkmate'|'stalemate'|'draw'|'resigned',
 *     winner: userId|null,
 *     drawOffer: userId|null,  // who offered a draw
 *     log: string[],
 *   }
 */
const { Chess } = require('chess.js');

function newGame(whiteId, blackId, timeControl = null) {
  const chess = new Chess()
  // timeControl: null | { minutes: number, incrementSecs: number }
  const baseMs = timeControl ? timeControl.minutes * 60 * 1000 : null
  return {
    fen: chess.fen(),
    whiteId,
    blackId,
    turn: 'w',
    moves: [],
    status: 'active',
    winner: null,
    drawOffer: null,
    timeControl: timeControl || null,
    // Remaining time in ms per color (null = untimed)
    timeLeft: baseMs ? { w: baseMs, b: baseMs } : null,
    // Timestamp (ms) when the current player's clock started ticking
    lastMoveAt: baseMs ? Date.now() : null,
    log: [`Game started. White: ${whiteId}, Black: ${blackId}${timeControl ? ` · ${timeControl.minutes}+${timeControl.incrementSecs}` : ''}`],
  }
}

function currentPlayer(state) {
  return state.turn === 'w' ? state.whiteId : state.blackId;
}

function colorOf(state, playerId) {
  if (playerId === state.whiteId) return 'w';
  if (playerId === state.blackId) return 'b';
  return null;
}

/** Returns all legal moves in verbose format for a given FEN. */
function legalMoves(fen) {
  const chess = new Chess(fen);
  return chess.moves({ verbose: true });
}

function makeMove(state, playerId, move) {
  if (state.status !== 'active') return { error: 'Game is not active' };
  if (currentPlayer(state) !== playerId) return { error: 'Not your turn' };

  const chess = new Chess(state.fen);
  const color = colorOf(state, playerId);
  if (chess.turn() !== color) return { error: 'Not your turn (color mismatch)' };

  let result;
  try {
    // move can be { from, to, promotion } or SAN string
    result = chess.move(move);
  } catch {
    result = null;
  }

  if (!result) return { error: 'Illegal move' };

  // ── Clock update ──────────────────────────────────────────────────────────
  if (state.timeLeft && state.lastMoveAt) {
    const elapsed = Date.now() - state.lastMoveAt
    const color = state.turn // color BEFORE the move
    state.timeLeft[color] -= elapsed
    if (state.timeLeft[color] <= 0) {
      state.timeLeft[color] = 0
      state.status = 'timeout'
      state.winner = color === 'w' ? state.blackId : state.whiteId
      state.log.push(`${playerId} ran out of time. ${state.winner} wins.`)
      return { state, san: result.san }
    }
    // Add increment
    if (state.timeControl?.incrementSecs) {
      state.timeLeft[color] += state.timeControl.incrementSecs * 1000
    }
    state.lastMoveAt = Date.now()
  }
  // ─────────────────────────────────────────────────────────────────────────

  state.fen = chess.fen();
  state.turn = chess.turn();
  state.moves.push(result);
  state.drawOffer = null; // any move cancels a draw offer
  state.log.push(`${playerId} played ${result.san}`);

  // Status checks
  if (chess.isCheckmate()) {
    state.status = 'checkmate';
    state.winner = playerId;
    state.log.push(`Checkmate! ${playerId} wins.`);
  } else if (chess.isStalemate()) {
    state.status = 'stalemate';
    state.winner = null;
    state.log.push('Stalemate — draw!');
  } else if (chess.isDraw()) {
    state.status = 'draw';
    state.winner = null;
    state.log.push('Draw!');
  } else if (chess.isCheck()) {
    state.log.push('Check!');
  }

  return { state, san: result.san };
}

function resign(state, playerId) {
  if (state.status !== 'active') return { error: 'Game is not active' };
  if (playerId !== state.whiteId && playerId !== state.blackId) return { error: 'Not in this game' };

  state.status = 'resigned';
  state.winner = playerId === state.whiteId ? state.blackId : state.whiteId;
  state.log.push(`${playerId} resigned. ${state.winner} wins.`);
  return { state };
}

function offerDraw(state, playerId) {
  if (state.status !== 'active') return { error: 'Game not active' };
  if (state.drawOffer === playerId) return { error: 'You already offered a draw' };
  state.drawOffer = playerId;
  state.log.push(`${playerId} offered a draw.`);
  return { state };
}

function acceptDraw(state, playerId) {
  if (!state.drawOffer) return { error: 'No draw offer pending' };
  if (state.drawOffer === playerId) return { error: 'You cannot accept your own draw offer' };
  state.status = 'draw';
  state.winner = null;
  state.drawOffer = null;
  state.log.push('Draw agreed.');
  return { state };
}

function declineDraw(state, playerId) {
  if (!state.drawOffer) return { error: 'No draw offer' };
  state.drawOffer = null;
  state.log.push(`${playerId} declined the draw.`);
  return { state };
}

function viewFor(state, viewerId) {
  const color = colorOf(state, viewerId);
  const chess = new Chess(state.fen);
  // Current live time (account for time already elapsed since lastMoveAt)
  let liveTimeLeft = state.timeLeft ? { ...state.timeLeft } : null
  if (liveTimeLeft && state.lastMoveAt && state.status === 'active') {
    const elapsed = Date.now() - state.lastMoveAt
    liveTimeLeft[state.turn] = Math.max(0, liveTimeLeft[state.turn] - elapsed)
  }
  return {
    fen: state.fen,
    whiteId: state.whiteId,
    blackId: state.blackId,
    yourColor: color,
    turn: state.turn,
    turnPlayerId: currentPlayer(state),
    isYourTurn: currentPlayer(state) === viewerId,
    legalMoves: color === state.turn ? chess.moves({ verbose: true }) : [],
    moveHistory: state.moves.map(m => m.san),
    status: state.status,
    winner: state.winner,
    drawOffer: state.drawOffer,
    isInCheck: chess.isCheck(),
    timeControl: state.timeControl,
    timeLeft: liveTimeLeft,
    log: state.log.slice(-40),
  };
}

function updateElo(players, winnerId) {
  const K = 32;
  const out = {};
  for (const p of players) {
    let delta = 0, count = 0;
    for (const o of players) {
      if (o.id === p.id) continue;
      const exp = 1 / (1 + Math.pow(10, (o.rating - p.rating) / 400));
      const actual = winnerId === null ? 0.5 : p.id === winnerId ? 1 : 0;
      delta += K * (actual - exp);
      count++;
    }
    out[p.id] = Math.round(p.rating + (count ? delta / count : 0));
  }
  return out;
}

module.exports = { newGame, makeMove, resign, offerDraw, acceptDraw, declineDraw, viewFor, currentPlayer, legalMoves, updateElo };
