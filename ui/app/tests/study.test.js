import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryRowHTML, robustnessHTML, sortCategories, studyFooter } from '../js/study.js';

const MIN_P = 1 / 200001;   // el p mínimo posible con 200.000 remuestreos

const RESULTADOS = {
  category: 'resultados', n: 108, mean_car1: 0.0004, margin: 0.0095, p: 0.862, share_pos: 0.5, mean_abs_car1: 0.0387, expected_abs: 0.0164, p_abs: MIN_P,
  badge: { level: 'mixed', label: 'ROBUSTA CON EXCEPCIONES', detail: 'Aguanta, pero no aparece en XOM.' },
  robustness: {
    exceptions: ['XOM'], median_abs: 0.0333, expected_median: 0.0137, reasons: [],
    by_stock: [
      { symbol: 'GOOGL', n: 27, mean_abs: 0.05, expected_abs: 0.0125, ratio: 4.0, p: MIN_P },
      { symbol: 'XOM', n: 27, mean_abs: 0.0181, expected_abs: 0.0181, ratio: 1.0, p: 0.4861 },
    ],
    without_stock: [{ without: 'XOM', n: 81, mean_abs: 0.0455, expected_abs: 0.0159, ratio: 2.87, p: MIN_P }],
    trimmed: { n: 105, mean_abs: 0.0357, expected_abs: 0.0164, ratio: 2.18, p: MIN_P, dropped: [['NVDA', 0.191], ['NVDA', 0.123], ['GOOGL', 0.117]] },
  },
};
const REGFD = {
  category: 'regfd', n: 36, mean_car1: 0.0049, margin: 0.012, p: 0.19, share_pos: 0.56, mean_abs_car1: 0.0282, expected_abs: 0.0177, p_abs: MIN_P,
  badge: { level: 'fragile', label: 'FRÁGIL', detail: 'Deja de pasar el umbral en: sin XOM: p = 0.0293.' },
  robustness: { exceptions: [], median_abs: 0.0223, expected_median: 0.0156, reasons: ['sin XOM: p = 0.0293'], by_stock: [], without_stock: [], trimmed: null },
};
const DIRECTIVOS = { category: 'directivos', n: 61, mean_car1: -0.0022, margin: 0.006, p: 0.44, share_pos: 0.47, mean_abs_car1: 0.0167, expected_abs: 0.0168, p_abs: 0.4967, badge: { level: 'none', label: 'SIN EFECTO SIGNIFICATIVO', detail: '' }, robustness: null };

test('sortCategories: primero las que superan el umbral, de más a menos reacción relativa', () => {
  assert.deepEqual(sortCategories([DIRECTIVOS, REGFD, RESULTADOS]).map(c => c.category), ['resultados', 'regfd', 'directivos']);
});

test('categoryRowHTML: barra, línea del azar, p mínimo como cota y dirección sin signo detectable', () => {
  const html = categoryRowHTML(RESULTADOS, 0.0387, 200000);
  assert.match(html, /Resultados <small>108 avisos<\/small>/);
  assert.match(html, /b-mixed">ROBUSTA CON EXCEPCIONES/);
  assert.match(html, /<div class="bar" style="width:100\.0%">/);
  assert.match(html, /class="chance" style="left:42\.4%"/);   // 1,64 / 3,87
  assert.match(html, /<b>3,87 %<\/b> <span>frente a 1,64 % esperado \(×2,4\) · p &lt; 0,00001/);
  assert.match(html, /\+0,04 %<\/b> ± 0,95 % \(p = 0,862; suben el 50 % de los avisos\)\. Sin dirección detectable/);
  assert.match(html, /<details><summary>Ver comprobaciones/);
  const none = categoryRowHTML(DIRECTIVOS, 0.0387, 200000);
  assert.match(none, /b-none">SIN EFECTO SIGNIFICATIVO/);
  assert.match(none, /p = 0,4967/);
  assert.match(none, /No supera el umbral de Bonferroni: no hay nada que comprobar/);
});

test('robustnessHTML marca la excepción, lista lo que se quita y explica por qué es frágil', () => {
  const html = robustnessHTML(RESULTADOS, 200000);
  assert.match(html, /Solo XOM <small class="warn">sin efecto aquí<\/small><\/th><td>27<\/td><td>1,81 %<\/td><td>1,81 %<\/td><td>×1,00<\/td><td>0,4861<\/td>/);
  assert.match(html, /sin efecto aquí/);
  assert.match(html, /Sin XOM/);
  assert.match(html, /Sin los 3 mayores/);
  assert.match(html, /Quitados: NVDA 19,1 %, NVDA 12,3 %, GOOGL 11,7 %/);
  assert.match(html, /Mediana de \|CAR\|: 3,33 % frente a 1,37 % del azar/);
  assert.doesNotMatch(html, /Deja de pasar/);
  assert.match(robustnessHTML(REGFD, 200000), /Deja de pasar el umbral en: sin XOM: p = 0\.0293\./);
});

test('studyFooter resume el umbral, los remuestreos y el motor', () => {
  const footer = studyFooter({ threshold: 0.005, draws: 200000, seed: 7, engine: 'cpp', categories: [1, 2, 3, 4, 5],
    counts: { independent: 295, analyzed: 353, merged_same_day: 10, dropped_overlap: 48 } });
  assert.equal(footer, 'Umbral de Bonferroni: p < 0,0050 (10 contrastes). 200.000 remuestreos, semilla 7, motor C++. ' +
    '295 avisos independientes de 353 analizados (10 fusionados por coincidir el mismo día y 48 descartados por solaparse con otro de mayor prioridad).');
});
