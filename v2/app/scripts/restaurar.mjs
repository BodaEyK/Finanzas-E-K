/* Convierte un respaldo (JSON de respaldo.js) en SQL para una base VACÍA.
   Solo escribe el archivo .sql: no se conecta a ninguna base.

     npx wrangler kv key get respaldo-AAAA-MM-DD --binding RESPALDOS --remote > respaldo.json
     node scripts/restaurar.mjs respaldo.json restaurar.sql

   Luego, sobre una base nueva con las migraciones ya aplicadas:
     npx wrangler d1 execute <base> --file restaurar.sql

   Las cuentas no van en el respaldo: cada persona la crea otra vez con el
   código de invitación. Borrar los dos archivos al terminar (datos privados). */
import { readFileSync, writeFileSync } from 'node:fs';

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) { console.error('Uso: node scripts/restaurar.mjs respaldo.json salida.sql'); process.exit(1); }
const datos = JSON.parse(readFileSync(entrada, 'utf8'));
if (datos.version !== 1 || typeof datos.tablas !== 'object') { console.error('No es un respaldo de Finanzas E&K'); process.exit(1); }

const NOMBRE = /^[a-z_]+$/;
const valor = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const sql = [];
let maxRev = 0, total = 0;
for (const [tabla, filas] of Object.entries(datos.tablas)) {
  if (!NOMBRE.test(tabla)) throw new Error(`Tabla inesperada: ${tabla}`);
  for (const f of filas) {
    const cols = Object.keys(f);
    if (!cols.every(c => NOMBRE.test(c))) throw new Error(`Columna inesperada en ${tabla}`);
    sql.push(`INSERT INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map(c => valor(f[c])).join(', ')});`);
    maxRev = Math.max(maxRev, f.rev || 0);
    total++;
  }
}
// Margen: un celular pudo haber visto cambios posteriores al respaldo; lo nuevo
// debe llevar un número mayor al suyo para que también lo reciba.
sql.push(`UPDATE secuencia SET valor = ${maxRev + 100000} WHERE id = 1;`);
writeFileSync(salida, sql.join('\n') + '\n');
console.log(`Respaldo del ${datos.creado_en}: ${total} filas en ${Object.keys(datos.tablas).length} tablas`);
