import type { IconoKit as Nombre } from "@/lib/kits-tipos";

/** Ícono de línea de cada tipo de instalación (32×32, trazo del color del texto). */
const TRAZOS: Record<Nombre, React.ReactNode> = {
  tinaco: <><path d="M8 9h16v15a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z" /><path d="M7 9c0-2 4-4 9-4s9 2 9 4" /><path d="M8 15h16" /></>,
  calentador: <><rect x="9" y="4" width="14" height="22" rx="3" /><path d="M16 11c2 2 2 4 0 5-2-1-2-3 0-5z" /><path d="M13 26v3M19 26v3" /></>,
  wc: <><path d="M9 5h9v8H9z" /><path d="M6 13h18c0 6-4 9-8 9h-2v5H10v-5c-3-1-4-5-4-9z" /></>,
  lavabo: <><path d="M5 15h22c0 5-5 8-11 8S5 20 5 15z" /><path d="M16 23v5" /><path d="M14 15V8a3 3 0 0 1 6 0" /></>,
  bomba: <><circle cx="13" cy="17" r="7" /><path d="M20 17h7M3 17h3M13 10V5h6" /><path d="M13 14v6M10 17h6" /></>,
  linea: <><path d="M4 10h10a4 4 0 0 1 4 4v4a4 4 0 0 0 4 4h6" /><path d="M4 14h10M22 18h6" /></>,
};

export function IconoKit({ nombre, className = "h-8 w-8" }: { nombre: string; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {TRAZOS[nombre as Nombre] ?? TRAZOS.linea}
    </svg>
  );
}
