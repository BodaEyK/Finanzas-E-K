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
  logo:        (t) => svg('<path d="M4 20V11M10 20V6M16 20v-8M21 20H3"/>', t, 'stroke="#fff" stroke-width="2.5"'),
};
