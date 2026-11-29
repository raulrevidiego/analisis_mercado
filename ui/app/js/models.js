// Pantalla «Volatilidad y modelos»: series para el gráfico, tarjetas, gráfico de bosque (mejora ± margen) y tabla.
// Funciones puras. Ojo con las unidades de models.json: `mae` y `mean_range` son fracciones; `*_gain` y `*_margin` están en tanto por ciento.
import { COLORS } from './theme.js';
import { es, escapeHtml, pct } from './format.js';

export const MODEL_LABEL = { har: 'HAR', har_enext: 'HAR-E', nn: 'Red neuronal' };
export const KIND_LABEL = { all: 'Todos los días', eve: 'Víspera de resultados', day: 'Día de resultados', rest: 'Resto de días' };
export const KIND_HELP = {
  all: 'Todos los días de test.',
  eve: 'Predicciones hechas la víspera de unos resultados (mañana hay evento).',
  day: 'Predicciones hechas el día de resultados, para el día siguiente.',
  rest: 'Los demás días, sin resultados ni a la vista ni de ayer.',
};
const CLIP = 100;   // el gráfico de bosque recorta en ±100 %; las cifras reales van siempre en el texto

export function sampleFor(models, scope, kind) {
  return models.samples.find(s => s.key === `${scope}__${kind}`) ?? null;
}

/** Serie {time, value} de una columna de volatility.json, sin huecos. */
export function seriesOf(vol, key) {
  const values = vol[key];
  if (!values) return [];
  return vol.sessions.map((time, i) => ({ time, value: values[i] })).filter(p => p.value != null);
}

/** Media entre acciones, día a día (para «Conjunto»): solo cuentan las acciones con valor ese día. */
export function poolSeries(vols, key) {
  const acc = new Map();
  for (const vol of vols) {
    const values = vol[key];
    if (!values) continue;
    vol.sessions.forEach((t, i) => {
      if (values[i] == null) return;
      const a = acc.get(t) ?? [0, 0];
      a[0] += values[i]; a[1] += 1;
      acc.set(t, a);
    });
  }
  return [...acc].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([time, [sum, n]]) => ({ time, value: sum / n }));
}

/** Días a marcar según el tipo de día elegido: tipo 1 (reacción a resultados) en «todos» y «víspera», tipo 2 en «día de resultados», nada en «resto». */
export function markedDays(vols, kind) {
  const want = kind === 'day' ? 2 : kind === 'rest' ? null : 1;
  if (want == null) return [];
  const days = new Set();
  for (const vol of vols) vol.sessions.forEach((t, i) => { if (vol.type[i] === want) days.add(t); });
  return [...days].sort();
}

/** 'worse' si pierde con claridad (todo el intervalo por debajo de 0), 'better' si gana con claridad, 'tie' si el margen incluye el 0. */
export function verdict(gain, margin) {
  if (gain + margin < 0) return 'worse';
  if (gain - margin > 0) return 'better';
  return 'tie';
}
const VERDICT_TEXT = { worse: 'pierde con claridad', better: 'gana con claridad', tie: 'empate dentro del margen' };

/** «−4,1 ± 2,3 %» (los datos ya vienen en tanto por ciento). */
export function gainText(gain, margin) {
  const d = Math.abs(gain) >= 100 ? 0 : 1;
  return `${gain >= 0 ? '+' : '−'}${es(Math.abs(gain), d)} ± ${es(margin, d)} %`;
}

const SHAPE = { better: 'circle', worse: 'diamond', tie: 'ring' };   // formas distintas: también se leen en blanco y negro
const VERDICT_COLOR = { better: COLORS.blue, worse: COLORS.magenta, tie: COLORS.muted };

function marker(shape, cx, cy, color) {
  if (shape === 'diamond') return `<path d="M${cx} ${cy - 8} L${cx + 8} ${cy} L${cx} ${cy + 8} L${cx - 8} ${cy} Z" fill="${color}"/>`;
  if (shape === 'ring') return `<circle cx="${cx}" cy="${cy}" r="6" fill="#fff" stroke="${color}" stroke-width="2.5"/>`;
  return `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${color}"/>`;
}

