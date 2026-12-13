// App data: settings (localStorage) and meals / saved foods / fasts (IndexedDB).
import * as db from './db.js';
import { dayKey, HOUR } from './util.js';

export const VERSION = 2;
const KEY = 'thali.settings';
const DEFAULTS = {
  target: 2000, fastHours: 16,
  apiKey: '', model: 'gemini-3.8-flash', apiMode: 'interactions', models: [],
  profile: { sex: 'm', age: '', height: '', weight: '', activity: 1.375, goal: -500 },
};
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
export const settings = { ...DEFAULTS, ...load() };
export function saveSettings(patch) {
  Object.assign(settings, patch);
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export const data = { fasts: [], foods: [] };
export async function init() {
  [data.fasts, data.foods] = await Promise.all([db.all('fasts'), db.all('foods')]);
  sortFasts();
  navigator.storage?.persist?.().catch(() => {});
}
const sortFasts = () => data.fasts.sort((a, b) => b.start - a.start);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Items hold per-serving values plus a qty multiplier.
export const itemKcal = (it) => Math.round((it.kcal || 0) * (it.qty ?? 1));
export function totals(items) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const it of items) {
    const q = it.qty ?? 1;
    t.kcal += (it.kcal || 0) * q; t.protein += (it.protein || 0) * q;
    t.carbs += (it.carbs || 0) * q; t.fat += (it.fat || 0) * q;
  }
  for (const k in t) t[k] = Math.round(t[k]);
  return t;
}
export const sumMeals = (meals) => meals.reduce((t, m) => {
  t.kcal += m.kcal || 0; t.protein += m.protein || 0; t.carbs += m.carbs || 0; t.fat += m.fat || 0;
  return t;
}, { kcal: 0, protein: 0, carbs: 0, fat: 0 });

// Meals
export const mealsForDay = async (day) =>
  (await db.byIndex('meals', 'day', IDBKeyRange.only(day))).sort((a, b) => a.ts - b.ts);
export const mealsBetween = (a, b) => db.byIndex('meals', 'day', IDBKeyRange.bound(a, b));
export async function saveMeal(m) {
  m.day = dayKey(m.ts);
  Object.assign(m, totals(m.items));
  await db.put('meals', m);
  return m;
}
export const deleteMeal = (id) => db.del('meals', id);

// Saved foods ("My foods")
export async function saveFood(f) {
  Object.assign(f, totals(f.items));
  await db.put('foods', f);
  const i = data.foods.findIndex((x) => x.id === f.id);
  if (i >= 0) data.foods[i] = f; else data.foods.push(f);
}
export async function deleteFood(id) {
  await db.del('foods', id);
  data.foods = data.foods.filter((f) => f.id !== id);
}

// Fasts: { id, start, end|null, goalH }
export const activeFast = () => data.fasts.find((f) => !f.end) || null;
export const lastFast = () => data.fasts.find((f) => f.end) || null;
export async function saveFast(f) {
  await db.put('fasts', f);
  if (!data.fasts.includes(f)) data.fasts.push(f);
  sortFasts();
}
export async function startFast(ts = Date.now()) {
  if (activeFast()) return;
  await saveFast({ id: uid(), start: ts, end: null, goalH: settings.fastHours });
}
export async function endFast(ts = Date.now()) {
  const f = activeFast();
  if (!f) return;
  f.end = Math.max(ts, f.start + 60000);
  await saveFast(f);
}
export async function deleteFast(id) {
  await db.del('fasts', id);
  data.fasts = data.fasts.filter((f) => f.id !== id);
}
export const fastMet = (f) => f.end && f.end - f.start >= f.goalH * HOUR;
export function fastStreak() {
  const days = new Set(data.fasts.filter(fastMet).map((f) => dayKey(f.end)));
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// Backup
export async function exportAll() {
  const { apiKey, ...rest } = settings;
  return {
    app: 'thali', version: 1, exported: new Date().toISOString(), settings: rest,
    meals: await db.all('meals'), foods: await db.all('foods'), fasts: await db.all('fasts'),
  };
}
export async function importAll(j) {
  if (j?.app !== 'thali') throw new Error('Not a Thali backup file.');
  for (const s of ['meals', 'foods', 'fasts']) {
    for (const row of j[s] || []) if (row && row.id) await db.put(s, row);
  }
  if (j.settings) { const { apiKey, ...rest } = j.settings; saveSettings(rest); }
  await init();
}
export async function wipe() {
  await Promise.all(['meals', 'foods', 'fasts'].map(db.clear));
  data.fasts = []; data.foods = [];
}
