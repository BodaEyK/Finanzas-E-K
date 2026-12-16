/* ============================================================
   App Android: avisos de pago

   El lector nativo (Capacitor) guarda en el celular los avisos de las apps
   de pago elegidas; aquí se suben al servidor. Los que son pagos quedan en
   "Por revisar" (ver revisar.js): nada se anota solo.
   ============================================================ */

import { api, postJSON } from './api.js';
import { estado, alCambiar } from './estado.js';
import { esc, normalizar } from './formato.js';
import { icono } from './iconos.js';
import { abrirHoja, aviso } from './ui.js';
import { traerAvisos } from './revisar.js';

const plugin = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.Avisos : null;
export const esAppAndroid = () => !!plugin();

/** Apps de pago conocidas (el resto se elige de las que enviaron avisos). */
const CONOCIDAS = [
  { app: 'com.bcp.innovacxion.yapeapp', nombre: 'Yape', sub: 'pagos y cobros', color: '#742284', letra: 'Y' },
  { app: 'pe.solera.tarjetaoh', nombre: 'Sip', sub: 'pagos y cobros', color: '#00A3B4', letra: 'S' },
  { app: 'com.bcp.bank.bcp', nombre: 'BCP', sub: 'tarjeta y transferencias', color: '#0033A0', letra: 'B' },
  { app: 'pe.com.interbank.mobilebanking', nombre: 'Interbank', sub: 'incluye Plin', color: '#00A94F', letra: 'i' },
];
const conocida = app => CONOCIDAS.find(c => c.app === app);

const AVISA = [['Sip', 'Cuando pagas y cuando recibes'], ['Interbank', 'Cuando pagas y recibes por Plin'], ['Yape', 'Solo cuando recibes']];
const NO_GUARDA = [['Publicidad', 'Ofertas y sorteos se descartan solos'], ['Código de seguridad de Yape', 'Se borra antes de guardar'], ['WhatsApp y otras apps', 'Sus avisos no se guardan']];
const filaInfo = (ico, titulo, meta) => `
  <div class="mov" style="cursor:default">${ico}<span class="izq"><span class="desc" style="display:block">${esc(titulo)}</span><span class="meta completa" style="display:block">${esc(meta)}</span></span></div>`;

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

/* ---------- Aviso propio al pagar (desde la app 1.4) ---------- */
const CLAVE_PEDIDO = 'ek-aviso-pago';   // ya se pidió una vez el permiso de notificaciones
const MAX_HABITUALES = 400;

/** Con qué categoría se anotó la última vez cada nombre: el aviso la propone sin abrir la app. */
function habituales() {
  const m = new Map();
  for (const t of [...estado.transacciones].sort((a, b) => (b.fecha + b.actualizado_en).localeCompare(a.fecha + a.actualizado_en))) {
    if (m.size >= MAX_HABITUALES) break;
    const q = t.tipo === 'Gasto' ? normalizar(t.descripcion).replace(/\s+/g, ' ') : '';
    if (q && !m.has(q)) m.set(q, t.categoria);
  }
  return Object.fromEntries(m);
}

async function prepararAvisoPropio(p) {
  try {
    const est = await p.estado();
    if (est.avisarPago === undefined) return;   // app instalada anterior a la 1.4
    await p.guardarHabituales({ categorias: habituales() });
    if (est.permiso && !est.avisarPago && !localStorage.getItem(CLAVE_PEDIDO)) {
      localStorage.setItem(CLAVE_PEDIDO, '1');
      await p.avisarPagos({ activo: true });
    }
  } catch (e) { console.warn('Aviso propio:', e); }
}

