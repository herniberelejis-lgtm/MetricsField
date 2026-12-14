import type { ReactNode } from "react";
import { Card } from "@/components/ui";
import TiraMetricas from "@/components/portal/TiraMetricas";
import SegmentosClub from "@/components/portal/SegmentosClub";
import type { MetricasLoyalty } from "@/lib/db/loyalty";
import { anchos, cubosFrecuencia, haceCuanto, nuevosVsRecurrentes, porcentaje, topClientes, type Segmento, type SocioSeguimiento } from "@/lib/loyalty-seguimiento";

// Seguimiento del club: cómo viene el programa y a quiénes hablarles. Solo lectura.

const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const DIAS_LARGO = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

function Barras({ filas }: { filas: { etiqueta: string; valor: number; texto?: string }[] }) {
  const w = anchos(filas.map((f) => f.valor));
  return (
    <ul className="space-y-3">
      {filas.map((f, i) => (
        <li key={f.etiqueta} className="grid grid-cols-[minmax(110px,180px)_minmax(0,1fr)_48px] items-center gap-3 text-sm">
          <span className="text-slate-700">{f.etiqueta}</span>
          <span className="h-2 overflow-hidden rounded-full bg-[#EEF0F3]">
            <span className="block h-full rounded-full bg-[#7FA7D3]" style={{ width: `${w[i]}%` }} />
          </span>
          <b className="text-right font-semibold tabular-nums text-slate-900">{f.texto ?? f.valor}</b>
        </li>
      ))}
    </ul>
  );
}

