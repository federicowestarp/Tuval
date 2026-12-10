/** Precio de lista (sin IVA) → lo que paga el cliente: con IVA 16 %, redondeado a centavos. */
export const conIva = (n: number) => Math.round(n * 1.16 * 100) / 100;

export const formatoMoneda = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);
