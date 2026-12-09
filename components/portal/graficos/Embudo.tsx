import { SERIE } from "./colores";

// Embudo horizontal: cada paso es una barra proporcional al primero, con el porcentaje del paso
// anterior al lado. Barras finas (10 px) con punta redondeada y el número a la derecha.
export type PasoEmbudo = { etiqueta: string; valor: number };

export default function Embudo({ pasos }: { pasos: PasoEmbudo[] }) {
  const max = Math.max(1, ...pasos.map((p) => p.valor));
  return (
    <ol className="space-y-4">
      {pasos.map((p, i) => {
        const prev = i > 0 ? pasos[i - 1].valor : null;
        const pct = prev && prev > 0 ? Math.round((p.valor / prev) * 100) : null;
        return (
          <li key={p.etiqueta}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="text-slate-700">{p.etiqueta}</span>
              <span className="flex items-baseline gap-2">
                {pct !== null && <span className="text-[11px] font-medium text-slate-500">{pct}% del paso anterior</span>}
                <b className="text-[15px] font-semibold tabular-nums text-slate-900">{p.valor.toLocaleString("es-AR")}</b>
              </span>
            </div>
            <div className="mt-1.5 h-2.5 rounded-full bg-[#EEF1F5]" title={`${p.etiqueta}: ${p.valor}`}>
              <div className="h-full rounded-full" style={{ width: `${Math.max(p.valor > 0 ? 3 : 0, (p.valor / max) * 100)}%`, background: SERIE.claro[0], opacity: 1 - i * 0.22 }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
