import { parseQuantity, prepareText } from '../utils/quantity.js';

// Splits "arroz com frango, 2 ovos e 1 banana" into separate foods.
//
//  - HARD separators (, ; . + & / new line " - ") always split (prepareText turns them into "|").
//  - SOFT separators ("e", "com", "mais") are ambiguous: "arroz com frango" are two foods but
//    "manteiga com sal" and "frango com pele" are ONE. So every way of cutting at the soft
//    separators is tried and the best one wins: parts that are known foods score points, and on a
//    tie the FEWER parts win ("manteiga com sal" stays whole, "arroz com frango" splits).
//
// `isKnown(text)` answers "is this (quantity-free) text a food we already have?".

const SOFT = new Set(['e', 'com', 'mais']);
const MAX_SOFT_SEPARATORS = 8; // 2^8 ways to cut; beyond that we just cut at all of them

// A known part scores the number of WORDS it covers (the soft separator inside a whole food counts
// too). That is what keeps "manteiga com sal" in one piece: as a whole it covers 3 words, while
// "manteiga" + "sal" would cover only 2. A fixed score per part could not tell them apart,
// because "sal" is "known" simply by appearing inside "manteiga com sal".
function scorePart(tokens, isKnown) {
  const food = parseQuantity(tokens.join(' ')).rest;
  return food && isKnown(food) ? food.split(' ').length : 0;
}

// Cuts `tokens` at the soft separators whose index is in `cutAt` (those tokens disappear).
function cutTokens(tokens, cutAt) {
  const parts = [[]];
  tokens.forEach((token, i) => {
    if (cutAt.has(i)) parts.push([]);
    else parts.at(-1).push(token);
  });
  return parts;
}

function splitSoft(segment, isKnown) {
  let tokens = segment.split(' ').filter(Boolean);
  while (tokens.length && SOFT.has(tokens[0])) tokens = tokens.slice(1); // "com arroz"
  while (tokens.length && SOFT.has(tokens.at(-1))) tokens = tokens.slice(0, -1); // "arroz e"
  if (tokens.length === 0) return [];

  const softAt = tokens.flatMap((t, i) => (SOFT.has(t) ? [i] : []));
  if (softAt.length === 0) return [tokens.join(' ')];
  if (softAt.length > MAX_SOFT_SEPARATORS) {
    return cutTokens(tokens, new Set(softAt)).map((p) => p.join(' '));
  }

  let best = null;
  for (let mask = 0; mask < 1 << softAt.length; mask += 1) {
    const cutAt = new Set(softAt.filter((_, bit) => mask & (1 << bit)));
    const parts = cutTokens(tokens, cutAt);
    if (parts.some((p) => p.length === 0)) continue; // two separators in a row
    const score = parts.reduce((sum, p) => sum + scorePart(p, isKnown), 0);
    if (!best || score > best.score || (score === best.score && parts.length < best.parts.length)) {
      best = { score, parts };
    }
  }

  // Nothing recognised anywhere: keep the phrase WHOLE. "Romeu e Julieta" is one dish; "moqueca
  // e pirão" are two. We cannot tell, so the AI is asked about the whole phrase and decides
  // (it answers "combination" with the components when they are separate foods).
  if (!best || best.score === 0) return [tokens.join(' ')];
  return best.parts.map((p) => p.join(' '));
}

// `prepared` must come from prepareText().
export function segmentPrepared(prepared, isKnown) {
  return prepared
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((hard) => splitSoft(hard, isKnown));
}

export function segmentMeal(raw, isKnown) {
  return segmentPrepared(prepareText(raw), isKnown);
}

// If `name` is really several foods typed together ("Arroz com frango"), returns them;
// otherwise null. Used to stop the AI from inventing "dishes" that are just combinations.
// The text inside parentheses is ignored: "Hot-dog (pão, salsicha e molho)" is one food.
export function splitKnownCombination(name, isKnown) {
  const parts = segmentMeal(String(name).replace(/\([^)]*\)/g, ' '), isKnown);
  if (parts.length < 2) return null;
  const allKnown = parts.every((p) => {
    const food = parseQuantity(p).rest;
    return food && isKnown(food);
  });
  return allKnown ? parts : null;
}
