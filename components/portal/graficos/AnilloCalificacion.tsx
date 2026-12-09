import type { ReactNode } from "react";
import { SERIE, TEMA } from "./colores";

// Anillo de la calificación de Google (0 a 5). El arco es proporcional a la nota; el número va en el
// centro y el detalle debajo, así se lee sin mirar el arco.
export default function AnilloCalificacion({ valor, total, detalle }: { valor: number | null; total: number; detalle?: ReactNode }) {
  const t = TEMA.claro;
  const R = 54;
  const C = 2 * Math.PI * R;
  const arco = valor === null ? 0 : Math.max(0, Math.min(1, valor / 5)) * C;
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative h-[148px] w-[148px]">
        <svg viewBox="0 0 148 148" width={148} height={148} role="img" aria-label={valor === null ? "Sin calificación" : `Calificación ${valor.toFixed(1).replace(".", ",")} de 5`}>
          <circle cx={74} cy={74} r={R} fill="none" stroke={t.rejilla} strokeWidth={12} />
          {valor !== null && (
            <circle cx={74} cy={74} r={R} fill="none" stroke={SERIE.claro[0]} strokeWidth={12} strokeLinecap="round" strokeDasharray={`${arco} ${C - arco}`} transform="rotate(-90 74 74)" />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[34px] font-semibold leading-none tracking-tight tabular-nums text-slate-900">{valor === null ? "—" : valor.toFixed(1).replace(".", ",")}</span>
          <span className="mt-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">de 5</span>
        </div>
      </div>
      <p className="mt-3 text-[13px] text-slate-600">{total.toLocaleString("es-AR")} reseñas en Google</p>
      {detalle && <p className="mt-0.5 text-xs">{detalle}</p>}
    </div>
  );
}
