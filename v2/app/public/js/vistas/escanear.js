/* ============================================================
   Escanear boleta
   1) Fotos desde la cámara o la galería (una boleta larga = varias fotos).
   2) En el teléfono: se reducen las fotos y se busca el QR de SUNAT.
   3) Se envían al servidor, que las lee con IA, y se abre la revisión.
   Si hay QR de SUNAT, también se puede registrar solo el total, sin IA.
   Una boleta electrónica en PDF se manda entera: el servidor lee su texto.
   Las fotos y los PDF no se guardan en ningún lado.
   ============================================================ */

import { adelantarUbicacion } from '../ubicacion.js';
import { postJSON, SinSesion } from '../api.js';
import { soles, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { abrirRevision } from './revision.js';
import { abrirRegistro } from './registro.js';

const MAX_FOTOS = 4;
const LADO_MAX = 1568;          // lo que los modelos aprovechan; más grande solo pesa más
const CALIDAD = 0.85;
const MAX_PDF = 4_400_000;

/** Lee el QR de SUNAT: RUC|tipo|serie|número|IGV|total|fecha|… */
export function leerQrSunat(texto) {
  const p = String(texto || '').split('|').map(s => s.trim());
  if (p.length < 7 || !/^\d{11}$/.test(p[0])) return null;
  const total = Number.parseFloat(p[5]);
  let fecha = p[6];
  const dmy = fecha.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) fecha = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) fecha = '';
  return {
    texto: p.slice(0, 7).join('|'),
    ruc: p[0],
    comprobante: p[2] && p[3] ? `${p[2]}-${p[3]}` : '',
    total_cent: Number.isFinite(total) ? Math.round(total * 100) : null,
    fecha,
  };
}

async function procesar(archivo) {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  // QR sobre la imagen completa (más resolución = mejor lectura)
  let qr = null;
  if ('BarcodeDetector' in window) {
    try {
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      for (const c of await det.detect(bmp)) { qr = leerQrSunat(c.rawValue); if (qr) break; }
    } catch { /* sin lector de QR: no pasa nada */ }
  }
  const escala = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bmp.width * escala);
  lienzo.height = Math.round(bmp.height * escala);
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  bmp.close?.();
  const blob = await new Promise(r => lienzo.toBlob(r, 'image/jpeg', CALIDAD));
  return { blob, url: URL.createObjectURL(blob), qr };
}

const aBase64 = blob => new Promise((res, rej) => {
  const lector = new FileReader();
  lector.onload = () => res(String(lector.result).split(',')[1]);
  lector.onerror = () => rej(lector.error);
  lector.readAsDataURL(blob);
});

