/* ============================================================
   Escanear boleta
   1) Fotos desde la cámara o la galería (una boleta larga = varias fotos).
   2) En el teléfono: se reducen las fotos y se busca el QR de SUNAT.
   3) Se envían al servidor, que las lee con IA, y se abre la revisión.
   Si hay QR de SUNAT, también se puede registrar solo el total, sin IA.
   Las fotos no se guardan en ningún lado.
   ============================================================ */

import { adelantarUbicacion } from '../ubicacion.js';
import { postJSON, SinSesion } from '../api.js';
import { soles } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { abrirRevision } from './revision.js';
import { abrirRegistro } from './registro.js';

const MAX_FOTOS = 4;
const LADO_MAX = 1568;          // lo que los modelos aprovechan; más grande solo pesa más
const CALIDAD = 0.85;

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

export function abrirEscaner() {
  adelantarUbicacion();   // para el mapa de gastos: dónde se compró
  const fotos = [];
  let qr = null;
  let control = null;

  abrirHoja({
    titulo: 'Escanear boleta',
    cuerpo: `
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
      <div id="eErr" class="msg-error" role="alert"></div>`,
    pie: `
      <button type="button" class="btn btn-primario btn-bloque" id="eLeer" disabled>Leer boleta</button>
      <p class="ayuda">Las fotos no se guardan: se leen con IA y tú revisas todo antes de guardar.</p>`,
    alCerrar: () => { control?.abort(); fotos.forEach(f => URL.revokeObjectURL(f.url)); },
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);

      const pintar = () => {
        $('#eZona').innerHTML = fotos.length
          ? `<div class="fotos">${fotos.map((f, i) => `
              <figure class="foto">
                <img src="${f.url}" alt="Foto ${i + 1} de la boleta" />
                <figcaption>${i + 1}</figcaption>
                <button type="button" class="btn-icono" data-quitar="${i}" aria-label="Quitar foto ${i + 1}">${icono.cerrar(18)}</button>
              </figure>`).join('')}
              ${fotos.length < MAX_FOTOS ? `<label class="foto foto-mas">${icono.mas(24)}<span>Otra parte</span>
                <input type="file" accept="image/*" capture="environment" hidden data-mas /></label>` : ''}
            </div>`
          : `<label class="visor">
              ${icono.recibo(48)}
              <strong>Toma una foto de la boleta</strong>
              <span>Que se vean el nombre de la tienda, los productos y el total</span>
              <input type="file" accept="image/*" capture="environment" hidden data-mas />
            </label>`;
        $('#eQrCaja').hidden = !qr || qr.total_cent === null;
        const q = $('#eQr');
        if (qr) q.querySelector('span').textContent = `QR de SUNAT detectado${qr.total_cent !== null ? ` · total ${soles(qr.total_cent)}` : ''}`;
        const leer = $('#eLeer');
        leer.disabled = !fotos.length;
        leer.textContent = fotos.length > 1 ? `Leer boleta (${fotos.length} fotos)` : 'Leer boleta';
        hoja.querySelectorAll('[data-quitar]').forEach(b => b.addEventListener('click', () => {
          const [f] = fotos.splice(Number(b.dataset.quitar), 1);
          URL.revokeObjectURL(f.url);
          qr = fotos.find(x => x.qr)?.qr || null;
          pintar();
        }));
        hoja.querySelectorAll('[data-mas]').forEach(i => i.addEventListener('change', agregar));
      };

      async function agregar(e) {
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
        if (!navigator.onLine) { $('#eErr').textContent = 'Necesitas internet para leer la boleta. Las fotos siguen aquí.'; return; }
        const btn = $('#eLeer');
        btn.disabled = true;
        btn.innerHTML = '<span class="girando" aria-hidden="true"></span>Leyendo la boleta…';
        $('#eErr').textContent = '';
        $('#eZona').setAttribute('aria-busy', 'true');
        control = new AbortController();
        try {
          const imagenes = await Promise.all(fotos.map(async f => ({ tipo: 'image/jpeg', datos: await aBase64(f.blob) })));
          const { boleta } = await postJSON('/api/escanear', { imagenes, qr: qr?.texto || '' }, { signal: control.signal });
          const blobs = fotos.map(f => f.blob);   // para comparar al revisar (no se guardan)
          cerrarHojaYVolver();
          // Se espera a que cierre la hoja para abrir la revisión
          setTimeout(() => abrirRevision(boleta, qr, null, { fotos: blobs }), 300);
        } catch (err) {
          if (err.name === 'AbortError') return;
          if (err instanceof SinSesion) return;
          $('#eErr').textContent = (err.message || 'No se pudo leer la boleta. Intenta de nuevo.') +
            (qr && qr.total_cent !== null ? ' También puedes registrar solo el total con el QR.' : '');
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

