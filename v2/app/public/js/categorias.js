/* ============================================================
   FINANZAS E&K v2 — CATEGORÍAS (única fuente de verdad)
   La usan la app y también el servidor para validar.
   Son las mismas de la v1 para que la migración sea 1 a 1.
   ============================================================ */

export const CATEGORIAS_INGRESO = Object.freeze([
  'Sueldo',
  'Negocio/Emprendimiento',
  'Freelance/Extra',
  'Otros Ingresos',
]);

export const CATEGORIAS_GASTO = Object.freeze([
  'Vivienda',
  'Alimentación',
  'Transporte',
  'Salud',
  'Educación',
  'Servicios',
  'Comunicaciones',
  'Ropa y Calzado',
  'Entretenimiento',
  'Deudas/Cuotas',
  'Bebé/Familia',
  'Regalos/Ocasiones',
  'Ahorro/Inversión',
  'Emergencias',
  // Mercadería y plata que la casa pone en un negocio (ver Negocios)
  'Negocio',
  'Otros Gastos',
]);

/* No es un gasto real: es un traspaso. El dinero no se va, cambia de
   bolsillo → no reduce el saldo ni la tasa de ahorro. */
export const CATEGORIA_AHORRO = 'Ahorro/Inversión';

/* Montos sugeridos para arrancar un presupuesto desde cero (S/) */
export const PRESUPUESTO_SUGERIDO = Object.freeze({
  'Vivienda': 700, 'Alimentación': 600, 'Transporte': 160, 'Salud': 100,
  'Educación': 80, 'Servicios': 100, 'Comunicaciones': 120, 'Ropa y Calzado': 150,
  'Entretenimiento': 80, 'Deudas/Cuotas': 350, 'Bebé/Familia': 200,
  'Regalos/Ocasiones': 50, 'Ahorro/Inversión': 400, 'Emergencias': 100, 'Otros Gastos': 80,
});

export function categoriasDe(tipo) {
  return tipo === 'Ingreso' ? CATEGORIAS_INGRESO : CATEGORIAS_GASTO;
}

export function categoriaValida(tipo, categoria) {
  return categoriasDe(tipo).includes(categoria);
}
