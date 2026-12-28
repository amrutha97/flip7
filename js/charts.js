// Small chart helpers: an SVG line chart and HTML bars. No dependencies.
// Colours are passed as CSS values, so theme variables such as var(--ink) work.

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
));

function niceTicks(min, max, target) {
  const raw = (max - min || 1) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) {
    out.push(Number(v.toFixed(10)));
  }
  return out;
}

// series: [{ name, color, points: [[x, y], ...] }]
// options: xLabel, yLabel, xFormat, yFormat, xTicks, xMin, xMax, yMin, yMax,
//          logX, dots, lines (false for a scatter), legend (false to hide),
//          refs: [{ y, label, side }], marks: [{ x, y, label, dx, dy, anchor }],
//          cursor: x position of a vertical "now" line
export function lineChart(el, series, o = {}) {
  const W = Math.max(260, el.clientWidth || 640);
  const H = o.height ?? 260;
  const m = { l: o.yLabel ? 54 : 40, r: 18, t: 18, b: o.xLabel ? 46 : 28 };
  const xs = series.flatMap((s) => s.points.map((p) => p[0]));
  const ys = series.flatMap((s) => s.points.map((p) => p[1]));
  const refs = o.refs ?? [];
  const x0 = o.xMin ?? Math.min(...xs);
  const x1 = o.xMax ?? Math.max(...xs);
  const y0 = o.yMin ?? 0;
  const y1 = o.yMax ?? Math.max(...ys, ...refs.map((r) => r.y)) * 1.1;
  const fx = o.logX ? Math.log : (v) => v;
  const X = (v) => m.l + ((fx(v) - fx(x0)) / (fx(x1) - fx(x0) || 1)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);
  const xFormat = o.xFormat ?? String;
  const yFormat = o.yFormat ?? String;
  const xTicks = o.xTicks ?? niceTicks(x0, x1, W < 440 ? 4 : 8);
  const yTicks = niceTicks(y0, y1, 4);

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.title ?? '')}">`;
  for (const t of yTicks) {
    svg += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/>`
      + `<text class="tick" x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(yFormat(t))}</text>`;
  }
  for (const t of xTicks) {
    svg += `<text class="tick" x="${X(t)}" y="${H - m.b + 18}" text-anchor="middle">${esc(xFormat(t))}</text>`;
  }
  svg += `<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${Y(y0)}" y2="${Y(y0)}"/>`;
  if (o.xLabel) svg += `<text class="label" x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle">${esc(o.xLabel)}</text>`;
  if (o.yLabel) svg += `<text class="label" transform="translate(14 ${(m.t + H - m.b) / 2}) rotate(-90)" text-anchor="middle">${esc(o.yLabel)}</text>`;
  for (const r of refs) {
    svg += `<line class="ref" x1="${m.l}" x2="${W - m.r}" y1="${Y(r.y)}" y2="${Y(r.y)}"/>`
      + (r.side === 'left'
        ? `<text class="reflabel" x="${m.l + 4}" y="${Y(r.y) - 5}">${esc(r.label)}</text>`
        : `<text class="reflabel" x="${W - m.r}" y="${Y(r.y) - 5}" text-anchor="end">${esc(r.label)}</text>`);
  }
  if (o.cursor !== undefined) {
    svg += `<line class="cursor" x1="${X(o.cursor)}" x2="${X(o.cursor)}" y1="${m.t}" y2="${H - m.b}"/>`;
  }
  for (const s of series) {
    if (s.points.length === 0) continue;
    if (o.lines !== false) {
      const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
      svg += `<path class="line" d="${d}" style="stroke:${s.color}"/>`;
    }
    if (o.dots) for (const p of s.points) svg += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${o.lines === false ? 4 : 3}" style="fill:${s.color}"/>`;
    if (o.endDots) {
      const p = s.points.at(-1);
      svg += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" style="fill:${s.color}"/>`;
    }
  }
  for (const k of o.marks ?? []) {
    svg += `<circle class="mark" cx="${X(k.x)}" cy="${Y(k.y)}" r="7"/>`
      + `<text class="marklabel" x="${X(k.x) + (k.dx ?? 0)}" y="${Y(k.y) + (k.dy ?? -13)}" text-anchor="${k.anchor ?? 'middle'}">${esc(k.label)}</text>`;
  }
  svg += '</svg>';

  const legend = series.length > 1 && o.legend !== false
    ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`
    : '';
  el.innerHTML = legend + svg;
}

// rows: [{ label, value, note, color, gapBefore }]
// options: max, format, ref: { value, label }
export function barChart(el, rows, o = {}) {
  const format = o.format ?? String;
  const max = o.max ?? Math.max(...rows.map((r) => r.value), o.ref?.value ?? 0) * 1.05;
  const pos = (v) => `${((v / max) * 100).toFixed(2)}%`;
  const ref = o.ref ? `<i class="bar-ref" style="left:${pos(o.ref.value)}"></i>` : '';
  const body = rows.map((r) => `
    <div class="bar-row${r.gapBefore ? ' gap' : ''}">
      <div class="bar-label">${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</div>
      <div class="bar-track">${ref}<i class="bar-fill" style="width:${pos(r.value)};${r.color ? `background:${r.color}` : ''}"></i></div>
      <div class="bar-value">${esc(format(r.value))}</div>
    </div>`).join('');
  const key = o.ref ? `<div class="bar-key"><i class="bar-ref"></i>${esc(o.ref.label)}</div>` : '';
  el.innerHTML = `<div class="bars">${body}</div>${key}`;
}

// Bars that grow left or right from a centre line.
// rows: [{ label, note, value }]; options: format, max
export function divergingBars(el, rows, o = {}) {
  const format = o.format ?? String;
  const max = o.max ?? Math.max(...rows.map((r) => Math.abs(r.value))) * 1.1;
  el.innerHTML = `<div class="bars">${rows.map((r) => {
    const width = `${((Math.abs(r.value) / max) * 50).toFixed(2)}%`;
    const side = r.value < 0 ? `right:50%;width:${width}` : `left:50%;width:${width}`;
    return `
      <div class="bar-row wide">
        <div class="bar-label">${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</div>
        <div class="bar-track split"><i class="bar-fill ${r.value < 0 ? 'neg' : 'pos'}" style="${side}"></i></div>
        <div class="bar-value ${r.value < 0 ? 'neg' : 'pos'}">${esc(format(r.value))}</div>
      </div>`;
  }).join('')}</div>`;
}
