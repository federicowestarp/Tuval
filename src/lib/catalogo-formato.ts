/** Precio de lista (sin IVA) → lo que paga el cliente: con su IVA (16 % salvo tasa 0 %), redondeado a centavos. */
export const conIva = (n: number, tasa = 0.16) => Math.round(n * (1 + tasa) * 100) / 100;

/** Leyenda junto al precio: "IVA incluido" o, para productos tasa 0 % (riego agrícola), "IVA 0 %". */
export const leyendaIva = (tasa?: number | null) => (tasa === 0 ? "IVA 0 %" : "IVA incluido");

export const formatoMoneda = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);
