// Add-meal flow: choose source -> (photo/description -> Gemini) -> review and edit -> save.
import { h, icon, fmt, fmtTime, fmtDur, dayKey, toLocalInput, fromLocalInput, HOUR } from './util.js';
import { settings, saveSettings, data, uid, totals, itemKcal, mealsForDay, sumMeals, saveMeal, deleteMeal, saveFood, deleteFood, activeFast, endFast } from './store.js';
import { go, rerender, openOverlay, closeOverlay, toast } from './ui.js';
import { estimate, explain } from './gemini.js';
import { dayStatus, fastingMsg } from './messages.js';
import { banner } from './today.js';

const sheet = (title, ...kids) => h('div', { class: 'sheet' },
  h('header', { class: 'bar' }, h('h2', null, title),
    h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: closeOverlay }, icon('x'))),
  kids);

// A meal logged on a past day defaults to noon of that day; today defaults to now.
const defaultTs = (day) => (day && day !== dayKey() ? new Date(`${day}T12:00`).getTime() : Date.now());
const blankItem = () => ({ name: '', portion: '', qty: 1, kcal: 0, protein: 0, carbs: 0, fat: 0 });

function pickFile(id) {
  return new Promise((res) => {
    const input = document.getElementById(id);
    input.value = '';
    input.onchange = () => res(input.files?.[0] || null);
    input.click();
  });
}

async function loadBitmap(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall through */ }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}
function scaled(src, maxEdge, quality) {
  const w = src.width, ht = src.height, k = Math.min(1, maxEdge / Math.max(w, ht));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(ht * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
/** Downscale for upload (1280px) and keep a small thumbnail for the log. */
async function prepImage(file) {
  const bmp = await loadBitmap(file);
  return { b64: scaled(bmp, 1280, 0.85).split(',')[1], preview: scaled(bmp, 720, 0.8), thumb: scaled(bmp, 200, 0.7) };
}

/** First step: how do you want to log this? */
export function openAdd(day) {
  const fromPhoto = async (inputId) => {
    const file = await pickFile(inputId);
    if (!file) return;
    try { compose({ day, img: await prepImage(file) }); } catch { toast('Could not read that image.'); }
  };
  const foods = [...data.foods].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0));
  openOverlay(sheet('Add meal',
    h('div', { class: 'choices' },
      h('button', { class: 'choice', onclick: () => fromPhoto('cam') }, icon('camera', 26), 'Take photo'),
      h('button', { class: 'choice', onclick: () => fromPhoto('gal') }, icon('image', 26), 'Choose photo'),
      h('button', { class: 'choice', onclick: () => compose({ day }) }, icon('pencil', 26), 'Describe it')),
    h('button', { class: 'btn ghost', onclick: () => openEditor({ ts: defaultTs(day), name: '', items: [blankItem()] }) }, 'Enter calories myself'),
    foods.length ? [
      h('h3', null, 'My foods'),
      h('ul', { class: 'rows' }, foods.map((f) => h('li', { class: 'with-action' },
        h('button', { class: 'row', onclick: () => openEditor({
          ts: defaultTs(day), name: f.name, thumb: f.thumb, foodId: f.id,
          items: f.items.map((it) => ({ ...it })),
        }) },
          f.thumb ? h('img', { class: 'thumb', src: f.thumb, alt: '' }) : h('span', { class: 'thumb ph' }, icon('bookmark', 20)),
          h('span', { class: 'grow' }, h('span', { class: 'title' }, f.name),
            h('span', { class: 'meta' }, `${f.items.length} item${f.items.length === 1 ? '' : 's'}`)),
          h('span', { class: 'kcal' }, fmt(f.kcal), h('small', null, ' kcal'))),
        h('button', { class: 'icon-btn', 'aria-label': `Remove ${f.name} from My foods`, onclick: async () => {
          if (!confirm(`Remove "${f.name}" from My foods?`)) return;
          await deleteFood(f.id); openAdd(day);
        } }, icon('x', 18))))),
    ] : null));
}

