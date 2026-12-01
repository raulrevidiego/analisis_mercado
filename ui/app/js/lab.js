// Laboratorio de permutaciones: tabla de p-valores recalculados y su lectura. Funciones puras.
import { es, escapeHtml, pValue } from './format.js';
import { categoryLabel } from './events.js';

/** Ruido típico del Monte Carlo en un p: √(p(1−p)/remuestreos). */
export function mcNoise(p, draws) {
  return Math.sqrt(Math.max(p * (1 - p), 0) / draws);
}

export function secondsText(s) {
  return s < 1 ? `${es(s, 3)} s` : `${es(s, 2)} s`;
}

export function rateText(r) {
  const rate = r.rate;
  const q = rate >= 1e6 ? `${es(rate / 1e6, 1)} millones` : rate >= 1e3 ? `${es(rate / 1e3, 0)} mil` : es(rate, 0);
  const how = r.engine === 'cpp' ? `C++ con ${r.threads} ${r.threads === 1 ? 'hilo' : 'hilos'}` : 'Python';
  return `Calculado en ${secondsText(r.seconds)} con ${how}: ${q} de remuestreos por segundo (${r.draws.toLocaleString('es-ES')} remuestreos × ${r.resamples / r.draws} contrastes).`;
}

const same = (a, b) => Math.abs(a - b) <= 1e-6;

/** ¿Reproduce el estudio? Solo si coinciden remuestreos, semilla y motor; entonces los p deben ser los mismos. */
export function studyMatch(result, summary) {
  if (!summary || result.draws !== summary.draws || result.seed !== summary.seed || result.engine !== summary.engine) return null;
  const byCat = new Map(summary.categories.map(c => [c.category, c]));
  return result.categories.every(c => byCat.has(c.category) && same(c.p, byCat.get(c.category).p) && same(c.p_abs, byCat.get(c.category).p_abs));
}

export function labNote(result, summary) {
  const match = studyMatch(result, summary);
  if (match === true) return 'Con los mismos remuestreos, semilla y motor que el estudio, los p son exactamente los del estudio.';
  if (match === false) return 'Atención: con los mismos remuestreos, semilla y motor que el estudio los p deberían coincidir y no lo hacen.';
  return 'Con otros remuestreos, semilla o motor los p cambian un poco: es el ruido del Monte Carlo (el ± de la tabla). Si un p cruza el umbral por poco, no es una diferencia real.';
}

export function labTableHTML(result) {
  const verdict = p => (p < result.threshold ? '<span class="v v-better">pasa</span>' : '<span class="v v-tie">no pasa</span>');
  const cell = p => `${escapeHtml(pValue(p, result.draws))} <small>± ${es(mcNoise(p, result.draws), p < 0.001 ? 6 : 4)}</small> ${verdict(p)}`;
  const rows = result.categories.map(c =>
    `<tr><th scope="row">${escapeHtml(categoryLabel(c.category))}</th><td>${c.n}</td><td>${cell(c.p_abs)}</td><td>${cell(c.p)}</td></tr>`).join('');
  return `<table class="mtable"><thead><tr><th>Categoría</th><th>Avisos</th><th>p del tamaño (|CAR|)</th><th>p de la dirección (CAR con signo)</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p class="muted small">Umbral de Bonferroni: p &lt; ${es(result.threshold, 4)}. El p mínimo posible con ${result.draws.toLocaleString('es-ES')} remuestreos es ${es(result.min_p, 6)}.</p>`;
}

/** «Con 20.000 remuestreos, Python tarda X y C++ Y: ×Z más rápido». Compara las dos ejecuciones del mismo cálculo. */
export function speedupText(py, cpp) {
  const times = cpp.seconds > 0 ? py.seconds / cpp.seconds : null;
  const agree = py.categories.every((c, i) => {
    const o = cpp.categories[i];
    const noise = mcNoise((c.p + o.p) / 2, py.draws) * Math.SQRT2 * 4 + 1e-9;
    return Math.abs(c.p - o.p) <= noise && Math.abs(c.p_abs - o.p_abs) <= noise;
  });
  return `Con ${py.draws.toLocaleString('es-ES')} remuestreos: Python tarda ${secondsText(py.seconds)} y C++ con ${cpp.threads} ${cpp.threads === 1 ? 'hilo' : 'hilos'} ` +
    `tarda ${secondsText(cpp.seconds)}${times ? `, ${es(times, times < 10 ? 1 : 0)} veces más rápido` : ''}. ` +
    (agree ? 'Los p coinciden salvo el ruido del Monte Carlo (usan generadores de números aleatorios distintos).' : 'Atención: los p difieren más de lo esperable por el ruido del Monte Carlo.');
}
