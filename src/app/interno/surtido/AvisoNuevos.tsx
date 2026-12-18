"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * La lista se actualiza sola cada 30 s. Si llegó un pedido nuevo, avisa con texto (y vibración corta en celular),
 * sin sonido estridente ni rojo intermitente.
 */
export function AvisoNuevos({ pendientes, partidas }: { pendientes: number; partidas: number }) {
  const router = useRouter();
  const antes = useRef(pendientes);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [router]);

  useEffect(() => {
    if (pendientes > antes.current) {
      setAviso(`Llegó un pedido nuevo · ${partidas} partidas por surtir en total`);
      navigator.vibrate?.(120);
    }
    antes.current = pendientes;
  }, [pendientes, partidas]);

  if (!aviso) return null;
  return (
    <p role="status" className="flex items-center justify-between gap-2 rounded-[20px] bg-[#E8F1FB] p-4 text-[16px] font-semibold text-azul">
      {aviso}
      <button type="button" onClick={() => setAviso(null)} className="min-h-11 min-w-11 text-[14px]">Entendido</button>
    </p>
  );
}
