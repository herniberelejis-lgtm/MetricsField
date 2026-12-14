import type { Cambio } from "@/lib/comparar-periodos";
import type { SerieDiaria } from "@/lib/db/serie";
import TiraMetricas, { type CeldaMetrica } from "@/components/portal/TiraMetricas";
import Variacion from "@/components/portal/Variacion";
import BarrasSemana from "@/components/portal/graficos/BarrasSemana";
import Embudo from "@/components/portal/graficos/Embudo";
import { fechaCorta } from "@/components/portal/graficos/colores";
import ChartCard from "@/components/charts/ChartCard";
import Columnas from "@/components/charts/Columnas";
import Ranking, { type FilaRanking } from "@/components/charts/Ranking";
import KpiGrafico from "@/components/charts/KpiGrafico";
import { PORTAL } from "@/lib/palette";
import { fmtMes } from "@/lib/format";

// Inicio del portal para quien tiene el club (solo o junto con las reseñas). Sigue DESIGN.md: tarjetas
// planas con borde de 1px, el celeste de la marca para el dato, métricas en una tira (sin mini-gráficos)
// y un gráfico de línea simple. De arriba hacia abajo: cómo viene cada servicio, cómo evolucionó y
// dónde se pierde la gente. Quien tiene solo reseñas conserva su Resumen de siempre.

export type ResumenResenasInicio = {
  calificacion: number | null;
  cambioCalificacion: Cambio | null;
  totalResenas: number;
  nuevasMes: number;
  /** Reseñas nuevas de todo el mes pasado: referencia, no porcentaje (el mes en curso no está completo). */
  nuevasMesPasado: number | null;
  pendientes: number;
  toquesMes: number;
  /** Null si todavía no hay dato de hoy. */
  hoy: number | null;
  /** Reseñas nuevas y calificación mes a mes (últimos 12 meses con dato). */
  porMes: { mes: string; nuevas: number; rating: number | null }[];
  /** Reseñas detalladas por cantidad de estrellas (1 a 5), o null si todavía no hay detalle. */
  estrellas: number[] | null;
};

export type ResumenClubInicio = {
  socios: number;
  nuevos30d: number;
  visitas30d: number;
  /** Porcentaje ya formateado ("38%") o "—" si todavía no hay base. */
  retorno: string;
  retornoDetalle: string;
  canjes30d: number;
  cercaDelPremio: number;
  enRiesgo: number;
  conCartel: boolean;
  /** Del toque al socio, últimos 30 días. */
  embudo: { toques: number; registros: number; wallet: number };
  /** Visitas con sello por día de la semana (lunes a domingo). */
  visitasPorDia: number[];
  /** Socios según cuántas veces visitaron (1 vez, 2 a 3, 4 a 7, 8 o más). */
  frecuencia: { etiqueta: string; socios: number }[];
  /** Socios por situación: cerca del premio, en riesgo, nuevos, mejores clientes. */
  segmentos: { id: string; etiqueta: string; n: number }[];
  /** Premios más entregados. */
  premiosTop: { nombre: string; canjes: number }[];
  /** Visitas y premios por local (solo si la marca tiene más de uno y ya se registra el local), o null. */
  porLocal: { nombre: string; visitas: number; premios: number }[] | null;
  hoy: { visitas: number; canjes: number; nuevos: number };
  cambios: { visitas: Cambio | null; nuevos: Cambio | null; canjes: Cambio | null };
};

export type ResumenPaginaInicio = {
  publicada: boolean;
  visitasHoy: number;
  visitas30d: number;
  clics30d: number;
  /** Porcentaje ya formateado ("38%") o "—" si todavía no hay visitas. */
  conClic: string;
  cambios: { visitas: Cambio | null; clics: Cambio | null };
  botonTop: { etiqueta: string; n: number } | null;
  /** Visitas por origen, ya redactadas ("Código QR 12 · Instagram 8"). */
  origenes: string;
};

function plural(n: number, uno: string, varios: string): string {
  return `${n.toLocaleString("es-AR")} ${n === 1 ? uno : varios}`;
}

