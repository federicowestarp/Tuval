import type { Categoria } from "@/lib/categorias";

/**
 * Normaliza un renglón de catálogo (CSV de PurAqua, Emmsa u hoja propia) al formato de Tuval.
 * Acepta encabezados en español o los de PurAqua (sku, name, category, unit, cost, stock…).
 */
export type ProductoImportado = {
  sku: string;
  nombre: string;
  categoria: Categoria | "por_clasificar";
  unidad: string;
  marca: string | null;
  proveedor: string | null;
  costo: number | null;
  precio: number | null;
  existencia: number | null;
  satClave: string | null;
  satUnidad: string | null;
  /** Clave del producto en el catálogo del proveedor (para pedirle y cuadrar su factura). */
  skuProveedor: string | null;
  /** Sistema de instalación (PPR, Gas PE-AL-PE…): une tubo, conexiones y su herramienta. */
  sistema: string | null;
  /** Cantidad mínima de pedido al proveedor (CMP) y fecha desde la que vale su costo. */
  cmp: number | null;
  vigencia: string | null;
  /** Código de descuento del proveedor para este producto (interno). */
  codigoDescuento: string | null;
  /** Clave de familia: las medidas de un mismo artículo se agrupan en una tarjeta. */
  familia: string | null;
  /** Texto descriptivo del producto (ficha y resumen en la tarjeta). */
  descripcion?: string | null;
  /** Nombre del archivo de foto (se sube junto con el CSV) y del logo de la marca. */
  imagen: string | null;
  marcaLogo: string | null;
  atributos: Record<string, string>;
};

