"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useCarrito } from "@/components/carrito/CarritoProvider";
import { IconoCategoria } from "@/components/IconoCategoria";
import { IconoMas, IconoMenos } from "@/components/Iconos";
import { conIva, formatoMoneda, leyendaIva } from "@/lib/catalogo-formato";
import { CATEGORIAS, esCategoria } from "@/lib/categorias";
import { describir, porUnidad, yaDice, type Variante, nombreCorto } from "@/lib/variantes";

type Props = {
  id: string; sku: string; nombre: string; unidad: string; categoria: string;
  atributos: Record<string, string>; precio: number | null; imagen?: string | null; resumen?: string | null; tasaIva?: number;
  /** Para un artículo con varias medidas: nombre y detalle del artículo, y el selector de medida. */
  titulo?: string; detalleTexto?: string; selector?: ReactNode;
};

/** Tarjeta (manual v2): fondo niebla, imagen sobre blanco, categoría 13 px, nombre y precio en Inter Tight 600. */
export function TarjetaProducto(p: Props) {
  const { lineas, agregar, cambiar } = useCarrito();
  const enCarrito = lineas.find((l) => l.id === p.id)?.cantidad ?? 0;
  // Sin repetir valores ni lo que ya dice el nombre (la medida suele venir en dos columnas y en el nombre).
  const detalle = p.detalleTexto ?? p.resumen ?? [...new Set(Object.values(p.atributos).filter(Boolean))].filter((v) => !yaDice(p.titulo ?? p.nombre, v)).join(" · ");
  const categoria = CATEGORIAS.find((c) => c.id === p.categoria)?.nombre;

  return (
    <article className="flex flex-col rounded-[20px] bg-niebla p-3">
      <Link href={`/producto/${encodeURIComponent(p.sku)}`} className="relative flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white text-azul">
        {p.imagen
          // eslint-disable-next-line @next/next/no-img-element -- foto propia servida con caché pública
          ? <img src={p.imagen} alt={p.nombre} loading="lazy" className="absolute inset-0 h-full w-full rounded-2xl object-contain p-2 mix-blend-multiply" />
          : esCategoria(p.categoria) ? <IconoCategoria categoria={p.categoria} className="h-12 w-12" /> : <span className="text-[13px] text-secundario">Sin foto</span>}
      </Link>
      <div className="flex flex-1 flex-col px-1 pb-1 pt-3">
        <p className="truncate text-[13px] text-secundario">{categoria ?? "\u00a0"}</p>
        {/* Alto fijo para nombre (hasta 4 renglones) y detalle (2): todas las tarjetas de una fila quedan parejas. */}
        <h2 className="line-clamp-4 min-h-[4lh] break-words font-display text-[14px] sm:text-[15px] font-semibold leading-snug" title={p.nombre}><Link href={`/producto/${encodeURIComponent(p.sku)}`} className="hover:text-azul">{nombreCorto(p.titulo ?? p.nombre)}</Link></h2>
        <p className="mt-0.5 line-clamp-2 min-h-[2lh] text-[13px] leading-snug text-secundario" title={detalle || undefined}>{detalle}</p>
        {/* Selector (o la medida única en el mismo hueco), precio y botón anclados abajo. */}
        <div className="mt-auto">{p.selector ?? (
          <div className="mt-2">
            <p className="flex h-10 items-center truncate rounded-xl bg-white/60 px-3 text-[13px] font-semibold text-tinta ring-1 ring-linea/60">{p.atributos.medida ?? "Medida única"}</p>
            <span className="mt-1 block text-[12px] text-secundario">1 medida</span>
          </div>
        )}</div>
        <p className="pt-3 font-display text-[22px] font-semibold leading-[28px] tracking-[-0.02em]">
          {p.precio != null ? formatoMoneda(conIva(p.precio, p.tasaIva)) : <span className="font-sans text-[13px] font-normal tracking-normal text-secundario">Precio a confirmar</span>}
        </p>
        <p className="truncate text-[12px] text-secundario">{p.precio != null ? (p.unidad && p.unidad !== "pieza" ? `${leyendaIva(p.tasaIva)} · ${porUnidad(p.unidad, p.atributos)}` : leyendaIva(p.tasaIva)) : "\u00a0"}</p>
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

/** Tarjeta de un artículo con varias medidas: una sola tarjeta y un selector; precio, foto y carrito siguen a la medida elegida. */
export function TarjetaArticulo({ productos }: { productos: Variante[] }) {
  const inicial = Math.max(0, productos.findIndex((v) => v.precio != null));
  const [i, setI] = useState(inicial);
  if (productos.length === 1) {
    const v = productos[0];
    return <TarjetaProducto id={v.id} sku={v.sku} nombre={v.nombre} unidad={v.unidad} categoria={v.categoria_id} atributos={v.atributos} precio={v.precio} imagen={v.imagen_url} resumen={v.resumen} tasaIva={v.tasa_iva} />;
  }
  const { etiquetas, comun, titulo } = describir(productos);
  const v = productos[i];
  const selector = (
    <label className="mt-2 block">
      <span className="sr-only">Medida</span>
      <select
        value={i}
        onChange={(e) => setI(Number(e.target.value))}
        className="h-10 w-full truncate rounded-xl bg-white px-3 text-[13px] font-semibold text-tinta ring-1 ring-linea focus:outline-none focus:ring-2 focus:ring-azul/40"
      >
        {productos.map((x, j) => <option key={x.id} value={j}>{etiquetas[j]}</option>)}
      </select>
      <span className="mt-1 block text-[12px] text-secundario">{productos.length} medidas</span>
    </label>
  );
  return (
    <TarjetaProducto
      id={v.id} sku={v.sku} nombre={v.nombre} unidad={v.unidad} categoria={v.categoria_id} atributos={v.atributos} precio={v.precio} tasaIva={v.tasa_iva}
      imagen={v.imagen_url ?? productos.find((x) => x.imagen_url)?.imagen_url} titulo={titulo} detalleTexto={comun} selector={selector}
    />
  );
}
