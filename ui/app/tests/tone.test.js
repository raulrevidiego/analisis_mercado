import test from 'node:test';
import assert from 'node:assert/strict';
import { contrastsHTML, scatterLegendHTML, scatterSvg, styleFor } from '../js/tone.js';

const POINTS = [
  { symbol: 'GOOGL', session: '2024-02-01', tone: 0.3, car1: 0.04 }, { symbol: 'NVDA', session: '2024-02-22', tone: -0.2, car1: -0.05 },
  { symbol: 'XOM', session: '2024-05-03', tone: 0.0, car1: 0.002 }, { symbol: 'PLD', session: '2024-04-17', tone: 0.1, car1: -0.01 },
];
const VARIANT = {
  n: 97, no_part: 0,
  contrasts: {
    n: 97, min_corr: 0.2, spearman: { value: 0.162, p: 0.1192 }, abs_spearman: { value: -0.194, p: 0.0604 },
    tercile_gap: { value: 2.11, p: 0.1046 }, sign: { accuracy: 0.6, margin: 0.097, calls: 97 },
  },
};

test('styleFor da una forma distinta a cada acción, siempre la misma', () => {
  const s = styleFor(['XOM', 'GOOGL', 'XOM', 'NVDA', 'PLD']);
  assert.equal(new Set([...s.values()].map(v => v.shape)).size, 4);
  assert.equal(s.get('GOOGL').shape, 'circle');   // por orden alfabético
});

test('scatterSvg dibuja un punto por comunicado con su descripción y las líneas del 0', () => {
  const svg = scatterSvg(POINTS, 'FinBERT · todo el comunicado');
  assert.match(svg, /^<svg class="scatter"/);
  assert.equal((svg.match(/<title>/g) ?? []).length, 4);
  assert.match(svg, /<title>NVDA · 2024-02-22 · tono −0,20 · reacción −5,00 %<\/title>/);
  assert.match(svg, /stroke-dasharray="4 3"/);
  assert.match(svg, /aria-label="FinBERT · todo el comunicado\. 4 comunicados\."/);
  assert.equal(scatterSvg([], 'x'), '');
  assert.match(scatterLegendHTML(POINTS), /GOOGL.*NVDA.*PLD.*XOM/s);
});

test('contrastsHTML compara con el umbral de las cuatro variantes y no vende el acierto de signo', () => {
  const html = contrastsHTML(VARIANT, 0.05 / 16);
  assert.match(html, /\+0,162<\/td><td>0,1192<\/td><td><span class="v v-tie">no pasa/);
  assert.match(html, /−0,194<\/td><td>0,0604/);
  assert.match(html, /Umbral 0,0031/);
  assert.match(html, /60,0 % ± 9,7<\/td><td>–<\/td><td><small class="muted">el intervalo deja fuera el 50 %: 1 de 16 contrastes, no se lee como señal/);
  assert.match(html, /97 comunicados; con ese tamaño solo se distinguen del azar correlaciones de ±0,20 o más\./);
  const pasa = { ...VARIANT, contrasts: { ...VARIANT.contrasts, spearman: { value: 0.4, p: 0.0004 } } };
  assert.match(contrastsHTML(pasa, 0.05 / 16), /v-better">pasa/);
  const citas = contrastsHTML({ ...VARIANT, no_part: 22, contrasts: { ...VARIANT.contrasts, sign: { accuracy: 0.493, margin: 0.113, calls: 75 } } }, 0.003);
  assert.match(citas, /22 comunicados se omiten por no tener citas\./);
  assert.match(citas, /el intervalo incluye el 50 %/);
});
