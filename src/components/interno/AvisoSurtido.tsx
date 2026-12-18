import Link from "next/link";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { atenderFaltante } from "@/app/interno/surtido/acciones";

/**
 * Avisos del surtido para el mostrador: «Listo para entregar» y piezas que no estaban
 * (ofrecer al cliente un sustituto o un envío posterior).
 */
export async function AvisoSurtido() {
  await connection();
  await requerirInterno("mostrador");
  const [listos, faltantes] = await Promise.all([
    sql<{ id: string; folio: string; caja: number | null; recoger: boolean; cliente: string | null; tarea: string }[]>`
      select p.id, p.folio, t.id tarea, p.caja_surtido caja, p.tipo_entrega = 'recoger' recoger, p.contacto_nombre cliente
      from pedidos p join tareas_surtido t on t.id = p.tarea_surtido_id
      where p.estado = 'surtido' and t.estado = 'cerrada' and t.cerrada_en > now() - interval '2 days'
      order by t.cerrada_en`,
    sql<{ id: string; folio: string; pedido: string; nombre: string; faltante: number; unidad: string; telefono: string | null }[]>`
      select pp.id, p.folio, p.id pedido, pr.nombre, pp.cantidad_faltante::float faltante, coalesce(pr.unidad, 'pieza') unidad, p.recibe_telefono telefono
      from pedido_partidas pp join pedidos p on p.id = pp.pedido_id join productos pr on pr.id = pp.producto_id
      where pp.cantidad_faltante > 0 and pp.faltante_atendido_en is null and pp.faltante_en > now() - interval '7 days'
      order by pp.faltante_en`,
  ]);
  if (listos.length === 0 && faltantes.length === 0) return null;
  return (
    <section className="space-y-3 rounded-[20px] bg-white p-4 ring-1 ring-linea">
      {listos.length > 0 && (
        <div>
          <p className="font-semibold">Listo para entregar <span className="ml-1 rounded-full bg-[#E8F1FB] px-2 py-0.5 text-[13px] text-azul">{listos.length}</span></p>
          <ul className="mt-1 divide-y divide-linea text-[14px]">
            {listos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><Link href={`/interno/surtido/t/${p.tarea}`} className="font-semibold text-azul">{p.folio}</Link>{p.caja != null && ` · caja ${p.caja}`} · {p.cliente ?? "—"}</span>
                <span className="text-secundario">{p.recoger ? "Entrega en mostrador (QR del cliente)" : "Sale del andén a ruta"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {faltantes.length > 0 && (
        <div className="rounded-2xl bg-[#FFF6E5] p-3">
          <p className="font-semibold">No estaban en bodega: ofrece sustituto o envío posterior</p>
          <ul className="mt-1 divide-y divide-amber-200 text-[14px]">
            {faltantes.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0"><Link href={`/interno/pedidos/${f.pedido}`} className="font-semibold text-azul">{f.folio}</Link> · {f.nombre}: faltan {f.faltante} {f.unidad}
                  {f.telefono && <> · <a href={`https://wa.me/52${f.telefono}`} target="_blank" className="font-semibold text-azul">WhatsApp</a></>}</span>
                <form action={atenderFaltante}><input type="hidden" name="partida" value={f.id} /><button className="min-h-11 rounded-full border border-amber-500 px-3 text-[13px] text-amber-800">Ya lo hablé con el cliente</button></form>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
