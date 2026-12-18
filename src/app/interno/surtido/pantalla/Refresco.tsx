"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** La pantalla de la sucursal se actualiza sola cada 30 s. */
export function Refresco() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
