"use client";

import { useRef, useState } from "react";
import { IconoCamara } from "@/components/Iconos";
import { reducirFoto } from "@/lib/reducir-foto";

/** Toma o elige una foto y la reduce en el teléfono (máx. 1600 px, JPEG) antes de subirla. */
export function CampoFoto({ name, etiqueta, ayuda }: { name: string; etiqueta: string; ayuda?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [procesando, setProcesando] = useState(false);

  async function alCambiar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f || !f.type.startsWith("image/")) return;
    setProcesando(true);
    try {
      const reducida = await reducirFoto(f); // si no se puede reducir, se sube tal cual
      if (input.current) {
        const dt = new DataTransfer();
        dt.items.add(reducida);
        input.current.files = dt.files;
      }
      setVista(URL.createObjectURL(reducida));
    } finally {
      setProcesando(false);
    }
  }

  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-semibold uppercase tracking-wide text-secundario">{etiqueta}</span>
      <label className="flex cursor-pointer items-center gap-4 rounded-[20px] bg-niebla p-4 transition hover:bg-piedra">
        {vista ? (
          // eslint-disable-next-line @next/next/no-img-element -- vista previa local
          <img src={vista} alt="" className="h-16 w-16 rounded-2xl object-cover" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-azul"><IconoCamara className="h-7 w-7" /></span>
        )}
        <span className="text-[15px] font-semibold text-azul">{procesando ? "Procesando…" : vista ? "Cambiar foto" : "Tomar o elegir foto"}</span>
        <input ref={input} type="file" name={name} accept="image/*" capture="environment" onChange={alCambiar} className="sr-only" />
      </label>
      {ayuda && <p className="mt-1.5 text-[13px] text-secundario">{ayuda}</p>}
    </div>
  );
}
