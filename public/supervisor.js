/* Panel de demostración: nombres declarados, sin autenticación individual. */
window.Supervision = (() => {
  const root = document.getElementById('supervisorWorkspace');
  let datos = { muestras: [], revisiones: [], limites: {} };
  let cargando = false;
  let iniciado = false;
  let limitesEditados = false;
  const textos = { pendiente: 'Pendiente', supervisar: 'Supervisada', cancelar: 'Cancelada', liberar: 'Liberada' };
  const campos = [
    ['phMin', 'pH mínimo', '0.01', 14], ['phMax', 'pH máximo', '0.01', 14],
    ['temperaturaMax', 'Temperatura máxima (°C)', '0.1', 100],
    ['rcsMax', 'RCS máximo (cel/mL)', '1', 100000000],
    ['ufcMax', 'UFC máximo (UFC/mL)', '1', 100000000]
  ];
  const el = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (value, decimals = 0) => Number(value).toLocaleString('es-CL', { maximumFractionDigits: decimals });
  const fecha = value => new Date(value).toLocaleString('es-CL');
  async function api(url, options) {
    const response = await fetch(url, options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'No se pudo completar la operación.');
    return body;
  }
  const json = body => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  function aviso(texto, error = false) {
    el('supStatus').textContent = texto;
    el('supStatus').classList.toggle('sup-error', error);
  }
  function iniciar() {
    if (iniciado) return;
    iniciado = true;
    root.innerHTML = `
      <div class="sup-heading"><div class="eyebrow">CONTROL Y TRAZABILIDAD</div>
        <h1>Supervisión de calidad.</h1>
        <p>Revisa las muestras de los operadores y deja constancia de tus decisiones.</p>
      </div>
      <nav class="sup-nav" aria-label="Apartados del supervisor">
        <a href="#supGraficos">01 · Gráficos</a><a href="#supHistorial">02 · Registros</a>
        <a href="#supRevisiones">03 · Revisiones</a><a href="#supConfiguracion">04 · Alertas</a>
      </nav>
      <p class="sup-notice">Prototipo con sensores simulados y MongoDB: si el servidor usa almacenamiento en memoria, los datos se pierden al reiniciar.
      Los nombres son declarados, no identidades autenticadas. Las decisiones son registros administrativos, no órdenes a equipos.</p>
      <p id="supStatus" role="status" aria-live="polite">Cargando información…</p>
      <section class="card" id="supGraficos">
        <div class="eyebrow">01 · COMPONENTES DE CALIDAD</div><h2>Evolución de las muestras recibidas</h2>
        <div class="sup-toolbar"><label for="supChartLote">Estanque</label>
          <select id="supChartLote"><option value="">Todos los estanques</option></select>
          <button id="supRefresh" type="button">Actualizar datos</button></div>
        <p>pH, temperatura, RCS y UFC · últimas 15 muestras del filtro seleccionado.</p>
        <div id="supCharts" class="metric-charts"></div>
      </section>
      <section class="card" id="supHistorial">
        <div class="eyebrow">02 · REGISTROS DE OPERADORES</div><h2>Muestras recibidas</h2>
        <div class="sup-toolbar">
          <label for="supFilter">Calidad</label><select id="supFilter"><option value="">Todas</option><option value="alerta">Con alerta</option><option value="bien">Dentro de rango</option></select>
          <label for="supSearch">Buscar</label><input id="supSearch" placeholder="Operador o estanque" type="search" />
        </div>
        <p id="supCount"></p>
        <div class="table-wrap"><table><thead><tr>
          <th>Fecha</th><th>Hora</th><th>Operador</th><th>Estanque</th><th>pH</th><th>Temp. °C</th>
          <th>RCS cel/mL</th><th>UFC UFC/mL</th><th>Litros</th><th>Calidad actual</th><th>Decisión</th><th>Acción</th>
        </tr></thead><tbody id="supRows"></tbody></table></div>
      </section>
      <section class="card" id="supRevisiones">
        <div class="eyebrow">03 · SEGUIMIENTO Y DECISIONES</div><h2>Revisiones del supervisor</h2>
        <p>La decisión afecta únicamente a la muestra y al estanque indicados, no a futuras muestras ni a todo el inventario.</p>
        <form id="supReviewForm" class="sup-form">
          <div><label for="supSample">Muestra a revisar</label><select id="supSample" required><option value="">Selecciona una muestra</option></select></div>
          <div><label for="supAuthor">Nombre del supervisor</label><input id="supAuthor" maxlength="100" required placeholder="Tu nombre y apellido" autocomplete="name" /></div>
          <div><label for="supAction">Decisión</label><select id="supAction"><option value="supervisar">Registrar supervisión</option><option value="cancelar">Cancelar leche de esta muestra</option><option value="liberar">Liberar muestra dentro de rango</option></select></div>
          <div><label for="supReason">Motivo y acciones realizadas</label><textarea id="supReason" minlength="3" maxlength="1000" required rows="3" placeholder="Describe la revisión, medidas tomadas y motivo de la decisión."></textarea></div>
          <p id="supSampleDetail" class="sup-full">Selecciona una muestra para ver el alcance de la revisión.</p>
          <label class="sup-full sup-confirm hidden" id="supConfirmLabel"><input id="supConfirm" type="checkbox" /> Confirmo la cancelación administrativa de la leche de esta muestra específica.</label>
          <div class="sup-full"><button class="btn-primary" id="supReviewSave">Guardar revisión</button><p id="supReviewStatus" role="status" aria-live="polite"></p></div>
        </form>
        <h3>Bitácora de acciones</h3><div id="supReviewList"></div>
      </section>
      <section class="card" id="supConfiguracion">
        <div class="eyebrow">04 · CONFIGURACIÓN DE ALERTAS</div><h2>Umbrales de calidad</h2>
        <p>Un valor inferior al pH mínimo, superior al pH máximo o superior a cualquiera de los máximos genera una alerta.
        Los valores iguales al límite se consideran dentro de rango.</p>
        <form id="supLimitsForm" class="sup-form">
          ${campos.map(([key,label,step,max]) => `<div><label for="sup_${key}">${label}</label><input id="sup_${key}" name="${key}" type="number" min="0" max="${max}" step="${step}" required /></div>`).join('')}
          <div class="sup-full"><button class="btn-primary" id="supLimitsSave">Guardar umbrales</button><p id="supLimitsStatus" role="status" aria-live="polite"></p></div>
        </form>
        <p>Estos límites recalculan los indicadores y alertas del supervisor. No cambian las mediciones, la tarificación ni las revisiones ya guardadas.</p>
      </section>`;
    el('supChartLote').addEventListener('change', graficos);
    el('supFilter').addEventListener('change', historial);
    el('supSearch').addEventListener('input', historial);
    el('supRefresh').addEventListener('click', () => cargar(true));
    el('supSample').addEventListener('change', detalle);
    el('supAction').addEventListener('change', () => {
      const cancelar = el('supAction').value === 'cancelar';
      el('supConfirmLabel').classList.toggle('hidden', !cancelar);
      el('supConfirm').required = cancelar;
      el('supConfirm').checked = false;
    });
    el('supLimitsForm').addEventListener('input', () => { limitesEditados = true; });
    el('supLimitsForm').addEventListener('submit', guardarLimites);
    el('supReviewForm').addEventListener('submit', guardarRevision);
    el('supRows').addEventListener('click', event => {
      const button = event.target.closest('button[data-muestra]');
      if (!button) return;
      el('supSample').value = button.dataset.muestra;
      detalle();
      el('supRevisiones').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      el('supAction').focus({ preventScroll: true });
    });
  }
  function graficos() {
    renderGraficosOperador(datos.muestras, 'supCharts', 'supChartLote');
  }
  function historial() {
    const filtro = el('supFilter').value;
    const search = el('supSearch').value.trim().toLocaleLowerCase('es');
    const muestras = datos.muestras.filter(m => {
      const mala = m.incidencias.length > 0;
      return (filtro !== 'alerta' || mala) && (filtro !== 'bien' || !mala) &&
        `${m.operador_nombre || 'Operador sin identificar'} ${m.lote}`.toLocaleLowerCase('es').includes(search);
    });
    const malas = datos.muestras.filter(m => m.incidencias.length).length;
    el('supCount').textContent = `${muestras.length} de ${datos.muestras.length} registros consultados · ${malas} con alerta · ${datos.muestras.length-malas} dentro de rango`;
    el('supRows').innerHTML = muestras.map(m => {
      const mala = m.incidencias.length > 0;
      const date = new Date(m.fecha);
      return `<tr class="${mala ? 'sup-row-bad' : 'sup-row-good'}">
        <td>${date.toLocaleDateString('es-CL')}</td><td>${date.toLocaleTimeString('es-CL')}</td>
        <td>${esc(m.operador_nombre || 'Operador sin identificar')}</td><td>${esc(m.lote)}</td>
        <td>${num(m.valor_ph,2)}</td><td>${num(m.temperatura,1)}</td><td>${num(m.rcs)}</td><td>${num(m.ufc)}</td><td>${num(m.volumen_litros)}</td>
        <td><span class="badge ${mala ? 'badge-crit' : 'badge-ok'}">${mala ? '⚠️ Alerta' : '✓ Dentro de rango'}</span>
        ${mala ? `<small class="sup-issues">${m.incidencias.map(esc).join(' · ')}</small>` : ''}</td>
        <td>${textos[m.decision] || 'Pendiente'}</td>
        <td><button type="button" data-muestra="${esc(m._id)}" aria-label="Revisar muestra de ${esc(m.lote)} de ${esc(fecha(m.fecha))}">Revisar</button></td></tr>`;
    }).join('') || '<tr><td colspan="12">No hay muestras que coincidan con los filtros.</td></tr>';
  }
  function detalle() {
    const m = datos.muestras.find(m => m._id === el('supSample').value);
    el('supSampleDetail').textContent = m
      ? `${m.lote} · ${fecha(m.fecha)} · ${m.operador_nombre || 'Operador sin identificar'} · pH ${num(m.valor_ph,2)} · ${num(m.temperatura,1)} °C · RCS ${num(m.rcs)} · UFC ${num(m.ufc)} · Decisión actual: ${textos[m.decision]}.`
      : 'Selecciona una muestra disponible para revisarla.';
  }
  function revisiones() {
    el('supReviewList').innerHTML = datos.revisiones.map(r => `<article class="sup-review ${r.accion === 'cancelar' ? 'sup-review-cancel' : ''}">
      <div><strong>${textos[r.accion]} · ${esc(r.lote)}</strong><span>${fecha(r.fecha)}</span></div>
      <p>${esc(r.motivo)}</p><p>Supervisor: ${esc(r.supervisor)} · Muestra: ${fecha(r.captura.fecha)}</p>
      <small>Captura: pH ${num(r.captura.ph,2)} · ${num(r.captura.temperatura,1)} °C · RCS ${num(r.captura.rcs)} · UFC ${num(r.captura.ufc)}.
      Umbrales al decidir: pH ${r.limites.phMin}–${r.limites.phMax}, temp. ≤ ${r.limites.temperaturaMax} °C, RCS ≤ ${num(r.limites.rcsMax)}, UFC ≤ ${num(r.limites.ufcMax)}.</small>
      </article>`).join('') || '<p>No hay revisiones registradas. Selecciona una muestra del historial para comenzar.</p>';
  }
  async function cargar(manual = false) {
    iniciar();
    if (cargando) return;
    cargando = true;
    try {
      const nuevo = await api('/api/supervision');
      if (document.body.dataset.rol !== 'supervisor') return;
      datos = nuevo;
      const lote = el('supChartLote').value;
      el('supChartLote').innerHTML = '<option value="">Todos los estanques</option>' +
        [...new Set(datos.muestras.map(m => m.lote))].map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
      el('supChartLote').value = lote;
      const muestra = el('supSample').value;
      el('supSample').innerHTML = '<option value="">Selecciona una muestra</option>' + datos.muestras.map(m =>
        `<option value="${esc(m._id)}">${esc(m.lote)} · ${fecha(m.fecha)} · ${esc(m.operador_nombre || 'Operador sin identificar')}</option>`).join('');
      el('supSample').value = muestra;
      if (!limitesEditados) campos.forEach(([key]) => { el(`sup_${key}`).value = datos.limites[key]; });
      graficos(); historial(); revisiones(); detalle();
      if (manual || !el('supStatus').textContent || el('supStatus').textContent === 'Cargando información…') {
        aviso(`Actualizado: ${new Date().toLocaleTimeString('es-CL')}. Consulta automática cada 10 segundos.`);
      }
    } catch (err) { aviso(`${err.message} Usa Actualizar datos para reintentar.`, true); }
    finally { cargando = false; }
  }
  async function guardarLimites(event) {
    event.preventDefault();
    const button = el('supLimitsSave');
    button.disabled = true;
    el('supLimitsStatus').textContent = 'Guardando umbrales…';
    try {
      const limites = Object.fromEntries(campos.map(([key]) => [key, Number(el(`sup_${key}`).value)]));
      await api('/api/supervision/limites', { method: 'PUT', ...json(limites) });
      limitesEditados = false;
      await cargar();
      aviso('Umbrales guardados. El historial se evalúa con los nuevos límites.');
      el('supLimitsStatus').textContent = 'Umbrales guardados. Se recalcularán las alertas con estos valores.';
    } catch (err) { aviso(err.message, true); el('supLimitsStatus').textContent = err.message; }
    finally { button.disabled = false; }
  }
  async function guardarRevision(event) {
    event.preventDefault();
    const button = el('supReviewSave');
    button.disabled = true;
    el('supReviewStatus').textContent = 'Guardando revisión…';
    try {
      await api('/api/supervision/revisiones', { method: 'POST', ...json({
        muestra_id: el('supSample').value, supervisor: el('supAuthor').value.trim(),
        accion: el('supAction').value, motivo: el('supReason').value.trim(), confirmar: el('supConfirm').checked
      }) });
      el('supReason').value = '';
      el('supConfirm').checked = false;
      await cargar();
      aviso('Revisión guardada en la bitácora de la muestra.');
      el('supReviewStatus').textContent = 'Revisión guardada en la bitácora de esta muestra.';
    } catch (err) { aviso(err.message, true); el('supReviewStatus').textContent = err.message; }
    finally { button.disabled = false; }
  }
  return { activar: iniciar, cargar };
})();
