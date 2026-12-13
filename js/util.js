// DOM helpers, dates and formatting.
const SVGNS = 'http://www.w3.org/2000/svg';

function fill(el, attrs, kids, svg) {
  for (const c of kids.flat(Infinity)) {
    if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (!svg && k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  return el;
}
export const h = (tag, attrs, ...kids) => fill(document.createElement(tag), attrs, kids, false);
export const s = (tag, attrs, ...kids) => fill(document.createElementNS(SVGNS, tag), attrs, kids, true);

const ICONS = {
  plate: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bars: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="8.5" cy="9.5" r="1.3"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16v.5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  bookmark: '<path d="M7 4h10v16l-5-4-5 4z"/>',
};
export function icon(name, size = 22) {
  const el = s('svg', {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true', class: 'icon',
  });
  el.innerHTML = ICONS[name] || '';
  return el;
}

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = Date.now()) => {
  d = new Date(d);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return dayKey(d); };
export const toLocalInput = (ts) => {
  const d = new Date(ts);
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (v) => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : null; };

export const fmt = (n) => Math.round(n).toLocaleString();
export const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const fmtDay = (k, opts = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  fromKey(k).toLocaleDateString([], opts);
export function dayLabel(k) {
  const t = dayKey();
  if (k === t) return 'Today';
  if (k === addDays(t, -1)) return 'Yesterday';
  return fmtDay(k);
}
export function fmtDur(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const hh = Math.floor(m / 60), mm = m % 60;
  return hh ? `${hh}h ${mm}m` : `${mm}m`;
}
export function fmtClock(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`;
}
export const HOUR = 3600000;

/** Circular meter. pct 0..1; returns { el, set(pct) }. */
export function ring({ pct, size = 220, stroke = 12, tone = 'accent' }, ...center) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const arc = s('circle', {
    cx: size / 2, cy: size / 2, r, fill: 'none', 'stroke-width': stroke, 'stroke-linecap': 'round',
    'stroke-dasharray': c, transform: `rotate(-90 ${size / 2} ${size / 2})`, class: 'ring-fill',
  });
  const set = (p) => {
    p = Math.min(1, Math.max(0, p || 0));
    arc.setAttribute('stroke-dashoffset', c * (1 - p));
    arc.style.visibility = p > 0 ? 'visible' : 'hidden';
  };
  set(pct);
  const el = h('div', { class: `ring tone-${tone}`, style: { width: `${size}px`, height: `${size}px` } },
    s('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, 'aria-hidden': 'true' },
      s('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', 'stroke-width': stroke, class: 'ring-track' }),
      arc),
    h('div', { class: 'ring-center' }, center));
  return { el, set };
}
