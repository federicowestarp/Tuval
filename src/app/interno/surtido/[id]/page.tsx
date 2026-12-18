import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { Esqueleto } from "@/components/interno/Esqueleto";
import { NavegacionInterna } from "../../Navegacion";
import { aceptarPedido } from "../acciones";

/** Pedido en la lista de surtido: si ya tiene recorrido, lleva a él; si no, se acepta aquí. */
export default function Surtir(props: PageProps<"/interno/surtido/[id]">) {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="surtido" />
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-6">
        <Suspense fallback={<Esqueleto />}><Contenido params={props.params} /></Suspense>
      </main>
    </div>
  );
}

async function Contenido({ params }: { params: PageProps<"/interno/surtido/[id]">["params"] }) {
  await connection();
  await requerirInterno("mostrador");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [p] = await sql<{ folio: string; estado: string; tarea: string | null; cliente: string | null; partidas: number }[]>`
    select folio, estado, tarea_surtido_id tarea, contacto_nombre cliente, (select count(*)::int from pedido_partidas where pedido_id = p.id) partidas
    from pedidos p where id = ${id} and surtir_en_sucursal_desde is not null`;
  if (!p) notFound();
  if (p.tarea) redirect(`/interno/surtido/t/${p.tarea}`);
  return (
    <>
      <Link href="/interno/surtido" className="inline-flex min-h-11 items-center text-[15px] text-azul">← Por surtir</Link>
      <section className="space-y-3 rounded-[20px] bg-white p-5">
        <h1 className="text-[26px] font-semibold tracking-tight">{p.folio}</h1>
        <p className="text-[16px] text-secundario">{p.cliente ?? "—"} · {p.partidas} partidas</p>
        {p.estado === "recibido" ? (
          <form action={aceptarPedido}><input type="hidden" name="pedido" value={id} /><button className="min-h-14 w-full rounded-full bg-azul text-[18px] font-semibold text-white">Aceptar y ver la ruta</button></form>
        ) : <p className="text-[16px] font-semibold">Este pedido ya no está por surtir ({p.estado}).</p>}
      </section>
    </>
  );
}
