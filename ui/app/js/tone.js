// Comparador de tono: gráfico de dispersión (tono relativo frente a reacción) y contrastes. Funciones puras.
import { COLORS } from './theme.js';
import { commaDecimals, es, escapeHtml } from './format.js';

const SYMBOL_STYLE = [   // color y forma por acción: se distinguen también en blanco y negro
  { color: COLORS.blue, shape: 'circle' }, { color: COLORS.magenta, shape: 'square' },
  { color: COLORS.ink, shape: 'triangle' }, { color: COLORS.muted, shape: 'diamond' },
];

export function styleFor(symbols) {
  const map = new Map();
  [...new Set(symbols)].sort().forEach((s, i) => map.set(s, SYMBOL_STYLE[i % SYMBOL_STYLE.length]));
  return map;
}

function shapeSvg(shape, x, y, color) {
  const r = 5.5;
  if (shape === 'square') return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" fill="${color}" fill-opacity=".75"/>`;
  if (shape === 'triangle') return `<path d="M${x} ${y - r - 1} L${x + r + 1} ${y + r} L${x - r - 1} ${y + r} Z" fill="${color}" fill-opacity=".75"/>`;
  if (shape === 'diamond') return `<path d="M${x} ${y - r - 1} L${x + r + 1} ${y} L${x} ${y + r + 1} L${x - r - 1} ${y} Z" fill="${color}" fill-opacity=".75"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" fill-opacity=".75"/>`;
}

function niceStep(span) {
  const raw = span / 5, pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * pow;
}

/** Dispersión: x = tono relativo, y = reacción (CAR de 2 días, en %). Las líneas del 0 dividen buen/mal tono y suba/baja. */
export function scatterSvg(points, title) {
  if (!points.length) return '';
  const W = 640, H = 380, left = 56, right = 16, top = 18, bottom = 44;
  const xs = points.map(p => p.tone), ys = points.map(p => p.car1 * 100);
  const xm = Math.max(0.05, ...xs.map(Math.abs)) * 1.1, ym = Math.max(1, ...ys.map(Math.abs)) * 1.1;
  const x = v => left + ((v + xm) / (2 * xm)) * (W - left - right);
  const y = v => top + ((ym - v) / (2 * ym)) * (H - top - bottom);
  const style = styleFor(points.map(p => p.symbol));
  const out = [`<rect x="${left}" y="${top}" width="${W - left - right}" height="${H - top - bottom}" fill="#fff" stroke="${COLORS.border}"/>`];
  const xt = niceStep(2 * xm), yt = niceStep(2 * ym);
  for (let v = -Math.floor(xm / xt) * xt; v <= xm + 1e-9; v += xt) {
    out.push(`<line x1="${x(v)}" y1="${top}" x2="${x(v)}" y2="${H - bottom}" stroke="${Math.abs(v) < 1e-9 ? COLORS.ink : COLORS.grid}" stroke-width="${Math.abs(v) < 1e-9 ? 1.5 : 1}"${Math.abs(v) < 1e-9 ? ' stroke-dasharray="4 3"' : ''}/>`);
    out.push(`<text x="${x(v)}" y="${H - bottom + 16}" font-size="11" text-anchor="middle" fill="${COLORS.muted}">${es(v, 2)}</text>`);
  }
  for (let v = -Math.floor(ym / yt) * yt; v <= ym + 1e-9; v += yt) {
    out.push(`<line x1="${left}" y1="${y(v)}" x2="${W - right}" y2="${y(v)}" stroke="${Math.abs(v) < 1e-9 ? COLORS.ink : COLORS.grid}" stroke-width="${Math.abs(v) < 1e-9 ? 1.5 : 1}"${Math.abs(v) < 1e-9 ? ' stroke-dasharray="4 3"' : ''}/>`);
    out.push(`<text x="${left - 8}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="${COLORS.muted}">${es(v, 0)} %</text>`);
  }
  out.push(`<text x="${(left + W - right) / 2}" y="${H - 6}" font-size="12" text-anchor="middle" fill="${COLORS.ink}">tono relativo (← más negativo que de costumbre · más positivo →)</text>`);
  out.push(`<text transform="translate(14 ${(top + H - bottom) / 2}) rotate(-90)" font-size="12" text-anchor="middle" fill="${COLORS.ink}">reacción de la acción (CAR de 2 días)</text>`);
  for (const p of points) {
    const st = style.get(p.symbol);
    out.push(`<g><title>${escapeHtml(p.symbol)} · ${escapeHtml(p.session)} · tono ${es(p.tone, 2)} · reacción ${es(p.car1 * 100, 2)} %</title>${shapeSvg(st.shape, x(p.tone), y(p.car1 * 100), st.color)}</g>`);
  }
  return `<svg class="scatter" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(`${title}. ${points.length} comunicados.`)}">${out.join('')}</svg>`;
}

export function scatterLegendHTML(points) {
  const style = styleFor(points.map(p => p.symbol));
  return [...style].map(([sym, st]) => `<span class="lg"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${shapeSvg(st.shape, 8, 8, st.color)}</svg> ${escapeHtml(sym)}</span>`).join('');
}

const CONTRASTS = [
  ['spearman', 'Correlación entre el tono y la reacción con signo (Spearman)', v => `${v >= 0 ? '+' : '−'}${es(Math.abs(v), 3)}`],
  ['abs_spearman', 'Correlación entre |tono| y |reacción|', v => `${v >= 0 ? '+' : '−'}${es(Math.abs(v), 3)}`],
  ['tercile_gap', 'Reacción del tercio de tono más alto menos el más bajo (puntos)', v => `${v >= 0 ? '+' : '−'}${es(Math.abs(v), 2)}`],
];

/** Tabla de los cuatro contrastes de una variante, con el umbral de Bonferroni de las cuatro variantes. */
export function contrastsHTML(variant, threshold) {
  const c = variant.contrasts;
  const rows = CONTRASTS.map(([key, label, fmt]) =>
    `<tr><th scope="row">${label}</th><td>${fmt(c[key].value)}</td><td>${es(c[key].p, 4)}</td>` +
    `<td>${c[key].p < threshold ? '<span class="v v-better">pasa</span>' : '<span class="v v-tie">no pasa</span>'}</td></tr>`).join('');
  const sign = `<tr><th scope="row">Acierto de signo (el tono relativo y la reacción van en el mismo sentido)</th><td>${es(c.sign.accuracy * 100, 1)} % ± ${es(c.sign.margin * 100, 1)}</td><td>–</td>` +
    `<td><small class="muted">${c.sign.accuracy - c.sign.margin <= 0.5 ? 'el intervalo incluye el 50 %' : 'el intervalo deja fuera el 50 %: 1 de 16 contrastes, no se lee como señal'}</small></td></tr>`;
  const omitted = variant.no_part ? ` ${variant.no_part} comunicados se omiten por no tener citas.` : '';
  return `<table class="mtable"><thead><tr><th>Contraste</th><th>Resultado</th><th>p</th><th>Umbral ${es(threshold, 4)}</th></tr></thead><tbody>${rows}${sign}</tbody></table>` +
    `<p class="muted small">${variant.n} comunicados; con ese tamaño solo se distinguen del azar correlaciones de ±${es(c.min_corr, 2)} o más.${omitted}</p>`;
}

export function toneNote(tone) {
  return commaDecimals(tone.headline);
}
