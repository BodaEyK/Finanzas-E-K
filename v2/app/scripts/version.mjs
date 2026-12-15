// Antes de publicar: pone en sw.js una VERSION que depende del contenido
// de la app (así los teléfonos detectan la versión nueva) y verifica que
// todos los archivos de la app estén en la lista para funcionar sin señal.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

const PUBLIC = new URL('../public/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SW = join(PUBLIC, 'sw.js');

const archivos = [];
(function recorrer(dir) {
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) recorrer(p);
    else archivos.push(p);
  }
})(PUBLIC);

const web = p => '/' + relative(PUBLIC, p).split(sep).join('/');
const sw = readFileSync(SW, 'utf8');

// 1) Cada .js/.css/.png/.html/.webmanifest (menos sw.js y _headers) debe estar precacheado
const faltan = archivos.map(web)
  .filter(u => /\.(js|css|png|html|webmanifest)$/.test(u) && u !== '/sw.js')
  .map(u => (u === '/index.html' ? '/' : u))
  .filter(u => !sw.includes(`'${u}'`));
if (faltan.length) {
  console.error('Faltan en ARCHIVOS de sw.js:\n  ' + faltan.join('\n  '));
  process.exit(1);
}

// 2) Versión = hash del contenido
const h = createHash('sha256');
for (const p of archivos) if (!p.endsWith('sw.js')) { h.update(web(p)); h.update(readFileSync(p)); }
const version = h.digest('hex').slice(0, 10);
const cambio = !sw.includes(`const VERSION = '${version}';`);
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
let nuevo = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
if (cambio) nuevo = nuevo.replace(/const FECHA = '[^']*';/, `const FECHA = '${hoy}';`);
writeFileSync(SW, nuevo);
console.log('Novedades:', nuevo.match(/const NOVEDADES = '([^']*)'/)?.[1] || '(vacías)');
console.log('VERSION', version, '·', archivos.length, 'archivos');
