import type { Metadata } from "next";
import Link from "next/link";
import {
  getClubPorClientePortfolio,
  getClubPortfolio,
  getClubSeriePortfolio,
  getCuentas,
  getResenasNuevasPortfolio,
  getResenasResumenPortfolio,
  getTapsPorClientePortfolio,
  getTapsPorDiaPortfolio,
  getTapsResumenPortfolio,
  getVisitasPerfilPortfolio,
} from "@/lib/db";
import { metricaActual, type Cliente } from "@/lib/types";
import { fmtARS, fmtNum, fmtDec, fmtMes } from "@/lib/format";
import { Card, PageHeader, PlanBadge, EstadoBadge, Stars, Sparkline } from "@/components/ui";
import ChartCard from "@/components/charts/ChartCard";
import Columnas from "@/components/charts/Columnas";
import LineChart from "@/components/charts/LineChart";
import Anillo from "@/components/charts/Anillo";
import Ranking, { type FilaRanking } from "@/components/charts/Ranking";
import KpiGrafico from "@/components/charts/KpiGrafico";
import { PORTAL, RATING_PASTEL } from "@/lib/palette";
import { asegurarAdminPagina } from "@/lib/auth";
import { businessProfileHabilitado } from "@/lib/gbp";
import { resenasApiHabilitada } from "@/lib/google-reviews";

export const metadata: Metadata = { title: "Panel" };
export const dynamic = "force-dynamic";

// Panel único: antes "Panel" y "Analytics" repetían buena parte de los
// mismos números (reseñas, visitas) con dos fuentes de verdad distintas.
// Ahora hay una sola: las métricas clave de la cartera, con un selector de
// período que controla todo lo que tiene sentido mirar en rangos de
// tiempo. MRR y clientes activos son estado actual (no dependen del
// período); reseñas/taps/vistas sí.
type PeriodoKey = "hoy" | "semana" | "mes" | "anio" | "todo";
const PERIODOS: { key: PeriodoKey; label: string; dias: number | null }[] = [
  { key: "hoy", label: "Hoy", dias: 0 },
  { key: "semana", label: "7 días", dias: 7 },
  { key: "mes", label: "Último mes", dias: 30 },
  { key: "anio", label: "Último año", dias: 365 },
  { key: "todo", label: "Todo", dias: null },
];

function sum(nums: number[]): number {
  return nums.reduce((a, b) => a + b, 0);
}

function fechaISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const DIA = 86_400_000;

/** Suma días a una fecha 'YYYY-MM-DD' sin depender del huso del servidor. */
function sumarDias(iso: string, dias: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + dias * DIA).toISOString().slice(0, 10);
}

function diasEntre(desde: string, hasta: string): number {
  const a = desde.split("-").map(Number);
  const b = hasta.split("-").map(Number);
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / DIA);
}

const fmtDiaLargo = (iso: string) =>
  new Date(`${iso}T12:00:00-03:00`).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Cordoba" });
const fmtDiaCorto = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;

