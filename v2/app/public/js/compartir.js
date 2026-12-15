/* ============================================================
   App Android: lo que se comparte con Finanzas E&K

   La parte nativa guarda en el celular la imagen (o el texto) compartida.
   Aquí se lee y se borra enseguida: solo quedan los datos. Si no hay señal,
   espera en el celular y, cuando se lee, va a "Por revisar".
   ============================================================ */

import { postJSON, SinSesion } from './api.js';
import { estado, avisar } from './estado.js';
import { leerMeta, guardarMeta, nuevoId } from './db.js';
import { lecturaDeTexto } from './constancia.js';
import { hoyISO } from './formato.js';

const RECIEN = 3 * 60_000;   // lo compartido hace poco se abre al momento
const plugin = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.Compartir : null;

/** La app Android instalada ya recibe lo compartido (desde la 1.3). */
export const puedeCompartir = () => !!plugin();

/* ---------- Lo leído que espera en "Por revisar" (solo en este celular) ---------- */
const guardarLista = async lista => { estado.constancias = lista; await guardarMeta('constancias', lista); avisar(); };
export const agregarConstancia = l => guardarLista([...estado.constancias.filter(x => x.id !== l.id), l]);
export const quitarConstancia = id => estado.constancias.some(x => x.id === id) ? guardarLista(estado.constancias.filter(x => x.id !== id)) : null;

async function leer(p, item) {
  if (item.tipo === 'texto') return lecturaDeTexto(item.texto, hoyISO());
  const { datos } = await p.leer({ id: item.id });
  return (await postJSON('/api/constancia', { imagen: { tipo: 'image/jpeg', datos } })).lectura;
}

let leyendo = false, otraVez = false;
/** pantalla: lo que se muestra en cada paso (vistas/constancia.js). */
async function procesar(pantalla) {
  const p = plugin();
  if (!p || !estado.usuario) return;
  if (leyendo) { otraVez = true; return; }
  leyendo = true;
  try {
    do {
      otraVez = false;
      const { items = [] } = await p.lista();
      // El último compartido se abre; los demás se leen y esperan en "Por revisar"
      const ultimo = items.at(-1);
      for (const item of items) {
        const abrir = item === ultimo && Date.now() - item.cuando < RECIEN && document.visibilityState === 'visible' && pantalla.libre();
        if (!navigator.onLine && item.tipo !== 'texto') { if (abrir) pantalla.sinSenal(); continue; }
        const cancelado = abrir ? pantalla.leyendo() : () => false;
        let lectura = null, problema = '';
        try { lectura = await leer(p, item); } catch (e) {
          if (e instanceof SinSesion) return;                           // se lee al volver a entrar
          const reintentar = !e.status || (e.status === 502 && !abrir && Date.now() - item.cuando < 24 * 3600_000);
          if (reintentar) { if (abrir && !cancelado()) pantalla.sinSenal(); continue; }
          problema = e.message;
        }
        await p.borrar({ id: item.id });                                // la imagen no se guarda
        if (cancelado()) continue;
        if (!lectura) { pantalla[abrir ? 'error' : 'perdida'](problema); continue; }
        const l = { ...lectura, id: nuevoId(), cuando: new Date(item.cuando).toISOString() };
        if (abrir) pantalla.resultado(l); else { await agregarConstancia(l); pantalla.enCola(); }
      }
    } while (otraVez);
  } catch (e) {
    console.warn('Compartido:', e);
  } finally {
    leyendo = false;
  }
}

let _escuchando = false;
export async function iniciarCompartir(pantalla) {
  estado.constancias = (await leerMeta('constancias').catch(() => null)) || [];
  if (estado.constancias.length) avisar();
  const p = plugin();
  if (!p) return;
  if (!_escuchando) {
    _escuchando = true;
    p.addListener('compartido', () => procesar(pantalla));
    window.addEventListener('online', () => procesar(pantalla));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') procesar(pantalla); });
  }
  procesar(pantalla);
}

/** Al cerrar sesión no queda nada compartido en el celular. */
export async function vaciarCompartidos() {
  estado.constancias = [];
  const p = plugin();
  if (!p) return;
  try { for (const { id } of (await p.lista()).items || []) await p.borrar({ id }); } catch { /* nada que borrar */ }
}
