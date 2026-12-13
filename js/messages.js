// Nudges. Picked deterministically from a seed so they don't change on every redraw.
import { fmt } from './util.js';

const NEAR = [
  'Make the next bite count.',
  'A glass of water and a short walk go a long way from here.',
  'You\'ve paced today well. Keep the last stretch light.',
  'If you\'re still hungry, go for protein or vegetables.',
  'Nearly there. A lighter dinner keeps today a win.',
  'Pause for ten minutes before the next helping. Still hungry? Then decide.',
];
const OVER = [
  'One day doesn\'t define the week. Log it honestly and move on.',
  'Tomorrow starts at zero. No need to "make up" for today.',
  'It happens. Close the kitchen for today and get a good night\'s sleep.',
  'You logged it, and that\'s the habit that matters. Go lighter at the next meal.',
  'A 20-minute walk now helps more than guilt does.',
  'Notice what tipped today over, then let it go.',
];
const FASTING = [
  'Hunger comes in waves. Give this one ten minutes.',
  'Water, black coffee or plain chai can carry you through.',
  'You\'ve already done the hard part. The rest is just waiting.',
  'Every hour you hold makes tomorrow\'s fast easier.',
  'Busy hands help. Go do something for fifteen minutes.',
];
const DONE = [
  'Goal reached. That was all you.',
  'Done. Break it with something you\'ll feel good about.',
  'Fast complete. Eat slowly and enjoy it.',
  'You said you would, and you did.',
];

export function pick(list, seed) {
  let x = 7;
  for (const ch of String(seed)) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  return list[x % list.length];
}

/** Calorie status for a day: ok | near (>= 80%) | over. */
export function dayStatus(kcal, target, seed = '') {
  if (kcal > target) {
    return { level: 'over', title: `${fmt(kcal - target)} kcal over your target`, msg: pick(OVER, seed) };
  }
  if (kcal >= 0.8 * target) {
    return { level: 'near', title: `Only ${fmt(target - kcal)} kcal left today`, msg: pick(NEAR, seed) };
  }
  return { level: 'ok' };
}
export const fastingMsg = (seed) => pick(FASTING, seed);
export const fastDoneMsg = (seed) => pick(DONE, seed);
