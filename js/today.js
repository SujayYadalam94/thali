// Today: calories vs target, warnings, the day's meals.
import { h, icon, ring, fmt, fmtTime, dayKey, addDays, dayLabel, fmtDur, HOUR } from './util.js';
import { settings, mealsForDay, sumMeals, activeFast } from './store.js';
import { ui, go, rerender } from './ui.js';
import { dayStatus } from './messages.js';
import { openAdd, openEditor } from './add.js';

export function banner(level, title, msg) {
  const tone = level === 'over' ? 'crit' : level === 'near' ? 'warn' : level;
  return h('div', { class: `banner ${tone}`, role: 'status' },
    icon(tone === 'crit' ? 'alert' : tone === 'good' ? 'check' : 'warn', 22),
    h('div', null, h('strong', null, title), msg ? h('p', null, msg) : null));
}

export async function render() {
  const day = ui.day, isToday = day === dayKey();
  const meals = await mealsForDay(day);
  const t = sumMeals(meals), target = settings.target;
  const st = dayStatus(t.kcal, target, day + meals.length);
  const left = target - t.kcal;
  const tone = st.level === 'over' ? 'crit' : st.level === 'near' ? 'warn' : 'accent';

  const meter = ring({ pct: t.kcal / target, tone },
    h('div', { class: 'hero' }, fmt(t.kcal)),
    h('div', { class: 'sub' }, `of ${fmt(target)} kcal`));

  const f = activeFast();
  const fastChip = isToday && f ? h('button', { class: 'chip-link', onclick: () => go('fast') },
    icon('clock', 16), `Fasting · ${fmtDur(Date.now() - f.start)} of ${f.goalH}h`) : null;

  const setup = !settings.apiKey ? h('div', { class: 'card setup' },
    h('strong', null, 'Add your free Gemini key'),
    h('p', null, 'It lets Thali estimate calories from a photo. Takes about two minutes.'),
    h('button', { class: 'btn small', onclick: () => go('settings') }, 'Set up')) : null;

  const list = meals.length
    ? h('ul', { class: 'rows' }, meals.map((m) => h('li', null,
      h('button', { class: 'row', onclick: () => openEditor(m) },
        m.thumb ? h('img', { class: 'thumb', src: m.thumb, alt: '' }) : h('span', { class: 'thumb ph' }, icon('plate', 22)),
        h('span', { class: 'grow' },
          h('span', { class: 'title' }, m.name),
          h('span', { class: 'meta' }, `${fmtTime(m.ts)} · ${m.items.length} item${m.items.length === 1 ? '' : 's'}`)),
        h('span', { class: 'kcal' }, fmt(m.kcal), h('small', null, ' kcal'))))))
    : h('p', { class: 'empty' }, isToday ? 'Nothing logged yet. Tap "Add meal" when you eat.' : 'Nothing logged on this day.');

  const el = h('section', { class: 'page' },
    h('header', { class: 'daynav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => { ui.day = addDays(day, -1); rerender(); } }, icon('left')),
      h('h1', null, dayLabel(day)),
      h('button', { class: 'icon-btn', 'aria-label': 'Next day', disabled: isToday, onclick: () => { ui.day = addDays(day, 1); rerender(); } }, icon('right'))),
    fastChip,
    h('div', { class: 'meter' }, meter.el,
      h('p', { class: 'left' }, left >= 0 ? `${fmt(left)} kcal left` : `${fmt(-left)} kcal over`)),
    st.level !== 'ok' ? banner(st.level, st.title, isToday ? st.msg : null) : null,
    h('div', { class: 'tiles' }, [['Protein', t.protein], ['Carbs', t.carbs], ['Fat', t.fat]].map(([k, v]) =>
      h('div', { class: 'tile' }, h('span', { class: 'label' }, k), h('span', { class: 'value' }, `${fmt(v)} g`)))),
    setup,
    h('h2', null, 'Meals'),
    list,
    h('button', { class: 'fab', onclick: () => openAdd(day) }, icon('plus', 20), 'Add meal'));

  return { el };
}