/** Second step: photo preview and/or description, then ask Gemini. */
function compose({ day, img, note = '' }) {
  const text = h('textarea', {
    rows: img ? 2 : 4, value: note,
    placeholder: img
      ? 'Optional: anything the photo can\'t show? e.g. "2 rotis with ghee, home-cooked, ate half the rice"'
      : 'What did you eat? e.g. "2 idlis, 1 katori sambar, coconut chutney, filter coffee with sugar"',
  });
  const status = h('div', { class: 'status' });
  const goBtn = h('button', { class: 'btn' }, 'Estimate calories');
  const manual = (extra = {}) => openEditor({
    ts: defaultTs(day), name: '', thumb: img?.thumb, note: text.value.trim(), items: [blankItem()], ...extra,
  });

  const run = async () => {
    const n = text.value.trim();
    if (!img && !n) { toast('Describe what you ate first.'); return; }
    goBtn.disabled = true;
    status.replaceChildren(h('p', { class: 'busy' }, h('span', { class: 'spinner' }), img ? 'Looking at your plate…' : 'Working it out…'));
    try {
      const { result, mode } = await estimate({ imageB64: img?.b64, mime: 'image/jpeg', note: n }, settings);
      if (mode !== settings.apiMode) saveSettings({ apiMode: mode });
      if (!result.isFood) {
        status.replaceChildren(banner('warn', 'No food found', result.notes || 'Try another photo, or add a short description.'));
        goBtn.disabled = false;
        return;
      }
      openEditor({
        ts: defaultTs(day), name: result.name, items: result.items, thumb: img?.thumb, note: n,
        ai: { confidence: result.confidence, notes: result.notes },
      });
    } catch (e) {
      status.replaceChildren(banner('crit', 'Could not estimate', explain(e)));
      goBtn.disabled = false;
    }
  };
  goBtn.addEventListener('click', run);

  const noKey = !settings.apiKey;
  openOverlay(sheet(img ? 'Your meal' : 'Describe your meal',
    img ? h('img', { class: 'preview', src: img.preview, alt: 'Meal photo' }) : null,
    text,
    noKey
      ? [banner('warn', 'Gemini key needed', 'Add your free key in Settings to get automatic estimates.'),
        h('button', { class: 'btn', onclick: () => { closeOverlay(); go('settings'); } }, 'Open Settings')]
      : [status, goBtn],
    h('button', { class: 'btn ghost', onclick: () => manual() }, 'Enter calories myself')));
}

