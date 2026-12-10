import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Marco } from "@/components/marco/Marco";
import { IconoCategoria } from "@/components/IconoCategoria";
import { TarjetaArticulo } from "@/components/tienda/TarjetaProducto";
import { SelectorMedidaFicha } from "@/components/tienda/SelectorMedidaFicha";
import { describir, etiquetaAtributo, porUnidad } from "@/lib/variantes";
import { BotonAgregarFicha } from "@/components/tienda/BotonAgregarFicha";
import { Pastilla } from "@/components/ui";
import { CATEGORIAS, esCategoria } from "@/lib/categorias";
import { formatoMoneda, herramientaPara, medidasDe, tasaDe, productoPorSku, relacionados } from "@/lib/catalogo";
import { urlPanel } from "@/lib/etiqueta";

export async function generateMetadata(props: PageProps<"/producto/[sku]">): Promise<Metadata> {
  const { sku } = await props.params;
  const p = await productoPorSku(sku);
  if (!p) return { title: "Producto" };
  const detalle = p.descripcion?.replace(/\n/g, " ") || Object.values(p.atributos).join(" · ");
  return { title: p.nombre, description: `${p.nombre}${detalle ? ` · ${detalle}` : ""}. Pídelo en Tuval y te lo llevamos a tu obra.`.slice(0, 300) };
}

/** Ficha de producto. Es también el destino de los QR de anaquel (tuval.mx/producto/SKU). */
export default function Ficha(props: PageProps<"/producto/[sku]">) {
  return (
    <Marco>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-[28px] bg-niebla" />}>
          <Contenido params={props.params} searchParams={props.searchParams} />
        </Suspense>
      </main>
    </Marco>
  );
}

async function Contenido({ params, searchParams }: Pick<PageProps<"/producto/[sku]">, "params" | "searchParams">) {
  const { sku } = await params;
  const desdeEtiqueta = (await searchParams).e === "1";
  const p = await productoPorSku(sku);
  if (!p) notFound();
  const cat = CATEGORIAS.find((c) => c.id === p.categoria_id);
  const [otros, herramienta, medidas] = await Promise.all([
    relacionados(p.categoria_id, p, 4, p.sistema),
    p.categoria_id === "herramienta" ? [] : herramientaPara([p.id]),
    medidasDe(p),
  ]);
  const { etiquetas } = describir(medidas);

  return (
    <>
      <nav className="mb-6 text-[13px] text-secundario">
        <Link href="/tienda" className="hover:text-azul">Tienda</Link>
        {cat && <> · <Link href={`/tienda?cat=${cat.id}`} className="hover:text-azul">{cat.nombre}</Link></>}
      </nav>
      <div className="grid gap-8 md:grid-cols-2">
        <div className="flex aspect-square items-center justify-center rounded-[28px] bg-piedra text-azul">
          {p.imagen_url
            // eslint-disable-next-line @next/next/no-img-element -- foto propia servida con caché pública
            ? <img src={p.imagen_url} alt={p.nombre} className="mix-blend-multiply h-full w-full rounded-[28px] object-contain p-6" />
            : esCategoria(p.categoria_id) ? <IconoCategoria categoria={p.categoria_id} className="h-28 w-28" /> : <span className="text-secundario">Sin foto</span>}
        </div>
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-3">
            {cat && <p className="text-[13px] text-secundario">{cat.nombre}{p.marca ? ` · ${p.marca}` : ""}</p>}
            {p.marca_logo && (
              // eslint-disable-next-line @next/next/no-img-element -- logo de la marca guardado en Tuval
              <img src={p.marca_logo} alt={p.marca ?? "Marca"} className="h-7 w-auto max-w-[120px] object-contain" />
            )}
          </div>
          <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight sm:text-4xl">{p.nombre}</h1>
          <p className="mt-2 text-[13px] text-secundario">SKU {p.sku}</p>
          {p.descripcion && (
            <div className="mt-4 space-y-1.5 text-[15px] leading-relaxed text-tinta/80">
              {p.descripcion.split("\n").map((d, i) => <p key={i}>{d}</p>)}
            </div>
          )}
          {medidas.length > 1 && (
            <SelectorMedidaFicha actual={p.sku} opciones={medidas.map((m, i) => ({ sku: m.sku, etiqueta: etiquetas[i], precio: m.precio }))} />
          )}
          {(Object.keys(p.atributos).length > 0 || p.sistema || p.materiales.length > 0) && (
            <dl className="mt-6 divide-y divide-linea rounded-[20px] bg-niebla px-5">
              {Object.entries(p.atributos).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-3 text-[15px]"><dt className="text-secundario">{etiquetaAtributo(k)}</dt><dd className="font-medium">{v}</dd></div>
              ))}
              {p.materiales.length > 0 && <div className="flex justify-between gap-4 py-3 text-[15px]"><dt className="text-secundario">{p.categoria_id === "herramienta" && !["Seguridad", "Jardinería", "Uso general"].includes(p.materiales[0]) ? "Para" : "Material"}</dt><dd className="text-right font-medium">{p.materiales.join(", ")}</dd></div>}
              {p.sistema && <div className="flex justify-between gap-4 py-3 text-[15px]"><dt className="text-secundario">Línea</dt><dd className="text-right font-medium">{p.sistema}</dd></div>}
              <div className="flex justify-between gap-4 py-3 text-[15px]"><dt className="text-secundario">Unidad</dt><dd className="font-medium">{p.unidad}</dd></div>
            </dl>
          )}
          <div className="mt-6">
            {p.precio != null ? (
              <>
                <p className="font-display text-4xl font-semibold tracking-[-0.02em]">{formatoMoneda(p.precio * (1 + tasaDe(p)))}</p>
                <p className="text-[13px] text-secundario">{porUnidad(p.unidad, p.atributos) ? `${porUnidad(p.unidad, p.atributos)} · ` : ""}{tasaDe(p) === 0 ? "IVA 0 % (tasa cero)" : <>IVA incluido · {formatoMoneda(p.precio)} + IVA</>}</p>
              </>
            ) : (
              <p className="text-[17px] text-secundario">Precio a confirmar</p>
            )}
          </div>
          <div className="mt-4"><Pastilla tono="borde">Entrega programada</Pastilla></div>
          <div className="mt-6"><BotonAgregarFicha producto={{ id: p.id, sku: p.sku, nombre: p.nombre, unidad: p.unidad }} /></div>
          <p className="mt-4 text-[13px] text-secundario">Confirmamos existencias y hora de entrega antes de surtir.</p>
          {desdeEtiqueta && (
            <a href={urlPanel(`/interno/escanear/${encodeURIComponent(p.sku)}`)} className="mt-6 inline-flex w-fit items-center gap-2 rounded-full border border-linea px-4 py-2 text-[13px] text-secundario">
              Equipo Tuval: contar o ver existencias →
            </a>
          )}
        </div>
      </div>

      {herramienta.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-4 font-display text-2xl font-semibold">Para instalarlo</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {herramienta.map((g) => <TarjetaArticulo key={g.clave} productos={g.productos} />)}
          </div>
        </section>
      )}

      {otros.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-4 font-display text-2xl font-semibold">También en {cat?.nombre ?? "la tienda"}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {otros.map((g) => <TarjetaArticulo key={g.clave} productos={g.productos} />)}
          </div>
        </section>
      )}
    </>
  );
}
