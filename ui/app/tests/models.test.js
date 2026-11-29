import test from 'node:test';
import assert from 'node:assert/strict';
import { forestSvg, gainText, kpiHTML, markedDays, modelsTableHTML, poolSeries, sampleFor, seriesOf, verdict } from '../js/models.js';

const VOL_A = { sessions: ['2026-01-02', '2026-01-05', '2026-01-06'], real: [0.02, 0.04, 0.03], har: [null, 0.03, 0.03], nn: null, type: [0, 1, 2] };
const VOL_B = { sessions: ['2026-01-02', '2026-01-05', '2026-01-07'], real: [0.04, 0.02, 0.01], har: [0.01, null, 0.02], nn: null, type: [0, 0, 1] };

test('seriesOf omite huecos y columnas que no existen', () => {
  assert.deepEqual(seriesOf(VOL_A, 'har'), [{ time: '2026-01-05', value: 0.03 }, { time: '2026-01-06', value: 0.03 }]);
  assert.deepEqual(seriesOf(VOL_A, 'nn'), []);
});

test('poolSeries promedia entre acciones solo con los valores presentes y va ordenada', () => {
  const pool = poolSeries([VOL_A, VOL_B], 'real');
  assert.deepEqual(pool.map(p => p.time), ['2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07']);
  assert.ok(Math.abs(pool[0].value - 0.03) < 1e-12 && Math.abs(pool[1].value - 0.03) < 1e-12);
  assert.equal(pool[2].value, 0.03);   // solo A tiene ese día
  assert.deepEqual(poolSeries([VOL_A, VOL_B], 'har').map(p => p.time), ['2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07']);
});

test('markedDays cambia con el tipo de día', () => {
  assert.deepEqual(markedDays([VOL_A, VOL_B], 'all'), ['2026-01-05', '2026-01-07']);
  assert.deepEqual(markedDays([VOL_A, VOL_B], 'eve'), ['2026-01-05', '2026-01-07']);
  assert.deepEqual(markedDays([VOL_A, VOL_B], 'day'), ['2026-01-06']);
  assert.deepEqual(markedDays([VOL_A, VOL_B], 'rest'), []);
});

test('verdict y gainText (los datos vienen ya en tanto por ciento)', () => {
  assert.equal(verdict(-4.1, 2.3), 'worse');
  assert.equal(verdict(-0.1, 3.7), 'tie');
  assert.equal(verdict(6, 2), 'better');
  assert.equal(verdict(-2.3, 2.3), 'tie');   // el margen toca el 0: no se afirma nada
  assert.equal(gainText(-4.12, 2.31), '−4,1 ± 2,3 %');
  assert.equal(gainText(3.35, 3.7), '+3,4 ± 3,7 %');
  assert.equal(gainText(-412.3, 166.6), '−412 ± 167 %');
});

const ROWS = [
  { model: 'har', mae: 0.01854, mae_gain: -65.6, mae_margin: 20.6, qlike: 1.306, qlike_gain: -412.3, qlike_margin: 166.6 },
  { model: 'har_enext', mae: 0.0112, mae_gain: 0, mae_margin: 0, qlike: 0.255, qlike_gain: 0, qlike_margin: 0 },
  { model: 'nn', mae: 0.01265, mae_gain: -13.0, mae_margin: 8.3, qlike: 0.332, qlike_gain: 3.0, qlike_margin: 4.0 },
];

test('forestSvg dibuja HAR y la red (no la referencia), con forma por veredicto y avisa de lo que sale de escala', () => {
  const svg = forestSvg(ROWS, 'mae', 'MAE frente a HAR-E');
  assert.match(svg, /^<svg class="forest"/);
  assert.match(svg, /−65,6 ± 20,6 %/);
  assert.match(svg, /−13,0 ± 8,3 %/);
  assert.equal((svg.match(/<path d="M/g) ?? []).length, 2);   // dos rombos: ambos pierden con claridad
  assert.doesNotMatch(svg, />HAR-E<\/text>/);                  // HAR-E es la línea del 0 (rotulada «0 % (HAR-E)»), no una fila
  const q = forestSvg(ROWS, 'qlike', 'QLIKE frente a HAR-E');
  assert.match(q, /−412 ± 167 %\s*\(fuera de escala\)/);
  assert.match(q, /<circle cx="[\d.]+" cy="[\d.]+" r="6" fill="#fff"/);   // el empate de la red se dibuja hueco
  assert.match(q, /aria-label="QLIKE frente a HAR-E\. HAR: −412 ± 167 %, pierde con claridad\. Red neuronal: \+3,0 ± 4,0 %, empate dentro del margen"/);
  assert.equal(forestSvg([ROWS[1]], 'mae', 'x'), '');
});

test('modelsTableHTML muestra la referencia sin comparación y la lectura de cada modelo', () => {
  const html = modelsTableHTML({ rows: ROWS });
  assert.match(html, /HAR-E <small>\(referencia\)<\/small><\/th><td>1,12<\/td>/);
  assert.match(html, /v-worse">−65,6 ± 20,6 %<\/span> <small>pierde con claridad/);
  assert.match(html, /v-tie">\+3,0 ± 4,0 %<\/span> <small>empate dentro del margen/);
});

const MODELS = {
  samples: [{ key: 'NVDA__eve', scope: 'NVDA', kind: 'eve', label: 'NVDA · víspera de resultados', n: 21, mean_range: 0.045, rows: ROWS }],
  cards: { best_classic: { mae_har: 0.01854, mae_har_e: 0.0112, reduction: 0.396, days: 81, significant: true }, nn: { stocks: 4, mae_worse_in: 4, better_in: 0 } },
};

test('sampleFor y kpiHTML cuentan lo que dicen los datos', () => {
  assert.equal(sampleFor(MODELS, 'NVDA', 'eve').n, 21);
  assert.equal(sampleFor(MODELS, 'NVDA', 'all'), null);
  const html = kpiHTML(MODELS, MODELS.samples[0]);
  assert.match(html, /1,12 <small>frente a<\/small> 1,85/);
  assert.match(html, /un 39,6 % menos/);
  assert.match(html, /No supera a HAR-E/);
  assert.match(html, /Peor en MAE en 4 de 4 acciones y no gana en ninguna/);
  assert.match(html, /21 días/);
  const sinRed = kpiHTML({ samples: [], cards: { best_classic: null, nn: null } }, null);
  assert.match(sinRed, /evaluate_nn/);
  assert.match(sinRed, /Sin días de este tipo/);
});
