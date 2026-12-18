/**
 * Ruta del bodeguero (docs/marca/SURTIDO.md, sección 4). Sin algoritmo de rutas: basta ordenar bien.
 * Funciones puras para poder probarlas sin base de datos.
 */

export type Zona = "bodega" | "anden_tubo" | "autoservicio";
export type PesoClase = "pesado" | "normal" | "tubo";

export type UbicacionRuta = {
  id: string;
  codigo: string;
  pasillo: string | null;
  anaquel: string | null;
  nivel: string | null;
  zona: Zona;
  secuencia: number | null;
  activo?: boolean;
};

export type ParadaBase = {
  ubicacion: UbicacionRuta | null;
  peso: PesoClase;
  /** Para desempatar de forma estable (nombre del producto, caja…). */
  desempate?: string;
};

const ORDEN_ZONA: Record<Zona, number> = { autoservicio: 0, bodega: 1, anden_tubo: 2 };
const ORDEN_PESO: Record<PesoClase, number> = { pesado: 0, normal: 1, tubo: 2 };

/** Clase de peso efectiva: la capturada; si no hay, el tubo se reconoce por unidad o categoría y lo demás es normal. */
export function pesoEfectivo(capturado: string | null | undefined, unidad: string | null | undefined, categoria: string | null | undefined): PesoClase {
  if (capturado === "pesado" || capturado === "normal" || capturado === "tubo") return capturado;
  if (unidad === "tramo" || categoria === "tuberia") return "tubo";
  return "normal";
}

/**
 * Llave de orden de una parada:
 * 1. Sin ubicación al final.
 * 2. Zona: autoservicio → bodega → andén de tubo. El tubo siempre va al final, aunque esté capturado en bodega.
 * 3. Dentro de bodega: pesado primero, luego normal.
 * 4. Secuencia ascendente (recorrido en «S»); sin secuencia, al final de su grupo por código.
 */
function llave(p: ParadaBase): [number, number, number, number, string, string] {
  const u = p.ubicacion;
  if (!u) return [1, 9, 9, Infinity, "", p.desempate ?? ""];
  const zona = p.peso === "tubo" ? ORDEN_ZONA.anden_tubo : ORDEN_ZONA[u.zona];
  const peso = zona === ORDEN_ZONA.bodega ? ORDEN_PESO[p.peso] : 0;
  return [0, zona, peso, u.secuencia ?? Infinity, u.codigo, p.desempate ?? ""];
}

export function compararParadas(a: ParadaBase, b: ParadaBase): number {
  const x = llave(a), y = llave(b);
  for (let i = 0; i < x.length; i++) {
    const [p, q] = [x[i], y[i]];
    if (p === q) continue;
    if (typeof p === "number" && typeof q === "number") return p - q;
    return String(p).localeCompare(String(q), "es", { numeric: true });
  }
  return 0;
}

export function ordenarParadas<T extends ParadaBase>(paradas: T[]): T[] {
  return [...paradas].sort(compararParadas);
}

const natural = (a: string | null, b: string | null) => (a ?? "").localeCompare(b ?? "", "es", { numeric: true });

/**
 * Secuencia en «S» para la bodega: pasillos en orden; en los pasillos impares los racks van de ida
 * y en los pares de regreso. Los niveles de un mismo rack quedan juntos (de abajo hacia arriba).
 * Autoservicio va antes y el andén de tubo después. Devuelve id → secuencia (1, 2, 3…).
 */
