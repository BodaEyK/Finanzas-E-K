/* ============================================================
   App Android: avisos de pago (etapa de aprendizaje)

   Solo funciona dentro de la app Android (Capacitor). En el navegador
   no hace nada. El lector nativo guarda en el celular los avisos de las
   apps de pago elegidas; aquí se suben al servidor y se muestran, para
   ver cómo escribe cada app. Todavía no crean gastos.
   ============================================================ */

import { api, postJSON } from './api.js';
import { esc } from './formato.js';
import { abrirHoja, aviso } from './ui.js';

const plugin = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.Avisos : null;
export const esAppAndroid = () => !!plugin();

/** Apps de pago conocidas (el resto se elige de las que enviaron avisos). */
const CONOCIDAS = [
  { app: 'com.bcp.innovacxion.yapeapp', nombre: 'Yape', sub: 'pagos y cobros', color: '#742284', letra: 'Y' },
  { app: 'com.bcp.bank.bcp', nombre: 'BCP', sub: 'tarjeta y transferencias', color: '#0033A0', letra: 'B' },
  { app: 'pe.com.interbank.mobilebanking', nombre: 'Interbank', sub: 'incluye Plin', color: '#00A94F', letra: 'i' },
];
const conocida = app => CONOCIDAS.find(c => c.app === app);

/* ---------- Subir los avisos guardados en el celular ---------- */
let subiendo = false;
export async function subirAvisos() {
  const p = plugin();
  if (!p || subiendo || !navigator.onLine) return 0;
  subiendo = true;
  let total = 0;
  try {
    const { avisos = [] } = await p.pendientes();
    for (let i = 0; i < avisos.length; i += 100) {
      const lote = avisos.slice(i, i + 100);
      const { guardados = [], descartados = [] } = await postJSON('/api/avisos', { avisos: lote });
      const listos = [...guardados, ...descartados];
      if (listos.length) await p.confirmar({ ids: listos });
      total += guardados.length;
    }
  } catch (e) {
    console.warn('Avisos:', e);
  } finally {
    subiendo = false;
  }
  return total;
}

/** Al abrir la app y cada vez que vuelve al frente. */
export function iniciarAvisos() {
  if (!plugin()) return;
  subirAvisos();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') subirAvisos(); });
}

/* ---------- Pantalla "Pagos automáticos" ---------- */
const logo = (c, nombre) => c
  ? `<span class="av-logo" style="background:${c.color}">${c.letra}</span>`
  : `<span class="av-logo neutro">${esc((nombre || '?').charAt(0).toUpperCase())}</span>`;

const hora = iso => new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export async function abrirPagosAutomaticos() {
  const p = plugin();
  if (!p) return;
  let est, vistas;
  try {
    [est, { apps: vistas = [] }] = await Promise.all([p.estado(), p.vistas()]);
  } catch {
    aviso('No se pudo leer el estado de los avisos');
    return;
  }
  const elegidas = new Set(est.elegidas || []);

  // Las conocidas siempre; además, las que enviaron avisos alguna vez (más frecuentes primero)
  const otras = vistas.filter(v => !conocida(v.app)).sort((a, b) => b.veces - a.veces);
  const filaApp = (app, nombre, sub, c) => `
    <label class="av-app">
      ${logo(c, nombre)}
      <span class="izq"><span class="desc">${esc(nombre)}</span><span class="meta">${esc(sub)}</span></span>
      <input type="checkbox" class="interruptor" data-app="${esc(app)}" ${elegidas.has(app) ? 'checked' : ''} />
    </label>`;
  const paso = (n, ok, titulo, sub, id) => `
    <div class="av-paso">
      <span class="num ${ok ? 'ok' : ''}" aria-hidden="true">${ok ? '✓' : n}</span>
      <span class="izq"><span class="desc">${titulo}</span><span class="meta">${sub}</span></span>
      ${ok ? '<span class="estado-ok">Listo</span>' : `<button type="button" class="btn btn-texto" id="${id}">Activar</button>`}
    </div>`;

  abrirHoja({
    titulo: 'Pagos automáticos',
    cuerpo: `
      <p class="ayuda">Cuando pagas o te pagan, tu banco te avisa. La app lee <b>solo esos avisos</b> de las apps que elijas. No lee WhatsApp ni otras apps.</p>
      <div class="card av-card">
        ${paso(1, est.permiso, 'Acceso a notificaciones', 'Android te lo pedirá en Ajustes: busca “Finanzas E&amp;K”.', 'avPermiso')}
        ${paso(2, est.bateria, 'Batería sin restricciones', 'Para que Samsung no duerma la app y no se pierda ningún aviso.', 'avBateria')}
      </div>
      <h3 class="av-tit">Qué apps leer</h3>
      <div class="card av-card">
        ${CONOCIDAS.map(c => filaApp(c.app, c.nombre, c.sub, c)).join('')}
        ${otras.map(v => filaApp(v.app, v.nombre, `envió ${v.veces} aviso${v.veces === 1 ? '' : 's'}`, null)).join('')}
      </div>
      <p class="ayuda">¿No ves Sip u otra app? Aparecerá aquí cuando te llegue un aviso suyo; actívala en ese momento.</p>
      <h3 class="av-tit">Avisos recibidos <span class="meta">(aprendizaje)</span></h3>
      <p class="ayuda">Sirven para enseñarle a la app cómo escribe cada banco. Todavía no crean gastos.</p>
      <div class="card av-card" id="avLista"><p class="ayuda">Cargando…</p></div>`,
    alMontar: hoja => {
      hoja.querySelector('#avPermiso')?.addEventListener('click', () => p.abrirPermiso());
      hoja.querySelector('#avBateria')?.addEventListener('click', () => p.abrirBateria());
      hoja.querySelectorAll('[data-app]').forEach(x => x.addEventListener('change', async () => {
        const apps = [...hoja.querySelectorAll('[data-app]:checked')].map(y => y.dataset.app);
        try { await p.guardarElegidas({ apps }); } catch { aviso('No se pudo guardar'); }
      }));
      cargarLista(hoja.querySelector('#avLista'), vistas);
      // Al volver de Ajustes de Android, se vuelve a leer el estado de los permisos
      const alVolver = () => {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', alVolver);
        if (hoja.isConnected) abrirPagosAutomaticos();
      };
      document.addEventListener('visibilitychange', alVolver);
    },
  });
}

async function cargarLista(cont, vistas) {
  await subirAvisos();
  try {
    const { avisos = [] } = await api('/api/avisos?limite=100');
    const nombre = app => conocida(app)?.nombre || vistas.find(v => v.app === app)?.nombre || app;
    cont.innerHTML = avisos.length ? avisos.map(a => `
      <div class="av-aviso">
        ${logo(conocida(a.app), nombre(a.app))}
        <div class="izq">
          <div class="meta">${esc(nombre(a.app))} · ${esc(hora(a.recibido_en))}</div>
          ${a.titulo ? `<div class="desc">${esc(a.titulo)}</div>` : ''}
          <div class="texto">${esc(a.texto)}</div>
        </div>
      </div>`).join('') : '<p class="ayuda">Todavía no llegó ningún aviso. Haz un pago con Yape o tu banco y vuelve aquí.</p>';
  } catch {
    cont.innerHTML = '<p class="ayuda">No se pudieron cargar los avisos. Revisa tu conexión.</p>';
  }
}
