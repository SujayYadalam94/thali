// Single-series column chart with a target line, hover/focus tooltip and a table view.
import { h, s } from './util.js';

// Smallest clean step that needs at most five intervals.
function niceScale(v) {
  v = Math.max(v, 1);
  const p = 10 ** Math.floor(Math.log10(v / 5));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => v / x <= 5);
  return { step, max: Math.ceil(v / step) * step };
}

/**
 * rows: [{ label, long, value }]  (label = x tick or '', long = full name for tooltip/table)
 * ref:  { value, label }          dashed reference line
 */
export function barChart({ title, rows, tone = 'accent', ref, unit = '', fmtVal = (v) => Math.round(v).toLocaleString(), width = 340 }) {
  const W = width, plotH = 150, top = 16, left = 38, right = ref ? 44 : 6, bottom = 22;
  const H = top + plotH + bottom;
  const peak = Math.max(ref?.value || 0, ...rows.map((r) => r.value));
  const { step, max } = niceScale(peak * 1.02);
  const y = (v) => top + plotH - (v / max) * plotH;
  const band = (W - left - right) / rows.length;
  const bw = Math.max(3, Math.min(24, band - 2));

  const tip = h('div', { class: 'tip', hidden: true });
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': title });

  for (let v = 0; v <= max + 1e-9; v += step) {
    svg.append(
      s('line', { x1: left, x2: W - right, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' }),
      s('text', { x: left - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, fmtVal(v)),
    );
  }

  const bars = [];
  rows.forEach((r, i) => {
    const cx = left + band * i + band / 2, x = cx - bw / 2;
    const top0 = y(r.value), base = y(0), rad = Math.min(4, bw / 2, base - top0);
    let bar = null;
    if (r.value > 0 && base - top0 >= 0.5) {
      bar = s('path', {
        class: `bar tone-${tone}`,
        d: `M${x},${base}V${top0 + rad}Q${x},${top0} ${x + rad},${top0}H${x + bw - rad}Q${x + bw},${top0} ${x + bw},${top0 + rad}V${base}Z`,
      });
      svg.append(bar);
    }
    bars.push({ r, cx, top0, bar });
    if (r.label) svg.append(s('text', { x: cx, y: H - 6, 'text-anchor': 'middle', class: 'tick' }, r.label));
  });

  if (ref?.value > 0) {
    svg.append(
      s('line', { x1: left, x2: W - right, y1: y(ref.value), y2: y(ref.value), class: 'ref' }),
      // The line ends in its name and number, in the margin so it never sits on a bar.
      s('text', { x: W - right + 6, y: y(ref.value) - 2, class: 'ref-label' }, ref.label),
      s('text', { x: W - right + 6, y: y(ref.value) + 11, class: 'ref-label' }, fmtVal(ref.value)),
    );
  }

  // Hit targets span the whole band so they are easy to tap.
  const show = (b) => {
    bars.forEach((o) => o.bar?.classList.toggle('on', o === b));
    tip.replaceChildren(h('strong', null, `${fmtVal(b.r.value)}${unit}`), h('span', null, b.r.long));
    tip.hidden = false;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(W - half - 2, Math.max(half + 2, b.cx))}px`;
    tip.style.top = `${Math.max(0, Math.min(b.top0, y(0) - 4) - tip.offsetHeight - 6)}px`;
  };
  const hideTip = () => { tip.hidden = true; bars.forEach((o) => o.bar?.classList.remove('on')); };
  bars.forEach((b, i) => {
    svg.append(s('rect', {
      x: left + band * i, y: top, width: band, height: plotH, class: 'hit', tabindex: 0,
      role: 'img', 'aria-label': `${b.r.long}: ${fmtVal(b.r.value)}${unit}`,
      onpointerenter: () => show(b), onpointerleave: hideTip,
      onfocus: () => show(b), onblur: hideTip, onclick: () => show(b),
    }));
  });

  const table = h('details', { class: 'table-view' },
    h('summary', null, 'Show as table'),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Day'), h('th', { class: 'num' }, title))),
      h('tbody', null, rows.map((r) => h('tr', null,
        h('td', null, r.long), h('td', { class: 'num' }, `${fmtVal(r.value)}${unit}`))))));

  return h('figure', { class: 'chart' },
    h('figcaption', null, title),
    h('div', { class: 'plot', style: { width: `${W}px` } }, svg, tip),
    table);
}
