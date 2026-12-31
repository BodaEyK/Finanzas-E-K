/* Piezas comunes de las pantallas de un negocio. */

import { esc, normalizar, soles, fechaCorta, centimosATexto, MESES_CORTOS } from '../formato.js';
import { diasEntre } from '../tarjeta.js';
import { icono } from '../iconos.js';

/** Enlace a una pantalla del negocio: #/negocios?id=…&ver=…&c=… */
export function rutaNegocio(negocioId, ver = '', extra = {}) {
  const p = new URLSearchParams({ id: negocioId });
  if (ver) p.set('ver', ver);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return '#/negocios?' + p.toString();
}

/** Parámetros de la ruta actual del negocio. */
export function paramsNegocio() {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  return { id: p.get('id') || '', ver: p.get('ver') || '', c: p.get('c') || '' };
}

/** "‹ Volver" + título de la pantalla. */
export function cabecera(volverTexto, volverHref, titulo, extra = '') {
  return `
    <div class="neg-cab">
      <a href="${esc(volverHref)}" class="volver">${icono.izq(18)}${esc(volverTexto)}</a>
      <div class="neg-cab-fila"><h2 class="negocio-titulo">${esc(titulo)}</h2>${extra}</div>
    </div>`;
}

export const MEDIOS = { yape: 'Yape/Plin', efectivo: 'Efectivo' };
export const TIPOS_AJUSTE = {
  abono: { nombre: 'Abono', ayuda: 'El cliente paga parte (o todo) de lo que debe.' },
  le_debo: { nombre: 'Le debo', ayuda: 'Vuelto pendiente o pago adelantado: queda a favor del cliente.' },
  le_devolvi: { nombre: 'Le devolví', ayuda: 'Le entregaste un vuelto o saldo que le debías.' },
};

/** Para volver atrás un cobro o una venta que se guardó sin estos datos: si no, se mezclarían
    con los del cambio que se deshace y el servidor lo rechazaría. */
export const SIN_VUELTO = { con_cent: 0, vuelto_cent: 0, vuelto_medio: '' };

/* ---------- Con cuánto pagó y el vuelto (Nueva venta y Cobrar) ---------- */
const BILLETES = [100, 200, 500, 1000, 2000, 5000, 10000];
/** Montos rápidos: el siguiente sol entero (ej. S/ 3 para 2.70) y los billetes mayores. */
export const rapidos = tot => {
  const entero = Math.ceil(tot / 100) * 100;
  return [...new Set([...(entero > tot ? [entero] : []), ...BILLETES.filter(b => b > tot)])].slice(0, 3);
};
/** Chips Exacto · S/ 2 · S/ 5 · Otro. f: { con, otro } · idOtro: el campo para escribirlo */
export const htmlConCuanto = (tot, f, idOtro) => `
  <div class="campo con-cuanto"><span class="etiqueta" id="${idOtro}Et">¿Con cuánto pagó?</span>
    <div class="chips" role="radiogroup" aria-labelledby="${idOtro}Et">
      <button type="button" class="chip" role="radio" data-con="0" aria-checked="${!f.otro && !f.con}">Exacto</button>
      ${rapidos(tot).map(b => `<button type="button" class="chip" role="radio" data-con="${b}" aria-checked="${!f.otro && f.con === b}">${soles(b).replace('.00', '')}</button>`).join('')}
      <button type="button" class="chip" role="radio" data-otro="1" aria-checked="${f.otro}">Otro</button>
    </div>
    ${f.otro ? `<div class="con-otro"><div class="monto-grande"><span>S/</span><input id="${idOtro}" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="Con cuánto pagó" value="${f.con ? centimosATexto(f.con) : ''}" /></div></div>` : ''}</div>`;
/** "Vuelto: S/ 3.50": se lo di (¿cómo?) o se lo debo. f: { debo, vueltoMedio } */
export const htmlVueltoDado = (vuelto, f, { puedeDeber = true, nota = '' } = {}) => `
  <div class="caja-vuelto">
    <strong>Vuelto: ${soles(vuelto)}</strong>
    <div class="segmento" role="radiogroup" aria-label="Vuelto">
      <button type="button" role="radio" data-debo="0" aria-checked="${!f.debo}">Se lo di</button>
      <button type="button" role="radio" data-debo="1" aria-checked="${!!f.debo}" ${puedeDeber ? '' : 'aria-disabled="true"'}>Se lo debo</button>
    </div>
    ${f.debo ? '' : `
    <span class="etiqueta">¿Cómo se lo diste?</span>
    <div class="chips" role="radiogroup" aria-label="Cómo se lo diste">
      ${[['efectivo', 'Efectivo'], ['yape', 'Yape']].map(([v, n]) => `<button type="button" class="chip" role="radio" data-vm="${v}" aria-checked="${f.vueltoMedio === v}">${n}</button>`).join('')}
    </div>`}${nota}
  </div>`;

