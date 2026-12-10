"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Producto del catálogo o algo que el cliente pidió y no está en catálogo (especial). */
export type LineaCarrito = {
  id: string; // id de producto, o "esp-…" si es especial
  sku: string;
  nombre: string;
  unidad: string;
  cantidad: number;
  especial?: boolean;
};
export type Adjunto = { id: string; nombre: string };

type Ctx = {
  lineas: LineaCarrito[];
  adjuntos: Adjunto[];
  piezas: number;
  agregar: (l: Omit<LineaCarrito, "cantidad">, cantidad?: number) => void;
  agregarEspecial: (descripcion: string, cantidad: number) => void;
  agregarAdjunto: (a: Adjunto) => void;
  quitarAdjunto: (id: string) => void;
  cambiar: (id: string, cantidad: number) => void;
  vaciar: () => void;
};

const CarritoCtx = createContext<Ctx | null>(null);
const CLAVE = "tuval.carrito.v2";

export function CarritoProvider({ children }: { children: React.ReactNode }) {
  const [lineas, setLineas] = useState<LineaCarrito[]>([]);
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([]);
  const [cargado, setCargado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  const previas = useRef<Map<string, LineaCarrito> | null>(null);

  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratar desde almacenamiento local
      if (g?.lineas) setLineas(g.lineas);
      if (g?.adjuntos) setAdjuntos(g.adjuntos);
    } catch {}
    setCargado(true);
  }, []);

  useEffect(() => {
    if (!cargado) return;
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ lineas, adjuntos }));
    } catch {}
  }, [lineas, adjuntos, cargado]);

  // Aviso "carrito actualizado": compara con el estado anterior (no al cargar del almacenamiento).
  useEffect(() => {
    if (!cargado) return;
    const antes = previas.current;
    previas.current = new Map(lineas.map((l) => [l.id, l]));
    if (!antes) return;
    let texto: string | null = null;
    for (const l of lineas) {
      const a = antes.get(l.id);
      if (!a) texto = `Agregado al carrito · ${l.nombre}`;
      else if (a.cantidad !== l.cantidad) texto = `Carrito actualizado · llevas ${l.cantidad} de ${l.nombre}`;
    }
    for (const [id, a] of antes) if (!lineas.some((l) => l.id === id)) texto = `Quitado del carrito · ${a.nombre}`;
    if (!texto) return;
    setAviso((v) => ({ texto: texto!, n: (v?.n ?? 0) + 1 }));
    const t = setTimeout(() => setAviso(null), 2600);
    return () => clearTimeout(t);
  }, [lineas, cargado]);

  const agregar = useCallback<Ctx["agregar"]>((l, cantidad = 1) => {
    setLineas((prev) => {
      const existe = prev.find((x) => x.id === l.id);
      if (existe) return prev.map((x) => (x.id === l.id ? { ...x, cantidad: x.cantidad + cantidad } : x));
      return [...prev, { ...l, cantidad }];
    });
  }, []);

  const agregarEspecial = useCallback((descripcion: string, cantidad: number) => {
    const id = `esp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    setLineas((prev) => [...prev, { id, sku: "", nombre: descripcion, unidad: "", cantidad, especial: true }]);
  }, []);

  const cambiar = useCallback((id: string, cantidad: number) => {
    setLineas((prev) =>
      cantidad <= 0 ? prev.filter((x) => x.id !== id) : prev.map((x) => (x.id === id ? { ...x, cantidad } : x)),
    );
  }, []);

  const agregarAdjunto = useCallback((a: Adjunto) => setAdjuntos((p) => [...p, a]), []);
  const quitarAdjunto = useCallback((id: string) => setAdjuntos((p) => p.filter((a) => a.id !== id)), []);
  const vaciar = useCallback(() => {
    setLineas([]);
    setAdjuntos([]);
  }, []);

  const valor = useMemo(
    () => ({
      lineas, adjuntos, piezas: lineas.reduce((s, l) => s + l.cantidad, 0) + adjuntos.length,
      agregar, agregarEspecial, agregarAdjunto, quitarAdjunto, cambiar, vaciar,
    }),
    [lineas, adjuntos, agregar, agregarEspecial, agregarAdjunto, quitarAdjunto, cambiar, vaciar],
  );
  return (
    <CarritoCtx.Provider value={valor}>
      {children}
      {aviso && <Suspense fallback={null}><Aviso texto={aviso.texto} n={aviso.n} /></Suspense>}
    </CarritoCtx.Provider>
  );
}

export function useCarrito() {
  const c = useContext(CarritoCtx);
  if (!c) throw new Error("useCarrito fuera de CarritoProvider");
  return c;
}

/** Barra azul abajo: "Agregado al carrito…" con liga al carrito. No sale en el sistema interno. */
function Aviso({ texto, n }: { texto: string; n: number }) {
  const ruta = usePathname();
  if (ruta?.startsWith("/interno")) return null;
  return (
    <div key={n} role="status" aria-live="polite" className="aparecer fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-azul px-4 py-3 text-[14px] text-white shadow-lg md:bottom-6">
      <span className="line-clamp-2">{texto}</span>
      {ruta !== "/carrito" && <Link href="/carrito" className="shrink-0 font-semibold underline">Ver carrito</Link>}
    </div>
  );
}
