// Entry point: tab bar and view switching.
import { h, icon, dayKey } from './util.js';
import { init } from './store.js';
import { ui, setRenderer, rerender, go } from './ui.js';
import * as today from './today.js';
import * as fast from './fast.js';
import * as history from './history.js';
import * as settings from './settings.js';

const VIEWS = { today, fast, history, settings };
const TABS = [['today', 'Today', 'plate'], ['fast', 'Fast', 'clock'], ['history', 'History', 'bars'], ['settings', 'Settings', 'sliders']];

const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
let cleanup = null, token = 0;

function drawTabs() {
  tabs.replaceChildren(...TABS.map(([id, label, ic]) => h('button', {
    class: id === ui.tab ? 'on' : '', 'aria-current': id === ui.tab ? 'page' : null,
    onclick: () => { if (id === 'today') ui.day = dayKey(); go(id); },
  }, icon(ic, 22), h('span', null, label))));
}

async function render() {
  const mine = ++token;
  drawTabs();
  let out;
  try { out = await VIEWS[ui.tab].render(); } catch (e) {
    console.error(e);
    out = { el: h('section', { class: 'page' }, h('p', { class: 'empty' }, `Something went wrong: ${e.message}`)) };
  }
  if (mine !== token) { out.cleanup?.(); return; }
  cleanup?.();
  cleanup = out.cleanup || null;
  view.replaceChildren(out.el);
}
setRenderer(render);

// Roll over at midnight and refresh timers when the app comes back to the front.
let seenDay = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (dayKey() !== seenDay) { seenDay = dayKey(); ui.day = seenDay; }
  if (document.getElementById('overlay').hidden) rerender();
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

init().then(render, (e) => {
  view.replaceChildren(h('p', { class: 'empty' }, `Could not open storage: ${e?.message || e}`));
});
