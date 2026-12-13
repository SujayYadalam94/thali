// History: daily calories and fast lengths over the last 7 or 30 days.
import { h, fmt, dayKey, addDays, fromKey, fmtDay, fmtDur, HOUR } from './util.js';
import { settings, data, mealsBetween } from './store.js';
import { ui, rerender } from './ui.js';
import { barChart } from './chart.js';

export async function render() {
  const n = ui.range, end = dayKey(), start = addDays(end, -(n - 1));
  const days = Array.from({ length: n }, (_, i) => addDays(start, i));
  const meals = await mealsBetween(start, end);

  const kcalBy = Object.fromEntries(days.map((d) => [d, 0]));
  for (const m of meals) kcalBy[m.day] += m.kcal || 0;
  const logged = days.filter((d) => kcalBy[d] > 0);
  const avg = logged.length ? logged.reduce((a, d) => a + kcalBy[d], 0) / logged.length : 0;
  const within = logged.filter((d) => kcalBy[d] <= settings.target).length;

  const fastBy = Object.fromEntries(days.map((d) => [d, 0]));
  const fasts = data.fasts.filter((f) => f.end && dayKey(f.end) >= start && dayKey(f.end) <= end);
  for (const f of fasts) fastBy[dayKey(f.end)] = Math.max(fastBy[dayKey(f.end)], (f.end - f.start) / HOUR);
  const avgFast = fasts.length ? fasts.reduce((a, f) => a + (f.end - f.start), 0) / fasts.length : 0;

  const tick = (d, i) => {
    if (n === 7) return fromKey(d).toLocaleDateString([], { weekday: 'short' });
    return (n - 1 - i) % 5 === 0 ? fromKey(d).toLocaleDateString([], { month: 'numeric', day: 'numeric' }) : '';
  };
  const width = Math.min(480, document.documentElement.clientWidth) - 64;

  const el = h('section', { class: 'page' },
    h('header', { class: 'bar' }, h('h1', null, 'History')),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Range' }, [7, 30].map((r) =>
      h('button', { class: r === n ? 'on' : '', 'aria-pressed': String(r === n), onclick: () => { ui.range = r; rerender(); } }, `Last ${r} days`))),
    h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('span', { class: 'label' }, 'Avg per day'), h('span', { class: 'value' }, logged.length ? `${fmt(avg)} kcal` : '–')),
      h('div', { class: 'tile' }, h('span', { class: 'label' }, 'Within target'), h('span', { class: 'value' }, logged.length ? `${within} of ${logged.length} days` : '–')),
      h('div', { class: 'tile' }, h('span', { class: 'label' }, 'Avg fast'), h('span', { class: 'value' }, fasts.length ? fmtDur(avgFast) : '–'))),
    h('div', { class: 'card' }, barChart({
      title: 'Calories per day', tone: 'accent', width, unit: ' kcal',
      ref: { value: settings.target, label: 'Target' },
      rows: days.map((d, i) => ({ label: tick(d, i), long: fmtDay(d), value: kcalBy[d] })),
    })),
    h('div', { class: 'card' }, barChart({
      title: 'Fast length (hours)', tone: 'fast', width, unit: ' h',
      fmtVal: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)),
      ref: { value: settings.fastHours, label: 'Goal' },
      rows: days.map((d, i) => ({ label: tick(d, i), long: fmtDay(d), value: Math.round(fastBy[d] * 10) / 10 })),
    })));
  return { el };
}