const num = (s?: string) => {
  if (!s) return null;
  const n = Number(s.replace(/[$\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Por palabras del nombre primero (más preciso), luego por la categoría de origen. */
export function categoriaTuval(nombre: string, categoriaOrigen = ""): ProductoImportado["categoria"] {
  const n = ` ${sinAcentos(nombre)} `;
  // Herramienta de instalación (antes que tubería: "tijera para tubo", "resorte doblador para tubo").
  if (/\b(tijeras?|cortatubos?|avellanador|resorte doblador|termofusora|calibrador|biseladora|dados? para termofusion)\b/.test(n)) return "herramienta";
  // "Tubo … para compuertas" (riego) es tubería, no válvula.
  if (/^ (tubo|tuberia)\b/.test(n) && !/\bconduit\b/.test(n)) return "tuberia";
  if (/\bvalv|\bcheck\b|\bllave de paso|\bcompuerta/.test(n)) return "valvulas";
  if (/\b(desnatador|skimmer|bomba de calor)\b/.test(n)) return "equipos";
  if (/\b(cuadro|tablero) electrico\b/.test(n)) return "electrico";
  if (/\b(tubo|tuberia|tramo)\b/.test(n) && !/\bconduit\b/.test(n)) return "tuberia";
  if (/\b(cable|contacto|apagador|breaker|interruptor|centro de carga|conduit|clavija|foco|reflector|lampara|luminaria|transformador|arrancador|contactor|timer|termomagnetic)/.test(n)) return "electrico";
  if (/\b(codo|cople|tee|te|reduccion|reductor|adaptador|tapon|tapa|brida|tuerca|niple|union|bushing|conector|abrazadera|yee)\b/.test(n)) return "conexiones";
  if (/\b(bomba|motor|filtro|calentador|clorador|hidroneumatico|tinaco|cisterna|presurizador|robot|aspiradora)\b/.test(n)) return "equipos";
  if (/\b(cinta|pegamento|cemento|limpiador|llave|pinza|cortador|segueta|teflon|sellador)\b/.test(n)) return "herramienta";
  const c = sinAcentos(categoriaOrigen);
  if (/tuberia|conexion/.test(c)) return "conexiones";
  if (/bombeo|filtracion|calefaccion|limpieza|automatizacion|refaccion|equipo/.test(c)) return "equipos";
  if (/iluminacion|electric/.test(c)) return "electrico";
  if (/valvul/.test(c)) return "valvulas";
  if (/herramient/.test(c)) return "herramienta";
  return "por_clasificar";
}

const vacio = (v?: string) => v == null || v === "" || /^(null|undefined|n\/a|-|sin proveedor|sin marca)$/i.test(v.trim());

/** Servicios y conceptos que no son producto (mano de obra, instalación, envío…). */
export function esServicio(nombre: string, categoriaOrigen = "", unidad = ""): boolean {
  const n = sinAcentos(nombre), c = sinAcentos(categoriaOrigen), u = sinAcentos(unidad);
  if (/servicio/.test(c) || /servicio/.test(u)) return true;
  return /^(instalacion|cambio de|mano de obra|obra civil|material|colocacion|demolicion|reparacion|aplicacion de|gastos de envio)\b/.test(n.trim());
}

/** "PPR (herramienta)" → "PPR". El sistema es el mismo para el tubo, sus conexiones y su herramienta. */
export function sistemaDe(linea: string): string | null {
  const s = linea.replace(/\s*\((herramienta|conexiones?|accesorios?)\)\s*$/i, "").trim().slice(0, 60);
  return s || null;
}

export function normalizarRenglon(r: Record<string, string>): ProductoImportado | null {
  const g = (...k: string[]) => k.map((x) => r[x]).find((v) => !vacio(v)) ?? "";
  const nombre = g("nombre", "name", "descripcion", "producto");
  if (nombre.length < 2) return null;
  if (esServicio(nombre, g("categoria", "category"), g("unidad", "unit"))) return null;
  const sku = (g("sku", "codigo", "code", "clave") || nombre).toUpperCase().replace(/\s+/g, "-").replace(/[^A-Z0-9-]/g, "").slice(0, 40);
  const unidadOrigen = sinAcentos(g("unidad", "unit") || "pieza");
  const unidad = /^(m2|m²|metro cuadrado)/.test(unidadOrigen) ? "m²" : /^caja/.test(unidadOrigen) ? "caja" : /^(m|mt|mts|mto|metro)/.test(unidadOrigen) ? "metro" : /tramo/.test(unidadOrigen) ? "tramo" : /rollo/.test(unidadOrigen) ? "rollo" : /^(kg|kilo)/.test(unidadOrigen) ? "kg" : /^(l|lt|litro)/.test(unidadOrigen) ? "litro" : "pieza";
  const marca = g("marca", "brand") || null;
  const modelo = g("modelo", "model");
  const atributos: Record<string, string> = {};
  if (marca) atributos.Marca = marca;
  if (modelo) atributos.Modelo = modelo;
  // Atributos extra en JSON (medida, extremos, tramo, color…), como los que genera el lector de la lista de Emmsa.
  try {
    const extra = JSON.parse(g("atributos") || "{}");
    if (extra && typeof extra === "object") for (const [k, v] of Object.entries(extra)) if (typeof v === "string" && v) atributos[k] = v.slice(0, 120);
  } catch { /* columna sin JSON válido: se ignora */ }
  const archivo = (v: string) => (/^[\w.-]{1,120}\.(png|jpe?g|webp)$/i.test(v) ? v : null);
  const vig = g("vigencia", "vigente_desde");
  const precio = num(g("precio", "price", "precio_venta"));
  return {
    sku: sku || `SIN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    nombre: nombre.slice(0, 200),
    categoria: categoriaTuval(nombre, g("categoria", "category")),
    unidad,
    marca,
    proveedor: g("proveedor", "supplier") || null,
    costo: num(g("costo", "cost")),
    precio: precio != null && precio > 0 ? precio : null,
    existencia: num(g("existencia", "stock", "inventario")),
    satClave: /^\d{8}$/.test(g("sat_clave", "sat_product_code")) ? g("sat_clave", "sat_product_code") : null,
    satUnidad: /^[A-Z0-9]{2,3}$/.test(g("sat_unidad", "sat_unit_code")) ? g("sat_unidad", "sat_unit_code") : null,
    skuProveedor: g("sku_proveedor", "clave_proveedor", "codigo_proveedor").trim().slice(0, 60) || null,
    sistema: sistemaDe(g("sistema", "linea")),
    cmp: num(g("cmp", "minimo", "cantidad_minima")),
    codigoDescuento: g("codigo_descuento", "descuento").trim().toUpperCase().slice(0, 10) || null,
    // "descripcion" también sirve como nombre en otros archivos; aquí solo cuenta si además viene "nombre".
    descripcion: !vacio(r["nombre"] ?? "") && !vacio(r["descripcion"] ?? "") ? r["descripcion"].trim().slice(0, 2000) : null,
    familia: g("familia").trim() ? [g("pagina").trim(), g("familia").trim()].filter(Boolean).join("|").slice(0, 200) : null,
    vigencia: /^\d{4}-\d{2}-\d{2}$/.test(vig) ? vig : null,
    imagen: archivo(g("imagen", "foto")),
    marcaLogo: archivo(g("marca_logo", "logo")),
    atributos,
  };
}
