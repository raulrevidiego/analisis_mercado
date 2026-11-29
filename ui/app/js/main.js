// Arranque de la interfaz: pestañas, lectura rápida de cada pantalla, motor y ayuda.
import { getJSONorNull, getJSON } from './api.js';
import { dateEs } from './format.js';
import { createMarket } from './market.js';
import { createModelsView } from './models_view.js';
import { createStudyView } from './study_view.js';

const $ = id => document.getElementById(id);
const banners = { market: '', models: '', events: '', whatif: 'Versión provisional: el simulador definitivo llega en el paso 25. Describe el pasado, no predice.' };
let activeTab = 'market';

function renderBanner() {
  $('banner').hidden = !banners[activeTab];
  $('banner-text').textContent = banners[activeTab] ?? '';
}

function setBanner(tab, text) {
  banners[tab] = text;
  if (tab === activeTab) renderBanner();
}

let onShow = {};

function showTab(name) {
  activeTab = name;
  for (const tab of document.querySelectorAll('.tab')) tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== `view-${name}`;
  renderBanner();
  onShow[name]?.();
}

function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

async function start() {
  for (const tab of document.querySelectorAll('.tab')) tab.addEventListener('click', () => showTab(tab.dataset.tab));
  $('help-btn').addEventListener('click', () => $('help').showModal());

  const market = createMarket({
    els: {
      chart: $('chart'), tip: $('event-tip'), title: $('symbol-title'), status: $('status'), ranges: $('ranges'),
      layerEvents: $('layer-events'), layerRange: $('layer-range'), cats: $('event-cats'), next: $('next-card'),
      note: $('chart-note'), watch: $('watch'),
    },
    onBanner: text => setBanner('market', text),
  });

  const modelsView = createModelsView({
    els: {
      scope: $('m-scope'), kind: $('m-kind'), ranges: $('m-ranges'), legend: $('m-legend'), chart: $('vol-chart'), chartTitle: $('vol-title'),
      kpis: $('kpis'), forestMae: $('forest-mae'), forestQlike: $('forest-qlike'), table: $('models-table'), note: $('models-note'),
    },
  });
  const studyView = createStudyView({ els: { rows: $('cat-rows'), footer: $('study-footer') } });
  onShow = { models: () => modelsView.onShow() };

  let meta = null, summary = null, models = null;
  try {
    [meta, summary, models] = await Promise.all([
      getJSONorNull('/api/app/meta'), getJSONorNull('/api/app/events-summary'), getJSONorNull('/api/app/models'),
    ]);
  } catch (err) {
    notice(err.message);
  }
  if (!meta) notice('No hay datos precalculados para la interfaz: ejecuta «python -m backend.app.build» desde la carpeta del proyecto y recarga la página.');
  else {
    const differ = meta.study_as_of && meta.study_as_of !== meta.data_as_of;
    $('asof').textContent = differ ? `Velas hasta ${dateEs(meta.data_as_of)} · estudio hasta ${dateEs(meta.study_as_of)}` : `Datos hasta ${dateEs(meta.data_as_of)}`;
    const i = meta.inputs ?? {};
    $('asof').title = `Último evento analizado: ${dateEs(i.events_last)}. Predicciones de la red: ${i.nn_last ? `hasta ${dateEs(i.nn_last)}` : 'no hay'}. ` +
      `Datos generados el ${dateEs(meta.generated_at.slice(0, 10))}.`;
  }
  if (summary) setBanner('events', summary.headline);
  if (models) setBanner('models', models.headline);
  studyView.render(summary);
  if (models && meta) modelsView.init(models, meta.symbols);

  getJSON('/api/app/engine').then(e => {
    $('engine').classList.toggle('cpp', e.cpp);
    $('engine-text').textContent = e.cpp ? `Motor: C++ · ${e.threads} ${e.threads === 1 ? 'hilo' : 'hilos'}` : 'Motor: Python (sin compilar)';
  }).catch(() => { $('engine-text').textContent = 'Motor: ?'; });

  await market.init({ meta, summary });
}

start().catch(err => notice(err.message));
