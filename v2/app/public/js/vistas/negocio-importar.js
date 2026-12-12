/* Cargar un negocio desde un archivo (.json) — por ejemplo, lo que se llevaba
   en una hoja de cálculo. Se revisa todo antes de guardar y se muestra un
   resumen; los ids vienen del archivo, así que volver a cargarlo actualiza
   lo mismo en vez de duplicarlo. El servidor vuelve a validar cada fila. */

import { datosNegocio, resumenNegocio } from '../negocio.js';
import { soles, esc } from '../formato.js';
import { estado, importarNegocio } from '../estado.js';
import { TABLAS_NEGOCIO } from '../db.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';

const FORMATO = 'finanzas-ek-negocio';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_FILAS = 5000;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const FECHA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ICONO_RE = /^[a-z]{0,20}$/;
const MEDIOS = ['yape', 'efectivo', ''];
const TIPOS_AJUSTE = ['abono', 'le_debo', 'le_devolvi'];

const esTexto = (v, max, obligatorio = false) => typeof v === 'string' && v.length <= max && (!obligatorio || v.trim() !== '');
const esCent = v => Number.isInteger(v) && v >= 0 && v <= 1_000_000_000;
const esBool = v => v === 0 || v === 1;

/** Revisa el archivo. Devuelve { tablas } o { error } con un mensaje para la persona. */
export function revisarArchivo(datos) {
  if (!datos || typeof datos !== 'object' || datos.formato !== FORMATO || datos.version !== 1 || typeof datos.tablas !== 'object') {
    return { error: 'Este archivo no es una carga de negocio de Finanzas E&K.' };
  }
  const t = datos.tablas;
  const extra = Object.keys(t).filter(k => !TABLAS_NEGOCIO.includes(k));
  if (extra.length) return { error: `El archivo trae datos que no se reconocen (${extra.join(', ')}).` };
  const tablas = Object.fromEntries(TABLAS_NEGOCIO.map(k => [k, Array.isArray(t[k]) ? t[k] : []]));
  const total = TABLAS_NEGOCIO.reduce((s, k) => s + tablas[k].length, 0);
  if (total > MAX_FILAS) return { error: 'El archivo es demasiado grande.' };
  if (tablas.negocios.length !== 1) return { error: 'El archivo debe traer exactamente un negocio.' };

  const neg = tablas.negocios[0];
  const ids = new Set();
  const fallo = (tabla, i, motivo) => ({ error: `Fila ${i + 1} de ${tabla}: ${motivo}.` });
  const idOk = f => typeof f?.id === 'string' && ID_RE.test(f.id) && !ids.has(f.id) && ids.add(f.id);

  if (!idOk(neg) || !esTexto(neg.nombre, 60, true) || !ICONO_RE.test(neg.icono || '') || !esBool(neg.usa_stock) || !esBool(neg.permite_fiado)) {
    return fallo('negocios', 0, 'datos del negocio incompletos');
  }
  const prods = new Set(), clis = new Set();
  for (const [i, p] of tablas.neg_productos.entries()) {
    if (!idOk(p) || p.negocio_id !== neg.id || !esTexto(p.nombre, 60, true) || !esCent(p.precio_cent)
      || !ICONO_RE.test(p.icono || '') || !Number.isInteger(p.stock_minimo ?? 3)) return fallo('productos', i, 'producto inválido');
    prods.add(p.id);
  }
  for (const [i, c] of tablas.neg_clientes.entries()) {
    if (!idOk(c) || c.negocio_id !== neg.id || !esTexto(c.nombre, 60, true) || !esTexto(c.notas ?? '', 200)) return fallo('clientes', i, 'cliente inválido');
    clis.add(c.id);
  }
  for (const [i, v] of tablas.neg_ventas.entries()) {
    if (!idOk(v) || v.negocio_id !== neg.id || !FECHA_RE.test(v.fecha || '')) return fallo('ventas', i, 'id o fecha inválidos');
    if (v.cliente_id && !clis.has(v.cliente_id)) return fallo('ventas', i, 'cliente que no está en el archivo');
    if (!Array.isArray(v.items) || !v.items.length || v.items.length > 50) return fallo('ventas', i, 'sin productos');
    let suma = 0;
    for (const it of v.items) {
      if (!prods.has(it.producto_id) || !esTexto(it.nombre, 60, true) || !Number.isInteger(it.cantidad) || it.cantidad < 1 || !esCent(it.precio_cent)) {
        return fallo('ventas', i, 'producto inválido');
      }
      suma += it.cantidad * it.precio_cent;
    }
    if (![v.total_cent, v.pagado_cent, v.fiado_cent, v.saldo_cent].every(esCent) || suma !== v.total_cent) return fallo('ventas', i, 'el total no coincide');
    if (v.pagado_cent + v.fiado_cent + v.saldo_cent !== v.total_cent) return fallo('ventas', i, 'los pagos no suman el total');
    if ((v.fiado_cent || v.saldo_cent) && !v.cliente_id) return fallo('ventas', i, 'fiado sin cliente');
    if (!MEDIOS.includes(v.medio) || (v.pagado_cent > 0) !== (v.medio !== '')) return fallo('ventas', i, 'forma de pago inválida');
  }
  for (const [i, c] of tablas.neg_compras.entries()) {
    if (!idOk(c) || c.negocio_id !== neg.id || !FECHA_RE.test(c.fecha || '') || !prods.has(c.producto_id)
      || !Number.isInteger(c.unidades) || c.unidades < 1 || !esCent(c.costo_cent)) return fallo('compras', i, 'compra inválida');
  }
  for (const [i, a] of tablas.neg_ajustes.entries()) {
    if (!idOk(a) || a.negocio_id !== neg.id || !FECHA_RE.test(a.fecha || '') || !clis.has(a.cliente_id)
      || !TIPOS_AJUSTE.includes(a.tipo) || !esCent(a.monto_cent) || a.monto_cent <= 0 || !MEDIOS.includes(a.medio ?? '')) return fallo('ajustes', i, 'ajuste inválido');
  }
  return { tablas };
}