export default function PanelSeguimiento({
  metricas,
  toques30d,
  frecuencia,
  premios,
  visitasPorDia,
  segmentos,
  meta,
  conCartel,
  socios,
  porLocal,
}: {
  metricas: MetricasLoyalty;
  toques30d: number;
  /** Cantidad de visitas de cada socio (una entrada por socio). */
  frecuencia: number[];
  premios: { nombre: string; canjes: number }[];
  visitasPorDia: number[];
  segmentos: Segmento[];
  meta: number;
  conCartel: boolean;
  socios: SocioSeguimiento[];
  /** Desglose por local (solo si la marca tiene más de uno). */
  porLocal?: ReactNode;
}) {
  const top = topClientes(socios);
  const mezcla = nuevosVsRecurrentes(socios);
  const ahora = Date.now();
  const retorno = porcentaje(metricas.retorno30d.volvieron, metricas.retorno30d.base);
  const cubos = cubosFrecuencia(frecuencia);
  const maxDia = Math.max(0, ...visitasPorDia);
  const hayVisitas = maxDia > 0;
  const dia = (n: number) => {
    if (!hayVisitas) return "#F3F6FA";
    const t = n / maxDia; // escala de un solo tono, de #F3F6FA a #8AAFD6
    const c = (a: number, b: number) => Math.round(a + (b - a) * t);
    return `rgb(${c(0xf3, 0x8a)}, ${c(0xf6, 0xaf)}, ${c(0xfa, 0xd6)})`;
  };
  const mejorDia = hayVisitas ? DIAS_LARGO[visitasPorDia.indexOf(maxDia)] : null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[15px] font-bold text-slate-900">Seguimiento del club</h2>
        <p className="mt-0.5 text-[13px] text-slate-600">Cómo viene tu programa y a quiénes les conviene que les hables vos. Últimos 30 días.</p>
      </div>

      {porLocal}

      <TiraMetricas
        etiqueta="Resumen del club"
        celdas={[
          { etiqueta: "Socios", valor: String(metricas.tarjetas), detalle: `${metricas.nuevas30d} nuevos en 30 días` },
          { etiqueta: "Visitas", valor: String(metricas.visitas30d), detalle: "compras con sello cargado" },
          { etiqueta: "Volvieron", valor: retorno, detalle: metricas.retorno30d.base > 0 ? `${metricas.retorno30d.volvieron} de ${metricas.retorno30d.base} socios` : "con 30 días de antigüedad" },
          { etiqueta: "Canjes", valor: String(metricas.canjes30d), detalle: "premios entregados" },
        ]}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Del toque al socio</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Incluye los toques de socios que ya estaban registrados.</p>
          {conCartel || toques30d > 0 ? (
            <Barras
              filas={[
                { etiqueta: "Toques al cartel", valor: toques30d },
                { etiqueta: "Se registraron", valor: metricas.registros30d },
                { etiqueta: "Tocaron «Guardar en Wallet»", valor: metricas.clicsWallet30d },
              ]}
            />
          ) : (
            <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía no hay una pieza que lleve a tu club, así que no hay toques para contar.</p>
          )}
          {metricas.registros30d > 0 && (
            <p className="mt-4 rounded-xl bg-[#F4F7FB] px-4 py-3 text-xs text-slate-700">
              {porcentaje(metricas.clicsWallet30d, metricas.registros30d)} de los que se registraron tocó &ldquo;Guardar en Wallet&rdquo;. Hoy hay {metricas.tarjetasEnWallet} de {metricas.tarjetas} tarjetas emitidas en Google Wallet.
            </p>
          )}
        </Card>

        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Con qué frecuencia vienen</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Socios según cuántas veces visitaron el local. Quien solo se registró todavía no cuenta.</p>
          {cubos.every((c) => c.socios === 0) ? (
            <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía nadie sumó una visita.</p>
          ) : (
            <Barras filas={cubos.map((c) => ({ etiqueta: c.etiqueta, valor: c.socios }))} />
          )}
        </Card>

        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Qué piden tus socios</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Premios canjeados en 30 días.</p>
          {premios.length === 0 ? <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía no hubo canjes.</p> : <Barras filas={premios.map((p) => ({ etiqueta: p.nombre, valor: p.canjes }))} />}
        </Card>

        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Visitas por día de la semana</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Últimos 90 días. Más oscuro, más visitas.</p>
          <div className="grid grid-cols-7 gap-1.5" role="img" aria-label={`Visitas por día: ${DIAS.map((d, i) => `${d} ${visitasPorDia[i]}`).join(", ")}`}>
            {visitasPorDia.map((n, i) => (
              <div key={i} className="text-center">
                <div className="h-10 rounded-md" style={{ background: dia(n) }} />
                <p className="mt-1 text-[11px] text-slate-600">{DIAS[i]}</p>
                <p className="text-[11px] tabular-nums text-slate-700">{n}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-xl bg-[#F4F7FB] px-4 py-3 text-xs text-slate-700">
            {mejorDia ? `Tu día más fuerte es el ${mejorDia}.` : "Cuando haya visitas, acá ves qué días vienen más."}
          </p>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Tus 10 mejores clientes</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Los que más veces vinieron desde que se sumaron. Reconocelos cuando vengan.</p>
          {top.length === 0 ? (
            <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía nadie sumó una visita.</p>
          ) : (
            <ol className="divide-y divide-[#EEF0F3]">
              {top.map((s, i) => (
                <li key={s.membresiaId} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-slate-800">
                    <span className="mr-2 inline-block w-5 text-right tabular-nums text-slate-500">{i + 1}</span>
                    {s.nombre}
                  </span>
                  <span className="shrink-0 text-right text-xs text-slate-600">
                    <b className="font-semibold tabular-nums text-slate-900">{s.visitas}</b> {s.visitas === 1 ? "visita" : "visitas"} · {haceCuanto(s.ultimaVisita ? Math.floor((ahora - new Date(s.ultimaVisita).getTime()) / 86_400_000) : null)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Nuevos y recurrentes</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">Últimos 30 días: socios que se sumaron contra socios de antes que volvieron.</p>
          <Barras
            filas={[
              { etiqueta: "Nuevos", valor: mezcla.nuevos },
              { etiqueta: "Volvieron (de antes)", valor: mezcla.recurrentes },
            ]}
          />
          <p className="mt-4 rounded-xl bg-[#F4F7FB] px-4 py-3 text-xs text-slate-700">
            {mezcla.nuevos + mezcla.recurrentes === 0
              ? "Cuando haya movimiento, acá ves si el club te trae gente nueva o hace volver a la de siempre."
              : mezcla.recurrentes >= mezcla.nuevos
                ? "Tu club está haciendo volver a tus clientes: es la señal que buscás."
                : "Tu club está sumando gente nueva. El próximo paso es que vuelvan: probá los avisos automáticos."}
          </p>
        </Card>
      </div>

      <Card variant="glass">
        <h3 className="text-sm font-semibold text-slate-900">A quiénes contactar</h3>
        <p className="mb-3 mt-0.5 text-xs text-slate-600">Grupos armados con la actividad de cada socio. Hablales en persona o mandales un aviso desde la pestaña Avisos.</p>
        <SegmentosClub segmentos={segmentos} meta={meta} />
      </Card>
    </div>
  );
}
