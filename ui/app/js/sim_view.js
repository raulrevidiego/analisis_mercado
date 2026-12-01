// Pantalla 4: Simulador ¿y si…? Los coeficientes de HAR y HAR-E vienen en volatility.json: la predicción se calcula aquí, al mover los controles.
import { getJSON } from './api.js';
import { es, escapeHtml, pct } from './format.js';
import { eventTail, expectedRanges, historicalRanges, percentileHTML, rangeBarsHTML, rankBelow, rarityHTML, tailAtLeast } from './sim.js';

const PREFERRED = 'NVDA';

export function createSimView({ els }) {
  const state = { symbols: [], symbol: null, vols: new Map(), events: new Map(), placebo: null, f: null, ready: false, token: 0 };

  const slider = (input, output, value, decimals = 1) => { input.value = String(value); output.textContent = `${es(Number(value), decimals)} %`; };

  function setFeatures(f) {
    state.f = { ...f };
    slider(els.fineRng, els.fineRngOut, f.rng * 100); slider(els.fineM5, els.fineM5Out, f.mean5 * 100); slider(els.fineM22, els.fineM22Out, f.mean22 * 100);
    slider(els.vol, els.volOut, Math.round(f.mean22 * 1000) / 10);
  }

  async function load(symbol) {
    const my = ++state.token;
    state.symbol = symbol;
    const [vol, events, placebo] = await Promise.all([
      state.vols.get(symbol) ?? getJSON(`/api/app/volatility?symbol=${symbol}`),
      state.events.get(symbol) ?? getJSON(`/api/app/events?symbol=${symbol}`),
      state.placebo ?? getJSON('/api/app/placebo'),
    ]);
    if (my !== state.token) return;
    state.vols.set(symbol, vol); state.events.set(symbol, events); state.placebo = placebo;
    restore();
  }

  function restore() {
    const next = state.vols.get(state.symbol)?.next;
    if (!next) { els.bars.innerHTML = '<p class="muted">Sin previsión para esta acción.</p>'; return; }
    setFeatures({ rng: next.rng_today, mean5: next.mean_5, mean22: next.mean_22 });
    render();
  }

  function render() {
    const vol = state.vols.get(state.symbol);
    const next = vol?.next;
    if (!next || !state.f) return;
    const earn = els.earn.checked;
    const r = expectedRanges(next.models, state.f, earn);
    const today = vol.real[vol.real.length - 1];
    els.bars.innerHTML = rangeBarsHTML(r, today);
    const hist = historicalRanges(vol);
    els.percentile.innerHTML = percentileHTML(state.symbol, r.harE, { all: rankBelow(hist.all, r.harE), reaction: rankBelow(hist.reaction, r.harE) }, earn);
    const x = Number(els.move.value) / 100;
    els.moveOut.textContent = `±${es(x * 100, 1)} %`;
    const placebo = state.placebo?.[state.symbol] ?? [];
    els.rarity.innerHTML = rarityHTML(state.symbol, x, tailAtLeast(placebo, x), eventTail(state.events.get(state.symbol)?.events ?? [], 'resultados', x), placebo.length);
    els.note.textContent = `Rango = del mínimo al máximo del día. Previsión con datos hasta el ${new Date(`${next.as_of}T00:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. ` +
      'Esto describe lo que pasó en la historia y lo que el modelo espera del rango; no predice si la acción subirá o bajará.';
  }

  function init(symbols) {
    state.symbols = symbols;
    els.symbol.innerHTML = symbols.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    state.symbol = symbols.includes(PREFERRED) ? PREFERRED : symbols[0];
    els.symbol.value = state.symbol;
    els.symbol.addEventListener('change', () => load(els.symbol.value).catch(showError));
    els.vol.addEventListener('input', () => {
      const v = Number(els.vol.value) / 100;
      setFeatures({ rng: v, mean5: v, mean22: v });
      els.volOut.textContent = `${es(v * 100, 1)} %`;
      render();
    });
    for (const [input, key, out] of [[els.fineRng, 'rng', els.fineRngOut], [els.fineM5, 'mean5', els.fineM5Out], [els.fineM22, 'mean22', els.fineM22Out]]) {
      input.addEventListener('input', () => { state.f[key] = Number(input.value) / 100; out.textContent = `${es(Number(input.value), 1)} %`; render(); });
    }
    els.earn.addEventListener('change', render);
    els.move.addEventListener('input', render);
    els.restore.addEventListener('click', restore);
  }

  function showError(err) { els.bars.innerHTML = `<p class="warn">${escapeHtml(err.message)}</p>`; }

  async function onShow() {
    if (state.ready || !state.symbol) { if (state.ready) render(); return; }
    state.ready = true;
    try { await load(state.symbol); } catch (err) { state.ready = false; showError(err); }
  }

  return { init, onShow, state };
}
