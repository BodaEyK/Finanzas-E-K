/* Íconos de trazo (24×24). Se usan como texto HTML. */
const svg = (d, tam = 22, extra = '') =>
  `<svg width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

export const icono = {
  inicio:      (t) => svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>', t),
  lista:       (t) => svg('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>', t),
  etiqueta:    (t) => svg('<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.2"/>', t),
  presupuesto: (t) => svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', t),
  mas:         (t) => svg('<path d="M12 5v14M5 12h14"/>', t, 'stroke-width="2.5"'),
  cerrar:      (t) => svg('<path d="M18 6L6 18M6 6l12 12"/>', t),
  izq:         (t) => svg('<path d="M15 18l-6-6 6-6"/>', t),
  der:         (t) => svg('<path d="M9 18l6-6-6-6"/>', t),
  buscar:      (t) => svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', t),
  calendario:  (t) => svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', t),
  nota:        (t) => svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>', t),
  ojo:         (t) => svg('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>', t),
  ojoTachado:  (t) => svg('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/>', t),
  salir:       (t) => svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', t),
  basura:      (t) => svg('<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>', t),
  billetera:   (t) => svg('<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><path d="M16 14h.01"/>', t),
  camara:      (t) => svg('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>', t),
  imagen:      (t) => svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>', t),
  check:       (t) => svg('<path d="M20 6L9 17l-5-5"/>', t, 'stroke-width="2.5"'),
  alerta:      (t) => svg('<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>', t),
  descarga:    (t) => svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>', t),
  recibo:      (t) => svg('<path d="M4 2v20l3-2 2 2 3-2 3 2 2-2 3 2V2l-3 2-2-2-3 2-3-2-2 2z"/><path d="M8 9h8M8 13h8M8 17h4"/>', t),
  pin:         (t) => svg('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>', t),
  ruta:        (t) => svg('<circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="5.5" r="2.5"/><path d="M8.5 18.5H15a3.5 3.5 0 0 0 0-7H9a3 3 0 0 1 0-6h6.5"/>', t),
  bolsa:       (t) => svg('<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>', t),
  lapiz:       (t) => svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', t),
  cerdito:     (t) => svg('<path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z"/><path d="M16 10h.01"/><path d="M2 8v1a2 2 0 0 0 2 2h1"/>', t),
  unir:        (t) => svg('<path d="M8 3v6a4 4 0 0 0 4 4h0a4 4 0 0 1 4 4v4M16 3v6a4 4 0 0 1-4 4"/>', t),
  qr:          (t) => svg('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>', t),
  tendenciaSube: (t) => svg('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>', t),
  tendenciaBaja: (t) => svg('<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>', t),
  tendenciaIgual: (t) => svg('<path d="M3 12h18"/><path d="M17 8l4 4-4 4"/>', t),
  tienda:      (t) => svg('<path d="M4 10v10h16V10"/><path d="M3 4h18l-1 5a3 3 0 0 1-5.3 1.5A3 3 0 0 1 12 11a3 3 0 0 1-2.7-1.5A3 3 0 0 1 4 9z"/><path d="M10 20v-5h4v5"/>', t),
  masOpciones: (t) => svg('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>', t),
  cuenta:      (t) => svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', t),
  tarjeta:     (t) => svg('<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20M6 15h4"/>', t),
  repetir:     (t) => svg('<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>', t),
  efectivo:    (t) => svg('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/>', t),
  ida:         (t) => svg('<path d="M7 17L17 7M8 7h9v9"/>', t),
  venida:      (t) => svg('<path d="M17 7L7 17M16 17H7V8"/>', t),
  cambio:      (t) => svg('<path d="M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>', t),
  reloj:       (t) => svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', t),
  campana:     (t) => svg('<path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M10 20a2 2 0 0 0 4 0"/>', t),
  logo:        (t) => svg('<path d="M4 20V11M10 20V6M16 20v-8M21 20H3"/>', t, 'stroke-width="2.5"'),
};

/* ---------- Íconos por categoría y por producto ---------- */
const S = (d) => (t) => svg(d, t);
/** Un dibujo de la colección por su nombre (ej. 'cubiertos', 'maletin'). */
export const dibujo = (nombre, t) => svg(DIBUJO[nombre] || DIBUJO.puntos, t);

const DIBUJO = {
  // Snacks (productos de los negocios)
  snack:     '<path d="M7 3h10l-1.2 3.5L17 21H7l1.2-14.5z"/><path d="M9.5 11h5M9.5 15h5"/>',
  galleta:   '<circle cx="12" cy="12" r="9"/><path d="M9 9h.01M14.5 8.5h.01M15 14h.01M9.5 15h.01M12 12h.01"/>',
  chocolate: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M5 9h14M5 15h14M12 3v18"/>',
  dona:      '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
  caramelo:  '<path d="M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>',
  casa:      '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  cubiertos: '<path d="M6 3v6a3 3 0 0 0 6 0V3M9 3v18"/><path d="M18 21V3c-2 1.5-3 4-3 7v4h3"/>',
  auto:      '<path d="M4 16v-4l2-5h12l2 5v4z"/><path d="M4 12h16M6.5 16v3M17.5 16v3"/>',
  salud:     '<path d="M20.8 8.6a5 5 0 0 0-8.8-3.2 5 5 0 0 0-8.8 3.2c0 5.4 8.8 11 8.8 11s8.8-5.6 8.8-11z"/><path d="M4 12h4l2-3 3 6 2-3h5"/>',
  birrete:   '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5M22 9v5"/>',
  rayo:      '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  celular:   '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  polo:      '<path d="M8 3L3 6l2 5 3-1v11h8V10l3 1 2-5-5-3a4 4 0 0 1-8 0z"/>',
  play:      '<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5 3.5-5 3.5z"/>',
  tarjeta:   '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  bebe:      '<circle cx="12" cy="12" r="9"/><path d="M9 11h.01M15 11h.01M10 15.5c1.2.8 2.8.8 4 0M12 3c-1.2 1-1.2 2.5 0 3"/>',
  regalo:    '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13"/><path d="M12 8c-2 0-4-1-4-3a2 2 0 0 1 4 0 2 2 0 0 1 4 0c0 2-2 3-4 3z"/>',
  monedas:   '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  alerta:    '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  puntos:    '<circle cx="12" cy="12" r="9"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
  maletin:   '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  tienda:    '<path d="M4 10v10h16V10"/><path d="M3 4h18l-1 5a3 3 0 0 1-5.3 1.5A3 3 0 0 1 12 11a3 3 0 0 1-2.7-1.5A3 3 0 0 1 4 9z"/><path d="M10 20v-5h4v5"/>',
  laptop:    '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 20h20"/>',
  sube:      '<path d="M12 19V5M5 12l7-7 7 7"/>',
  bolsa:     '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
  /* productos */
  leche:     '<path d="M8 2h8M9 2v3L6 9v12h12V9l-3-4V2"/><path d="M6 13h12"/>',
  saco:      '<path d="M7 4h10l-1 3c2.5 2 4 5 4 8a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6c0-3 1.5-6 4-8z"/><path d="M8 7h8"/>',
  presa:     '<ellipse cx="15" cy="9" rx="6" ry="5" transform="rotate(-45 15 9)"/><path d="M10.8 13.2L6.5 17.5"/><circle cx="5" cy="19" r="2"/>',
  pescado:   '<path d="M2 12c3-4 7-6 11-6 4 0 7 3 8 6-1 3-4 6-8 6-4 0-8-2-11-6z"/><path d="M16 11h.01"/>',
  huevo:     '<path d="M12 3c-3.5 0-6.5 5.5-6.5 10a6.5 6.5 0 0 0 13 0C18.5 8.5 15.5 3 12 3z"/>',
  pan:       '<path d="M4 11a4 4 0 0 1 2-7h12a4 4 0 0 1 2 7v9H4z"/><path d="M9 8v3M15 8v3"/>',
  botella:   '<path d="M10 2h4v4l2 3v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3z"/><path d="M8 13h8"/>',
  fruta:     '<path d="M12 7c-2-1.5-7-1.5-7 4 0 4 3 9 5 9 1 0 1.3-.5 2-.5s1 .5 2 .5c2 0 5-5 5-9 0-5.5-5-5.5-7-4z"/><path d="M12 7c0-2 1-4 3-4"/>',
  verdura:   '<path d="M2.5 21.5S5 14 10 9a3.5 3.5 0 0 1 5 5c-5 5-12.5 7.5-12.5 7.5z"/><path d="M15 9l4-4M15 5.5V3M18.5 9H21M8 13l2 2"/>',
  pastilla:  '<path d="M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
  limpieza:  '<path d="M9 3h6M12 3v3"/><rect x="7" y="6" width="10" height="15" rx="2"/><path d="M7 11h10"/>',
  taza:      '<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3"/>',
  fideos:    '<path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 11V4M12 11V3M16 11V5"/>',
};

const POR_CATEGORIA = {
  'Vivienda': 'casa', 'Alimentación': 'cubiertos', 'Transporte': 'auto', 'Salud': 'salud',
  'Educación': 'birrete', 'Servicios': 'rayo', 'Comunicaciones': 'celular', 'Ropa y Calzado': 'polo',
  'Entretenimiento': 'play', 'Deudas/Cuotas': 'tarjeta', 'Bebé/Familia': 'bebe',
  'Regalos/Ocasiones': 'regalo', 'Ahorro/Inversión': 'monedas', 'Emergencias': 'alerta',
  'Otros Gastos': 'puntos', 'Negocio': 'tienda', 'Sueldo': 'maletin', 'Negocio/Emprendimiento': 'tienda',
  'Freelance/Extra': 'laptop', 'Otros Ingresos': 'sube',
};

/* Palabras que delatan el producto (sin tildes, al inicio de palabra). El orden importa. */
const POR_PALABRA = [
  ['pastilla', /\b(enterogermina|paracetamol|ibuprofeno|amoxi|naproxeno|jarabe|vitamina|pastilla|capsula|tableta|medicina|medicamento|suero|panadol|redoxon|antibiotico|gotas)/],
  ['bebe', /\b(panal|huggies|pampers|babysec|toallita|formula|biberon|chupon|similac|enfamil|nan\b)/],
  ['limpieza', /\b(detergente|lejia|jabon|shampoo|champu|limpia|suavizante|papel hig|desinfect|lavavajilla|ariel|bolivar|opal|clorox|sapolio|poett|pasta dental|cepillo|desodorante|toalla)/],
  ['leche', /\b(leche|lch|yogur|yogurt|queso|mantequilla|margarina|gloria|laive|crema de leche)/],
  ['huevo', /\b(huevo)/],
  ['presa', /\b(pollo|carne|res\b|cerdo|chancho|bistec|pechuga|pierna|muslo|alita|jamon|hot ?dog|salchicha|chorizo|tocino|molida)/],
  ['pescado', /\b(pescado|atun|bonito|jurel|trucha|tilapia|caballa|sardina|mariscos)/],
  ['pan', /\b(pan\b|panes|pan de|galleta|keke|bizcocho|tostada|torta|chancay|ciabatta)/],
  ['fideos', /\b(fideo|tallarin|spaghetti|espagueti|pasta|macarron|cabello de angel|sopa)/],
  ['taza', /\b(cafe|te\b|infusion|cocoa|chocolate|manzanilla|anis|nescafe|milo)/],
  ['saco', /\b(arroz|azucar|harina|sal\b|avena|menestra|lenteja|frejol|garbanzo|quinua|trigo|maiz)/],
  ['botella', /\b(aceite|vinagre|agua|gaseosa|bebida|jugo|cerveza|vino|inca|coca|sprite|fanta|pepsi|guarana|refresco|nectar|frugos|pilsen|cristal)/],
  ['fruta', /\b(fruta|platano|manzana|naranja|palta|limon|papaya|uva|fresa|mandarina|pina|mango|pera|sandia|melon)/],
  ['verdura', /\b(verdura|papa|tomate|cebolla|zanahoria|lechuga|ajo|choclo|camote|zapallo|brocoli|pepino|pimiento|aji|culantro|perejil|apio|vainita|yuca)/],
];

const sinTildes = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ñ/g, 'n');

/** Nombre del dibujo de un producto o descripción; null si no se reconoce. */
function dibujoPorTexto(texto) {
  const t = sinTildes(texto);
  for (const [nombre, re] of POR_PALABRA) if (re.test(t)) return nombre;
  return null;
}

export function iconoCategoria(categoria, tam = 20) {
  return S(DIBUJO[POR_CATEGORIA[categoria] || 'puntos'])(tam);
}

/** Producto: por su nombre; si no se reconoce, por su categoría; si no, una bolsa. */
export function iconoProducto(nombre, categoria, tam = 20) {
  const d = dibujoPorTexto(nombre) || POR_CATEGORIA[categoria] || 'bolsa';
  return S(DIBUJO[d])(tam);
}

/** Movimiento de compras que nombra un producto conocido usa su dibujo; si no, el de su categoría. */
const CON_PRODUCTOS = new Set(['Alimentación', 'Salud', 'Bebé/Familia', 'Otros Gastos']);

export function iconoMovimiento(t, tam = 20) {
  // Solo en categorías de compras: "Pasaje a Bazar Mi Gloria" (Transporte) no es leche
  const porTexto = t.tipo === 'Gasto' && CON_PRODUCTOS.has(t.categoria) ? dibujoPorTexto(t.descripcion) : null;
  const d = porTexto || POR_CATEGORIA[t.categoria] || 'puntos';
  return S(DIBUJO[d])(tam);
}

/** Envoltorio con fondo suave. tipo: '' | 'ingreso' | 'neutro' */
export function chipIcono(svgHtml, tipo = '') {
  return `<span class="ico${tipo ? ' ' + tipo : ''}" aria-hidden="true">${svgHtml}</span>`;
}
