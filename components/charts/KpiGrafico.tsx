import { Card, Sparkline } from "@/components/ui";

// Número del tablero con su tendencia dibujada al lado (como los "stat tiles" de Google Analytics). La
// variación contra el período anterior va en verde si mejora y en durazno si empeora (DESIGN.md §2); sin
// con qué comparar, no se muestra.
export default function KpiGrafico({
  label,
  value,
  hint,
  serie,
  delta,
}: {
  label: string;
  value: string;
  hint?: string;
  serie?: number[];
  delta?: { dir: "up" | "down" | "flat"; text: string; good?: boolean };
}) {
  const color = !delta || delta.dir === "flat" ? "text-slate-600" : delta.good ? "font-semibold text-[#0B5E40]" : "font-semibold text-[#8A3F00]";
  const flecha = delta?.dir === "up" ? "▲" : delta?.dir === "down" ? "▼" : "→";
  return (
    <Card className="!p-5">
      <div className="text-[13px] font-medium text-slate-600">{label}</div>
      <div className="mt-1.5 text-[26px] font-medium leading-tight tracking-tight text-slate-900 tabular-nums">{value}</div>
      {serie && serie.length > 1 && (
        <div className="mt-2 overflow-hidden">
          <Sparkline values={serie} width={120} height={28} />
        </div>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
        {delta && (
          <span className={color}>
            {flecha} {delta.text}
          </span>
        )}
        {hint && <span className="text-slate-600">{hint}</span>}
      </div>
    </Card>
  );
}