/** Encabezado suelto de una sección: título de 15px y una línea de texto, con sus tarjetas debajo (DESIGN.md §6). */
function Seccion({ titulo, sub, ir, children }: { titulo: string; sub?: string; ir?: { href: string; texto: string }; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-bold text-slate-900">{titulo}</h2>
          {sub && <p className="mt-0.5 text-xs text-slate-600">{sub}</p>}
        </div>
        {ir && (
          <a href={ir.href} className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[#1F4E80] hover:underline">
            {ir.texto} →
          </a>
        )}
      </div>
      {children}
    </section>
  );
}

/** De la variación del portal al formato de los números con gráfico. */
function aDelta(c: Cambio | null): { dir: "up" | "down" | "flat"; text: string; good: boolean } | undefined {
  return c ? { dir: c.dir, text: c.texto, good: c.bueno } : undefined;
}

const corto = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
const num = (n: number) => n.toLocaleString("es-AR");

export default function PanelInicio({
  nombreLocal,
  resenas,
  club,
  pagina,
  serie,
}: {
  nombreLocal: string;
  resenas: ResumenResenasInicio | null;
  club: ResumenClubInicio | null;
  pagina: ResumenPaginaInicio | null;
  serie: SerieDiaria | null;
}) {
  const celdasPagina: CeldaMetrica[] = pagina
    ? [
        { etiqueta: "Visitas a Connect", valor: num(pagina.visitas30d), detalle: <Variacion c={pagina.cambios.visitas} /> },
        { etiqueta: "Clics en botones", valor: num(pagina.clics30d), detalle: <Variacion c={pagina.cambios.clics} /> },
        { etiqueta: "Visitas con clic", valor: pagina.conClic, detalle: "Mide interés, no ventas" },
        { etiqueta: "Visitas de hoy", valor: num(pagina.visitasHoy), detalle: pagina.publicada ? "Página publicada" : "Todavía sin publicar" },
      ]
    : [];

  // Días del gráfico (últimos 30): etiqueta larga para el tooltip y corta para el eje.
  const dias = serie?.dias ?? [];
  const etiquetas = dias.map(fechaCorta);
  const cortas = dias.map(corto);
  const hayDatos = (v: number[] | undefined) => Boolean(v && v.some((x) => x > 0));

  const filasFrecuencia: FilaRanking[] = club ? club.frecuencia.map((f) => ({ label: f.etiqueta, valor: f.socios })) : [];
  // Etiquetas cortas: en una tarjeta angosta "Nuevos de la semana" se cortaba.
  const CORTAS: Record<string, string> = { cerca: "Cerca del premio", riesgo: "En riesgo", nuevos: "Nuevos", mejores: "Mejores clientes" };
  const filasSegmentos: FilaRanking[] = club
    ? club.segmentos.map((x) => ({ label: CORTAS[x.id] ?? x.etiqueta, valor: x.n, href: "#seguimiento" }))
    : [];
  const filasPremios: FilaRanking[] = club ? club.premiosTop.map((x) => ({ label: x.nombre, valor: x.canjes })) : [];
  const filasLocales: FilaRanking[] =
    club?.porLocal
      ? [...club.porLocal]
          .sort((a, b) => b.visitas - a.visitas)
          .map((l) => ({ label: l.nombre, valor: l.visitas, texto: `${num(l.visitas)} · ${num(l.premios)} ${l.premios === 1 ? "premio" : "premios"}` }))
      : [];

  const etiquetasMes = resenas?.porMes.map((x) => fmtMes(x.mes)) ?? [];
  const cortasMes = resenas?.porMes.map((x) => `${fmtMes(x.mes).slice(0, 3)} ${x.mes.slice(2, 4)}`) ?? [];
  const nuevasPorMes = resenas?.porMes.map((x) => x.nuevas) ?? [];
  const ratingPorMes = (resenas?.porMes ?? []).map((x) => x.rating).filter((r): r is number => r !== null);
  const filasEstrellas: FilaRanking[] =
    resenas?.estrellas
      ? ([5, 4, 3, 2, 1] as const).map((n) => ({
          label: `${n}★`,
          valor: resenas.estrellas![n - 1],
          color: n <= 2 ? PORTAL.malBarra : n === 3 ? PORTAL.neutro : PORTAL.bienBarra,
        }))
      : [];
  const conEstrellas = filasEstrellas.some((f) => f.valor > 0);

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-[15px] font-bold text-slate-900">Así viene {nombreLocal}</h1>
        <p className="mt-0.5 text-xs text-slate-600">Lo importante de cada servicio, de un vistazo.</p>
      </header>

      {club && (
        <Seccion titulo="Club de clientes" sub="Últimos 30 días contra los 30 anteriores" ir={{ href: "#seguimiento", texto: "Seguimiento" }}>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <KpiGrafico label="Visitas con sello" value={num(club.visitas30d)} hint="últimos 30 días" serie={hayDatos(serie?.sellos) ? serie?.sellos : undefined} delta={aDelta(club.cambios.visitas)} />
            <KpiGrafico label="Socios" value={num(club.socios)} hint={`${plural(club.nuevos30d, "nuevo", "nuevos")} en 30 días`} serie={hayDatos(serie?.socios) ? serie?.socios : undefined} delta={aDelta(club.cambios.nuevos)} />
            <KpiGrafico label="Premios entregados" value={num(club.canjes30d)} hint="últimos 30 días" serie={hayDatos(serie?.premios) ? serie?.premios : undefined} delta={aDelta(club.cambios.canjes)} />
            <KpiGrafico label="Socios que vuelven" value={club.retorno} hint={club.retornoDetalle} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ChartCard
                title="Visitas con sello"
                subtitle="por día · últimos 30 días"
                legend={[
                  { label: "Visitas con sello", color: PORTAL.dato, mark: "rect" },
                  { label: "Socios nuevos", color: PORTAL.neutro, mark: "rect" },
                ]}
                table={{ head: ["Día", "Visitas con sello", "Socios nuevos"], rows: etiquetas.map((l, i) => [l, String(serie?.sellos[i] ?? 0), String(serie?.socios[i] ?? 0)]) }}
              >
                {hayDatos(serie?.sellos) ? (
                  <Columnas
                    labels={etiquetas}
                    etiquetasCortas={cortas}
                    series={[
                      { nombre: "Visitas con sello", color: PORTAL.dato, valores: serie?.sellos ?? [] },
                      { nombre: "Socios nuevos", color: PORTAL.neutro, valores: serie?.socios ?? [] },
                    ]}
                  />
                ) : (
                  <p className="py-10 text-center text-sm text-slate-600">Todavía no hay visitas con sello en los últimos 30 días.</p>
                )}
              </ChartCard>
            </div>
            <ChartCard
              title="Del toque al socio"
              subtitle="últimos 30 días"
              table={{ head: ["Paso", "Personas"], rows: [["Toques al cartel del club", String(club.embudo.toques)], ["Se registraron", String(club.embudo.registros)], ["Guardaron la tarjeta", String(club.embudo.wallet)]] }}
            >
              {club.conCartel || club.embudo.toques > 0 ? (
                <Embudo
                  pasos={[
                    { etiqueta: "Toques al cartel del club", valor: club.embudo.toques },
                    { etiqueta: "Se registraron", valor: club.embudo.registros },
                    { etiqueta: "Guardaron la tarjeta", valor: club.embudo.wallet },
                  ]}
                />
              ) : (
                <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía no hay un cartel que lleve al club. Armá uno en Mi club.</p>
              )}
            </ChartCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <ChartCard title="Tus días fuertes" subtitle="visitas por día de la semana" table={{ head: ["Día", "Visitas"], rows: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((d, i) => [d, String(club.visitasPorDia[i] ?? 0)]) }}>
              <BarrasSemana valores={club.visitasPorDia} />
            </ChartCard>
            <ChartCard title="Frecuencia de visita" subtitle="socios por cantidad de visitas" table={{ head: ["Visitas", "Socios"], rows: club.frecuencia.map((f) => [f.etiqueta, String(f.socios)]) }}>
              <Ranking filas={filasFrecuencia} vacio="Todavía no hay visitas." />
            </ChartCard>
            <ChartCard title="A quiénes hablarles" subtitle="socios por situación" table={{ head: ["Situación", "Socios"], rows: club.segmentos.map((x) => [x.etiqueta, String(x.n)]) }}>
              <Ranking filas={filasSegmentos} vacio="Todavía no hay socios." />
            </ChartCard>
          </div>

          {(filasLocales.length > 0 || filasPremios.length > 0) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {filasLocales.length > 0 && (
                <ChartCard
                  title="Por local"
                  subtitle="visitas con sello · últimos 30 días"
                  table={{ head: ["Local", "Visitas", "Premios"], rows: (club.porLocal ?? []).map((l) => [l.nombre, String(l.visitas), String(l.premios)]) }}
                >
                  <Ranking filas={filasLocales} />
                </ChartCard>
              )}
              {filasPremios.length > 0 && (
                <ChartCard title="Premios más entregados" subtitle="últimos 30 días" table={{ head: ["Premio", "Entregas"], rows: club.premiosTop.map((x) => [x.nombre, String(x.canjes)]) }}>
                  <Ranking filas={filasPremios} />
                </ChartCard>
              )}
            </div>
          )}
        </Seccion>
      )}

      {resenas && (
        <Seccion titulo="Reseñas en Google" sub="Que te elijan" ir={{ href: "#rating", texto: "Detalle" }}>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <KpiGrafico
              label="Calificación en Google"
              value={resenas.calificacion === null ? "—" : `${resenas.calificacion.toFixed(1).replace(".", ",")} ★`}
              hint="promedio hoy"
              serie={ratingPorMes.length > 1 ? ratingPorMes : undefined}
              delta={aDelta(resenas.cambioCalificacion)}
            />
            <KpiGrafico
              label="Reseñas del mes"
              value={num(resenas.nuevasMes)}
              hint={resenas.nuevasMesPasado !== null ? `El mes pasado fueron ${resenas.nuevasMesPasado}` : "Mes en curso"}
              serie={nuevasPorMes.length > 1 ? nuevasPorMes : undefined}
            />
            <KpiGrafico label="Sin responder" value={num(resenas.pendientes)} hint={resenas.pendientes > 0 ? "Respondelas desde Reseñas" : "Todas respondidas"} />
            <KpiGrafico label="Toques a los carteles" value={num(resenas.toquesMes)} hint="este mes" serie={hayDatos(serie?.toques) ? serie?.toques : undefined} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className={conEstrellas ? "lg:col-span-2" : "lg:col-span-3"}>
              <ChartCard
                title="Reseñas nuevas por mes"
                subtitle="últimos meses con dato"
                table={{ head: ["Mes", "Reseñas nuevas", "Calificación"], rows: (resenas.porMes ?? []).map((x, i) => [etiquetasMes[i], String(x.nuevas), x.rating === null ? "—" : x.rating.toFixed(1).replace(".", ",")]) }}
              >
                {nuevasPorMes.some((v) => v > 0) ? (
                  <Columnas labels={etiquetasMes} etiquetasCortas={cortasMes} series={[{ nombre: "Reseñas nuevas", color: PORTAL.dato, valores: nuevasPorMes }]} />
                ) : (
                  <p className="py-10 text-center text-sm text-slate-600">Todavía no hay meses con reseñas nuevas para mostrar.</p>
                )}
              </ChartCard>
            </div>
            {conEstrellas && (
              <ChartCard title="Por estrellas" subtitle="reseñas con detalle" table={{ head: ["Estrellas", "Reseñas"], rows: filasEstrellas.map((f) => [f.label, String(f.valor)]) }}>
                <Ranking filas={filasEstrellas} />
              </ChartCard>
            )}
          </div>

          {hayDatos(serie?.toques) && (
            <ChartCard
              title="Toques a tus carteles"
              subtitle="por día · últimos 30 días"
              table={{ head: ["Día", "Toques"], rows: etiquetas.map((l, i) => [l, String(serie?.toques[i] ?? 0)]) }}
            >
              <Columnas labels={etiquetas} etiquetasCortas={cortas} series={[{ nombre: "Toques", color: PORTAL.dato, valores: serie?.toques ?? [] }]} />
            </ChartCard>
          )}
        </Seccion>
      )}

      {pagina && (
        <Seccion titulo="Connect" sub="Tu página pública, últimos 30 días" ir={{ href: "#pagina", texto: "Editar" }}>
          <TiraMetricas etiqueta="Connect" celdas={celdasPagina} />
          {(pagina.botonTop || pagina.origenes) && (
            <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-[13px] text-slate-700">
              {pagina.botonTop ? (
                <>
                  Botón más elegido: <b className="text-slate-900">{pagina.botonTop.etiqueta}</b> ({pagina.botonTop.n}).{" "}
                </>
              ) : (
                "Todavía sin clics en los botones. "
              )}
              {pagina.origenes && <>Llegan desde: {pagina.origenes}.</>}
            </p>
          )}
          {serie && hayDatos(serie.paginas) && (
            <ChartCard title="Visitas a Connect" subtitle="por día · últimos 30 días" table={{ head: ["Día", "Visitas"], rows: etiquetas.map((l, i) => [l, String(serie.paginas[i] ?? 0)]) }}>
              <Columnas labels={etiquetas} etiquetasCortas={cortas} series={[{ nombre: "Visitas", color: PORTAL.dato, valores: serie.paginas }]} />
            </ChartCard>
          )}
        </Seccion>
      )}
    </div>
  );
}
