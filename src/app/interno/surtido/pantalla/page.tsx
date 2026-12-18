import { Suspense } from "react";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { etapaCliente, type EstadoPedido } from "@/lib/estados";
import { AnilloAvance, AnilloCargando } from "@/components/Progreso";
import { Refresco } from "./Refresco";

const PASO = ["Recibido", "Surtido", "En ruta", "Entregado"];

/**
 * Pantalla de la sucursal (para la tele junto al mostrador): pedidos activos con su anillo y su número,
 * para que el cliente que espera vea el avance. Solo folio y paso; ningún dato del cliente.
 */
export default function PantallaSucursal() {
  return (
    <main className="min-h-dvh bg-niebla p-6">
      <Suspense fallback={<div className="grid min-h-[60dvh] place-items-center"><AnilloCargando /></div>}><Contenido /></Suspense>
    </main>
  );
}

async function Contenido() {
  await connection();
  await requerirInterno("mostrador");
  const pedidos = await sql<{ id: string; folio: string; estado: EstadoPedido; recoger: boolean }[]>`
    select p.id, p.folio, p.estado, p.tipo_entrega = 'recoger' recoger from pedidos p
    where p.surtir_en_sucursal_desde is not null and p.estado in ('recibido', 'surtido', 'en_ruta')
      and p.surtir_en_sucursal_desde > now() - interval '2 days'
    order by p.surtir_en_sucursal_desde`;
  return (
    <>
      <Refresco />
      <h1 className="mb-6 text-[40px] font-semibold tracking-tight">Tus pedidos</h1>
      {pedidos.length === 0 ? <p className="text-[24px] text-secundario">No hay pedidos en preparación.</p> : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pedidos.map((p) => {
            const e = etapaCliente(p.estado);
            // Igual que en el pedido del cliente: para recoger, «Surtido» ya significa que puede pasar al mostrador.
            const paso = p.recoger && p.estado !== "recibido" ? "Listo para recoger" : PASO[Math.max(0, e)];
            return (
              <li key={p.id} className="flex items-center gap-5 rounded-[24px] bg-white p-6">
                <AnilloAvance actual={e} etiqueta={`${p.folio}: ${paso}`} className="h-24 w-24 shrink-0" />
                <span><span className="block font-mono text-[36px] font-bold leading-none">{p.folio}</span><span className="mt-2 block text-[24px] font-semibold">{paso}</span></span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
