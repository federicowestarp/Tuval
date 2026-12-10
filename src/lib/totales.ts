/**
 * Totales de venta sin centavos fantasma. Regla: lo que el cliente ve es el precio CON IVA,
 * así que el total se suma con IVA por renglón y de ahí se desglosa subtotal e IVA.
 * (Antes: precio sin IVA redondeado a 2 decimales → $500 se volvía $499.99.)
 */
export const TASA_IVA = 0.16;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Precio capturado con IVA → precio sin IVA con 6 decimales (al volver a sumar IVA da exacto). */
export const sinIva = (conIva: number, tasa: number = TASA_IVA) => r6(conIva / (1 + tasa));

/**
 * Cada renglón lleva la tasa de su producto (16 % o 0 % para tasa cero). Se agrupa por tasa: dentro de cada grupo
 * el total se suma con IVA por renglón y se desglosa; con una sola tasa da exactamente lo mismo que antes.
 */
export function totalesVenta(lineas: { precio: number; cantidad: number; tasa_iva?: number | null }[]) {
  const grupos = new Map<number, number>();
  for (const l of lineas) {
    const t = l.tasa_iva ?? TASA_IVA;
    grupos.set(t, (grupos.get(t) ?? 0) + r2(l.precio * (1 + t) * l.cantidad));
  }
  let total = 0, subtotal = 0;
  for (const [t, g] of grupos) { total += r2(g); subtotal += r2(g / (1 + t)); }
  total = r2(total); subtotal = r2(subtotal);
  return { subtotal, iva: r2(total - subtotal), total };
}

/** IVA de un pedido a partir de importes sin IVA (web y confirmación de pedido): por tasa, redondeado a centavos. */
export function ivaDe(lineas: { importe: number; tasa_iva?: number | null }[]) {
  const grupos = new Map<number, number>();
  for (const l of lineas) { const t = l.tasa_iva ?? TASA_IVA; grupos.set(t, (grupos.get(t) ?? 0) + l.importe); }
  return r2([...grupos].reduce((a, [t, s]) => a + r2(s * t), 0));
}
