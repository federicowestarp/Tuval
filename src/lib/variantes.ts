/** Medidas de un mismo artículo (familia): qué las distingue, qué comparten y cómo se llama el artículo. */

export const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** ¿El nombre ya dice este dato? (sin importar mayúsculas ni acentos) */
export const yaDice = (nombre: string, dato: string) => plano(nombre).includes(plano(dato));

export type Variante = { id: string; sku: string; nombre: string; unidad: string; categoria_id: string; atributos: Record<string, string>; precio: number | null; imagen_url: string | null; resumen?: string | null };

/** Lo que distingue a cada medida (los atributos que cambian entre ellas) y lo que comparten. */
export function describir(vs: Variante[]) {
  const claves = [...new Set(vs.flatMap((v) => Object.keys(v.atributos)))];
  const cambian = claves.filter((k) => new Set(vs.map((v) => v.atributos[k] ?? "")).size > 1)
    .sort((a, b) => (a === "medida" ? -1 : b === "medida" ? 1 : 0));
  const valor = (v: Variante, k: string) => !v.atributos[k] ? "" : k === "tramo_m" ? `tramo ${v.atributos[k]} m` : k === "rollo_m" ? `rollo ${v.atributos[k]} m` : v.atributos[k];
  const etiquetas = vs.map((v) => [...new Set(cambian.map((k) => valor(v, k)).filter(Boolean))].join(" · ") || v.nombre);
  const comun = claves.filter((k) => !cambian.includes(k) && k !== "Marca").map((k) => vs[0].atributos[k]).filter(Boolean);
  // Nombre del artículo: lo que tienen en común los nombres, sin la medida del final.
  let pre = vs[0].nombre;
  for (const v of vs) { let i = 0; while (i < pre.length && pre[i] === v.nombre[i]) i++; pre = pre.slice(0, i); }
  pre = pre.replace(/[\s(·,x-]*[\d½¼¾⅛⅜⅝⅞]*$/, "").trim();
  // El largo del tramo ya lo dice el selector: fuera del nombre de la tarjeta ("… TRAMO 6 M CRESCO" → "… CRESCO").
  const titulo = (pre.length >= 8 ? pre : vs[0].nombre).replace(/\s*\bTRAMOS?(\s+(DE\s+)?[\d.]+\s*M(TS?)?\b\.?)?/gi, "").replace(/\s+/g, " ").trim();
  // Detalle de la tarjeta: la descripción corta del proveedor si la hay; si no, lo que comparten las medidas.
  const resumen = vs[0].resumen && vs.every((v) => v.resumen === vs[0].resumen) ? vs[0].resumen : null;
  return { etiquetas, comun: resumen ?? [...new Set(comun)].filter((c) => !yaDice(titulo, c)).join(" · "), titulo };
}


/** "por tramo de 6 m", "por metro"… (nada para pieza). */
export function porUnidad(unidad: string, atributos: Record<string, string>): string | null {
  if (!unidad || unidad === "pieza") return atributos.tramo_m ? `tubo de ${atributos.tramo_m} m` : atributos.rollo_m ? `rollo de ${atributos.rollo_m} m` : null;
  const largo = unidad === "tramo" ? atributos.tramo_m : unidad === "rollo" ? atributos.rollo_m : null;
  return `por ${unidad}${largo ? ` de ${largo} m` : ""}`;
}

/** Nombre legible de un atributo del proveedor ("tramo_m" → "Tramo (m)"). */
export function etiquetaAtributo(k: string): string {
  const fijas: Record<string, string> = { tramo_m: "Tramo (m)", rollo_m: "Rollo (m)", para_tuberia: "Para tubería", nota: "Nota" };
  return fijas[k] ?? (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, " ");
}
