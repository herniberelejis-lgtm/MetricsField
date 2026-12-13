import Link from "next/link";
import { PORTAL } from "@/lib/palette";

export interface FilaRanking {
  label: string;
  valor: number;
  /** Texto de la cifra si no es el número pelado (por ejemplo "4,8 ★"). */
  texto?: string;
  /** Si lo tiene, el nombre es un link. */
  href?: string;
  /** Color de la barra de esta fila (por defecto, el celeste de los datos). */
  color?: string;
}

// Ranking de barras horizontales (como "Countries" en Google Analytics): nombre, barra y cifra alineados, de
// mayor a menor. Barras finas con el extremo redondeado y pista recesiva. La cifra siempre está escrita.
export default function Ranking({ filas, vacio = "Todavía no hay datos." }: { filas: FilaRanking[]; vacio?: string }) {
  if (filas.length === 0) return <p className="text-sm text-slate-600">{vacio}</p>;
  const max = Math.max(...filas.map((f) => f.valor), 1);
  return (
    <ul className="space-y-3">
      {filas.map((f) => (
        <li key={f.label} className="grid grid-cols-[minmax(120px,44%)_1fr_auto] items-center gap-3 text-[13px]">
          {f.href ? (
            <Link href={f.href} className="truncate text-slate-800 hover:text-[#1F4E80]">
              {f.label}
            </Link>
          ) : (
            <span className="truncate text-slate-800" title={f.label}>{f.label}</span>
          )}
          <span className="h-2.5 overflow-hidden rounded-full" style={{ backgroundColor: PORTAL.grilla }}>
            <span
              className="block h-full rounded-full"
              style={{ width: f.valor > 0 ? `${Math.max(3, (f.valor / max) * 100)}%` : "0%", backgroundColor: f.color ?? PORTAL.barra }}
            />
          </span>
          <b className="min-w-[2.5rem] text-right font-medium tabular-nums text-slate-900">{f.texto ?? f.valor.toLocaleString("es-AR")}</b>
        </li>
      ))}
    </ul>
  );
}