/** Gráfico de bosque: mejora de cada modelo frente a HAR-E (la línea del 0) con su margen del 95 %, para MAE o QLIKE. */
export function forestSvg(rows, metric, title) {
  const items = rows.filter(r => r.model !== 'har_enext');
  if (!items.length) return '';
  const W = 540, left = 118, right = 24, top = 44, rowH = 50, bottom = 40;
  const H = top + rowH * items.length + bottom;
  const x = v => left + ((Math.max(-CLIP, Math.min(CLIP, v)) + CLIP) / (2 * CLIP)) * (W - left - right);
  const parts = [`<text x="${left}" y="16" font-size="13" font-weight="700" fill="${COLORS.ink}">${escapeHtml(title)}</text>`];
  for (const t of [-100, -50, 0, 50, 100]) {
    parts.push(`<line x1="${x(t)}" y1="${top - 8}" x2="${x(t)}" y2="${H - bottom + 8}" stroke="${t === 0 ? COLORS.ink : COLORS.grid}" stroke-width="${t === 0 ? 1.5 : 1}"${t === 0 ? ' stroke-dasharray="4 3"' : ''}/>`);
    parts.push(`<text x="${x(t)}" y="${H - bottom + 24}" font-size="11" text-anchor="middle" fill="${COLORS.muted}">${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(t)}${t === 0 ? ' % (HAR-E)' : ''}</text>`);
  }
  parts.push(`<text x="${left}" y="${top - 18}" font-size="11" fill="${COLORS.muted}">← peor que HAR-E</text>`);
  parts.push(`<text x="${W - right}" y="${top - 18}" font-size="11" text-anchor="end" fill="${COLORS.muted}">mejor que HAR-E →</text>`);
  const summary = [];
  items.forEach((r, i) => {
    const gain = r[`${metric}_gain`], margin = r[`${metric}_margin`];
    const v = verdict(gain, margin);
    const y = top + rowH * i + rowH / 2;
    const lo = x(gain - margin), hi = x(gain + margin), color = VERDICT_COLOR[v];
    parts.push(`<text x="${left - 12}" y="${y + 4}" font-size="13" text-anchor="end" fill="${COLORS.ink}">${MODEL_LABEL[r.model] ?? escapeHtml(r.model)}</text>`);
    parts.push(`<line x1="${lo}" y1="${y}" x2="${hi}" y2="${y}" stroke="${COLORS.ink}" stroke-width="2"/>`);
    parts.push(`<line x1="${lo}" y1="${y - 6}" x2="${lo}" y2="${y + 6}" stroke="${COLORS.ink}" stroke-width="2"/>`);
    parts.push(`<line x1="${hi}" y1="${y - 6}" x2="${hi}" y2="${y + 6}" stroke="${COLORS.ink}" stroke-width="2"/>`);
    parts.push(marker(SHAPE[v], x(gain), y, color));
    const clipped = gain - margin < -CLIP || gain + margin > CLIP;
    parts.push(`<text x="${x(gain)}" y="${y - 14}" font-size="12" text-anchor="middle" font-weight="600" fill="${color}">${gainText(gain, margin)}${clipped ? ' (fuera de escala)' : ''}</text>`);
    summary.push(`${MODEL_LABEL[r.model] ?? r.model}: ${gainText(gain, margin)}, ${VERDICT_TEXT[v]}`);
  });
  return `<svg class="forest" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(`${title}. ${summary.join('. ')}`)}">${parts.join('')}</svg>`;
}

/** Tabla de la comparación: error medio y mejora frente a HAR-E (con margen) de cada modelo, con su lectura. */
export function modelsTableHTML(sample) {
  const head = '<tr><th>Modelo</th><th>MAE <small>(puntos de rango)</small></th><th>MAE frente a HAR-E</th><th>QLIKE</th><th>QLIKE frente a HAR-E</th></tr>';
  const cell = (gain, margin) => {
    const v = verdict(gain, margin);
    return `<td><span class="v v-${v}">${gainText(gain, margin)}</span> <small>${VERDICT_TEXT[v]}</small></td>`;
  };
  const rows = sample.rows.map(r => r.model === 'har_enext'
    ? `<tr class="ref"><th scope="row">${MODEL_LABEL[r.model]} <small>(referencia)</small></th><td>${es(r.mae * 100)}</td><td class="muted">–</td><td>${es(r.qlike, 3)}</td><td class="muted">–</td></tr>`
    : `<tr><th scope="row">${MODEL_LABEL[r.model] ?? escapeHtml(r.model)}</th><td>${es(r.mae * 100)}</td>${cell(r.mae_gain, r.mae_margin)}<td>${es(r.qlike, 3)}</td>${cell(r.qlike_gain, r.qlike_margin)}</tr>`);
  return `<table class="mtable"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Tres tarjetas: mejor modelo clásico, red neuronal y tamaño de la muestra elegida. */
export function kpiHTML(models, sample) {
  const best = models.cards?.best_classic;
  const nn = models.cards?.nn;
  const card = (title, body, cls = '') => `<div class="card kpi ${cls}"><h3>${title}</h3>${body}</div>`;
  const c1 = best
    ? card('Mejor modelo clásico: HAR-E',
      `<p class="kpi-big">${es(best.mae_har_e * 100)} <small>frente a</small> ${es(best.mae_har * 100)}</p>` +
      `<p>Error medio en puntos de rango en la víspera de resultados (HAR-E frente a HAR): ${best.significant ? `un ${es(best.reduction * 100, 1)} % menos` : 'sin diferencia clara'}. ${best.days} días del conjunto.</p>`)
    : card('Mejor modelo clásico', '<p class="muted">Sin días de víspera suficientes.</p>');
  const c2 = nn
    ? card('Red neuronal',
      `<p class="kpi-big">${nn.better_in === 0 ? 'No supera a HAR-E' : `Mejor en ${nn.better_in} de ${nn.stocks}`}</p>` +
      `<p>Peor en MAE en ${nn.mae_worse_in} de ${nn.stocks} acciones${nn.better_in === 0 ? ' y no gana en ninguna' : ''}. Mira el gráfico de bosque: los márgenes mandan.</p>`, nn.better_in === 0 ? 'kpi-warn' : '')
    : card('Red neuronal', '<p class="muted">No hay predicciones de la red: ejecuta <code>python -m backend.training.evaluate_nn</code> y vuelve a generar los datos.</p>');
  const c3 = sample
    ? card('Muestra elegida', `<p class="kpi-big">${sample.n.toLocaleString('es-ES')} días</p><p>${escapeHtml(sample.label)}. Rango diario medio real: ${pct(sample.mean_range)}. Los márgenes ± son del 95 %.</p>`)
    : card('Muestra elegida', '<p class="muted">Sin días de este tipo para esta acción.</p>');
  return c1 + c2 + c3;
}
