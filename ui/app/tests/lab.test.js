import test from 'node:test';
import assert from 'node:assert/strict';
import { labNote, labTableHTML, mcNoise, rateText, secondsText, studyMatch } from '../js/lab.js';

const RESULT = {
  engine: 'cpp', threads: 24, draws: 200000, seed: 7, seconds: 0.018, resamples: 1200000, rate: 66.6e6, min_p: 1 / 200001, threshold: 0.005,
  categories: [
    { category: 'resultados', n: 108, p: 0.8620, p_abs: 1 / 200001 },
    { category: 'regfd', n: 36, p: 0.1921, p_abs: 1 / 200001 },
    { category: 'directivos', n: 61, p: 0.4436, p_abs: 0.4967 },
  ],
};
const SUMMARY = { draws: 200000, seed: 7, engine: 'cpp', categories: [
  { category: 'resultados', p: 0.862, p_abs: 0.000005 }, { category: 'regfd', p: 0.1921, p_abs: 0.000005 }, { category: 'directivos', p: 0.4436, p_abs: 0.4967 }] };

test('mcNoise y los formatos de tiempo', () => {
  assert.ok(Math.abs(mcNoise(0.5, 10000) - 0.005) < 1e-12);
  assert.equal(mcNoise(0, 100), 0);
  assert.equal(secondsText(0.018), '0,018 s');
  assert.equal(secondsText(2.5), '2,50 s');
});

test('rateText cuenta hilos, motor y remuestreos por segundo', () => {
  assert.equal(rateText(RESULT), 'Calculado en 0,018 s con C++ con 24 hilos: 66,6 millones de remuestreos por segundo (200.000 remuestreos × 6 contrastes).');
  assert.match(rateText({ ...RESULT, engine: 'python', threads: 1, seconds: 3.2, rate: 56000, resamples: 120000, draws: 20000 }), /con Python: 56 mil de remuestreos por segundo \(20\.000 remuestreos × 6 contrastes\)/);
  assert.match(rateText({ ...RESULT, threads: 1 }), /con C\+\+ con 1 hilo:/);
});

test('studyMatch: solo compara cuando coinciden remuestreos, semilla y motor', () => {
  assert.equal(studyMatch(RESULT, SUMMARY), true);
  assert.equal(studyMatch({ ...RESULT, seed: 8 }, SUMMARY), null);
  assert.equal(studyMatch({ ...RESULT, engine: 'python' }, SUMMARY), null);
  assert.equal(studyMatch({ ...RESULT, categories: [{ ...RESULT.categories[0], p: 0.5 }, ...RESULT.categories.slice(1)] }, SUMMARY), false);
  assert.equal(studyMatch(RESULT, null), null);
});

test('labNote dice si reproduce el estudio o si es ruido de Monte Carlo', () => {
  assert.match(labNote(RESULT, SUMMARY), /exactamente los del estudio/);
  assert.match(labNote({ ...RESULT, seed: 99 }, SUMMARY), /ruido del Monte Carlo/);
  assert.match(labNote({ ...RESULT, categories: [{ ...RESULT.categories[0], p: 0.5 }] }, SUMMARY), /deberían coincidir y no lo hacen/);
});

test('labTableHTML marca qué p pasan el umbral y escapa el signo <', () => {
  const html = labTableHTML(RESULT);
  assert.match(html, /Resultados<\/th><td>108<\/td><td>&lt; 0,00001 <small>± 0,000005<\/small> <span class="v v-better">pasa<\/span><\/td><td>0,8620 <small>± 0,0008<\/small> <span class="v v-tie">no pasa<\/span>/);
  assert.match(html, /Umbral de Bonferroni: p &lt; 0,0050/);
  assert.match(html, /mínimo posible con 200\.000 remuestreos es 0,000005/);
});

import { speedupText } from '../js/lab.js';

test('speedupText compara las dos ejecuciones y comprueba que los p coinciden dentro del ruido', () => {
  const py = { engine: 'python', threads: 1, draws: 20000, seconds: 2.4, categories: [{ p: 0.5, p_abs: 0.2 }] };
  const cpp = { engine: 'cpp', threads: 24, draws: 20000, seconds: 0.012, categories: [{ p: 0.503, p_abs: 0.199 }] };
  assert.equal(speedupText(py, cpp),
    'Con 20.000 remuestreos: Python tarda 2,40 s y C++ con 24 hilos tarda 0,012 s, 200 veces más rápido. Los p coinciden salvo el ruido del Monte Carlo (usan generadores de números aleatorios distintos).');
  assert.match(speedupText(py, { ...cpp, categories: [{ p: 0.7, p_abs: 0.199 }] }), /difieren más de lo esperable/);
  assert.match(speedupText(py, { ...cpp, threads: 1, seconds: 0.3 }), /con 1 hilo tarda 0,300 s, 8,0 veces más rápido/);
});
