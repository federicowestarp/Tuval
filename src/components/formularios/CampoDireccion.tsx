"use client";

import { useEffect, useRef, useState } from "react";
import { campo } from "@/components/ui";
import { ESTADOS } from "@/lib/corte";

type Sugerencia = { id: string; principal: string; secundario: string };
type Lugar = { direccion: string; lat: number; lng: number; estado: string | null; municipio: string | null; cp: string | null };

export const EVENTO_UBICAR = "tuval:ubicar";
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Dirección con autocompletado de Google: al elegir una sugerencia llena la dirección, el estado y el municipio
 * y pone el pin en el mapa de «Ubicación exacta». Si Google no está disponible, es un campo normal.
 */
export function CampoDireccion({ defaultValue }: { defaultValue?: string }) {
  const [texto, setTexto] = useState(defaultValue ?? "");
  const [lista, setLista] = useState<Sugerencia[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const sesion = useRef("");
  const elegido = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (elegido.current) { elegido.current = false; return; }
    const q = texto.trim();
    if (q.length < 4) return;
    sesion.current ||= crypto.randomUUID();
    const c = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/direcciones?q=${encodeURIComponent(q)}&s=${sesion.current}`, { signal: c.signal });
        const d = (await r.json()) as { sugerencias?: Sugerencia[] };
        setLista(d.sugerencias ?? []);
        setActivo(-1);
        setAbierto((d.sugerencias ?? []).length > 0);
      } catch { /* sin señal o cancelado: queda como campo normal */ }
    }, 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [texto]);

  const elegir = async (s: Sugerencia) => {
    setAbierto(false);
    elegido.current = true;
    setTexto(`${s.principal}${s.secundario ? `, ${s.secundario}` : ""}`);
    try {
      const r = await fetch(`/api/direcciones?id=${encodeURIComponent(s.id)}&s=${sesion.current}`);
      const { lugar } = (await r.json()) as { lugar: Lugar | null };
      sesion.current = ""; // la sesión de Google termina al elegir
      if (!lugar) return;
      elegido.current = true;
      setTexto(lugar.direccion + (lugar.cp && !lugar.direccion.includes(lugar.cp) ? `, C.P. ${lugar.cp}` : ""));
      const form = input.current?.form;
      // Exacto primero; si no, el nombre más largo contenido ("Baja California Sur" antes que "Baja California").
      const g = sinAcentos(lugar.estado ?? "");
      const estado = g && (ESTADOS.find((e) => sinAcentos(e) === g) ?? [...ESTADOS].sort((a, b) => b.length - a.length).find((e) => g.includes(sinAcentos(e))));
      const sel = form?.elements.namedItem("entidad") as HTMLSelectElement | null;
      if (sel && estado) sel.value = estado;
      const mun = form?.elements.namedItem("municipio") as HTMLInputElement | null;
      if (mun && lugar.municipio && !mun.value) mun.value = lugar.municipio;
      window.dispatchEvent(new CustomEvent(EVENTO_UBICAR, { detail: { lat: lugar.lat, lng: lugar.lng } }));
    } catch { /* el cliente puede marcar el punto a mano */ }
  };

  return (
    <div className="relative">
      <input
        ref={input} id="direccion" name="direccion" value={texto} required autoComplete="off"
        className={campo} placeholder="Calle, número, colonia, C.P."
        role="combobox" aria-expanded={abierto} aria-controls="sugerencias-direccion" aria-autocomplete="list"
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
        onKeyDown={(e) => {
          if (!abierto) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActivo((a) => Math.min(lista.length - 1, a + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActivo((a) => Math.max(0, a - 1)); }
          if (e.key === "Enter" && activo >= 0) { e.preventDefault(); elegir(lista[activo]); }
          if (e.key === "Escape") setAbierto(false);
        }}
      />
      {abierto && (
        <ul id="sugerencias-direccion" role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-[20px] border border-linea bg-white shadow-[0_8px_24px_rgb(11_46_92/0.12)]">
          {lista.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === activo}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(s)}
                className={`block min-h-11 w-full px-4 py-2.5 text-left ${i === activo ? "bg-niebla" : "hover:bg-niebla"}`}>
                <span className="block text-[15px] font-semibold">{s.principal}</span>
                {s.secundario && <span className="block truncate text-[13px] text-secundario">{s.secundario}</span>}
              </button>
            </li>
          ))}
          <li className="px-4 pb-2 pt-1 text-right text-[11px] text-secundario">Sugerencias de Google</li>
        </ul>
      )}
    </div>
  );
}
