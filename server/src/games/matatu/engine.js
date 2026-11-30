/**
 * Matatu (Ugandan shedding card game) — pure rules engine.
 * No I/O, no sockets: pure state in, new state out.
 *
 * Deck: standard 52 cards. Ranks: 2..10, J, Q, K, A. Suits: ♠ ♥ ♦ ♣.
 *
 * Core rules implemented (common Ugandan house rules):
 *  - Each player starts with 5 cards; match pile starts with 1 card.
 *  - A card can be played if it matches the pile's rank OR suit (or is an 8).
 *  - 8 is the "jump any card": can always be played, and the player picks a suit.
 *  - Special ranks (played while their effect is pending):
 *      1/A = skip the next player's turn
 *      J   = next player draws 2 cards and is skipped
 *      K   = "kampala": everyone else draws 1 card, play continues with the same player
 *      Q   = reverses direction of play (in 2-player: acts like a skip)
 *  - If you cannot play, you draw 1 card; if it is playable you may play it immediately,
 *    otherwise your turn ends.
 *  - First player to shed all cards wins.
 *  - A player may always choose to draw even if they hold a playable card.
 */

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

// ---------------------------------------------------------------------------
// Deck helpers
// ---------------------------------------------------------------------------

function buildDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (const r of RANKS) {
      deck.push({ suit: s, rank: r });
    }
  }
  // Fisher-Yates
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function cardId(card) {
  return card ? `${card.rank}${card.suit}` : null;
}

function sameCard(a, b) {
  return a && b && a.rank === b.rank && a.suit === b.suit;
}

// ---------------------------------------------------------------------------
// Game creation
// ---------------------------------------------------------------------------

function newGame(playerIds, options = {}) {
  const handSize = options.handSize || 5;
  const deck = buildDeck();

  const hands = {};
  for (const pid of playerIds) {
    hands[pid] = deck.splice(0, handSize);
  }

  // Draw pile starts with the rest; first card for the match pile.
  // Avoid starting on an 8 (would force immediate suit pick) for simplicity.
  let first;
  const idx = deck.findIndex((c) => c.rank !== '8');
  first = deck.splice(idx === -1 ? 0 : idx, 1)[0];

  const state = {
    playerIds: [...playerIds],
    hands,
    drawPile: deck,
    matchPile: [first],
    activeSuit: first.suit,
    activeRank: first.rank,
    turnIndex: 0,
    direction: 1,
    // pending penalty for the next player (e.g. from J = +2)
    pendingDraws: 0,
    pendingSkip: false,
    // set when an 8 is played and awaiting a suit choice
    awaitingSuitPick: false,
    // "kampala" (K) moment: after everyone draws, same player continues
    lastEvent: null,
    winner: null,
    log: [`Game started. First card: ${cardId(first)}`],
  };

  return state;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

function currentPlayer(state) {
  return state.playerIds[state.turnIndex];
}

function topCard(state) {
  return state.matchPile[state.matchPile.length - 1];
}

function canPlay(state, card) {
  if (state.awaitingSuitPick) return false;
  if (card.rank === '8') return true; // jump-any card
  const top = topCard(state);
  return card.rank === state.activeRank || card.suit === state.activeSuit;
}

function playableCards(state, playerId) {
  return state.hands[playerId].filter((c) => canPlay(state, c));
}

function viewFor(state, viewerId) {
  // Hide other players' hands; only show counts.
  const others = {};
  for (const pid of state.playerIds) {
    if (pid !== viewerId) others[pid] = state.hands[pid].length;
  }
  return {
    playerIds: state.playerIds,
    yourHand: state.hands[viewerId] ? [...state.hands[viewerId]] : [],
    others,
    drawPileSize: state.drawPile.length,
    topCard: topCard(state),
    activeSuit: state.activeSuit,
    activeRank: state.activeRank,
    turnPlayerId: currentPlayer(state),
    direction: state.direction,
    awaitingSuitPick: state.awaitingSuitPick,
    pendingDraws: state.pendingDraws,
    winner: state.winner,
    lastEvent: state.lastEvent,
    log: state.log.slice(-30),
  };
}

// ---------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------

function drawFrom(state, pid, count) {
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      // Recycle match pile (keep the top card)
      const top = state.matchPile.pop();
      state.drawPile = state.matchPile.reverse();
      state.matchPile = [top];
      if (state.drawPile.length === 0) break; // truly out of cards
    }
    state.hands[pid].push(state.drawPile.pop());
  }
}

function advanceTurn(state, steps = 1) {
  const n = state.playerIds.length;
  state.turnIndex = (state.turnIndex + steps * state.direction + n * 100) % n;
}

function applyRankEffect(state, card, playedBy) {
  const n = state.playerIds.length;
  switch (card.rank) {
    case 'A':
    case '1':
      // skip next player
      advanceTurn(state, 2);
      state.log.push(`A played — next player skipped.`);
      state.lastEvent = { type: 'skip', by: playedBy };
      break;
    case 'J':
      // next player draws 2 and is skipped
      state.pendingDraws += 2;
      state.pendingSkip = true;
      advanceTurn(state, 2);
      state.log.push(`J played — next player draws 2 and is skipped.`);
      state.lastEvent = { type: 'draw2', by: playedBy };
      break;
    case 'K':
      // kampala: everyone else draws 1
      for (const pid of state.playerIds) {
        if (pid !== playedBy) drawFrom(state, pid, 1);
      }
      // same player keeps the turn
      state.log.push(`K (kampala) played — all opponents draw 1.`);
      state.lastEvent = { type: 'kampala', by: playedBy };
      break;
    case 'Q':
      if (n === 2) {
        advanceTurn(state, 2);
        state.log.push(`Q played — reversed (2 players: acts as skip).`);
      } else {
        state.direction = -state.direction;
        advanceTurn(state, 1);
        state.log.push(`Q played — direction reversed.`);
      }
      state.lastEvent = { type: 'reverse', by: playedBy };
      break;
    default:
      advanceTurn(state, 1);
  }
}

