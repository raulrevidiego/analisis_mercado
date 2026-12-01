// Arranque de la interfaz: pestañas, lectura rápida de cada pantalla, motor y ayuda.
import { getJSONorNull, getJSON } from './api.js';
import { dateEs } from './format.js';
import { createMarket } from './market.js';
import { createLabView } from './lab_view.js';
import { createModelsView } from './models_view.js';
import { createSimView } from './sim_view.js';
import { createStudyView } from './study_view.js';
import { createToneView } from './tone_view.js';

const REQUIRED_SCHEMA = 2;   // versión de los datos precalculados que entiende esta interfaz (backend/app/build.py: SCHEMA)

const $ = id => document.getElementById(id);
const banners = { market: '', models: '', events: '', whatif: 'Mueve los controles: el modelo espera un rango para mañana y la historia dice cuán raro sería un movimiento. Describe el pasado, no predice la dirección.' };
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
  const labView = createLabView({
    els: { engine: $('lab-engine'), draws: $('lab-draws'), threads: $('lab-threads'), seed: $('lab-seed'), newSeed: $('lab-newseed'),
           run: $('lab-run'), compare: $('lab-compare'), status: $('lab-status'), table: $('lab-table'), note: $('lab-note') },
  });
  const toneView = createToneView({
    els: { headline: $('tone-headline'), method: $('tone-method'), part: $('tone-part'), scatter: $('tone-scatter'), legend: $('tone-legend'), contrasts: $('tone-contrasts') },
  });
  const simView = createSimView({
    els: { symbol: $('sim-symbol'), vol: $('sim-vol'), volOut: $('sim-vol-out'), earn: $('sim-earn'), move: $('sim-move'), moveOut: $('sim-move-out'),
           fineRng: $('sim-rng'), fineRngOut: $('sim-rng-out'), fineM5: $('sim-m5'), fineM5Out: $('sim-m5-out'), fineM22: $('sim-m22'), fineM22Out: $('sim-m22-out'),
           restore: $('sim-restore'), bars: $('sim-bars'), percentile: $('sim-percentile'), rarity: $('sim-rarity'), note: $('sim-note') },
  });
  onShow = { models: () => modelsView.onShow(), whatif: () => simView.onShow() };

  let meta = null, summary = null, models = null;
  try {
    [meta, summary, models] = await Promise.all([
      getJSONorNull('/api/app/meta'), getJSONorNull('/api/app/events-summary'), getJSONorNull('/api/app/models'),
    ]);
  } catch (err) {
    notice(err.message);
  }
  if (!meta) notice('No hay datos precalculados para la interfaz: ejecuta «python -m backend.app.build» desde la carpeta del proyecto y recarga la página.');
  else if (meta.schema !== REQUIRED_SCHEMA) {
    notice(`Los datos precalculados son de una versión anterior (${meta.schema ?? 1}): ejecuta «python -m backend.app.build» desde la carpeta del proyecto y recarga la página.`);
  } else {
    const differ = meta.study_as_of && meta.study_as_of !== meta.data_as_of;
    $('asof').textContent = differ ? `Velas hasta ${dateEs(meta.data_as_of)} · estudio hasta ${dateEs(meta.study_as_of)}` : `Datos hasta ${dateEs(meta.data_as_of)}`;
    const i = meta.inputs ?? {};
    $('asof').title = `Último evento analizado: ${dateEs(i.events_last)}. Predicciones de la red: ${i.nn_last ? `hasta ${dateEs(i.nn_last)}` : 'no hay'}. ` +
      `Datos generados el ${dateEs(meta.generated_at.slice(0, 10))}.`;
  }
  if (summary) setBanner('events', summary.headline);
  if (models) setBanner('models', models.headline);
  studyView.render(summary);
  const current = meta && meta.schema === REQUIRED_SCHEMA;
  if (models && current) modelsView.init(models, meta.symbols);
  if (current) { simView.init(meta.symbols); labView.init(summary); toneView.init(); }

  getJSON('/api/app/engine').then(e => {
    $('engine').classList.toggle('cpp', e.cpp);
    $('engine-text').textContent = e.cpp ? `Motor: C++ · ${e.threads} ${e.threads === 1 ? 'hilo' : 'hilos'}` : 'Motor: Python (sin compilar)';
  }).catch(() => { $('engine-text').textContent = 'Motor: ?'; });

  await market.init({ meta, summary });
}

start().catch(err => notice(err.message));
