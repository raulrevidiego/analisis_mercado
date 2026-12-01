// Pantalla «Estudio de eventos»: filas por categoría con su barra, insignia y comprobaciones de robustez. Funciones puras.
import { categoryLabel } from './events.js';
import { commaDecimals, es, escapeHtml, pValue, pct, signedPct } from './format.js';

export const BADGE_CLASS = { none: 'b-none', unchecked: 'b-unchecked', ok: 'b-ok', mixed: 'b-mixed', fragile: 'b-fragile' };

/** Primero las que superan el umbral (de más a menos reacción relativa) y después las demás por número de avisos. */
export function sortCategories(categories) {
  const ratio = c => c.mean_abs_car1 / c.expected_abs;
  const sig = categories.filter(c => c.badge.level !== 'none').sort((a, b) => ratio(b) - ratio(a));
  const rest = categories.filter(c => c.badge.level === 'none').sort((a, b) => b.n - a.n);
  return [...sig, ...rest];
}

export function categoryRowHTML(c, max, draws) {
  const ratio = c.mean_abs_car1 / c.expected_abs;
  const bar = Math.max(0.5, (c.mean_abs_car1 / max) * 100);
  const chance = (c.expected_abs / max) * 100;
  const dirNote = c.p < 0.05 ? '' : ' Sin dirección detectable: los buenos y los malos avisos se compensan.';
  return `<article class="cat" data-cat="${escapeHtml(c.category)}">` +
    `<header><h3>${escapeHtml(categoryLabel(c.category))} <small>${c.n} avisos</small></h3>` +
    `<span class="badge-b ${BADGE_CLASS[c.badge.level] ?? ''}">${escapeHtml(c.badge.label)}</span></header>` +
    `<div class="bar-row" role="img" aria-label="Reacción media sin signo ${pct(c.mean_abs_car1)} frente a ${pct(c.expected_abs)} esperado en un día normal">` +
    `<div class="track"><div class="bar" style="width:${bar.toFixed(1)}%"></div><div class="chance" style="left:${chance.toFixed(1)}%"></div></div>` +
    `<div class="bar-nums"><b>${pct(c.mean_abs_car1)}</b> <span>frente a ${pct(c.expected_abs)} esperado (×${es(ratio, 1)}) · p ${escapeHtml(pValue(c.p_abs, draws).startsWith('<') ? pValue(c.p_abs, draws) : `= ${pValue(c.p_abs, draws)}`)}</span></div></div>` +
    `<p class="dir">Dirección media (CAR con signo): <b>${signedPct(c.mean_car1)}</b> ± ${es(c.margin * 100)} % (p = ${es(c.p, 3)}; suben el ${es(c.share_pos * 100, 0)} % de los avisos).${dirNote}</p>` +
    (c.badge.detail ? `<p class="detail">${escapeHtml(commaDecimals(c.badge.detail))}</p>` : '') +
    `<details><summary>Ver comprobaciones</summary>${robustnessHTML(c, draws)}</details></article>`;
}

function testRow(label, t, draws, flag = '') {
  return `<tr><th scope="row">${label}${flag}</th><td>${t.n}</td><td>${pct(t.mean_abs)}</td><td>${pct(t.expected_abs)}</td><td>×${es(t.ratio, 2)}</td><td>${escapeHtml(pValue(t.p, draws))}</td></tr>`;
}

export function robustnessHTML(c, draws) {
  const r = c.robustness;
  if (!r) {
    return c.badge.level === 'none'
      ? '<p class="muted">No supera el umbral de Bonferroni: no hay nada que comprobar.</p>'
      : '<p class="muted">Pocos avisos para repetir el contraste.</p>';
  }
  const head = '<thead><tr><th></th><th>Avisos</th><th>|CAR| medio</th><th>Azar</th><th>Cociente</th><th>p</th></tr></thead>';
  const exceptions = new Set(r.exceptions ?? []);
  const stockRows = r.by_stock.map(t => testRow(`Solo ${escapeHtml(t.symbol)}`, t, draws, exceptions.has(t.symbol) ? ' <small class="warn">sin efecto aquí</small>' : '')).join('');
  const looRows = r.without_stock.map(t => testRow(`Sin ${escapeHtml(t.without)}`, t, draws)).join('');
  const trimmed = r.trimmed
    ? testRow(`Sin los ${r.trimmed.dropped.length} mayores`, r.trimmed, draws) +
      `<tr><td colspan="6" class="muted small">Quitados: ${r.trimmed.dropped.map(([s, v]) => `${escapeHtml(s)} ${pct(v, 1)}`).join(', ')}. Prueba conservadora: se quitan de los eventos reales pero no de las fechas al azar.</td></tr>`
    : '';
  const why = r.reasons?.length ? `<p class="warn">Deja de pasar el umbral en: ${r.reasons.map(t => escapeHtml(commaDecimals(t))).join('; ')}.</p>` : '';
  return `<p class="muted small">Mediana de |CAR|: ${pct(r.median_abs)} frente a ${pct(r.expected_median)} del azar.</p>` +
    `<div class="scroll"><table class="mtable">${head}<tbody>${stockRows}${looRows}${trimmed}</tbody></table></div>${why}`;
}

export function studyFooter(summary) {
  const n = summary.categories.length * 2;
  return `Umbral de Bonferroni: p < ${es(summary.threshold, 4)} (${n} contrastes). ${summary.draws.toLocaleString('es-ES')} remuestreos, semilla ${summary.seed}, ` +
    `motor ${summary.engine === 'cpp' ? 'C++' : 'Python'}. ${summary.counts.independent} avisos independientes de ${summary.counts.analyzed} analizados ` +
    `(${summary.counts.merged_same_day} fusionados por coincidir el mismo día y ${summary.counts.dropped_overlap} descartados por solaparse con otro de mayor prioridad).`;
}