function playCard(state, playerId, card, suitChoice) {
  if (state.winner) return { error: 'Game is over' };
  if (currentPlayer(state) !== playerId) return { error: 'Not your turn' };
  if (state.awaitingSuitPick) return { error: 'Choose a suit first' };

  const hand = state.hands[playerId];
  const idx = hand.findIndex((c) => sameCard(c, card));
  if (idx === -1) return { error: 'Card not in your hand' };

  if (!canPlay(state, card)) {
    return { error: `Card does not match rank or suit (need ${state.activeRank} or ${state.activeSuit})` };
  }

  const played = hand.splice(idx, 1)[0];
  state.matchPile.push(played);
  state.activeRank = played.rank;
  state.activeSuit = played.suit;
  state.log.push(`${playerId} played ${cardId(played)}`);

  // Win check
  if (hand.length === 0) {
    state.winner = playerId;
    state.log.push(`${playerId} shed all cards — WINNER!`);
    state.lastEvent = { type: 'win', by: playerId };
    return { state };
  }

  // 8 = jump any: player must pick a suit
  if (played.rank === '8') {
    const suit = suitChoice || null;
    if (suit && SUITS.includes(suit)) {
      state.activeSuit = suit;
      state.log.push(`${playerId} picked ${suit} as the suit.`);
      advanceTurn(state, 1);
      state.lastEvent = { type: 'eight', by: playerId, suit };
    } else {
      state.awaitingSuitPick = true;
      state.lastEvent = { type: 'awaitSuit', by: playerId };
      return { state, needsSuitPick: true };
    }
  } else {
    applyRankEffect(state, played, playerId);
  }

  // Apply pending penalties if the next player now must draw (handled on their turn start)
  return { state };
}

function chooseSuit(state, playerId, suit) {
  if (!state.awaitingSuitPick) return { error: 'No suit pick pending' };
  if (currentPlayer(state) !== playerId) return { error: 'Not your turn' };
  if (!SUITS.includes(suit)) return { error: 'Invalid suit' };
  state.activeSuit = suit;
  state.awaitingSuitPick = false;
  state.log.push(`${playerId} picked ${suit} as the suit.`);
  advanceTurn(state, 1);
  return { state };
}

/**
 * Called at the START of a player's turn: applies any pending draw penalties
 * accumulated from J / K before they can act.
 */
function beginTurn(state, playerId) {
  if (state.winner) return { error: 'Game is over' };
  if (currentPlayer(state) !== playerId) return { error: 'Not your turn' };

  let drew = 0;
  if (state.pendingDraws > 0) {
    drew = state.pendingDraws;
    drawFrom(state, playerId, drew);
    state.pendingDraws = 0;
    state.log.push(`${playerId} drew ${drew} penalty card(s).`);
  }
  if (state.pendingSkip) {
    state.pendingSkip = false;
    advanceTurn(state, 1);
    state.log.push(`${playerId} was skipped.`);
    return { state, skipped: true };
  }
  return { state, drew };
}

function drawCard(state, playerId) {
  if (state.winner) return { error: 'Game is over' };
  if (currentPlayer(state) !== playerId) return { error: 'Not your turn' };
  if (state.awaitingSuitPick) return { error: 'Choose a suit first' };

  drawFrom(state, playerId, 1);
  state.log.push(`${playerId} drew a card.`);

  // If the drawn card is playable, the player may still play it this turn
  const drawn = state.hands[playerId][state.hands[playerId].length - 1];
  if (canPlay(state, drawn)) {
    state.lastEvent = { type: 'drewPlayable', by: playerId };
    return { state, drewPlayable: true };
  }

  advanceTurn(state, 1);
  return { state };
}

// ---------------------------------------------------------------------------
// ELO
// ---------------------------------------------------------------------------

function expectedScore(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

/**
 * Standard ELO update, K=32.
 * winnerId and playerIds: [{id, rating}], returns map id -> newRating
 */
function updateElo(players, winnerId) {
  const K = 32;
  const out = {};
  for (const p of players) {
    // each player's score vs every opponent, averaged
    let delta = 0;
    let count = 0;
    for (const o of players) {
      if (o.id === p.id) continue;
      const expected = expectedScore(p.rating, o.rating);
      const actual = p.id === winnerId ? 1 : 0;
      delta += K * (actual - expected);
      count++;
    }
    out[p.id] = Math.round(p.rating + (count ? delta / count : 0));
  }
  return out;
}

module.exports = {
  SUITS,
  RANKS,
  newGame,
  playCard,
  chooseSuit,
  drawCard,
  beginTurn,
  canPlay,
  playableCards,
  viewFor,
  currentPlayer,
  topCard,
  cardId,
  updateElo,
};
