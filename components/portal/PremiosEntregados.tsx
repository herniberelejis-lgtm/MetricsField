import type { PremioEntregado } from "@/lib/db/loyalty";
import DeshacerPremio from "@/components/portal/DeshacerPremio";
import { puedeDeshacerPremio } from "@/lib/loyalty-caja";

// Los premios que se entregaron, aparte de lo que pasa en el mostrador a diario: qué se dio, a quién,
// cuándo y quién lo entregó. No se mezcla con las compras del día: un premio mueve valor del local.

const TZ = "America/Argentina/Cordoba";

function dia(iso: string): string {
  return new Date(iso).toLocaleDateString("es-AR", { timeZone: TZ });
}
function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
}
function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: TZ });
}

type Acciones = { codigo: string; comercioId: string; esDuena: boolean; inicioDelDia: number } | null;

function Fila({ p, pv, conFecha, acciones, local }: { p: PremioEntregado; pv: number; conFecha: boolean; acciones: Acciones; local?: string }) {
  const sellos = Math.max(1, Math.round(p.costoPuntos / Math.max(1, pv)));
  const reversible = acciones
    ? puedeDeshacerPremio({ entregadoEn: p.entregadoEn, deshecho: p.deshecho, esDuena: acciones.esDuena, ahora: Date.now(), inicioDelDia: acciones.inicioDelDia })
    : false;
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className={`text-sm font-medium ${p.deshecho ? "text-slate-500 line-through" : "text-slate-900"}`}>
          {p.beneficio}
          {p.deshecho && <span className="ml-2 rounded-md bg-[#EEF0F3] px-2 py-0.5 text-[11.5px] font-semibold text-slate-700 no-underline">Deshecho</span>}
        </p>
        <p className="text-xs text-slate-600">
          Para {p.cliente} · {p.via === "qr" ? "con su QR" : "con código"}
          {p.actor ? ` · lo entregó ${p.actor}` : ""}
          {local ? ` · en ${local}` : ""}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-semibold tabular-nums text-slate-900">
          {conFecha ? `${fechaCorta(p.entregadoEn)} ` : ""}
          {hora(p.entregadoEn)}
        </p>
        <p className="text-xs text-slate-500 tabular-nums">
          {/* Un premio intermedio se entrega sin descontar: queda con costo 0. */}
          {p.costoPuntos === 0
            ? p.deshecho
              ? "Vuelve a estar disponible"
              : "Intermedio, sin descontar"
            : p.deshecho
              ? "Sellos devueltos"
              : `−${sellos} ${sellos === 1 ? "sello" : "sellos"}`}
        </p>
        {reversible && acciones && <DeshacerPremio codigo={acciones.codigo} comercioId={acciones.comercioId} canjeId={p.id} cliente={p.cliente} />}
      </div>
    </li>
  );
}

export default function PremiosEntregados({
  premios,
  pv,
  acciones = null,
  nombresLocales,
}: {
  premios: PremioEntregado[];
  pv: number;
  acciones?: Acciones;
  /** id de local → nombre: si la marca tiene varios locales, se muestra dónde se entregó cada premio. */
  nombresLocales?: Record<string, string>;
}) {
  const localDe = (p: PremioEntregado) => (p.localId && nombresLocales ? nombresLocales[p.localId] : undefined);
  const hoy = dia(new Date().toISOString());
  const deHoy = premios.filter((p) => dia(p.entregadoEn) === hoy);
  const anteriores = premios.filter((p) => dia(p.entregadoEn) !== hoy);
  if (premios.length === 0) return <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía no se entregó ningún premio.</p>;
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Hoy · {deHoy.length}</p>
        {deHoy.length === 0 ? (
          <p className="text-sm text-slate-600">Hoy todavía no se entregó ninguno.</p>
        ) : (
          <ul className="divide-y divide-[#EEF0F3] rounded-xl border border-[#E4E6EA] bg-white">
            {deHoy.map((p) => (
              <Fila key={p.id} p={p} pv={pv} conFecha={false} acciones={acciones} local={localDe(p)} />
            ))}
          </ul>
        )}
      </div>
      {anteriores.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Anteriores</p>
          <ul className="divide-y divide-[#EEF0F3] rounded-xl border border-[#E4E6EA] bg-white">
            {anteriores.map((p) => (
              <Fila key={p.id} p={p} pv={pv} conFecha acciones={acciones} local={localDe(p)} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