/** "el 23 dic", "hoy", "ayer" o "el mismo día" en que se pagó una venta fiada. */
const cuandoPago = (v, fecha) => {
  if (fecha === v.fecha) return ' el mismo día';
  const f = fechaCorta(fecha);
  return /^(Hoy|Ayer)$/.test(f) ? ` ${f.toLowerCase()}` : ` el ${f}`;
};
/** "Al día siguiente" / "A los 4 días" ('' si fue el mismo día o no se sabe). */
export function cuantoTardo(v, fecha) {
  const dias = fecha ? diasEntre(v.fecha, fecha) : 0;
  return dias <= 0 ? '' : dias === 1 ? 'Al día siguiente' : `A los ${dias} días`;
}
/** "19 y 22 dic" · "28 nov y 2 dic" */
const unirDias = fechas => {
  const partes = fechas.map(f => { const [a, m, dia] = f.split('-').map(Number); return { mes: `${a}-${m}`, dia, corto: `${dia} ${MESES_CORTOS[m - 1]}` }; });
  const xs = partes.map((p, i) => partes[i + 1]?.mes === p.mes ? String(p.dia) : p.corto);
  return xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0];
};
/** Qué fiados cubrió un pago: "Cubrió lo del 19 dic y S/ 1.30 del 22 dic" ('' si ninguno). */
export function textoCubrio(cubrio, soles) {
  const ventas = cubrio.filter(c => c.linea.tipo === 'venta');
  if (!ventas.length) return '';
  const parte = ventas.find(c => !c.completa);   // solo la última puede quedar a medias
  const dias = [...new Set(ventas.filter(c => c.completa).map(c => c.linea.fila.fecha))];
  const todo = !dias.length ? '' : dias.length > 4 ? `${ventas.filter(c => c.completa).length} compras, del ${unirDias([dias[0]])} al ${unirDias([dias.at(-1)])}` : `lo del ${unirDias(dias)}`;
  return `Cubrió ${[todo, parte && `${soles(parte.monto)} del ${unirDias([parte.linea.fila.fecha])}`].filter(Boolean).join(' y ')}`;
}

/** Etiqueta del fiado de una venta: "fiado", "fiado · falta S/ x" o "✓ fiado · pagado el 23 dic". */
export function etiquetaFiado(v, falta, soles, fecha = '') {
  if (!v.fiado_cent) return '';
  if (falta === 0) return `<span class="fiado-pagado">${icono.check(12)}fiado · pagado${fecha ? esc(cuandoPago(v, fecha)) : ''}</span>`;
  if (falta != null && falta < v.fiado_cent) return `<span class="c-ahorro">fiado · falta ${soles(falta)}</span>`;
  return `<span class="c-ahorro">fiado${v.pagado_cent || v.saldo_cent ? ' ' + soles(v.fiado_cent) : ''}</span>`;
}

export const inicial = nombre => esc((nombre || '?').trim().charAt(0).toUpperCase());

/** "debe S/ 1.00" / "tiene S/ 0.50 a favor" / "al día" */
export function describirSaldo(saldo, soles) {
  if (saldo > 0) return `te debe ${soles(saldo)}`;
  if (saldo < 0) return `tiene ${soles(-saldo)} a favor`;
  return 'está al día';
}

/* ---------- Búsqueda y filtros ----------
   La cabecera con el buscador se monta una sola vez por pantalla; cuando
   cambian los datos (o se escribe) solo se repinta la lista, así no se
   pierde lo que se está escribiendo ni se cierra el teclado. */

/** true si hay que montar la pantalla de nuevo (otra pantalla u otro negocio). */
export const hayQueMontar = (cont, clave) => cont.firstElementChild?.dataset.vista !== clave;

export const htmlBuscador = (id, placeholder, valor = '') => `
  <div class="buscador">
    ${icono.buscar(18)}
    <label for="${id}" class="sr-only">${esc(placeholder)}</label>
    <input id="${id}" class="entrada" type="search" autocomplete="off" enterkeyhint="search" placeholder="${esc(placeholder)}" value="${esc(valor)}" />
  </div>`;

/** Fila de chips de filtro. opciones: [[valor, texto], …] */
export const htmlFiltros = (etiqueta, opciones, actual) => `
  <div class="chips desliza filtros" role="radiogroup" aria-label="${esc(etiqueta)}">
    ${opciones.map(([v, t]) => `<button type="button" class="chip" role="radio" data-filtro="${esc(v)}" aria-checked="${v === actual}">${esc(t)}</button>`).join('')}
  </div>`;

