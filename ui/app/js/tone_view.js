// Pantalla 3, zona C: comparador de tono (lexicón o FinBERT, texto entero o solo citas).
import { getJSONorNull } from './api.js';
import { commaDecimals, escapeHtml } from './format.js';
import { contrastsHTML, scatterLegendHTML, scatterSvg } from './tone.js';

const METHODS = [['lexicon', 'Lexicón propio'], ['finbert', 'FinBERT']];
const PARTS = [['all', 'Todo el comunicado'], ['quotes', 'Solo las citas del CEO']];

export function createToneView({ els }) {
  const state = { tone: null, method: 'finbert', part: 'all' };

  function buttons(container, items, current, attr) {
    container.innerHTML = items.map(([v, label]) => `<button type="button" class="seg-btn${v === current ? ' active' : ''}" data-${attr}="${v}" aria-pressed="${v === current}">${label}</button>`).join('');
  }

  function render() {
    const { tone } = state;
    buttons(els.method, METHODS, state.method, 'method');
    buttons(els.part, PARTS, state.part, 'part');
    const variant = tone.variants.find(v => v.method === state.method && v.part === state.part);
    if (!variant) {
      els.scatter.innerHTML = '';
      els.legend.innerHTML = '';
      els.contrasts.innerHTML = `<p class="muted">Esta variante aún no está calculada${tone.missing_command ? `: ejecuta <code>${escapeHtml(tone.missing_command)}</code> y recarga la página` : ''}.</p>`;
      return;
    }
    els.scatter.innerHTML = scatterSvg(variant.points, variant.label);
    els.legend.innerHTML = scatterLegendHTML(variant.points);
    els.contrasts.innerHTML = contrastsHTML(variant, tone.threshold);
  }

  async function init() {
    let tone = null;
    try { tone = await getJSONorNull('/api/app/tone'); } catch (err) { els.headline.textContent = err.message; return; }
    if (!tone) {
      els.headline.innerHTML = 'No hay datos del tono: ejecuta <code>python -m backend.app.build_tone --finbert</code> desde la carpeta del proyecto y recarga la página.';
      els.method.innerHTML = '';
      els.part.innerHTML = '';
      return;
    }
    state.tone = tone;
    const first = tone.variants.find(v => v.key === 'finbert-all') ?? tone.variants[0];
    if (first) { state.method = first.method; state.part = first.part; }
    els.headline.textContent = commaDecimals(tone.headline);
    for (const [container, key] of [[els.method, 'method'], [els.part, 'part']]) {
      container.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (b) { state[key] = b.dataset[key]; render(); }
      });
    }
    render();
  }

  return { init, state };
}
