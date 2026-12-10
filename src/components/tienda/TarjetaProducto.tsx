"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useCarrito } from "@/components/carrito/CarritoProvider";
import { IconoCategoria } from "@/components/IconoCategoria";
import { IconoMas, IconoMenos } from "@/components/Iconos";
import { formatoMoneda } from "@/lib/catalogo-formato";
import { CATEGORIAS, esCategoria } from "@/lib/categorias";

type Props = {
  id: string; sku: string; nombre: string; unidad: string; categoria: string;
  atributos: Record<string, string>; precio: number | null; imagen?: string | null;
  /** Para un artículo con varias medidas: nombre y detalle del artículo, y el selector de medida. */
  titulo?: string; detalleTexto?: string; selector?: ReactNode;
};

/** Tarjeta (manual v2): fondo niebla, imagen sobre blanco, categoría 13 px, nombre y precio en Inter Tight 600. */
export function TarjetaProducto(p: Props) {
  const { lineas, agregar, cambiar } = useCarrito();
  const enCarrito = lineas.find((l) => l.id === p.id)?.cantidad ?? 0;
  // Sin repetir valores ni lo que ya dice el nombre (la medida suele venir en dos columnas y en el nombre).
  const detalle = p.detalleTexto ?? [...new Set(Object.values(p.atributos).filter(Boolean))].filter((v) => !yaDice(p.titulo ?? p.nombre, v)).join(" · ");
  const categoria = CATEGORIAS.find((c) => c.id === p.categoria)?.nombre;

  return (
    <article className="flex flex-col rounded-[20px] bg-niebla p-3">
      <Link href={`/producto/${encodeURIComponent(p.sku)}`} className="flex aspect-square items-center justify-center rounded-2xl bg-white text-azul">
        {p.imagen
          // eslint-disable-next-line @next/next/no-img-element -- foto propia servida con caché pública
          ? <img src={p.imagen} alt={p.nombre} loading="lazy" className="mix-blend-multiply h-full w-full rounded-2xl object-contain p-2" />
          : esCategoria(p.categoria) ? <IconoCategoria categoria={p.categoria} className="h-12 w-12" /> : <span className="text-[13px] text-secundario">Sin foto</span>}
      </Link>
      <div className="flex flex-1 flex-col px-1 pb-1 pt-3">
        {categoria && <p className="text-[13px] text-secundario">{categoria}</p>}
        <h2 className="line-clamp-3 font-display text-[16px] font-semibold leading-snug" title={p.nombre}><Link href={`/producto/${encodeURIComponent(p.sku)}`} className="hover:text-azul">{p.titulo ?? p.nombre}</Link></h2>
        {detalle && <p className="mt-0.5 line-clamp-2 text-[13px] text-secundario">{detalle}</p>}
        {p.selector}
        <p className="mt-auto pt-3 font-display text-[22px] font-semibold tracking-[-0.02em]">
          {p.precio != null ? formatoMoneda(p.precio) : <span className="font-sans text-[13px] font-normal tracking-normal text-secundario">Precio a confirmar</span>}
        </p>
        <div className="pt-3">
          {enCarrito === 0 ? (
            <button
              onClick={() => agregar({ id: p.id, sku: p.sku, nombre: p.nombre, unidad: p.unidad })}
              aria-label={`Agregar ${p.nombre}`}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-azul text-[14px] font-semibold text-white transition active:scale-[.98]"
            >
              <IconoMas className="h-4 w-4" /> Agregar
            </button>
          ) : (
            <div className="aparecer flex h-11 items-center justify-between rounded-full bg-white ring-1 ring-linea">
              <button onClick={() => cambiar(p.id, enCarrito - 1)} aria-label="Quitar uno" className="flex h-11 w-11 items-center justify-center text-azul"><IconoMenos className="h-4 w-4" /></button>
              <span className="text-[15px] font-semibold">{enCarrito}</span>
              <button onClick={() => cambiar(p.id, enCarrito + 1)} aria-label="Agregar uno" className="flex h-11 w-11 items-center justify-center text-azul"><IconoMas className="h-4 w-4" /></button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** ¿El nombre ya dice este dato? (sin importar mayúsculas ni acentos) */
const yaDice = (nombre: string, dato: string) => plano(nombre).includes(plano(dato));

type Variante = { id: string; sku: string; nombre: string; unidad: string; categoria_id: string; atributos: Record<string, string>; precio: number | null; imagen_url: string | null };

/** Lo que distingue a cada medida (los atributos que cambian entre ellas) y lo que comparten. */
function describir(vs: Variante[]) {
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

/** Tarjeta de un artículo con varias medidas: una sola tarjeta y un selector; precio, foto y carrito siguen a la medida elegida. */
export function TarjetaArticulo({ productos }: { productos: Variante[] }) {
  const inicial = Math.max(0, productos.findIndex((v) => v.precio != null));
  const [i, setI] = useState(inicial);
  if (productos.length === 1) {
    const v = productos[0];
    return <TarjetaProducto id={v.id} sku={v.sku} nombre={v.nombre} unidad={v.unidad} categoria={v.categoria_id} atributos={v.atributos} precio={v.precio} imagen={v.imagen_url} />;
  }
  const { etiquetas, comun, titulo } = describir(productos);
  const v = productos[i];
  const selector = (
    <label className="mt-2 block">
      <span className="sr-only">Medida</span>
      <select
        value={i}
        onChange={(e) => setI(Number(e.target.value))}
        className="h-10 w-full truncate rounded-xl bg-white px-3 text-[14px] font-semibold text-tinta ring-1 ring-linea focus:outline-none focus:ring-2 focus:ring-azul/40"
      >
        {productos.map((x, j) => <option key={x.id} value={j}>{etiquetas[j]}</option>)}
      </select>
      <span className="mt-1 block text-[12px] text-secundario">{productos.length} medidas</span>
    </label>
  );
  return (
    <TarjetaProducto
      id={v.id} sku={v.sku} nombre={v.nombre} unidad={v.unidad} categoria={v.categoria_id} atributos={v.atributos} precio={v.precio}
      imagen={v.imagen_url ?? productos.find((x) => x.imagen_url)?.imagen_url} titulo={titulo} detalleTexto={comun} selector={selector}
    />
  );
}