/** pago: a qué se une la boleta (ver adjuntar en revision.js); sin él, crea sus gastos. */
export function abrirEscaner(pago = null) {
  if (!pago) adelantarUbicacion();   // para el mapa de gastos: dónde se compró
  const fotos = [];
  let qr = null;
  let control = null;

  abrirHoja({
    titulo: pago ? 'Adjuntar boleta' : 'Escanear boleta',
    cuerpo: `
      ${pago ? `<div class="cuenta-bloque"><div><span>${esc(pago.titulo)}</span><strong>${soles(pago.cent)}</strong></div></div>` : ''}
      <div id="eZona"></div>
      <div id="eQrCaja" hidden>
        <div id="eQr" class="linea-ok">${icono.qr(16)}<span></span></div>
        <button type="button" class="btn-texto" id="eSoloQr" style="padding:0;margin:2px 0 8px">Registrar solo el total, sin leer los productos</button>
      </div>
      <p class="ayuda">Encuadra la boleta completa, sobre una superficie lisa y con buena luz. Si es muy larga, toma varias fotos de arriba abajo.</p>
      <div class="dos-botones">
        <label class="btn btn-secundario">${icono.camara(20)}Tomar foto
          <input id="eCam" type="file" accept="image/*" capture="environment" hidden /></label>
        <label class="btn btn-secundario">${icono.imagen(20)}Galería
          <input id="eGal" type="file" accept="image/*" multiple hidden /></label>
      </div>
      <label class="btn btn-secundario btn-bloque">${icono.recibo(20)}Abrir un PDF
        <input id="ePdf" type="file" accept="application/pdf" hidden /></label>
      <div id="eErr" class="msg-error" role="alert"></div>`,
    pie: `
      <button type="button" class="btn btn-primario btn-bloque" id="eLeer" disabled>Leer boleta</button>
      <p class="ayuda">Las fotos y los PDF no se guardan: se leen con IA en internet y tú revisas todo antes de guardar. Si no quieres enviar tu DNI, recórtalo de la foto; en un PDF, la app lo tapa antes de la IA.</p>`,
    alCerrar: () => { control?.abort(); fotos.forEach(f => f.url && URL.revokeObjectURL(f.url)); },
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);

      const pintar = () => {
        $('#eZona').innerHTML = fotos.length
          ? `<div class="fotos">${fotos.map((f, i) => `
              <figure class="foto">
                ${f.pdf ? `<span class="foto-pdf">${icono.recibo(30)}<span>${esc(f.nombre)}</span></span>` : `<img src="${f.url}" alt="Foto ${i + 1} de la boleta" />
                <figcaption>${i + 1}</figcaption>`}
                <button type="button" class="btn-icono" data-quitar="${i}" aria-label="${f.pdf ? 'Quitar PDF' : `Quitar foto ${i + 1}`}">${icono.cerrar(18)}</button>
              </figure>`).join('')}
              ${fotos.length < MAX_FOTOS && !fotos[0].pdf ? `<label class="foto foto-mas">${icono.mas(24)}<span>Otra parte</span>
                <input type="file" accept="image/*" capture="environment" hidden data-mas /></label>` : ''}
            </div>`
          : `<label class="visor">
              ${icono.recibo(48)}
              <strong>Toma una foto de la boleta</strong>
              <span>Que se vean el nombre de la tienda, los productos y el total</span>
              <input type="file" accept="image/*" capture="environment" hidden data-mas />
            </label>`;
        $('#eQrCaja').hidden = !qr || qr.total_cent === null;
        $('#eSoloQr').hidden = !!pago;
        const q = $('#eQr');
        if (qr) q.querySelector('span').textContent = `QR de SUNAT detectado${qr.total_cent !== null ? ` · total ${soles(qr.total_cent)}` : ''}`;
        const leer = $('#eLeer');
        leer.disabled = !fotos.length;
        leer.textContent = fotos.length > 1 ? `Leer boleta (${fotos.length} fotos)` : 'Leer boleta';
        hoja.querySelectorAll('[data-quitar]').forEach(b => b.addEventListener('click', () => {
          const [f] = fotos.splice(Number(b.dataset.quitar), 1);
          if (f.url) URL.revokeObjectURL(f.url);
          qr = fotos.find(x => x.qr)?.qr || null;
          pintar();
        }));
        hoja.querySelectorAll('[data-mas]').forEach(i => i.addEventListener('change', agregar));
      };

      async function agregar(e) {
        if (fotos[0]?.pdf) fotos.length = 0;   // la foto reemplaza al PDF
        const archivos = [...(e.target.files || [])].slice(0, MAX_FOTOS - fotos.length);
        e.target.value = '';
        $('#eErr').textContent = '';
        for (const a of archivos) {
          try {
            const f = await procesar(a);
            fotos.push(f);
            if (!qr && f.qr) qr = f.qr;
          } catch {
            $('#eErr').textContent = 'No se pudo abrir esa imagen. Prueba con otra foto.';
          }
        }
        pintar();
      }

      $('#ePdf').addEventListener('change', async e => {
        const a = e.target.files?.[0];
        e.target.value = '';
        if (!a) return;
        const inicio = await a.slice(0, 5).text().catch(() => '');
        $('#eErr').textContent = inicio !== '%PDF-' ? 'Ese archivo no es un PDF.' : a.size > MAX_PDF ? 'Ese PDF es muy pesado. Toma una captura de pantalla y elígela en Galería.' : '';
        if ($('#eErr').textContent) return;
        fotos.splice(0).forEach(f => f.url && URL.revokeObjectURL(f.url));
        qr = null;
        fotos.push({ pdf: true, blob: a, nombre: a.name || 'Boleta en PDF' });
        pintar();
      });

      // Opción sin IA: el QR de SUNAT ya trae total, fecha y número de boleta
      $('#eSoloQr').addEventListener('click', () => {
        if (!qr) return;
        control?.abort();
        const previo = { tipo: 'Gasto', categoria: 'Alimentación', descripcion: 'Supermercado', monto_cent: qr.total_cent,
          fecha: qr.fecha || undefined, notas: qr.comprobante ? `Boleta ${qr.comprobante}` : '' };
        cerrarHojaYVolver();
        setTimeout(() => abrirRegistro(null, previo), 300);
      });

      $('#eCam').addEventListener('change', agregar);
      $('#eGal').addEventListener('change', agregar);

      $('#eLeer').addEventListener('click', async () => {
        if (!navigator.onLine) { $('#eErr').textContent = 'Necesitas internet para leer la boleta. Lo que elegiste sigue aquí.'; return; }
        const btn = $('#eLeer');
        btn.disabled = true;
        btn.innerHTML = '<span class="girando" aria-hidden="true"></span>Leyendo la boleta…';
        $('#eErr').textContent = '';
        $('#eZona').setAttribute('aria-busy', 'true');
        control = new AbortController();
        try {
          const pedido = fotos[0].pdf ? { pdf: await aBase64(fotos[0].blob) }
            : { imagenes: await Promise.all(fotos.map(async f => ({ tipo: 'image/jpeg', datos: await aBase64(f.blob) }))), qr: qr?.texto || '' };
          const { boleta } = await postJSON('/api/escanear', pedido, { signal: control.signal });
          const blobs = fotos.filter(f => !f.pdf).map(f => f.blob);   // para comparar al revisar (no se guardan)
          cerrarHojaYVolver();
          // Se espera a que cierre la hoja para abrir la revisión
          setTimeout(() => abrirRevision(boleta, qr, null, { fotos: blobs, pago }), 300);
        } catch (err) {
          if (err.name === 'AbortError') return;
          if (err instanceof SinSesion) return;
          $('#eErr').textContent = (err.message || 'No se pudo leer la boleta. Intenta de nuevo.') +
            (qr && qr.total_cent !== null && !pago ? ' También puedes registrar solo el total con el QR.' : '');
          btn.disabled = false;
          btn.textContent = 'Intentar de nuevo';
        } finally {
          $('#eZona')?.removeAttribute('aria-busy');
        }
      });

      pintar();
    },
  });
}

