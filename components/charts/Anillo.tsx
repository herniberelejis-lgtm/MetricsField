import { PORTAL } from "@/lib/palette";

export interface ParteAnillo {
  label: string;
  valor: number;
  color: string;
}

// Un todo partido en pocas partes (como "Devices" en Google Analytics): anillo con el total al centro y, al
// lado, la lista con nombre, cantidad y porcentaje. Pensado para 2 a 4 partes; con más se usa un ranking.
// El color nunca va solo: cada parte lleva su nombre y su número en la lista.
export default function Anillo({
  partes,
  centroValor,
  centroTexto,
}: {
  partes: ParteAnillo[];
  centroValor: string;
  centroTexto: string;
}) {
  const total = partes.reduce((a, p) => a + p.valor, 0);
  const R = 38;
  let acumulado = 0;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="relative h-[132px] w-[132px] shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={`${centroTexto}: ${centroValor}`}>
          <circle cx="50" cy="50" r={R} fill="none" stroke={PORTAL.grilla} strokeWidth={13} />
          {total > 0 &&
            partes.map((p) => {
              const largo = (p.valor / total) * 100;
              const ini = acumulado;
              acumulado += largo;
              if (largo <= 0) return null;
              // 0,8 de separación entre tramos (la superficie asoma entre un color y el otro).
              const dibujo = Math.max(largo - (partes.length > 1 ? 0.8 : 0), 0.1);
              return (
                <circle
                  key={p.label}
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={13}
                  pathLength={100}
                  strokeDasharray={`${dibujo} ${100 - dibujo}`}
                  strokeDashoffset={-ini}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <div className="text-[22px] font-medium leading-none tracking-tight text-slate-900 tabular-nums">{centroValor}</div>
          <div className="mt-1 text-[11px] text-slate-600">{centroTexto}</div>
        </div>
      </div>
      <ul className="min-w-[150px] flex-1 space-y-2.5">
        {partes.map((p) => (
          <li key={p.label} className="flex items-center gap-2 text-[13px]">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: p.color }} aria-hidden />
            <span className="text-slate-700">{p.label}</span>
            <span className="ml-auto font-medium tabular-nums text-slate-900">{p.valor.toLocaleString("es-AR")}</span>
            <span className="w-10 text-right text-xs tabular-nums text-slate-600">{total > 0 ? Math.round((p.valor / total) * 100) : 0} %</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