export function secuenciaEnS(ubicaciones: UbicacionRuta[]): Map<string, number> {
  const activas = ubicaciones.filter((u) => u.activo !== false);
  const porZona = (z: Zona) => activas.filter((u) => u.zona === z);
  const orden: UbicacionRuta[] = [];
  const porCodigo = (a: UbicacionRuta, b: UbicacionRuta) => natural(a.pasillo, b.pasillo) || natural(a.anaquel, b.anaquel) || natural(a.nivel, b.nivel) || natural(a.codigo, b.codigo);
  orden.push(...porZona("autoservicio").sort(porCodigo));
  const bodega = porZona("bodega");
  const pasillos = [...new Set(bodega.map((u) => u.pasillo ?? ""))].sort(natural);
  pasillos.forEach((p, i) => {
    const delPasillo = bodega.filter((u) => (u.pasillo ?? "") === p);
    const racks = [...new Set(delPasillo.map((u) => u.anaquel ?? ""))].sort(natural);
    if (i % 2 === 1) racks.reverse();
    for (const r of racks) orden.push(...delPasillo.filter((u) => (u.anaquel ?? "") === r).sort((a, b) => natural(a.nivel, b.nivel) || natural(a.codigo, b.codigo)));
  });
  orden.push(...porZona("anden_tubo").sort(porCodigo));
  return new Map(orden.map((u, i) => [u.id, i + 1]));
}

/**
 * Rotación A/B/C por frecuencia de surtido (veces que el SKU salió en una venta en el periodo).
 * Criterio estándar de Pareto: A = los que juntos suman el primer 80 % de las salidas, B = hasta 95 %, C = el resto
 * y los que no se vendieron.
 */
export function clasificarRotacion(salidas: { producto: string; veces: number }[], todos: string[]): Map<string, "A" | "B" | "C"> {
  const total = salidas.reduce((s, x) => s + x.veces, 0);
  const res = new Map<string, "A" | "B" | "C">(todos.map((p) => [p, "C"]));
  if (total <= 0) return res;
  let acumulado = 0;
  for (const x of [...salidas].filter((x) => x.veces > 0).sort((a, b) => b.veces - a.veces || a.producto.localeCompare(b.producto))) {
    const antes = acumulado / total;
    acumulado += x.veces;
    res.set(x.producto, antes < 0.8 ? "A" : antes < 0.95 ? "B" : "C");
  }
  return res;
}

export type ProductoAcomodo = { producto: string; nombre: string; rotacion: "A" | "B" | "C"; peso: PesoClase; ubicacion: UbicacionRuta };

/**
 * Reporte de reacomodo (sección 7). Sin umbrales inventados:
 * - Cambios sugeridos: un SKU A que está más lejos del despacho (secuencia mayor) que un SKU C de la misma zona;
 *   se emparejan el A más lejano con el C más cercano.
 * - Pesados fuera del nivel de abajo (nivel 1).
 */
export function sugerenciasReacomodo(productos: ProductoAcomodo[]) {
  const enBodega = productos.filter((p) => p.ubicacion.zona === "bodega" && p.ubicacion.secuencia != null && p.peso !== "tubo");
  const lejanosA = enBodega.filter((p) => p.rotacion === "A").sort((a, b) => b.ubicacion.secuencia! - a.ubicacion.secuencia!);
  const cercanosC = enBodega.filter((p) => p.rotacion === "C").sort((a, b) => a.ubicacion.secuencia! - b.ubicacion.secuencia!);
  const cambios: { a: ProductoAcomodo; c: ProductoAcomodo }[] = [];
  for (let i = 0; i < Math.min(lejanosA.length, cercanosC.length); i++) {
    if (lejanosA[i].ubicacion.secuencia! <= cercanosC[i].ubicacion.secuencia!) break;
    cambios.push({ a: lejanosA[i], c: cercanosC[i] });
  }
  const pesadosArriba = productos.filter((p) => p.peso === "pesado" && p.ubicacion.nivel != null && Number(p.ubicacion.nivel) > 1);
  return { cambios, pesadosArriba };
}

/** Partida resuelta: ya se tomó todo o lo que falta se marcó como «No está». */
export const partidaResuelta = (x: { cantidad: number; surtida: number; faltante: number }) => x.surtida + x.faltante >= x.cantidad - 1e-9;
