// Pantalla 3: Estudio de eventos (zona A: impacto por categoría con su veredicto de robustez).
import { categoryRowHTML, sortCategories, studyFooter } from './study.js';

export function createStudyView({ els }) {
  function render(summary) {
    if (!summary) {
      els.rows.innerHTML = '<p class="muted">No hay datos del estudio: ejecuta <code>python -m backend.app.build</code> desde la carpeta del proyecto.</p>';
      els.footer.textContent = '';
      return;
    }
    const cats = sortCategories(summary.categories);
    const max = Math.max(...cats.map(c => Math.max(c.mean_abs_car1, c.expected_abs))) * 1.05;
    els.rows.innerHTML = cats.map(c => categoryRowHTML(c, max, summary.draws)).join('');
    els.footer.textContent = studyFooter(summary);
  }
  return { render };
}
