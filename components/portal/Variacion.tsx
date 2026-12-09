import type { Cambio } from "@/lib/comparar-periodos";

/** Cómo cambió contra el período anterior. Sin dato con qué comparar, un guion (DESIGN.md §2). */
export default function Variacion({ c, sinDato = "sin período anterior" }: { c: Cambio | null; sinDato?: string }) {
  if (!c) return <span className="text-slate-600">— {sinDato}</span>;
  const flecha = c.dir === "up" ? "▲" : c.dir === "down" ? "▼" : "→";
  const color = c.dir === "flat" ? "text-slate-600" : c.bueno ? "font-semibold text-[#0B5E40]" : "font-semibold text-[#8A3F00]";
  return (
    <span className={color}>
      {flecha} {c.texto}
    </span>
  );
}
