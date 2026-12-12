/** Tipos y constantes de los kits de instalación (sin base de datos: se usan también en el navegador). */
export const ICONOS_KIT = ["tinaco", "calentador", "wc", "lavabo", "bomba", "linea"] as const;
export type IconoKit = (typeof ICONOS_KIT)[number];

export const GRUPOS_KIT = [
  { id: "principal", nombre: "Lo principal" },
  { id: "conexiones", nombre: "Conexiones" },
  { id: "olvida", nombre: "Lo que siempre se olvida" },
  { id: "herramienta", nombre: "Herramienta" },
] as const;
export type GrupoKit = (typeof GRUPOS_KIT)[number]["id"];

export type Kit = { id: string; nombre: string; descripcion: string; icono: IconoKit; orden: number; publicado: boolean };

/** Medida que el cliente puede elegir en un renglón (mismo artículo, otra medida). Precio sin IVA. */
export type MedidaKit = { id: string; sku: string; nombre: string; unidad: string; precio: number | null; tasa_iva: number; etiqueta: string };

/**
 * Un renglón del checklist. Con `medidas`: producto de la tienda (la primera elegida es la del kit).
 * Sin `medidas`: no lo tenemos publicado y entra al carrito como pedido especial ("lo conseguimos").
 */
export type RenglonKit = { id: string; grupo: GrupoKit; titulo: string; cantidad: number; medidas: MedidaKit[]; elegida: number };