/** Review, adjust and save. Also used to edit an existing meal. */
export async function openEditor(meal) {
  const m = { ...meal, items: meal.items.map((it) => ({ qty: 1, ...it })) };
  const existing = !!meal.id;
  let others = sumMeals((await mealsForDay(dayKey(m.ts))).filter((x) => x.id !== m.id)).kcal;

  const name = h('input', { type: 'text', value: m.name || '', placeholder: 'Meal name', maxLength: 60, oninput: (e) => { m.name = e.target.value; } });
  const time = h('input', { type: 'datetime-local', value: toLocalInput(m.ts), max: toLocalInput(Date.now() + 60000), onchange: async (e) => {
    const t = fromLocalInput(e.target.value);
    if (!t) return;
    m.ts = t;
    others = sumMeals((await mealsForDay(dayKey(m.ts))).filter((x) => x.id !== m.id)).kcal;
    update();
  } });
  const list = h('div', { class: 'items' });
  const total = h('div', { class: 'total' });
  const impact = h('div');
  const saveFoodBox = h('input', { type: 'checkbox' });

  const f = activeFast();
  const breaksFast = () => f && !existing && m.ts > f.start;
  const endFastBox = h('input', { type: 'checkbox', checked: true });
  const fastWrap = h('div');

  function update() {
    const t = totals(m.items);
    total.replaceChildren(
      h('span', null, 'Total'),
      h('span', { class: 'macros' }, `P ${fmt(t.protein)} g · C ${fmt(t.carbs)} g · F ${fmt(t.fat)} g`),
      h('strong', null, `${fmt(t.kcal)} kcal`));
    const after = others + t.kcal;
    const st = dayStatus(after, settings.target, dayKey(m.ts) + m.items.length);
    impact.replaceChildren(st.level === 'ok'
      ? h('p', { class: 'hint' }, `After this meal: ${fmt(after)} of ${fmt(settings.target)} kcal for the day.`)
      : banner(st.level,
        st.level === 'over' ? `This puts you ${fmt(after - settings.target)} kcal over for the day` : `This leaves ${fmt(settings.target - after)} kcal for the day`,
        existing ? null : st.msg));
    if (breaksFast()) {
      const short = f.start + f.goalH * HOUR - m.ts;
      fastWrap.replaceChildren(
        short > 0 ? banner('warn', `You're ${fmtDur(short)} short of your ${f.goalH}h fast`, fastingMsg(f.id)) : null,
        h('label', { class: 'check' }, endFastBox, `End my fast at ${fmtTime(m.ts)}`));
    } else fastWrap.replaceChildren();
  }

  function drawItems() {
    list.replaceChildren(...m.items.map((it, i) => {
      const kcal = h('input', { type: 'number', min: 0, step: 1, inputMode: 'numeric', class: 'kcal-in', 'aria-label': 'Calories', value: itemKcal(it), oninput: (e) => {
        const v = Math.max(0, Number(e.target.value) || 0), old = it.kcal * it.qty;
        // Keep macros in proportion when the calories are corrected by hand.
        if (old > 0) { const k = v / old; it.protein *= k; it.carbs *= k; it.fat *= k; }
        it.kcal = v / it.qty;
        update();
      } });
      const step = (d) => { it.qty = Math.max(0.5, Math.round((it.qty + d) * 2) / 2); drawItems(); update(); };
      return h('div', { class: 'item' },
        h('div', { class: 'line' },
          h('input', { type: 'text', value: it.name, placeholder: 'Food', 'aria-label': 'Food name', maxLength: 80, oninput: (e) => { it.name = e.target.value; } }),
          h('button', { class: 'icon-btn', 'aria-label': `Remove ${it.name || 'item'}`, onclick: () => { m.items.splice(i, 1); drawItems(); update(); } }, icon('x', 18))),
        h('input', { type: 'text', class: 'portion', value: it.portion, placeholder: 'Portion', 'aria-label': 'Portion', maxLength: 80, oninput: (e) => { it.portion = e.target.value; } }),
        h('div', { class: 'line controls' },
          h('div', { class: 'stepper', role: 'group', 'aria-label': 'Servings' },
            h('button', { 'aria-label': 'Less', disabled: it.qty <= 0.5, onclick: () => step(-0.5) }, '−'),
            h('span', null, `${it.qty}×`),
            h('button', { 'aria-label': 'More', onclick: () => step(0.5) }, '+')),
          h('label', { class: 'kcal-wrap' }, kcal, h('span', null, 'kcal'))));
    }));
  }

  const save = async () => {
    m.items = m.items.filter((it) => it.name.trim() || it.kcal > 0);
    if (!m.items.length) { toast('Add at least one item.'); drawItems(); return; }
    for (const it of m.items) if (!it.name.trim()) it.name = 'Food';
    m.name = (m.name || '').trim() || m.items[0].name;
    m.id ||= uid();
    const { foodId, ...row } = m;
    await saveMeal(row);
    if (saveFoodBox.checked) {
      await saveFood({ id: uid(), name: m.name, thumb: m.thumb, items: m.items.map((it) => ({ ...it })), lastUsed: Date.now() });
    } else if (foodId) {
      const food = data.foods.find((x) => x.id === foodId);
      if (food) await saveFood({ ...food, lastUsed: Date.now() });
    }
    if (breaksFast() && endFastBox.checked) await endFast(m.ts);
    closeOverlay();
    toast(existing ? 'Meal updated' : 'Meal saved');
    rerender();
  };

  drawItems();
  update();
  openOverlay(sheet(existing ? 'Edit meal' : 'Review meal',
    m.thumb ? h('img', { class: 'preview small', src: m.thumb, alt: '' }) : null,
    m.ai ? h('p', { class: `hint conf-${m.ai.confidence}` },
      h('strong', null, `Confidence: ${m.ai.confidence}. `), m.ai.notes, ' Adjust anything that looks off.') : null,
    h('label', { class: 'field' }, 'Name', name),
    h('label', { class: 'field' }, 'When', time),
    h('h3', null, 'Items'),
    list,
    h('button', { class: 'btn ghost small', onclick: () => { m.items.push(blankItem()); drawItems(); update(); } }, icon('plus', 18), 'Add item'),
    total,
    impact,
    fastWrap,
    m.foodId ? null : h('label', { class: 'check' }, saveFoodBox, 'Save to My foods for one-tap logging'),
    h('button', { class: 'btn', onclick: save }, existing ? 'Save changes' : 'Save meal'),
    existing ? h('button', { class: 'btn ghost danger', onclick: async () => {
      if (!confirm('Delete this meal?')) return;
      await deleteMeal(m.id); closeOverlay(); toast('Meal deleted'); rerender();
    } }, icon('trash', 18), 'Delete') : null));
}
