/** Medidas de un mismo artículo (familia): qué las distingue, qué comparten y cómo se llama el artículo. */

export const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** ¿El nombre ya dice este dato? (sin importar mayúsculas ni acentos) */
export const yaDice = (nombre: string, dato: string) => plano(nombre).includes(plano(dato));

export type Variante = { id: string; sku: string; nombre: string; unidad: string; categoria_id: string; atributos: Record<string, string>; precio: number | null; imagen_url: string | null };

/** Lo que distingue a cada medida (los atributos que cambian entre ellas) y lo que comparten. */
export function describir(vs: Variante[]) {
  const claves = [...new Set(vs.flatMap((v) => Object.keys(v.atributos)))];
  const cambian = claves.filter((k) => new Set(vs.map((v) => v.atributos[k] ?? "")).size > 1)
    .sort((a, b) => (a === "medida" ? -1 : b === "medida" ? 1 : 0));
  const etiquetas = vs.map((v) => [...new Set(cambian.map((k) => v.atributos[k]).filter(Boolean))].join(" · ") || v.nombre);
  const comun = claves.filter((k) => !cambian.includes(k) && k !== "Marca").map((k) => vs[0].atributos[k]).filter(Boolean);
  // Nombre del artículo: lo que tienen en común los nombres, sin la medida del final.
  let pre = vs[0].nombre;
  for (const v of vs) { let i = 0; while (i < pre.length && pre[i] === v.nombre[i]) i++; pre = pre.slice(0, i); }
  pre = pre.replace(/[\s(·,x-]*[\d½¼¾⅛⅜⅝⅞]*$/, "").trim();
  const titulo = pre.length >= 8 ? pre : vs[0].nombre;
  return { etiquetas, comun: [...new Set(comun)].filter((c) => !yaDice(titulo, c)).join(" · "), titulo };
}

