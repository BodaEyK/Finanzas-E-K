/* ============================================================
   FINANZAS E&K v2 — Respaldo diario automático

   Cada madrugada (cron en wrangler.jsonc) guarda una copia completa de
   todas las tablas en Workers KV (`respaldo-AAAA-MM-DD`). Se conservan
   las últimas 30 copias. No incluye contraseñas, sesiones ni avisos de pago.

   Para recuperar una copia:
     npx wrangler kv key list --binding RESPALDOS --remote
     npx wrangler kv key get respaldo-AAAA-MM-DD --binding RESPALDOS --remote > respaldo.json
     node scripts/restaurar.mjs respaldo.json restaurar.sql   (ahí están los pasos)
   ============================================================ */

const COPIAS = 30;
import { NOMBRES_TABLAS_NEGOCIO } from './negocios.js';

const TABLAS = ['transacciones', 'presupuestos', 'boletas', 'productos', ...NOMBRES_TABLAS_NEGOCIO];

export async function respaldar(env) {
  const datos = { creado_en: new Date().toISOString(), version: 1, tablas: {} };
  for (const t of TABLAS) {
    const { results } = await env.DB.prepare(`SELECT * FROM ${t} ORDER BY rev`).all();
    datos.tablas[t] = results;
  }
  const clave = `respaldo-${datos.creado_en.slice(0, 10)}`;
  await env.RESPALDOS.put(clave, JSON.stringify(datos), {
    metadata: Object.fromEntries(TABLAS.map(t => [t, datos.tablas[t].length])),
  });

  // Conserva solo las últimas copias
  const { keys } = await env.RESPALDOS.list({ prefix: 'respaldo-' });
  const viejas = keys.map(k => k.name).sort().slice(0, -COPIAS);
  for (const k of viejas) await env.RESPALDOS.delete(k);

  console.log(`Respaldo ${clave}:`, Object.entries(datos.tablas).map(([t, f]) => `${t}=${f.length}`).join(' '));
  return clave;
}
