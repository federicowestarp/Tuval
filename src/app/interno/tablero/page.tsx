import { Esqueleto } from "@/components/interno/Esqueleto";
import { AvisoFaltantes } from "@/components/interno/AvisoFaltantes";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requerirInterno } from "@/lib/equipo";
import { DIAS_COSTO, medirTablero, PERIODOS, rangoDe } from "@/lib/tablero";
import { SelectorPeriodo } from "./SelectorPeriodo";
import { Barras, Indicador, horas, pesos } from "@/components/interno/Indicadores";
import { DatosPrueba } from "./DatosPrueba";
import { VentaDelDia } from "@/components/interno/VentaDelDia";
import { NavegacionInterna } from "../Navegacion";

const CATEGORIA: Record<string, string> = {
  combustible: "Combustible", mantenimiento: "Mantenimiento", seguro: "Seguro", casetas: "Casetas", nomina: "Nómina",
  renta: "Renta", servicios: "Servicios", marketing: "Marketing", compras: "Compras", otros: "Otros",
};

export default function Tablero(props: PageProps<"/interno/tablero">) {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="tablero" />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6">
        <Suspense fallback={<Esqueleto />}>
          <Contenido searchParams={props.searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

const Seccion = ({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) => (
  <section className="space-y-3">
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-xl font-semibold">{titulo}</h2>
      {nota && <p className="text-[13px] text-secundario">{nota}</p>}
    </div>
    {children}
  </section>
);
const Caja = ({ children }: { children: React.ReactNode }) => <div className="rounded-[20px] bg-white p-5">{children}</div>;

/** Km de un vehículo: rastreador > odómetro > teléfono. */
const km = (v: { km_rastreador: number | null; km_odometro: number | null; km: number }) => v.km_rastreador || v.km_odometro || v.km || null;

async function Contenido({ searchParams }: { searchParams: PageProps<"/interno/tablero">["searchParams"] }) {
  await connection();
  await requerirInterno("admin");
  const sp = await searchParams;
  const r = rangoDe(typeof sp.p === "string" ? sp.p : undefined, typeof sp.desde === "string" ? sp.desde : undefined, typeof sp.hasta === "string" ? sp.hasta : undefined);
  const periodo = r.periodo;
  const { t, msDatos, hora } = await medirTablero({ desde: r.desde, hasta: r.hasta });
  const f = t.finanzas, margen = f.ventas - f.costo, resultado = margen - f.gastos;
  const total = t.etapas.find((e) => e.etapa.startsWith("Total"));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold">Tablero</h1>
        <SelectorPeriodo key={`${r.desde}_${r.hasta}_${periodo}`} periodos={PERIODOS} actual={periodo} desde={r.desde} hasta={r.hasta} />
      </div>

      <DatosPrueba hay={t.hayPrueba} />
      <Suspense fallback={null}><AvisoFaltantes /></Suspense>

      <Suspense fallback={<div className="h-32 animate-pulse rounded-[20px] bg-white" />}><VentaDelDia /></Suspense>

      <Seccion titulo="Pedidos">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <Indicador etiqueta="Recibidos en línea" valor={String(t.flujo.recibidos)} />
          <Indicador etiqueta="Cotizaciones de proveedor" valor={String(t.flujo.cotizaciones)} />
          <Indicador etiqueta="Confirmados" valor={String(t.flujo.confirmados)} />
          <Indicador etiqueta="Entregados" valor={String(t.flujo.entregados)} nota={t.flujo.con_faltantes ? `${t.flujo.con_faltantes} con faltantes` : undefined} />
          <Indicador etiqueta="Cancelados" valor={String(t.flujo.cancelados)} />
          <Indicador etiqueta="Piezas por buscar" valor={String(t.flujo.demanda)} />
          <Indicador etiqueta="Contactos web" valor={String(t.flujo.contactos)} />
        </div>
        {t.canales.length > 0 && (
          <Caja>
            <p className="mb-3 font-semibold">Ventas por canal</p>
            <Barras filas={t.canales.map((c) => ({ etiqueta: c.canal, valor: c.ventas, texto: pesos(c.ventas), detalle: `${c.pedidos} pedidos` }))} />
          </Caja>
        )}
        <div className="grid [&>*]:min-w-0 gap-3 md:grid-cols-2">
          <Caja>
            <p className="mb-3 font-semibold">Abiertos ahora, por etapa</p>
            <Barras filas={t.estados.map((e) => ({ etiqueta: e.etapa, valor: e.n, texto: String(e.n) }))} vacio="No hay pedidos abiertos." />
          </Caja>
          <Caja>
            <p className="mb-3 font-semibold">Cancelados o rechazados, por motivo</p>
            <Barras filas={t.cancelados.map((c) => ({ etiqueta: c.motivo, valor: c.n, texto: String(c.n) }))} vacio="Ningún pedido cancelado en este periodo." />
          </Caja>
        </div>
      </Seccion>

      <Seccion titulo="Tiempos" nota={`Mediana por etapa${r.desde === r.hasta ? " · últimos 30 días" : ""}`}>
        <div className="grid [&>*]:min-w-0 gap-3 md:grid-cols-[1fr_2fr]">
          <Indicador etiqueta="Del pedido a la entrega" valor={horas(total?.horas ?? null)} nota={total ? `${total.pedidos} pedido${total.pedidos === 1 ? "" : "s"} entregado${total.pedidos === 1 ? "" : "s"}` : "Sin entregas aún"} />
          <Caja>
            <Barras
              filas={t.etapas.filter((e) => !e.etapa.startsWith("Total")).map((e) => ({ etiqueta: e.etapa, valor: e.horas ?? 0, texto: horas(e.horas), detalle: `${e.pedidos} pedidos` }))}
              vacio="Aún no hay pedidos con estas etapas."
            />
          </Caja>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Indicador etiqueta="Traslado al cliente (mediana)" valor={t.traslados.min_mediana != null ? `${t.traslados.min_mediana} min` : "—"} nota={`${t.traslados.tramos} tramos`} />
          <Indicador etiqueta="Distancia por tramo (mediana)" valor={t.traslados.km_mediana != null ? `${t.traslados.km_mediana} km` : "—"} nota="GPS del teléfono" />
          {t.recolecciones.slice(0, 2).map((r) => (
            <Indicador key={r.lugar} etiqueta={`Espera en ${r.lugar.replace("Emmsa · ", "Emmsa ")}`} valor={r.espera_min != null ? `${r.espera_min} min` : "—"} nota={`${r.visitas} visitas`} />
          ))}
        </div>
        {t.correcciones.length > 0 && (
          <Caja>
            <p className="mb-2 font-semibold">⚠ El chofer corrigió lo que leyó la cámara</p>
            <ul className="divide-y divide-linea text-[14px]">
              {t.correcciones.map((x) => (
                <li key={x.oc} className="flex flex-wrap justify-between gap-2 py-2">
                  <Link href={`/interno/pedidos/${x.pedido_id}`} className="text-azul">{x.pedido} · {x.oc}</Link>
                  <span className="text-secundario">{x.proveedor}{x.chofer ? ` · ${x.chofer}` : ""} · {x.cambios} cantidad{x.cambios === 1 ? "" : "es"}</span>
                </li>
              ))}
            </ul>
          </Caja>
        )}
        {t.pendientes.length > 0 && (
          <Caja>
            <p className="mb-2 font-semibold">Por recoger con el proveedor</p>
            <ul className="divide-y divide-linea text-[14px]">
              {t.pendientes.map((x) => (
                <li key={x.id} className="flex justify-between py-2"><Link href={`/interno/pedidos/${x.id}`} className="text-azul">{x.folio}</Link><span className="tabular-nums text-secundario">comprado hace {horas(x.horas)}</span></li>
              ))}
            </ul>
          </Caja>
        )}
      </Seccion>

      <Seccion titulo="Rutas y traslados" nota={`Costo = km × costo/km del vehículo + horas × costo/hora del chofer (promedio ${DIAS_COSTO} días)`}>
        <Caja>
          {t.rutas.length === 0 ? <p className="text-[14px] text-secundario">Sin rutas en este periodo.</p> : (
            <div className="overflow-x-auto">
              <table className="tabla w-full min-w-[820px] text-left text-[14px]">
                <thead className="text-[12px] text-secundario"><tr><th className="pb-2">Fecha</th><th>Chofer</th><th>Vehículo</th><th className="text-right">Entregas</th><th className="text-right">En ruta</th><th className="text-right">Km plan</th><th className="text-right">Km GPS</th><th className="text-right">Km odómetro</th><th className="text-right">Horas plan / real</th><th className="text-right">Tarde</th><th className="text-right">Costo</th><th className="text-right">Por entrega</th></tr></thead>
                <tbody className="divide-y divide-linea tabular-nums">
                  {t.rutas.slice(0, 15).map((r) => (
                    <tr key={r.id}><td className="py-2">{r.fecha}</td><td>{r.chofer}</td><td>{r.vehiculo ?? "—"}</td><td className="text-right">{r.entregas}</td><td className="text-right">{r.pendientes}</td><td className="text-right text-secundario">{r.km_plan ?? "—"}</td><td className="text-right">{r.km}</td><td className="text-right">{r.km_odometro ?? "—"}</td><td className="text-right">{r.horas_plan != null ? `${horas(r.horas_plan)} / ` : ""}{horas(r.horas)}</td><td className={`text-right ${r.tarde ? "font-semibold text-red-700" : ""}`}>{r.tarde}</td><td className="text-right" title={`$${r.costo_km ?? "?"}/km · $${r.costo_hora ?? "?"}/h`}>{r.costo ? pesos(r.costo) : "—"}{r.costo_incompleto && r.costo > 0 && "*"}</td><td className="text-right">{r.entregas && r.costo ? pesos(r.costo / r.entregas) : "—"}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
                <Indicador etiqueta="Costo de rutas del periodo" valor={pesos(t.rutas.reduce((a, r) => a + r.costo, 0))} />
                <Indicador etiqueta="Costo por entrega" valor={(() => { const e = t.rutas.reduce((a, r) => a + r.entregas, 0); return e ? pesos(t.rutas.reduce((a, r) => a + r.costo, 0) / e) : "—"; })()} />
                <Indicador etiqueta="Costo por ruta (promedio)" valor={t.rutas.length ? pesos(t.rutas.reduce((a, r) => a + r.costo, 0) / t.rutas.length) : "—"} />
                <Indicador etiqueta="Entregas a tiempo" valor={(() => { const e = t.rutas.reduce((a, r) => a + r.entregas, 0); return e ? `${Math.round(((e - t.rutas.reduce((a, r) => a + r.tarde, 0)) / e) * 100)}%` : "—"; })()} />
                <Indicador etiqueta="Km por ruta (promedio)" valor={t.rutas.length ? `${Math.round(t.rutas.reduce((a, r) => a + (r.km_odometro ?? r.km), 0) / t.rutas.length)} km` : "—"} />
              </div>
              <p className="mt-2 text-[12px] text-secundario">Km: odómetro si se capturó, si no GPS. Plan = lo que estimó el planeador al armar la ruta (línea recta × factor de calles). Tarde = entregada después de su hora límite. * Falta el costo del vehículo o la nómina del chofer (liga al chofer con su persona en Flotilla).{t.rutas.length > 15 && ` Mostrando las 15 rutas más recientes de ${t.rutas.length}.`}</p>
            </div>
          )}
        </Caja>
      </Seccion>

      <Seccion titulo="Ingresos y gastos" nota="Ventas = pedidos confirmados del periodo, con IVA">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <Indicador etiqueta="Ventas confirmadas" valor={pesos(f.ventas)} />
          <Indicador etiqueta="Costo de proveedor" valor={pesos(f.costo)} nota="Según cotizaciones cargadas" />
          <Indicador etiqueta="Margen bruto" valor={pesos(margen)} nota={f.ventas ? `${Math.round((margen / f.ventas) * 100)}% de las ventas` : undefined} />
          <Indicador etiqueta="Gastos" valor={pesos(f.gastos)} />
          <Indicador etiqueta="Resultado estimado" valor={pesos(resultado)} nota="Margen menos gastos" />
          <Indicador etiqueta="Cobrado" valor={pesos(f.cobrado)} />
        </div>
        <Caja>
          <p className="mb-3 font-semibold">Gastos por categoría</p>
          <Barras filas={t.gastos.map((g) => ({ etiqueta: CATEGORIA[g.categoria] ?? g.categoria, valor: g.total, texto: pesos(g.total) }))} vacio="Sin gastos registrados en este periodo." />
          <Link href="/interno/gastos" className="mt-4 inline-block text-[14px] font-semibold text-azul">Registrar un gasto ›</Link>
        </Caja>
      </Seccion>

      <div className="grid [&>*]:min-w-0 gap-6 lg:grid-cols-2">
        <Seccion titulo="Mostrador">
          <div className="grid grid-cols-2 gap-3">
            <Indicador etiqueta="Ventas de mostrador" valor={pesos(t.mostrador.ventas)} nota={`${t.mostrador.tickets} tickets`} />
            <Indicador etiqueta="Ticket promedio" valor={t.mostrador.tickets ? pesos(t.mostrador.ventas / t.mostrador.tickets) : "—"} nota={t.mostrador.ventas ? `Margen ${Math.round(((t.mostrador.ventas / 1.16 - t.mostrador.costo) / (t.mostrador.ventas / 1.16)) * 100)}% sin IVA` : undefined} />
          </div>
          <Caja>
            <p className="mb-3 font-semibold">Cobrado por forma de pago</p>
            <Barras filas={t.formas.map((x) => ({ etiqueta: x.forma, valor: x.total, texto: pesos(x.total) }))} vacio="Sin ventas de mostrador." />
            {t.cortes.length > 0 && (
              <>
                <p className="mb-2 mt-5 flex justify-between font-semibold">Cortes de caja <Link href="/interno/mostrador/cortes" className="text-[14px] text-azul">Ver reporte ›</Link></p>
                <ul className="divide-y divide-linea text-[14px]">
                  {t.cortes.map((c) => {
                    const dif = c.contado - c.esperado;
                    return <li key={c.id} className="flex justify-between py-1.5"><span>{c.fecha} · {c.quien}</span><span className={`tabular-nums ${Math.abs(dif) >= 1 ? "font-semibold text-red-700" : "text-secundario"}`}>{Math.abs(dif) < 1 ? "Cuadró" : `${dif > 0 ? "Sobran" : "Faltan"} ${pesos(Math.abs(dif))}`}</span></li>;
                  })}
                </ul>
              </>
            )}
          </Caja>
        </Seccion>
        <Seccion titulo="Inventario">
          <div className="grid grid-cols-2 gap-3">
            <Indicador etiqueta="Valor a costo" valor={pesos(t.inventario.valor)} />
            <Indicador etiqueta="Bajo mínimo" valor={String(t.inventario.bajo)} nota={t.inventario.negativos ? `${t.inventario.negativos} en negativo` : undefined} />
            <Indicador etiqueta="Ajustes por conteo" valor={String(t.inventario.ajustes)} nota="en el periodo" />
            <Indicador etiqueta="Faltante por conteo" valor={pesos(t.inventario.perdida)} nota="A costo promedio" />
          </div>
          <Link href="/interno/inventario" className="inline-block text-[14px] font-semibold text-azul">Ver inventario ›</Link>
        </Seccion>
      </div>

      <div className="grid [&>*]:min-w-0 gap-6 lg:grid-cols-2">
        <Seccion titulo="Flotilla">
          <Caja>
            {t.flotilla.length === 0 ? <p className="text-[14px] text-secundario">Da de alta tus vehículos en <Link href="/interno/flotilla" className="text-azul">Flotilla</Link>.</p> : (
              <div className="overflow-x-auto"><table className="tabla w-full min-w-[560px] text-left text-[14px]">
                <thead className="text-[12px] text-secundario"><tr><th className="pb-2">Vehículo</th><th className="text-right">Entregas</th><th className="text-right">Km</th><th className="text-right">Km/L</th><th className="text-right">Gasto</th><th className="text-right">$/km</th><th className="text-right">$/entrega</th></tr></thead>
                <tbody className="divide-y divide-linea tabular-nums">
                  {t.flotilla.map((v) => (
                    <tr key={v.id}><td className="py-2">{v.nombre}<span className="block text-[12px] text-secundario">{v.tipo}</span></td><td className="text-right">{v.entregas}</td><td className="text-right">{km(v) ?? "—"}</td><td className="text-right">{v.litros && km(v) ? (km(v)! / v.litros).toFixed(1) : "—"}</td><td className="text-right">{pesos(v.gasto)}</td><td className="text-right">{km(v) ? `$${(v.gasto / km(v)!).toFixed(1)}` : "—"}</td><td className="text-right">{v.entregas ? pesos(v.gasto / v.entregas) : "—"}</td></tr>
                  ))}
                </tbody>
              </table></div>
            )}
            {t.flotilla.length > 0 && <p className="mt-2 text-[12px] text-secundario">Km: rastreador GPS si lo tiene; si no, odómetro; si no, GPS del teléfono.</p>}
          </Caja>
        </Seccion>
        <Seccion titulo="Nómina">
          <Caja>
            {t.nomina.length === 0 ? <p className="text-[14px] text-secundario">Da de alta a tu personal en <Link href="/interno/flotilla" className="text-azul">Flotilla y personal</Link>.</p> : (
              <div className="overflow-x-auto"><table className="tabla w-full text-left text-[14px]">
                <thead className="text-[12px] text-secundario"><tr><th className="pb-2">Persona</th><th>Puesto</th><th className="text-right">Pagado en el periodo</th></tr></thead>
                <tbody className="divide-y divide-linea tabular-nums">
                  {t.nomina.map((n) => <tr key={n.nombre}><td className="py-2">{n.nombre}</td><td>{n.puesto ?? "—"}</td><td className="text-right">{pesos(n.pagado)}</td></tr>)}
                </tbody>
              </table></div>
            )}
          </Caja>
        </Seccion>
      </div>
      <p className="pt-2 text-center text-[11px] text-secundario">Datos calculados en el servidor en {msDatos} ms · {hora}</p>
    </>
  );
}
