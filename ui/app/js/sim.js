// Simulador ¿y si…?: rango esperado de mañana con los coeficientes de HAR y HAR-E, y cuán raro sería un movimiento.
// Funciones puras. Describe el pasado: NO predice la dirección del precio.
import { es, escapeHtml, pct } from './format.js';

/** b0 + b1·x1 + … (igual que `ols.predict` de Python). */
export function predictRange(coef, features) {
  return coef.slice(1).reduce((sum, b, i) => sum + b * features[i], coef[0]);
}

/** Rango esperado de mañana con HAR (sin calendario) y con HAR-E (con o sin resultados mañana). */
export function expectedRanges(models, { rng, mean5, mean22 }, earn) {
  const floor = models.floor ?? 1e-4;
  const x = [rng, mean5, mean22];
  return {
    har: Math.max(predictRange(models.har.coef, x), floor),
    harE: Math.max(predictRange(models.har_e.coef, [...x, earn ? 1 : 0]), floor),
  };
}

function upperBound(sorted, v) {   // primer índice con valor > v
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= v) lo = mid + 1; else hi = mid; }
  return lo;
}
function lowerBound(sorted, v) {   // primer índice con valor >= v
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Fracción de valores (ordenados de menor a mayor) que son menores o iguales que `v`. */
export function rankBelow(sorted, v) {
  return sorted.length ? upperBound(sorted, v) / sorted.length : null;
}

/** Fracción de valores (|CAR| ordenados de menor a mayor) que igualan o superan `x`. */
export function tailAtLeast(sortedAbs, x) {
  return sortedAbs.length ? (sortedAbs.length - lowerBound(sortedAbs, x)) / sortedAbs.length : null;
}

/** Rangos reales históricos de una acción: todos los días y los de reacción a resultados (tipo 1), ordenados. */
export function historicalRanges(vol) {
  const all = vol.real.filter(v => v != null).sort((a, b) => a - b);
  const reaction = vol.real.filter((v, i) => v != null && vol.type[i] === 1).sort((a, b) => a - b);
  return { all, reaction };
}

/** Eventos de una categoría cuyo movimiento (|CAR| de 2 días) iguala o supera `x` (en fracción). */
export function eventTail(events, category, x) {
  const mine = events.filter(e => e.category === category && e.car1 != null);
  const hit = mine.filter(e => Math.abs(e.car1) >= x);
  return {
    n: mine.length, k: hit.length, up: hit.filter(e => e.car1 > 0).length, down: hit.filter(e => e.car1 < 0).length,
    share: mine.length ? hit.length / mine.length : null,
  };
}

const clamp100 = v => Math.max(0, Math.min(100, v));

/** Dos barras: rango esperado de mañana con HAR y con HAR-E, más el rango real de hoy como referencia. */
export function rangeBarsHTML(r, todayReal) {
  const max = Math.max(r.har, r.harE, todayReal ?? 0) * 1.1;
  const bar = (label, v, cls, note) =>
    `<div class="sbar"><span class="sbar-label">${label}</span><div class="track"><div class="bar ${cls}" style="width:${clamp100((v / max) * 100).toFixed(1)}%"></div></div>` +
    `<b>${pct(v)}</b><small>${note}</small></div>`;
  return bar('HAR', r.har, 'bar-muted', 'sin saber si hay resultados') +
    bar('HAR-E', r.harE, '', 'con el calendario de resultados') +
    (todayReal != null ? bar('Hoy', todayReal, 'bar-ink', 'rango real de hoy') : '');
}

/** «Un rango de X está por encima del Y % de los días de NVDA…». */
export function percentileHTML(symbol, value, ranks, earn) {
  const above = f => `${es(f * 100, 0)} %`;
  const parts = [`Un rango de <b>${pct(value)}</b> es mayor o igual que el de <b>${above(ranks.all)}</b> de los días de ${escapeHtml(symbol)}`];
  if (earn && ranks.reaction != null) parts.push(`y que el de <b>${above(ranks.reaction)}</b> de los días de reacción a resultados`);
  return `${parts.join(' ')}.`;
}

/** «¿Cuán raro sería un movimiento de ±X %?»: en un día normal (fechas al azar) y tras resultados de esa acción. */
export function rarityHTML(symbol, x, placeboShare, tail, placeboN = 0) {
  const normal = placeboShare == null ? 'sin datos de fechas al azar'
    : placeboShare === 0 ? `<b>ninguna</b> de las ${placeboN} fechas al azar de un día cualquiera`
      : `<b>${es(placeboShare * 100, placeboShare < 0.1 ? 1 : 0)} %</b> de las ${placeboN} fechas al azar de un día cualquiera`;
  const events = tail.n
    ? `<b>${tail.k} de ${tail.n}</b> avisos de resultados de ${escapeHtml(symbol)} (${es(tail.share * 100, 0)} %: ${tail.up} subieron y ${tail.down} bajaron)`
    : 'no hay avisos de resultados de esta acción';
  return `Un movimiento de ±${pct(x, 1)} en dos días respecto al mercado ocurre en ${normal}; tras resultados, en ${events}.`;
}