export function abrirImportar() {
  let revisado = null;
  abrirHoja({
    titulo: 'Cargar negocio desde archivo',
    cuerpo: `
      <p class="ayuda" style="margin:0 0 12px">Elige el archivo <strong>.json</strong> con los datos del negocio. Antes de guardar verás un resumen para comprobar que todo cuadra.</p>
      <label class="btn btn-secundario btn-bloque" for="iArchivo">Elegir archivo</label>
      <input id="iArchivo" type="file" accept=".json,application/json" hidden />
      <div id="iResumen" aria-live="polite"></div>
      <p id="iErr" class="msg-error" role="alert"></p>`,
    pie: '<button type="button" class="btn btn-primario btn-bloque" id="iCargar" disabled>Cargar</button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      $('#iArchivo').addEventListener('change', async () => {
        revisado = null; $('#iCargar').disabled = true; $('#iResumen').innerHTML = ''; $('#iErr').textContent = '';
        const archivo = $('#iArchivo').files[0];
        if (!archivo) return;
        if (archivo.size > MAX_BYTES) { $('#iErr').textContent = 'El archivo es demasiado grande.'; return; }
        let datos;
        try { datos = JSON.parse(await archivo.text()); } catch { $('#iErr').textContent = 'No se pudo leer el archivo.'; return; }
        const r = revisarArchivo(datos);
        if (r.error) { $('#iErr').textContent = r.error; return; }
        revisado = r.tablas;

        const neg = revisado.negocios[0];
        const existe = estado.negocios.find(n => n.id === neg.id);
        const mismoNombre = !existe && estado.negocios.find(n => n.nombre.toLowerCase() === neg.nombre.toLowerCase());
        // Cómo quedaría, con los mismos cálculos de la app
        const fuente = { ...estado };
        for (const k of TABLAS_NEGOCIO) fuente[k] = [...estado[k].filter(x => !revisado[k].some(y => y.id === x.id)), ...revisado[k]];
        const res = resumenNegocio(datosNegocio(fuente, neg.id), {});
        const n = k => revisado[k].length;
        $('#iResumen').innerHTML = `
          <section class="card importar-resumen">
            <div class="nombre">${esc(neg.nombre)}</div>
            <div class="meta">${n('neg_productos')} productos · ${n('neg_clientes')} clientes · ${n('neg_ventas')} ventas · ${n('neg_compras')} compras · ${n('neg_ajustes')} ajustes</div>
            <dl>
              <div><dt>Vendido</dt><dd>${soles(res.vendido)}</dd></div>
              <div><dt>Cobrado</dt><dd>${soles(res.cobrado)}</dd></div>
              <div><dt>Por cobrar</dt><dd class="c-ahorro">${soles(res.porCobrar)}</dd></div>
              <div><dt>A favor de clientes</dt><dd>${soles(res.aFavor)}</dd></div>
              <div><dt>Invertido</dt><dd>${soles(res.invertido)}</dd></div>
              <div><dt>Ganancia</dt><dd class="c-ingreso">${soles(res.ganancia)}</dd></div>
            </dl>
          </section>
          ${existe ? '<p class="ayuda" style="margin:8px 2px 0">Este negocio ya está en la app: se actualizará con el archivo, sin duplicar. Lo que registraste en la app y no está en el archivo se mantiene.</p>' : ''}
          ${mismoNombre ? `<p class="msg-error" style="margin-top:8px">Ya tienes otro negocio llamado “${esc(mismoNombre.nombre)}”. Si lo creaste a mano, quedarían dos.</p>` : ''}`;
        $('#iCargar').disabled = false;
        $('#iCargar').textContent = existe ? 'Actualizar negocio' : 'Cargar negocio';
      });
      $('#iCargar').addEventListener('click', async () => {
        if (!revisado) return;
        $('#iCargar').disabled = true;
        const neg = revisado.negocios[0];
        const filas = await importarNegocio(revisado);
        cerrarHojaYVolver();
        aviso(`Listo: “${neg.nombre}” cargado (${filas} registros).`);
        window.addEventListener('popstate', () => { location.hash = '#/negocios?id=' + encodeURIComponent(neg.id); }, { once: true });
      });
    },
  });
}
