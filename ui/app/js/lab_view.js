// Pantalla 3, zona B: laboratorio de permutaciones. Pide al servidor que recalcule los p-valores (en C++ si está compilado) y mide el tiempo.
import { getJSON } from './api.js';
import { escapeHtml } from './format.js';
import { labNote, labTableHTML, rateText, speedupText } from './lab.js';

const DRAWS = {
  cpp: [10_000, 100_000, 200_000, 1_000_000, 5_000_000],
  python: [1_000, 5_000, 10_000, 20_000, 50_000],
};
const DEFAULT_DRAWS = { cpp: 200_000, python: 20_000 };

export function createLabView({ els }) {
  const state = { info: null, summary: null, engine: 'python', busy: false };

  function fillDraws() {
    els.draws.innerHTML = DRAWS[state.engine].map(n => `<option value="${n}"${n === DEFAULT_DRAWS[state.engine] ? ' selected' : ''}>${n.toLocaleString('es-ES')}</option>`).join('');
    els.threads.disabled = state.engine !== 'cpp';
    for (const b of els.engine.children) { b.classList.toggle('active', b.dataset.e === state.engine); b.setAttribute('aria-pressed', String(b.dataset.e === state.engine)); }
  }

  function query(engine, draws, threads, seed) {
    return `/api/app/permutation?engine=${engine}&draws=${draws}&threads=${threads}&seed=${seed}`;
  }

  async function run(button) {
    if (state.busy) return;
    state.busy = true;
    for (const b of [els.run, els.compare]) b.disabled = true;
    els.status.textContent = 'Calculando…';
    try {
      const params = [state.engine, els.draws.value, state.engine === 'cpp' ? els.threads.value : 0, els.seed.value];
      if (button === 'compare') {
        const draws = Math.min(Number(els.draws.value), 20_000);
        const py = await getJSON(query('python', draws, 0, els.seed.value));
        const cpp = await getJSON(query('cpp', draws, els.threads.value, els.seed.value));
        els.status.textContent = speedupText(py, cpp);
        els.table.innerHTML = labTableHTML(cpp);
        els.note.textContent = labNote(cpp, state.summary);
      } else {
        const r = await getJSON(query(...params));
        els.status.textContent = rateText(r);
        els.table.innerHTML = labTableHTML(r);
        els.note.textContent = labNote(r, state.summary);
      }
    } catch (err) {
      els.status.innerHTML = `<span class="warn">${escapeHtml(err.message)}</span>`;
    } finally {
      state.busy = false;
      els.run.disabled = false;
      els.compare.disabled = !state.info?.cpp;
    }
  }

  async function init(summary) {
    state.summary = summary;
    try {
      state.info = await getJSON('/api/app/engine');
    } catch (err) {
      els.status.textContent = err.message;
      return;
    }
    state.engine = state.info.cpp ? 'cpp' : 'python';
    els.engine.innerHTML = `<button type="button" class="seg-btn" data-e="cpp"${state.info.cpp ? '' : ' disabled title="Núcleo sin compilar: python core/build.py"'}>C++</button>` +
      '<button type="button" class="seg-btn" data-e="python">Python</button>';
    const maxThreads = state.info.threads;
    els.threads.innerHTML = [0, 1, 2, 4, 8, 16, 32].filter(t => t <= maxThreads).map(t => `<option value="${t}">${t === 0 ? `todos (${maxThreads})` : t}</option>`).join('');
    fillDraws();
    els.engine.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b && !b.disabled) { state.engine = b.dataset.e; fillDraws(); }
    });
    els.newSeed.addEventListener('click', () => { els.seed.value = String(Math.floor(Math.random() * 1_000_000)); });
    els.run.addEventListener('click', () => run('run'));
    els.compare.addEventListener('click', () => run('compare'));
    els.compare.disabled = !state.info.cpp;
    els.seed.value = String(summary?.seed ?? 7);
    els.status.textContent = state.info.cpp
      ? `Núcleo en C++ disponible (${state.info.threads} ${state.info.threads === 1 ? 'hilo' : 'hilos'}). Pulsa «Recalcular» con 200.000 remuestreos y semilla ${summary?.seed ?? 7} para reproducir el estudio.`
      : 'Núcleo en C++ sin compilar (python core/build.py): solo está el motor de Python, más lento.';
  }

  return { init, state };
}
