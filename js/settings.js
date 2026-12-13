// Settings: calorie target, Gemini key, backup.
import { h, fmt, dayKey } from './util.js';
import { settings, saveSettings, exportAll, importAll, wipe, VERSION } from './store.js';
import { rerender, toast } from './ui.js';
import { testConnection, explain, DEFAULT_MODELS } from './gemini.js';
import { banner } from './today.js';

/** Mifflin-St Jeor resting energy x activity, plus the goal adjustment. */
function suggest(p) {
  const a = Number(p.age), cm = Number(p.height), kg = Number(p.weight);
  if (!(a > 0 && cm > 0 && kg > 0)) return null;
  const bmr = 10 * kg + 6.25 * cm - 5 * a + (p.sex === 'f' ? -161 : 5);
  const floor = p.sex === 'f' ? 1200 : 1500;
  return Math.max(floor, Math.round((bmr * Number(p.activity) + Number(p.goal)) / 50) * 50);
}

export async function render() {
  const p = { ...settings.profile };

  // Calorie target
  const target = h('input', { type: 'number', min: 800, max: 6000, step: 50, inputMode: 'numeric', value: settings.target, onchange: (e) => {
    const v = Math.round(Number(e.target.value));
    if (v >= 800 && v <= 6000) { saveSettings({ target: v }); toast('Target saved'); } else e.target.value = settings.target;
  } });
  const out = h('div');
  const calc = () => {
    saveSettings({ profile: p });
    const v = suggest(p);
    out.replaceChildren(v
      ? h('div', { class: 'suggest' }, h('span', null, 'Suggested: ', h('strong', null, `${fmt(v)} kcal`)),
        h('button', { class: 'btn small', onclick: () => { saveSettings({ target: v }); target.value = v; toast('Target saved'); } }, 'Use this'))
      : h('p', { class: 'hint' }, 'Fill in age, height and weight to get a suggestion.'));
  };
  const numIn = (key, label, unit) => h('label', { class: 'field' }, `${label} (${unit})`,
    h('input', { type: 'number', min: 0, inputMode: 'decimal', value: p[key], oninput: (e) => { p[key] = e.target.value; calc(); } }));
  const selIn = (key, label, opts) => h('label', { class: 'field' }, label,
    h('select', { value: String(p[key]), onchange: (e) => { p[key] = e.target.value; calc(); } },
      opts.map(([v, t]) => h('option', { value: String(v) }, t))));
  calc();

  // Gemini
  const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'Paste your API key', value: settings.apiKey });
  const models = [...new Set([settings.model, ...(settings.models.length ? settings.models : DEFAULT_MODELS)])];
  const model = h('select', { value: settings.model, onchange: (e) => saveSettings({ model: e.target.value }) },
    models.map((m) => h('option', { value: m }, m)));
  const status = h('div', { class: 'status' });
  const testBtn = h('button', { class: 'btn' }, 'Save and test');
  testBtn.addEventListener('click', async () => {
    const k = key.value.trim();
    saveSettings({ apiKey: k });
    if (!k) { status.replaceChildren(banner('warn', 'No key entered', 'Paste your key above first.')); return; }
    testBtn.disabled = true;
    const step = h('span', null, 'Checking with Google…'), secs = h('span', { class: 'secs' });
    const t0 = Date.now();
    const timer = setInterval(() => { secs.textContent = `${Math.round((Date.now() - t0) / 1000)}s`; }, 1000);
    status.replaceChildren(h('p', { class: 'busy' }, h('span', { class: 'spinner' }), step, secs));
    try {
      const r = await testConnection(k, settings.model, (text) => { step.textContent = text; });
      saveSettings({ model: r.model, apiMode: r.mode, models: r.models });
      await rerender();
      toast(`Connected · using ${r.model}`);
    } catch (e) {
      status.replaceChildren(banner('crit', 'Not working yet', explain(e)),
        e.log?.length ? h('details', { class: 'log', open: true }, h('summary', null, 'What was tried'),
          h('ol', null, e.log.map((l) => h('li', null, `${l.model} · ${l.mode} · ${l.secs}s · ${l.outcome}`)))) : null);
      testBtn.disabled = false;
    } finally {
      clearInterval(timer);
    }
  });

  // Backup
  const importer = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { await importAll(JSON.parse(await file.text())); toast('Backup restored'); rerender(); }
    catch (err) { toast(err.message || 'Could not read that file.'); }
  } });
  const doExport = async () => {
    const blob = new Blob([JSON.stringify(await exportAll())], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `thali-backup-${dayKey()}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const el = h('section', { class: 'page' },
    h('header', { class: 'bar' }, h('h1', null, 'Settings')),

    h('div', { class: 'card' },
      h('h2', null, 'Daily calorie target'),
      h('label', { class: 'field' }, 'Target (kcal per day)', target),
      h('details', null,
        h('summary', null, 'Help me pick a number'),
        h('div', { class: 'grid2' },
          selIn('sex', 'Sex', [['m', 'Male'], ['f', 'Female']]),
          numIn('age', 'Age', 'years'),
          numIn('height', 'Height', 'cm'),
          numIn('weight', 'Weight', 'kg')),
        selIn('activity', 'Activity', [[1.2, 'Mostly sitting'], [1.375, 'Light: exercise 1-3 days a week'], [1.55, 'Moderate: exercise 3-5 days a week'], [1.725, 'Very active: hard exercise most days']]),
        selIn('goal', 'Goal', [[-500, 'Lose about 0.5 kg a week'], [-250, 'Lose slowly'], [0, 'Maintain'], [300, 'Gain']]),
        out,
        h('p', { class: 'hint' }, 'A rough estimate from the Mifflin-St Jeor formula, not medical advice.'))),

    h('div', { class: 'card' },
      h('h2', null, 'Gemini (photo estimates)'),
      settings.apiKey ? null : h('ol', { class: 'steps' },
        h('li', null, 'Open ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'aistudio.google.com/apikey'), ' and sign in with your Google account.'),
        h('li', null, 'Accept the terms, then tap "Create API key". No credit card is needed.'),
        h('li', null, 'Copy the key, paste it below and tap "Save and test".')),
      h('label', { class: 'field' }, 'API key', key),
      h('label', { class: 'field' }, 'Model', model),
      status, testBtn,
      h('p', { class: 'hint' }, 'The key is stored only on this phone and sent only to Google. On Google\'s free tier, the photos and notes you send may be used to improve their products.')),

    h('div', { class: 'card' },
      h('h2', null, 'Your data'),
      h('p', { class: 'hint' }, 'Everything is stored on this phone. Export a backup now and then; clearing browser data or uninstalling removes it.'),
      h('button', { class: 'btn ghost', onclick: doExport }, 'Export backup'),
      h('button', { class: 'btn ghost', onclick: () => importer.click() }, 'Restore from backup'), importer,
      h('button', { class: 'btn ghost danger', onclick: async () => {
        if (!confirm('Delete all meals, saved foods and fasts from this phone? This cannot be undone.')) return;
        await wipe(); toast('All data deleted'); rerender();
      } }, 'Delete all data')),
    h('p', { class: 'hint version' }, `Thali version ${VERSION}`));
  return { el };
}