/** Variación contra el período anterior para el KPI: sin con qué comparar (o sin datos antes) no hay flecha. */
function variacion(actual: number, anterior: number | null): { dir: "up" | "down" | "flat"; text: string; good: boolean } | undefined {
  if (anterior === null || anterior <= 0) return undefined;
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  if (pct === 0) return { dir: "flat", text: "igual que el período anterior", good: true };
  return { dir: pct > 0 ? "up" : "down", text: `${pct > 0 ? "+" : ""}${pct} % vs. período anterior`, good: pct > 0 };
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  await asegurarAdminPagina();
  const { periodo: periodoParam } = await searchParams;
  const periodo = PERIODOS.find((p) => p.key === periodoParam) ?? PERIODOS[2];

  const hoy = new Date();
  const hasta = fechaISO(hoy);
  const desde =
    periodo.dias === null
      ? "2000-01-01"
      : fechaISO(new Date(hoy.getTime() - periodo.dias * DIA));
  // Vistas al perfil solo existe como dato mensual (metricas_mensuales, carga
  // a mano) — no hay granularidad diaria. Un período de menos de un mes cae
  // igual en el mes que lo contiene; se avisa en el hint del KPI.
  const mesDesde = desde.slice(0, 7);
  const mesHasta = hasta.slice(0, 7);

  // Período anterior, del mismo largo, para la variación de los números. "Todo" no tiene anterior.
  const conAnterior = periodo.dias !== null && periodo.dias > 0;
  const hastaAnt = conAnterior ? sumarDias(desde, -1) : null;
  const desdeAnt = conAnterior && hastaAnt ? sumarDias(hastaAnt, -(periodo.dias as number)) : null;
  // El gráfico de toques de "Hoy" no tiene sentido con una sola columna: muestra los últimos 7 días.
  const desdeGrafico = periodo.dias === 0 ? sumarDias(hasta, -6) : desde;

  const [clientes, resenasNuevas, resenasResumen, tapsResumen, visitas, tapsDias, tapsClientes, tapsAnterior, club, clubDias, clubClientes, clubAnterior] = await Promise.all([
    getCuentas(),
    getResenasNuevasPortfolio(mesDesde, mesHasta),
    getResenasResumenPortfolio(desde, hasta),
    getTapsResumenPortfolio(desde, hasta),
    getVisitasPerfilPortfolio(mesDesde, mesHasta),
    getTapsPorDiaPortfolio(desdeGrafico, hasta),
    getTapsPorClientePortfolio(desde, hasta, 8),
    desdeAnt && hastaAnt ? getTapsResumenPortfolio(desdeAnt, hastaAnt) : Promise.resolve(null),
    getClubPortfolio(desde === "2000-01-01" ? "2000-01-01" : desde, hasta),
    getClubSeriePortfolio(desdeGrafico, hasta),
    getClubPorClientePortfolio(desde, hasta, 8),
    desdeAnt && hastaAnt ? getClubPortfolio(desdeAnt, hastaAnt) : Promise.resolve(null),
  ]);

  const activos = clientes.filter((c) => c.estado === "activo");
  const mrr = sum(activos.map((c) => c.fee));
  const tapsTotal = tapsResumen.nfc + tapsResumen.qr;
  const visitasPorCliente = new Map(visitas.porCliente.map((v) => [v.comercioId, v.visitas]));
  const conVisitas = businessProfileHabilitado();
  const conResenasDetalle = resenasApiHabilitada();
  const ratingCartera = sum(activos.map((c) => metricaActual(c)?.ratingPromedio ?? 0)) / (activos.length || 1);

  // ---- Toques por día (o por mes si el período es largo), NFC y QR apilados ----
  const porMes = periodo.dias === null || diasEntre(desdeGrafico, hasta) > 92;
  const tapLabels: string[] = [];
  const tapCortas: string[] = [];
  const tapNfc: number[] = [];
  const tapQr: number[] = [];
  if (porMes) {
    const meses = new Map<string, { nfc: number; qr: number }>();
    const primero = periodo.dias === null ? (tapsDias[0]?.fecha.slice(0, 7) ?? mesHasta) : mesDesde;
    for (let m = primero; m <= mesHasta; ) {
      meses.set(m, { nfc: 0, qr: 0 });
      const [y, mm] = m.split("-").map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
    }
    for (const t of tapsDias) {
      const m = meses.get(t.fecha.slice(0, 7));
      if (m) { m.nfc += t.nfc; m.qr += t.qr; }
    }
    for (const [m, v] of meses) { tapLabels.push(fmtMes(m)); tapCortas.push(`${fmtMes(m).slice(0, 3)} ${m.slice(2, 4)}`); tapNfc.push(v.nfc); tapQr.push(v.qr); }
  } else {
    const porFecha = new Map(tapsDias.map((t) => [t.fecha, t]));
    for (let f = desdeGrafico; f <= hasta; f = sumarDias(f, 1)) {
      const t = porFecha.get(f);
      tapLabels.push(fmtDiaLargo(f));
      tapCortas.push(fmtDiaCorto(f));
      tapNfc.push(t?.nfc ?? 0);
      tapQr.push(t?.qr ?? 0);
    }
  }
  const tapsSerie = tapNfc.map((n, i) => n + tapQr[i]);

  // ---- Club: visitas con sello, socios nuevos y premios, con los mismos cortes que los toques ----
  const claveClub = (f: string) => (porMes ? f.slice(0, 7) : f);
  const clubClaves: string[] = [];
  if (porMes) {
    const primero = periodo.dias === null ? (clubDias?.[0]?.fecha.slice(0, 7) ?? mesHasta) : mesDesde;
    for (let m = primero; m <= mesHasta; ) {
      clubClaves.push(m);
      const [y, mm] = m.split("-").map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
    }
  } else {
    for (let f = desdeGrafico; f <= hasta; f = sumarDias(f, 1)) clubClaves.push(f);
  }
  const clubSellos = clubClaves.map(() => 0);
  const clubSocios = clubClaves.map(() => 0);
  const clubPremios = clubClaves.map(() => 0);
  for (const d of clubDias ?? []) {
    const i = clubClaves.indexOf(claveClub(d.fecha));
    if (i >= 0) { clubSellos[i] += d.sellos; clubSocios[i] += d.socios; clubPremios[i] += d.premios; }
  }
  const clubEtiquetas = porMes ? clubClaves.map((m) => fmtMes(m)) : clubClaves.map(fmtDiaLargo);
  const clubCortas = porMes ? clubClaves.map((m) => `${fmtMes(m).slice(0, 3)} ${m.slice(2, 4)}`) : clubClaves.map(fmtDiaCorto);
  const sinDatosClub = clubSellos.every((v) => v === 0);
  const filasClubClientes: FilaRanking[] = clubClientes.map((c) => ({
    label: c.nombre,
    valor: c.visitas,
    href: `/admin/clientes/${c.comercioId}`,
  }));

  // ---- Evolución de la cartera mes a mes (últimos 12 meses con dato) ----
  const mesesTodos = Array.from(new Set(activos.flatMap((c) => c.historico.map((h) => h.mes)))).sort().slice(-12);
  const totalPorMes = mesesTodos.map((mes) =>
    sum(activos.map((c) => {
      // Último dato conocido del cliente hasta ese mes: si a un cliente le falta un mes, no hace caer la línea.
      const previos = c.historico.filter((h) => h.mes <= mes);
      return previos.length ? previos[previos.length - 1].resenasTotal : 0;
    })),
  );
  const nuevasPorMes = mesesTodos.map((mes) =>
    sum(activos.map((c) => { const h = c.historico.find((x) => x.mes === mes); return h && !h.nuevasSinDato ? h.resenasNuevas : 0; })),
  );
  const visitasPorMes = mesesTodos.map((mes) => sum(activos.map((c) => c.historico.find((x) => x.mes === mes)?.visitasPerfil ?? 0)));
  const etiquetasMes = mesesTodos.map(fmtMes);
  const mesCorto = (mes: string) => `${fmtMes(mes).slice(0, 3)} ${mes.slice(2, 4)}`;
  const etiquetasCortasMes = mesesTodos.map(mesCorto);

  // ---- Cartera: planes, estados, rubros, calificación ----
  const base = activos.filter((c) => c.plan === "Base").length;
  const premium = activos.length - base;
  const porEstado = (["activo", "pausado", "prospecto", "baja"] as const).map((e) => ({ e, n: clientes.filter((c) => c.estado === e).length }));
  const rubros = new Map<string, number>();
  for (const c of activos) rubros.set(c.rubro, (rubros.get(c.rubro) ?? 0) + 1);
  const rubrosFilas: FilaRanking[] = Array.from(rubros, ([label, valor]) => ({ label, valor })).sort((a, b) => b.valor - a.valor || a.label.localeCompare(b.label)).slice(0, 6);
  const calif = activos.map((c) => metricaActual(c)?.ratingPromedio).filter((r): r is number => typeof r === "number" && r > 0);
  const tramos: FilaRanking[] = [
    { label: "4,5 a 5 ★", valor: calif.filter((r) => r >= 4.5).length, color: RATING_PASTEL[5] },
    { label: "4,0 a 4,4 ★", valor: calif.filter((r) => r >= 4 && r < 4.5).length, color: RATING_PASTEL[4] },
    { label: "3,5 a 3,9 ★", valor: calif.filter((r) => r >= 3.5 && r < 4).length, color: RATING_PASTEL[3] },
    { label: "Menos de 3,5 ★", valor: calif.filter((r) => r < 3.5).length, color: RATING_PASTEL[2] },
  ];

  const estrellas: FilaRanking[] = ([5, 4, 3, 2, 1] as const).map((n) => ({
    label: `${n}★`,
    valor: resenasResumen.porEstrellas[n],
    color: n <= 2 ? PORTAL.malBarra : n === 3 ? PORTAL.neutro : PORTAL.bienBarra,
  }));

  const sinDatosTaps = tapsSerie.every((v) => v === 0);
  const sub = periodo.label.toLowerCase();

  return (
    <div>
      <PageHeader
        title="Panel"
        subtitle="Cómo viene la cartera: reseñas, toques de los carteles y club"
        actions={
          <div className="flex items-center gap-1 overflow-x-auto rounded-full border border-[#E4E6EA] bg-white p-1">
            {PERIODOS.map((p) => (
              <Link
                key={p.key}
                href={`/admin?periodo=${p.key}`}
                aria-current={p.key === periodo.key ? "true" : undefined}
                className={
                  p.key === periodo.key
                    ? "shrink-0 rounded-full bg-[#EEF4FB] px-3 py-1 text-xs font-semibold text-[#1F4E80] ring-1 ring-[#A9C5E6]"
                    : "shrink-0 rounded-full px-3 py-1 text-xs text-slate-600 hover:bg-slate-100"
                }
              >
                {p.label}
              </Link>
            ))}
          </div>
        }
      />

      {/* El club es el producto principal: va primero. */}
      {club && club.socios > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-[15px] font-bold text-slate-900">Club de clientes · {sub}</h2>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <KpiGrafico
              label="Socios"
              value={fmtNum(club.socios)}
              hint={`${fmtNum(club.sociosNuevos)} nuevos en el período`}
              serie={clubSocios}
              delta={variacion(club.sociosNuevos, clubAnterior ? clubAnterior.sociosNuevos : null)}
            />
            <KpiGrafico
              label="Visitas con sello"
              value={fmtNum(club.sellos)}
              hint="en el período"
              serie={sinDatosClub ? undefined : clubSellos}
              delta={variacion(club.sellos, clubAnterior ? clubAnterior.sellos : null)}
            />
            <KpiGrafico
              label="Premios entregados"
              value={fmtNum(club.premiosEntregados)}
              hint="en el período"
              serie={clubPremios}
              delta={variacion(club.premiosEntregados, clubAnterior ? clubAnterior.premiosEntregados : null)}
            />
            <KpiGrafico label="Clientes con club" value={fmtNum(club.locales)} hint={`de ${fmtNum(activos.length)} activos`} />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ChartCard
                title="Visitas con sello"
                subtitle={porMes ? "por mes" : periodo.dias === 0 ? "últimos 7 días" : `por día · ${sub}`}
                legend={[
                  { label: "Visitas con sello", color: PORTAL.dato, mark: "rect" },
                  { label: "Socios nuevos", color: PORTAL.neutro, mark: "rect" },
                ]}
                table={{ head: ["Período", "Visitas con sello", "Socios nuevos", "Premios"], rows: clubEtiquetas.map((l, i) => [l, String(clubSellos[i]), String(clubSocios[i]), String(clubPremios[i])]) }}
              >
                {sinDatosClub ? (
                  <p className="py-10 text-center text-sm text-slate-600">Todavía no hay visitas con sello en este período.</p>
                ) : (
                  <Columnas
                    labels={clubEtiquetas}
                    etiquetasCortas={clubCortas}
                    series={[
                      { nombre: "Visitas con sello", color: PORTAL.dato, valores: clubSellos },
                      { nombre: "Socios nuevos", color: PORTAL.neutro, valores: clubSocios },
                    ]}
                  />
                )}
              </ChartCard>
            </div>
            <ChartCard
              title="Clientes con más actividad"
              subtitle={`visitas con sello · ${sub}`}
              table={{ head: ["Cliente", "Visitas", "Socios", "Premios"], rows: clubClientes.map((c) => [c.nombre, String(c.visitas), String(c.socios), String(c.premios)]) }}
            >
              <Ranking filas={filasClubClientes} vacio="Todavía no hay clientes con club." />
            </ChartCard>
          </div>
        </section>
      )}

      {/* Los números: cada uno con su tendencia y su variación contra el período anterior. */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <KpiGrafico label="Ingreso recurrente" value={fmtARS(mrr)} hint="abonos activos, hoy" />
        <KpiGrafico label="Clientes activos" value={fmtNum(activos.length)} hint={`${premium} Premium · ${base} Base`} />
        <KpiGrafico
          label="Toques del cartel"
          value={fmtNum(tapsTotal)}
          hint={`${fmtNum(tapsResumen.nfc)} NFC · ${fmtNum(tapsResumen.qr)} QR`}
          serie={sinDatosTaps ? undefined : tapsSerie}
          delta={variacion(tapsTotal, tapsAnterior ? tapsAnterior.nfc + tapsAnterior.qr : null)}
        />
        <KpiGrafico label="Reseñas nuevas" value={fmtNum(resenasNuevas)} hint="dato mensual, no diario" serie={nuevasPorMes} />
        <KpiGrafico
          label="Reseñas negativas"
          value={fmtNum(resenasResumen.negativas)}
          hint={conResenasDetalle ? "3★ o menos" : "se activa al conectar Google"}
        />
        <KpiGrafico label="Calificación de la cartera" value={`${fmtDec(ratingCartera, 2)} ★`} hint="promedio en Google, hoy" />
      </div>

      {/* Toques: la serie en el tiempo y de dónde vienen. */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChartCard
            title="Toques de los carteles"
            subtitle={porMes ? "por mes" : periodo.dias === 0 ? "últimos 7 días" : `por día · ${sub}`}
            legend={[
              { label: "NFC", color: PORTAL.dato, mark: "rect" },
              { label: "QR", color: PORTAL.neutro, mark: "rect" },
            ]}
            table={{ head: ["Período", "NFC", "QR", "Total"], rows: tapLabels.map((l, i) => [l, String(tapNfc[i]), String(tapQr[i]), String(tapsSerie[i])]) }}
          >
            {sinDatosTaps ? (
              <p className="py-10 text-center text-sm text-slate-600">Todavía no hay toques en este período.</p>
            ) : (
              <Columnas
                labels={tapLabels}
                etiquetasCortas={tapCortas}
                series={[
                  { nombre: "NFC", color: PORTAL.dato, valores: tapNfc },
                  { nombre: "QR", color: PORTAL.neutro, valores: tapQr },
                ]}
              />
            )}
          </ChartCard>
        </div>
        <ChartCard
          title="Cómo llegan"
          subtitle={`toques · ${sub}`}
          table={{ head: ["Vía", "Toques"], rows: [["NFC", String(tapsResumen.nfc)], ["QR", String(tapsResumen.qr)]] }}
        >
          <Anillo
            partes={[
              { label: "NFC", valor: tapsResumen.nfc, color: PORTAL.dato },
              { label: "QR", valor: tapsResumen.qr, color: PORTAL.neutro },
            ]}
            centroValor={fmtNum(tapsTotal)}
            centroTexto="toques"
          />
          {!sinDatosTaps && (
            <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-[#EEF0F3] pt-4 text-[13px]">
              <div>
                <dt className="text-slate-600">{porMes ? "Promedio por mes" : "Promedio por día"}</dt>
                <dd className="mt-0.5 text-lg font-medium tabular-nums text-slate-900">{fmtDec(tapsSerie.reduce((a, b) => a + b, 0) / Math.max(tapsSerie.length, 1), 1)}</dd>
              </div>
              <div>
                <dt className="text-slate-600">{porMes ? "Mes más fuerte" : "Día más fuerte"}</dt>
                <dd className="mt-0.5 text-lg font-medium tabular-nums text-slate-900">{tapCortas[tapsSerie.indexOf(Math.max(...tapsSerie))]}</dd>
              </div>
            </dl>
          )}
        </ChartCard>
      </div>

      {/* Reseñas. */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <ChartCard
          title="Reseñas por estrellas"
          subtitle={sub}
          table={{ head: ["Estrellas", "Reseñas"], rows: estrellas.map((f) => [f.label, String(f.valor)]) }}
        >
          {resenasResumen.total === 0 ? (
            <p className="text-sm text-slate-600">
              {conResenasDetalle ? "No hay reseñas cargadas en este período." : "Se llena cuando cada cliente conecta su Google desde el portal."}
            </p>
          ) : (
            <Ranking filas={estrellas} />
          )}
        </ChartCard>
        <ChartCard
          title="Reseñas totales de la cartera"
          subtitle="acumuladas, mes a mes"
          table={{ head: ["Mes", "Reseñas"], rows: etiquetasMes.map((m, i) => [m, String(totalPorMes[i])]) }}
        >
          {mesesTodos.length < 2 ? (
            <p className="py-10 text-center text-sm text-slate-600">Hace falta más de un mes de datos para dibujar la evolución.</p>
          ) : (
            <LineChart labels={etiquetasCortasMes} values={totalPorMes} color={PORTAL.dato} />
          )}
        </ChartCard>
        <ChartCard
          title={conVisitas ? "Vistas al perfil" : "Reseñas nuevas por mes"}
          subtitle={conVisitas ? "mes a mes, toda la cartera" : "mes a mes, toda la cartera"}
          table={{
            head: ["Mes", conVisitas ? "Vistas" : "Reseñas nuevas"],
            rows: etiquetasMes.map((m, i) => [m, String(conVisitas ? visitasPorMes[i] : nuevasPorMes[i])]),
          }}
        >
          {mesesTodos.length < 2 ? (
            <p className="py-10 text-center text-sm text-slate-600">Hace falta más de un mes de datos para dibujar la evolución.</p>
          ) : (
            <Columnas
              labels={etiquetasMes}
              etiquetasCortas={etiquetasCortasMes}
              series={[{ nombre: conVisitas ? "Vistas" : "Reseñas nuevas", color: PORTAL.dato, valores: conVisitas ? visitasPorMes : nuevasPorMes }]}
            />
          )}
        </ChartCard>
      </div>

      {/* La cartera: quién es quién. */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <ChartCard
          title="Clientes por plan"
          subtitle="activos, hoy"
          table={{ head: ["Plan", "Clientes"], rows: [["Premium", String(premium)], ["Base", String(base)]] }}
        >
          <Anillo
            partes={[
              { label: "Premium", valor: premium, color: PORTAL.dato },
              { label: "Base", valor: base, color: PORTAL.neutro },
            ]}
            centroValor={fmtNum(activos.length)}
            centroTexto="activos"
          />
        </ChartCard>
        <ChartCard
          title="Clientes por rubro"
          subtitle="activos, hoy"
          table={{ head: ["Rubro", "Clientes"], rows: rubrosFilas.map((f) => [f.label, String(f.valor)]) }}
        >
          <Ranking filas={rubrosFilas} vacio="Todavía no hay clientes activos." />
        </ChartCard>
        <ChartCard
          title="Clientes por calificación"
          subtitle="promedio en Google, hoy"
          table={{ head: ["Calificación", "Clientes"], rows: tramos.map((f) => [f.label, String(f.valor)]) }}
        >
          <Ranking filas={tramos} vacio="Todavía no hay calificaciones." />
        </ChartCard>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChartCard
            title="Clientes con más toques"
            subtitle={sub}
            table={{ head: ["Cliente", "Toques"], rows: tapsClientes.map((c) => [c.nombre, String(c.taps)]) }}
          >
            <Ranking
              filas={tapsClientes.map((c) => ({ label: c.nombre, valor: c.taps, href: `/admin/clientes/${c.comercioId}` }))}
              vacio="Todavía no hay toques en este período."
            />
          </ChartCard>
        </div>
        <ChartCard
          title="Estado de la cartera"
          subtitle="todos los clientes"
          table={{ head: ["Estado", "Clientes"], rows: porEstado.map((x) => [x.e, String(x.n)]) }}
        >
          <Ranking
            filas={porEstado.map((x) => ({ label: x.e.charAt(0).toUpperCase() + x.e.slice(1), valor: x.n, color: x.e === "activo" ? PORTAL.dato : PORTAL.neutro }))}
          />
        </ChartCard>
      </div>

      {/* Detalle por cliente: nada de arriba se filtra por plan — acá se
          puede discriminar el dato de cada uno individualmente. */}
      <h2 className="mb-3 mt-8 text-sm font-semibold text-slate-900">Detalle por cliente</h2>
      <Card className="overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E4E6EA] text-left text-xs text-slate-600">
              <th className="px-4 py-3 font-medium">Negocio</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 font-medium">Rating</th>
              <th className="px-4 py-3 font-medium">Vistas al perfil</th>
              <th className="px-4 py-3 font-medium">Reseñas (histórico)</th>
            </tr>
          </thead>
          <tbody>
            {clientes.map((c) => (
              <Row key={c.id} c={c} visitas={conVisitas ? (visitasPorCliente.get(c.id) ?? 0) : null} />
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function Row({ c, visitas }: { c: Cliente; visitas: number | null }) {
  const m = metricaActual(c);
  return (
    <tr className="border-b border-[#EEF0F3] last:border-0 hover:bg-slate-50">
      <td className="px-4 py-3">
        <Link
          href={`/admin/clientes/${c.id}`}
          className="font-medium text-slate-900 hover:text-[#1F4E80]"
        >
          {c.nombre}
        </Link>
        <div className="text-xs text-slate-600">
          {c.rubro} · {c.zona}
        </div>
      </td>
      <td className="px-4 py-3">
        <PlanBadge plan={c.plan} />
      </td>
      <td className="px-4 py-3">
        <EstadoBadge estado={c.estado} />
      </td>
      <td className="px-4 py-3">
        {m ? <Stars rating={m.ratingPromedio} /> : "—"}
      </td>
      <td className="px-4 py-3 font-medium tabular-nums text-slate-700">
        {c.estado === "activo" && visitas !== null ? fmtNum(visitas) : "—"}
      </td>
      <td className="px-4 py-3">
        <Sparkline values={c.historico.map((h) => h.resenasTotal)} />
      </td>
    </tr>
  );
}