/** Conecta buscador y chips de una pantalla a un objeto de filtro { texto, opcion }. */
export function conectarFiltros(raiz, idBuscador, filtro, pintar) {
  let espera;
  raiz.querySelector('#' + idBuscador)?.addEventListener('input', e => {
    clearTimeout(espera);
    espera = setTimeout(() => { filtro.texto = e.target.value; pintar(); }, 120);
  });
  raiz.querySelectorAll('[data-filtro]').forEach(b => b.addEventListener('click', () => {
    filtro.opcion = b.dataset.filtro;
    raiz.querySelectorAll('[data-filtro]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    pintar();
  }));
}

/* ---------- Opción única (segmento) en formularios ---------- */
/** Botones de opción única: [[valor, texto]]. Leer con `valorSegmento`. */
export function htmlSegmento(id, etiqueta, opciones, actual) {
  return `<div class="segmento" id="${id}" role="radiogroup" aria-label="${esc(etiqueta)}">
    ${opciones.map(([v, n]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${v === actual}">${esc(n)}</button>`).join('')}</div>`;
}
export function conectarSegmento(raiz, id, alCambiar = () => {}) {
  const seg = raiz.querySelector('#' + id);
  seg?.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    seg.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    alCambiar(b.dataset.v);
  });
}
export const valorSegmento = (raiz, id) => raiz.querySelector(`#${id} [aria-checked="true"]`)?.dataset.v ?? '';

/* ---------- Clientes parecidos (texto predictivo) ----------
   Al escribir el nombre de un cliente nuevo: ¿ya existe (sin tildes ni
   mayúsculas)? ¿se parece a otro (1–2 letras de diferencia o empieza
   igual)? ¿estaba oculto? Así no se crean clientes repetidos. */
const limpioNombre = s => normalizar(s).replace(/\s+/g, ' ');

function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    for (let j = 1; j <= b.length; j++)
      fila[j] = Math.min(prev[j] + 1, fila[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = fila;
  }
  return prev[b.length];
}

/** { exacto, parecidos[] } entre los clientes (incluye ocultos). */
export function clientesParecidos(nombre, clientes, excepto = '') {
  const n = limpioNombre(nombre);
  if (n.length < 2) return { exacto: null, parecidos: [] };
  const otros = clientes.filter(c => c.id !== excepto);
  const exacto = otros.find(c => limpioNombre(c.nombre) === n) || null;
  const tope = n.length <= 4 ? 1 : 2;
  const parecidos = otros.filter(c => c !== exacto).map(c => {
    const cn = limpioNombre(c.nombre);
    const palabras = cn.split(' ');
    let d = distancia(n, cn);
    if (d > tope) d = Math.min(d, ...palabras.map(w => distancia(n, w) + 0.5));   // "Juan" ≈ "Juan Pérez"
    if (d > tope && n.length >= 3 && palabras.some(w => w.startsWith(n))) d = tope;
    return { c, d };
  }).filter(x => x.d <= tope).sort((a, b) => a.d - b.d || a.c.nombre.localeCompare(b.c.nombre, 'es'))
    .slice(0, 3).map(x => x.c);
  return { exacto, parecidos };
}

/** Línea de estado de un cliente: "Te debe S/ 3.90 · compró sáb 12". */
export function metaCliente(c, saldo = 0, ultima = '') {
  if (c.archivado) return 'Oculto · su historial se conserva';
  const s = saldo > 0 ? `Te debe ${soles(saldo)}` : saldo < 0 ? `Tiene ${soles(-saldo)} a favor` : 'Al día';
  return ultima ? `${s} · compró ${fechaCorta(ultima).toLowerCase()}` : s;
}

/** Aviso con los clientes que ya existen o se parecen (botones data-elegir). */
export function htmlParecidos({ exacto, parecidos }, meta) {
  const fila = (c, etiqueta) => `
    <button type="button" class="parecido" data-elegir="${esc(c.id)}">
      <span class="avatar" aria-hidden="true">${inicial(c.nombre)}</span>
      <span class="izq"><span class="desc">${esc(c.nombre)}</span><span class="meta">${esc(meta(c))}</span></span>
      <span class="tag ${c.archivado ? 'oculto' : exacto === c ? 'igual' : 'parece'}">${c.archivado ? 'oculto' : etiqueta}</span>
      <span class="elegir">Elegir</span>
    </button>`;
  if (exacto) return `<div class="parecidos ${exacto.archivado ? 'oculto' : 'igual'}" role="status">
      <div class="cab">${exacto.archivado ? 'Está oculto de la lista' : 'Ya está en tus clientes'}</div>${fila(exacto, 'mismo nombre')}</div>`;
  if (parecidos.length) return `<div class="parecidos parece" role="status">
      <div class="cab">¿Es alguno de estos?</div>${parecidos.map(c => fila(c, 'se parece')).join('')}</div>`;
  return '';
}

/** Texto del botón de agregar según lo que se encontró. */
export function textoAgregarCliente({ exacto, parecidos }, nombre, normal = 'Agregar') {
  if (exacto) return exacto.archivado ? `Volver a mostrar a ${exacto.nombre}` : `Elegir a ${exacto.nombre}`;
  if (parecidos.length) return `Es otra persona · Agregar “${nombre.trim()}”`;
  return normal;
}
