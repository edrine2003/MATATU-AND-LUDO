/**
 * Tournament engine — single-elimination bracket.
 *
 * Supports 4 or 8 players (powers of 2).
 * Each match is a single game of the chosen game type.
 * Advances winners through rounds until a champion is crowned.
 */

function nextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * Build a seeded bracket.
 * playerIds: array of participant user IDs (2–8).
 * Returns bracket with rounds and matches.
 */
function createBracket(playerIds, gameType) {
  const size = nextPow2(playerIds.length);
  // Pad with byes (null = bye — auto-advances)
  const seeds = [...playerIds];
  while (seeds.length < size) seeds.push(null); // byes

  const rounds = [];
  let roundSeeds = seeds;

  while (roundSeeds.length > 1) {
    const matches = [];
    for (let i = 0; i < roundSeeds.length; i += 2) {
      const p1 = roundSeeds[i];
      const p2 = roundSeeds[i + 1];
      const match = {
        id: `m${rounds.length}_${i / 2}`,
        player1: p1,
        player2: p2,
        winner: null,
        roomCode: null,
        status: 'pending', // pending | active | done
      };
      // Auto-advance byes
      if (p1 === null) { match.winner = p2; match.status = 'done'; }
      if (p2 === null) { match.winner = p1; match.status = 'done'; }
      matches.push(match);
    }
    rounds.push({ matches });
    // Next round's seeds are TBD (filled as matches complete)
    roundSeeds = new Array(matches.length).fill(null);
  }

  return {
    gameType,
    rounds,
    champion: null,
    currentRound: 0,
  };
}

/**
 * Returns matches in the current round that are ready to play
 * (both players known, no room assigned yet).
 */
function pendingMatches(bracket) {
  const round = bracket.rounds[bracket.currentRound];
  if (!round) return [];
  return round.matches.filter(m =>
    m.status === 'pending' && m.player1 !== null && m.player2 !== null
  );
}

/**
 * Record a match result and advance the bracket.
 * Returns the bracket (mutated).
 */
function recordResult(bracket, matchId, winnerId) {
  for (const round of bracket.rounds) {
    const match = round.matches.find(m => m.id === matchId);
    if (!match) continue;
    match.winner = winnerId;
    match.status = 'done';
    break;
  }

  // Propagate winners into the next round
  const roundIdx = bracket.currentRound;
  const round = bracket.rounds[roundIdx];
  if (!round) return bracket;

  const nextRound = bracket.rounds[roundIdx + 1];
  if (!nextRound) {
    // Final round — set champion
    const finishedAll = round.matches.every(m => m.status === 'done');
    if (finishedAll) {
      bracket.champion = round.matches[round.matches.length - 1]?.winner ?? null;
      // For single finals match:
      if (round.matches.length === 1) {
        bracket.champion = round.matches[0].winner;
      }
    }
    return bracket;
  }

  // Seed winners into next round
  for (let i = 0; i < round.matches.length; i++) {
    const m = round.matches[i];
    const nextMatchIdx = Math.floor(i / 2);
    const slot = i % 2 === 0 ? 'player1' : 'player2';
    nextRound.matches[nextMatchIdx][slot] = m.winner;

    // Auto-advance byes in next round
    const nm = nextRound.matches[nextMatchIdx];
    if (nm.player1 === null && nm.player2 !== null) {
      nm.winner = nm.player2; nm.status = 'done';
    }
    if (nm.player2 === null && nm.player1 !== null) {
      nm.winner = nm.player1; nm.status = 'done';
    }
  }

  // Check if entire current round is done → advance
  const allDone = round.matches.every(m => m.status === 'done');
  if (allDone && roundIdx + 1 < bracket.rounds.length) {
    bracket.currentRound = roundIdx + 1;
  }

  return bracket;
}

module.exports = { createBracket, pendingMatches, recordResult };
