// Fasting timer.
import { h, icon, ring, fmtTime, fmtDur, fmtClock, dayKey, dayLabel, toLocalInput, fromLocalInput, HOUR } from './util.js';
import { settings, saveSettings, data, activeFast, lastFast, startFast, endFast, saveFast, deleteFast, fastMet, fastStreak, mealsForDay } from './store.js';
import { rerender, openOverlay, closeOverlay, toast } from './ui.js';
import { fastingMsg, fastDoneMsg } from './messages.js';
import { banner } from './today.js';

const PRESETS = [14, 16, 18, 20];
const when = (ts) => `${dayLabel(dayKey(ts))}, ${fmtTime(ts)}`;

function goalPicker(current, onPick) {
  return h('div', { class: 'chips', role: 'group', 'aria-label': 'Fasting goal' },
    PRESETS.map((p) => h('button', {
      class: p === current ? 'chip on' : 'chip', 'aria-pressed': String(p === current), onclick: () => onPick(p),
    }, `${p}:${24 - p}`)),
    h('label', { class: 'chip custom' }, 'Hours',
      h('input', {
        type: 'number', min: 1, max: 72, step: 1, inputMode: 'numeric', value: current,
        onchange: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 72) onPick(v); else e.target.value = current; },
      })));
}

function editFast(f) {
  const start = h('input', { type: 'datetime-local', value: toLocalInput(f.start) });
  const end = f.end ? h('input', { type: 'datetime-local', value: toLocalInput(f.end) }) : null;
  const save = async () => {
    const a = fromLocalInput(start.value), b = end ? fromLocalInput(end.value) : null;
    if (!a || (end && !b)) return toast('Enter a valid time.');
    if (a > Date.now() || (b && b <= a)) return toast('Start must be in the past and before the end.');
    f.start = a; if (end) f.end = b;
    await saveFast(f); closeOverlay(); rerender();
  };
  openOverlay(h('div', { class: 'sheet' },
    h('header', { class: 'bar' }, h('h2', null, f.end ? 'Edit fast' : 'Edit start time'),
      h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: closeOverlay }, icon('x'))),
    h('label', { class: 'field' }, 'Started', start),
    end ? h('label', { class: 'field' }, 'Ended', end) : null,
    h('button', { class: 'btn', onclick: save }, 'Save'),
    h('button', { class: 'btn ghost danger', onclick: async () => {
      if (!confirm('Delete this fast?')) return;
      await deleteFast(f.id); closeOverlay(); rerender();
    } }, icon('trash', 18), 'Delete')));
}

export async function render() {
  const f = activeFast(), goal = f ? f.goalH : settings.fastHours;
  let cleanup, body;

  if (f) {
    const goalMs = f.goalH * HOUR;
    const done0 = Date.now() - f.start >= goalMs;
    const clock = h('div', { class: 'hero clock' });
    const sub = h('div', { class: 'sub' });
    const meter = ring({ pct: 0, tone: done0 ? 'good' : 'fast' }, clock, sub);
    const tick = () => {
      const el = Date.now() - f.start;
      if (el >= goalMs && !done0) return rerender();
      clock.textContent = fmtClock(el);
      sub.textContent = el >= goalMs ? `+${fmtDur(el - goalMs)} past goal` : `${fmtDur(goalMs - el)} to go`;
      meter.set(el / goalMs);
    };
    tick();
    const timer = setInterval(tick, 1000);
    cleanup = () => clearInterval(timer);
    body = [
      h('div', { class: 'meter' }, meter.el,
        h('p', { class: 'left' }, `Goal ${f.goalH}h · ${done0 ? 'reached' : 'ends'} ${when(f.start + goalMs)}`)),
      done0
        ? banner('good', 'Fasting goal reached', fastDoneMsg(f.id))
        : h('p', { class: 'nudge' }, fastingMsg(f.id + Math.floor((Date.now() - f.start) / (2 * HOUR)))),
      goalPicker(f.goalH, async (g) => { f.goalH = g; saveSettings({ fastHours: g }); await saveFast(f); rerender(); }),
      h('button', { class: 'btn', onclick: async () => { await endFast(); toast('Fast ended'); rerender(); } }, 'End fast'),
      h('button', { class: 'btn ghost', onclick: () => editFast(f) }, icon('pencil', 18), `Started ${when(f.start)}`),
    ];
  } else {
    const last = lastFast();
    const meals = await mealsForDay(dayKey());
    const lastMeal = meals.at(-1);
    const windowH = 24 - Math.min(goal, 23);
    const closes = last && goal < 24 ? last.end + windowH * HOUR : null;
    const sinceMeal = lastMeal && Date.now() - lastMeal.ts < 12 * HOUR && (!last || lastMeal.ts > last.end);
    const meter = ring({ pct: 0, tone: 'fast' },
      h('div', { class: 'hero' }, `${goal}h`),
      h('div', { class: 'sub' }, 'fasting goal'));
    body = [
      h('div', { class: 'meter' }, meter.el,
        h('p', { class: 'left' }, last
          ? (closes && closes > Date.now()
            ? `Eating window · start your next fast by ${fmtTime(closes)}`
            : `Not fasting · last fast ended ${when(last.end)}`)
          : 'Not fasting')),
      goalPicker(goal, (g) => { saveSettings({ fastHours: g }); rerender(); }),
      h('button', { class: 'btn', onclick: async () => { await startFast(); rerender(); } }, 'Start fast now'),
      sinceMeal ? h('button', { class: 'btn ghost', onclick: async () => { await startFast(lastMeal.ts); rerender(); } },
        `Start from my last meal (${fmtTime(lastMeal.ts)})`) : null,
    ];
  }

  const past = data.fasts.filter((x) => x.end);
  const recent = past.slice(0, 7);
  const longest = past.reduce((m, x) => Math.max(m, x.end - x.start), 0);
  const el = h('section', { class: 'page' },
    h('header', { class: 'bar' }, h('h1', null, f ? 'Fasting' : 'Fast')),
    body,
    h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('span', { class: 'label' }, 'Streak'), h('span', { class: 'value' }, `${fastStreak()} day${fastStreak() === 1 ? '' : 's'}`)),
      h('div', { class: 'tile' }, h('span', { class: 'label' }, 'Fasts done'), h('span', { class: 'value' }, String(past.length))),
      h('div', { class: 'tile' }, h('span', { class: 'label' }, 'Longest'), h('span', { class: 'value' }, longest ? fmtDur(longest) : '–'))),
    h('h2', null, 'Recent fasts'),
    recent.length ? h('ul', { class: 'rows' }, recent.map((x) => h('li', null,
      h('button', { class: 'row', onclick: () => editFast(x) },
        h('span', { class: `dot ${fastMet(x) ? 'good' : ''}` }, fastMet(x) ? icon('check', 14) : null),
        h('span', { class: 'grow' },
          h('span', { class: 'title' }, fmtDur(x.end - x.start)),
          h('span', { class: 'meta' }, `${when(x.start)} → ${fmtTime(x.end)} · ${fastMet(x) ? 'goal met' : `goal ${x.goalH}h`}`)),
        icon('right', 18))))) : h('p', { class: 'empty' }, 'Your completed fasts will show up here.'));
  return { el, cleanup };
}
