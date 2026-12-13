// Shared UI state, navigation, overlay and toast.
import { dayKey } from './util.js';

export const ui = { tab: 'today', day: dayKey(), range: 7 };

let renderer = () => {};
export const setRenderer = (fn) => { renderer = fn; };
export const rerender = () => renderer();
export const go = (tab) => { ui.tab = tab; window.scrollTo(0, 0); return renderer(); };

const ov = () => document.getElementById('overlay');
let open = false;
function hide() {
  ov().hidden = true;
  ov().replaceChildren();
  document.body.classList.remove('locked');
}
export function openOverlay(el) {
  ov().replaceChildren(el);
  ov().hidden = false;
  ov().scrollTop = 0;
  document.body.classList.add('locked');
  if (!open) { open = true; history.pushState({ ov: 1 }, ''); }
}
export function closeOverlay() {
  if (!open) return;
  open = false;
  hide();
  if (history.state?.ov) history.back();
}
// Android back button / gesture closes the overlay instead of leaving the app.
addEventListener('popstate', () => { if (open) { open = false; hide(); } });

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
