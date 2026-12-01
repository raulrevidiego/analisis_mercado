import test from 'node:test';
import assert from 'node:assert/strict';
import { eventTail, expectedRanges, historicalRanges, percentileHTML, predictRange, rangeBarsHTML, rankBelow, rarityHTML, tailAtLeast } from '../js/sim.js';

// Coeficientes de ejemplo ([intercepto, hoy, media 5, media 22 (, resultados mañana)]).
const MODELS = { floor: 1e-4, har: { coef: [0.002, 0.1, 0.2, 0.5] }, har_e: { coef: [0.002, 0.1, 0.2, 0.5, 0.012] } };
const FEATURES = { rng: 0.02, mean5: 0.025, mean22: 0.03 };

test('predictRange es b0 + Σ bi·xi (igual que ols.predict de Python)', () => {
  assert.ok(Math.abs(predictRange([0.002, 0.1, 0.2, 0.5], [0.02, 0.025, 0.03]) - (0.002 + 0.002 + 0.005 + 0.015)) < 1e-12);
});

test('expectedRanges: HAR-E sube con el calendario y respeta el suelo', () => {
  const sin = expectedRanges(MODELS, FEATURES, false), con = expectedRanges(MODELS, FEATURES, true);
  assert.ok(Math.abs(sin.har - 0.024) < 1e-12 && Math.abs(sin.harE - 0.024) < 1e-12);
  assert.ok(Math.abs(con.harE - 0.036) < 1e-12 && Math.abs(con.har - 0.024) < 1e-12);   // HAR no sabe del calendario
  const bajo = expectedRanges({ floor: 1e-4, har: { coef: [-1, 0, 0, 0] }, har_e: { coef: [-1, 0, 0, 0, 0] } }, FEATURES, true);
  assert.equal(bajo.har, 1e-4);
  assert.equal(bajo.harE, 1e-4);
});

test('rankBelow y tailAtLeast con empates y extremos', () => {
  const v = [1, 2, 2, 3, 5];
  assert.equal(rankBelow(v, 2), 3 / 5);      // 1, 2, 2 son ≤ 2
  assert.equal(rankBelow(v, 0), 0);
  assert.equal(rankBelow(v, 9), 1);
  assert.equal(rankBelow([], 1), null);
  assert.equal(tailAtLeast(v, 2), 4 / 5);    // 2, 2, 3, 5 igualan o superan 2
  assert.equal(tailAtLeast(v, 6), 0);
  assert.equal(tailAtLeast(v, 0), 1);
  assert.equal(tailAtLeast([], 1), null);
});

test('historicalRanges separa todos los días de los de reacción a resultados', () => {
  const vol = { real: [0.03, null, 0.01, 0.05, 0.02], type: [0, 1, 1, 1, 2] };
  assert.deepEqual(historicalRanges(vol), { all: [0.01, 0.02, 0.03, 0.05], reaction: [0.01, 0.05] });
});

const EVENTS = [
  { category: 'resultados', car1: 0.19 }, { category: 'resultados', car1: -0.12 }, { category: 'resultados', car1: 0.03 },
  { category: 'resultados', car1: -0.01 }, { category: 'directivos', car1: 0.5 },
];

test('eventTail cuenta cuántos eventos de la categoría igualan o superan el movimiento, y en qué sentido', () => {
  assert.deepEqual(eventTail(EVENTS, 'resultados', 0.1), { n: 4, k: 2, up: 1, down: 1, share: 0.5 });
  assert.deepEqual(eventTail(EVENTS, 'resultados', 0.5), { n: 4, k: 0, up: 0, down: 0, share: 0 });
  assert.deepEqual(eventTail(EVENTS, 'regfd', 0.1), { n: 0, k: 0, up: 0, down: 0, share: null });
});

test('los textos del simulador se escriben con los números', () => {
  const bars = rangeBarsHTML({ har: 0.024, harE: 0.036 }, 0.02);
  assert.match(bars, /HAR<\/span>.*<b>2,40 %<\/b>/s);
  assert.match(bars, /HAR-E<\/span>.*<b>3,60 %<\/b>/s);
  assert.match(bars, /Hoy<\/span>.*<b>2,00 %<\/b>/s);
  assert.match(bars, /width:9\d\.\d%/);   // la barra más larga ocupa casi todo el ancho
  assert.match(percentileHTML('NVDA', 0.034, { all: 0.78, reaction: 0.31 }, true),
    /Un rango de <b>3,40 %<\/b> es mayor o igual que el de <b>78 %<\/b> de los días de NVDA y que el de <b>31 %<\/b> de los días de reacción a resultados\./);
  assert.doesNotMatch(percentileHTML('NVDA', 0.034, { all: 0.78, reaction: 0.31 }, false), /reacción a resultados/);
  const rare = rarityHTML('NVDA', 0.1, 0.034, { n: 27, k: 12, up: 8, down: 4, share: 12 / 27 }, 300);
  assert.match(rare, /±10,0 % en dos días respecto al mercado ocurre en <b>3,4 %<\/b> de las 300 fechas al azar de un día cualquiera; tras resultados/);
  assert.match(rare, /<b>12 de 27<\/b> avisos de resultados de NVDA \(44 %: 8 subieron y 4 bajaron\)/);
  assert.match(rarityHTML('PLD', 0.1, null, { n: 0, k: 0, up: 0, down: 0, share: null }), /sin datos de fechas al azar.*no hay avisos de resultados de esta acción/);
  assert.match(rarityHTML('NVDA', 0.2, 0, { n: 27, k: 1, up: 1, down: 0, share: 1 / 27 }, 300), /ocurre en <b>ninguna<\/b> de las 300 fechas al azar/);
});
