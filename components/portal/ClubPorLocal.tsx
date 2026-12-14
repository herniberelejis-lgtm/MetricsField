import { Card } from "@/components/ui";

// El club es de la marca y se usa en varios locales: cuántas visitas y premios hubo en cada uno en los últimos
// 30 días. Solo agregados (sin datos de socios).

export type FilaPorLocal = { nombre: string; visitas: number; premios: number };

export default function ClubPorLocal({ filas, disponible }: { filas: FilaPorLocal[]; disponible: boolean }) {
  const totalVisitas = filas.reduce((a, f) => a + f.visitas, 0);
  const max = Math.max(1, ...filas.map((f) => f.visitas));
  return (
    <Card variant="glass">
      <h3 className="text-sm font-semibold text-slate-900">Por local · últimos 30 días</h3>
      <p className="mb-4 mt-0.5 text-xs text-slate-600">
        Dónde se sellaron las visitas y dónde se entregaron los premios. La tarjeta del socio vale en todos los locales de la marca.
      </p>
      {!disponible ? (
        <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">
          Todavía no se registra en qué local se hace cada sello (falta aplicar la migración 029 en la base). Avisale al equipo de MetricsField.
        </p>
      ) : totalVisitas === 0 && filas.every((f) => f.premios === 0) ? (
        <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía no hay movimientos con local registrado.</p>
      ) : (
        <ul className="space-y-3">
          {filas.map((f) => (
            <li key={f.nombre} className="grid grid-cols-[minmax(110px,200px)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
              <span className="truncate text-slate-800">{f.nombre}</span>
              <span className="h-2 overflow-hidden rounded-full bg-[#EEF0F3]">
                <span className="block h-full rounded-full bg-[#7FA7D3]" style={{ width: `${Math.round((f.visitas / max) * 100)}%` }} />
              </span>
              <span className="whitespace-nowrap text-right text-xs text-slate-600">
                <b className="font-semibold tabular-nums text-slate-900">{f.visitas}</b> {f.visitas === 1 ? "visita" : "visitas"} ·{" "}
                <b className="font-semibold tabular-nums text-slate-900">{f.premios}</b> {f.premios === 1 ? "premio" : "premios"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
