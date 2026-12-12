import { Suspense } from "react";
import Link from "next/link";
import { Marco } from "@/components/marco/Marco";
import { Titulo } from "@/components/ui";
import { IconoKit } from "@/components/IconoKit";
import { kitsPublicados, renglonesDeKit } from "@/lib/kits";
import { ChecklistKit } from "./ChecklistKit";

export const metadata = {
  title: "¿Qué vas a instalar?",
  description: "Elige qué vas a instalar y te decimos todo lo que necesitas: piezas, conexiones y lo que siempre se olvida.",
};

export default function Instalar(props: PageProps<"/instalar">) {
  return (
    <Marco>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <Titulo sub="Elige qué vas a instalar y te decimos todo lo que necesitas. Palomea lo que ya tienes y agrega el resto al carrito.">¿Qué vas a instalar?</Titulo>
        <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-[20px] bg-niebla" />}>
          <Contenido searchParams={props.searchParams} />
        </Suspense>
      </main>
    </Marco>
  );
}

async function Contenido({ searchParams }: { searchParams: PageProps<"/instalar">["searchParams"] }) {
  const sp = await searchParams;
  const kits = await kitsPublicados();
  if (kits.length === 0) return <p className="mt-6 text-secundario">Pronto tendremos aquí las listas por instalación.</p>;
  const kit = kits.find((k) => k.id === sp.k) ?? kits[0];
  const renglones = await renglonesDeKit(kit.id);
  return (
    <>
      <nav aria-label="Tipo de instalación" className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {kits.map((k) => {
          const activo = k.id === kit.id;
          return (
            <Link key={k.id} href={`/instalar?k=${k.id}`} scroll={false} aria-current={activo ? "page" : undefined}
              className={`flex flex-col items-center gap-2 rounded-2xl border-b-[3px] px-2 pb-3 pt-4 text-center text-[13px] font-semibold leading-tight transition ${activo ? "border-azul bg-niebla text-azul" : "border-transparent text-secundario hover:bg-niebla hover:text-tinta"}`}>
              <IconoKit nombre={k.icono} />
              {k.nombre}
            </Link>
          );
        })}
      </nav>
      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold">{kit.nombre}</h2>
        {kit.descripcion && <p className="mt-1 text-[15px] text-secundario">{kit.descripcion}</p>}
        <ChecklistKit key={kit.id} renglones={renglones} />
      </section>
    </>
  );
}