let escuchando = false;
/** Tocó el aviso: el pago se abre al momento, aunque todavía no se haya subido. */
function escucharAvisoPropio(p, alDia, abrirPago) {
  if (!p || escuchando) return;
  escuchando = true;
  p.addListener('anotar', async ({ id }) => {
    if (!estado.usuario || !id) return;
    const esta = () => estado.avisos.some(a => a.id === id);
    try {
      const local = esta() ? null : ((await p.pendientes()).avisos || []).find(a => a.id === id);
      if (local) estado.avisos = [local, ...estado.avisos];
      else if (!esta()) await alDia();
    } catch (e) { console.warn('Avisos:', e); }
    if (estado.usuario) abrirPago(id);
  });
  // Lo que ya se decidió aquí no debe seguir en la barra de notificaciones
  let vistos = -1;
  alCambiar(() => {
    if (estado.avisos_vistos.length === vistos) return;
    vistos = estado.avisos_vistos.length;
    const ids = new Set(estado.avisos_vistos.map(v => v.id));
    const listos = estado.avisos.filter(a => ids.has(a.id)).map(a => a.id).slice(0, 50);
    if (listos.length) Promise.resolve(p.quitarAvisos?.({ ids: listos })).catch(() => {});
  });
}

/** Al abrir la app y cada vez que vuelve al frente. abrirPago(id): se tocó el aviso propio de un pago. */
export function iniciarAvisos(abrirPago) {
  const p = plugin();
  const alDia = async () => { await subirAvisos(); await traerAvisos(); if (p) prepararAvisoPropio(p); };
  escucharAvisoPropio(p, alDia, abrirPago);
  alDia();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') alDia(); });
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
        ${est.avisarPago === undefined ? '' : `<label class="av-app"><span class="num-campana" aria-hidden="true">${icono.campana(17)}</span>
          <span class="izq"><span class="desc">Avisarte al pagar</span><span class="meta">Un aviso para anotar el gasto al momento, con su lugar.</span></span>
          <input type="checkbox" class="interruptor" id="avAvisar" ${est.avisarPago ? 'checked' : ''} /></label>`}
      </div>
      <h3 class="av-tit">Qué apps leer</h3>
      <div class="card av-card">
        ${CONOCIDAS.map(c => filaApp(c.app, c.nombre, c.sub, c)).join('')}
        ${otras.map(v => filaApp(v.app, v.nombre, `envió ${v.veces} aviso${v.veces === 1 ? '' : 's'}`, null)).join('')}
      </div>
      <p class="ayuda">¿Usas otra app de pagos? Aparecerá aquí cuando te llegue un aviso suyo; actívala en ese momento.</p>
      <h3 class="av-tit">Qué avisa cada app</h3>
      <div class="lista">${AVISA.map(([n, t]) => filaInfo(logo(CONOCIDAS.find(c => c.nombre === n), n), n, t)).join('')}</div>
      <p class="ayuda">Falta comprobar si avisan al comprar con la tarjeta de débito o crédito, y cómo avisa BCP.</p>
      <h3 class="av-tit">Lo que no se guarda</h3>
      <div class="lista">${NO_GUARDA.map(([n, t]) => filaInfo(`<span class="tj-ico bien" aria-hidden="true">${icono.check(19)}</span>`, n, t)).join('')}</div>
      <h3 class="av-tit">Avisos recibidos</h3>
      <p class="ayuda">Los que son pagos esperan tu toque en Inicio » Por revisar. Nada se anota solo.</p>
      <div class="card av-card" id="avLista"><p class="ayuda">Cargando…</p></div>`,
    alMontar: hoja => {
      hoja.querySelector('#avPermiso')?.addEventListener('click', () => p.abrirPermiso());
      hoja.querySelector('#avBateria')?.addEventListener('click', () => p.abrirBateria());
      hoja.querySelector('#avAvisar')?.addEventListener('change', async e => {
        const caja = e.target, quiere = caja.checked;
        try {
          const { activo } = await p.avisarPagos({ activo: quiere });
          caja.checked = activo;
          if (quiere && !activo) aviso('Falta el permiso: Ajustes » Aplicaciones » Finanzas E&K » Notificaciones', { ms: 8000 });
        } catch { caja.checked = !quiere; aviso('No se pudo guardar'); }
      });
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
