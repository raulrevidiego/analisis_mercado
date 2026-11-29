// Pantalla 2: Volatilidad y modelos. Gráfico de rango real y previsto (HAR, HAR-E, red), tarjetas, gráfico de bosque y tabla.
// El gráfico se crea la primera vez que se abre la pestaña (un gráfico en un contenedor oculto no tiene tamaño).
import { getJSON } from './api.js';
import { COLORS } from './theme.js';
import { es, pct } from './format.js';
import { KIND_HELP, KIND_LABEL, MODEL_LABEL, forestSvg, kpiHTML, markedDays, modelsTableHTML, poolSeries, sampleFor, seriesOf } from './models.js';

const RANGES = [['6M', 182], ['1A', 365], ['3A', 1095], ['Todo', null]];
const SERIES = [
  { key: 'real', label: 'Real', color: COLORS.ink, width: 1 },
  { key: 'har', label: 'HAR', color: COLORS.muted, width: 1 },
  { key: 'har_enext', label: 'HAR-E', color: COLORS.blue, width: 2 },
  { key: 'nn', label: 'Red neuronal', color: COLORS.magenta, width: 2 },
];

export function createModelsView({ els }) {
  const L = window.LightweightCharts;
  const state = {
    models: null, symbols: [], scope: 'pool', kind: 'all', range: '1A', chart: null, series: {}, markers: null,
    vols: new Map(), show: { real: true, har: false, har_enext: true, nn: true }, token: 0,
  };

  function buttons(container, items, current, attr) {
    container.innerHTML = items.map(([value, label]) =>
      `<button type="button" class="seg-btn${value === current ? ' active' : ''}" data-${attr}="${value}" aria-pressed="${value === current}">${label}</button>`).join('');
  }
  const refreshButtons = () => {
    for (const [container, attr, current] of [[els.scope, 'scope', state.scope], [els.kind, 'kind', state.kind], [els.ranges, 'r', state.range]]) {
      for (const b of container.children) {
        const on = b.dataset[attr] === current;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      }
    }
  };

  function init(models, symbols) {
    state.models = models;
    state.symbols = symbols;
    buttons(els.scope, [['pool', 'Conjunto'], ...symbols.map(s => [s, s])], state.scope, 'scope');
    buttons(els.kind, Object.entries(KIND_LABEL), state.kind, 'kind');
    buttons(els.ranges, RANGES.map(([l]) => [l, l]), state.range, 'r');
    const hasNn = models.models.includes('nn');
    els.legend.innerHTML = SERIES.map(s =>
      `<label class="toggle"><input type="checkbox" data-series="${s.key}"${state.show[s.key] && (s.key !== 'nn' || hasNn) ? ' checked' : ''}${s.key === 'nn' && !hasNn ? ' disabled' : ''}>` +
      `<i class="swatch" style="background:${s.color}"></i> ${s.label}${s.key === 'nn' && !hasNn ? ' <small>(sin predicciones)</small>' : ''}</label>`).join('');
    if (!hasNn) state.show.nn = false;
    for (const [container, key] of [[els.scope, 'scope'], [els.kind, 'kind']]) {
      container.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        state[key] = b.dataset[key];
        refreshButtons();
        render();
      });
    }
    els.ranges.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) { state.range = b.dataset.r; refreshButtons(); applyRange(); }
    });
    els.legend.addEventListener('change', e => {
      state.show[e.target.dataset.series] = e.target.checked;
      for (const s of SERIES) state.series[s.key]?.applyOptions({ visible: state.show[s.key] });
    });
    renderMetrics();
  }

  function ensureChart() {
    if (state.chart) return;
    state.chart = L.createChart(els.chart, {
      autoSize: true,
      layout: { background: { color: COLORS.card }, textColor: COLORS.ink },
      grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
      rightPriceScale: { borderColor: COLORS.border }, timeScale: { borderColor: COLORS.border },
      localization: { priceFormatter: v => pct(v, 1) },
    });
    for (const s of SERIES) {
      state.series[s.key] = state.chart.addSeries(L.LineSeries, {
        color: s.color, lineWidth: s.width, priceLineVisible: false, lastValueVisible: false, visible: state.show[s.key],
        priceFormat: { type: 'custom', formatter: v => pct(v, 2), minMove: 0.0001 },
      });
    }
    state.markers = L.createSeriesMarkers(state.series.real, []);
  }

  async function volsFor(scope) {
    const wanted = scope === 'pool' ? state.symbols : [scope];
    await Promise.all(wanted.filter(s => !state.vols.has(s)).map(async s => state.vols.set(s, await getJSON(`/api/app/volatility?symbol=${s}`))));
    return wanted.map(s => state.vols.get(s));
  }

  function renderMetrics() {
    const sample = sampleFor(state.models, state.scope, state.kind);
    els.kpis.innerHTML = kpiHTML(state.models, sample);
    els.forestMae.innerHTML = sample ? forestSvg(sample.rows, 'mae', 'Error medio (MAE) frente a HAR-E') : '';
    els.forestQlike.innerHTML = sample ? forestSvg(sample.rows, 'qlike', 'QLIKE frente a HAR-E') : '';
    els.table.innerHTML = sample ? modelsTableHTML(sample) : '<p class="muted">No hay días de este tipo para esta selección.</p>';
    els.note.textContent = `${KIND_HELP[state.kind]} Un valor negativo significa que el modelo pierde frente a HAR-E; el ± es el margen del 95 %. ` +
      `${es(100 * (sample?.mean_range ?? 0), 2)} puntos de rango = ${pct(sample?.mean_range ?? 0)} de rango diario medio real.`;
    if (!sample) els.note.textContent = KIND_HELP[state.kind];
  }

  async function renderChart() {
    const my = ++state.token;
    ensureChart();
    const vols = await volsFor(state.scope);
    if (my !== state.token) return;
    const pool = vols.length > 1;
    const dataFor = key => (pool ? poolSeries(vols, key) : seriesOf(vols[0], key));
    for (const s of SERIES) state.series[s.key].setData(dataFor(s.key));
    state.dates = dataFor('real').map(p => p.time);
    const real = new Set(state.dates);
    state.markers.setMarkers(markedDays(vols, state.kind).filter(d => real.has(d))
      .map(time => ({ time, position: 'inBar', shape: 'circle', color: COLORS.magenta, size: 1 })));
    els.chartTitle.textContent = pool ? `Rango diario medio de las ${vols.length} acciones` : `Rango diario de ${state.scope}`;
    applyRange();
  }

  function applyRange() {
    if (!state.chart) return;
    const days = RANGES.find(r => r[0] === state.range)[1];
    const dates = state.dates ?? [];
    if (days == null || !dates.length) { state.chart.timeScale().fitContent(); return; }
    const last = dates[dates.length - 1];
    const from = new Date(new Date(`${last}T00:00:00Z`).getTime() - days * 86400000).toISOString().slice(0, 10);
    state.chart.timeScale().setVisibleRange({ from, to: last });
  }

  function render() {
    refreshButtons();
    renderMetrics();
    renderChart().catch(err => { els.chartTitle.textContent = err.message; });
  }

  return { init, onShow: render, state };
}
