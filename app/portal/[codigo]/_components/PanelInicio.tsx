import type { Cambio } from "@/lib/comparar-periodos";
import type { SerieDiaria } from "@/lib/db/serie";
import PulsoChart, { type SeriePulso } from "@/components/portal/graficos/PulsoChart";
import Sparkline from "@/components/portal/graficos/Sparkline";
import AnilloCalificacion from "@/components/portal/graficos/AnilloCalificacion";
import BarrasSemana from "@/components/portal/graficos/BarrasSemana";
import Embudo from "@/components/portal/graficos/Embudo";
import { SERIE } from "@/components/portal/graficos/colores";

// Inicio del portal para quien tiene el club (solo o junto con las reseñas): un vistazo que
// ordena la información de lo más urgente a lo más general: lo que hay que hacer, lo de hoy y
// cómo viene el mes contra el anterior. Quien tiene solo reseñas conserva su Resumen de siempre.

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

/** Cómo cambió contra el período anterior. Sin dato con qué comparar, un guion (DESIGN.md §2). */
function Variacion({ c, oscuro = false, sinDato = "sin período anterior" }: { c: Cambio | null; oscuro?: boolean; sinDato?: string }) {
  if (!c) return <span className={oscuro ? "text-[#8A97A8]" : "text-slate-500"}>— {sinDato}</span>;
  const flecha = c.dir === "up" ? "▲" : c.dir === "down" ? "▼" : "→";
  const color =
    c.dir === "flat"
      ? oscuro ? "text-[#A9B4C2]" : "text-slate-600"
      : c.bueno
        ? oscuro ? "font-semibold text-[#6FE0B1]" : "font-semibold text-[#0B5E40]"
        : oscuro ? "font-semibold text-[#FFB07A]" : "font-semibold text-[#8A3F00]";
  return (
    <span className={color}>
      {flecha} {c.texto}
    </span>
  );
}

/** Suma corrida de lo nuevo de cada día, partiendo de la base que había al empezar: la curva del total de socios. */
function acumulado(nuevos: number[], base: number): number[] {
  let t = Math.max(0, base);
  return nuevos.map((n) => (t += n));
}

function fechaDeHoy(): string {
  const t = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Cordoba" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function Tarjeta({ titulo, sub, ir, children }: { titulo: string; sub?: string; ir?: { href: string; texto: string }; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#E4E6EA] bg-white p-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">{titulo}</h2>
          {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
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

type Kpi = { clave: string; etiqueta: string; valor: string; detalle: React.ReactNode; spark?: { valores: number[]; color: string } };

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
  const oscuro = SERIE.oscuro;

  // Lo de hoy, en una sola línea: un dato por servicio, sin una tira aparte.
  const hoy = [
    club && `${club.hoy.visitas} visita${club.hoy.visitas === 1 ? "" : "s"} con sello`,
    club && `${club.hoy.canjes} premio${club.hoy.canjes === 1 ? "" : "s"} entregado${club.hoy.canjes === 1 ? "" : "s"}`,
    club && `${club.hoy.nuevos} socio${club.hoy.nuevos === 1 ? "" : "s"} nuevo${club.hoy.nuevos === 1 ? "" : "s"}`,
    pagina && `${pagina.visitasHoy} visita${pagina.visitasHoy === 1 ? "" : "s"} a Connect`,
    resenas && resenas.hoy !== null && `${resenas.hoy} reseña${resenas.hoy === 1 ? "" : "s"} nueva${resenas.hoy === 1 ? "" : "s"}`,
  ].filter(Boolean) as string[];

  // Las cifras que van arriba: cuatro como mucho, las que corresponden a lo que el local tiene contratado.
  const kpis: Kpi[] = [];
  if (club) {
    kpis.push({
      clave: "sellos",
      etiqueta: "Visitas con sello",
      valor: String(club.visitas30d),
      detalle: <Variacion c={club.cambios.visitas} oscuro />,
      spark: serie ? { valores: serie.sellos, color: oscuro[0] } : undefined,
    });
    kpis.push({
      clave: "socios",
      etiqueta: "Socios",
      valor: String(club.socios),
      detalle: <span className="text-[#A9B4C2]">{club.nuevos30d} nuevos en 30 días</span>,
      spark: serie ? { valores: acumulado(serie.socios, club.socios - club.nuevos30d), color: "#A9B4C2" } : undefined,
    });
  }
  if (pagina) {
    kpis.push({
      clave: "pagina",
      etiqueta: "Visitas a Connect",
      valor: String(pagina.visitas30d),
      detalle: <Variacion c={pagina.cambios.visitas} oscuro />,
      spark: serie ? { valores: serie.paginas, color: oscuro[2] } : undefined,
    });
  }
  if (resenas && kpis.length < 4) {
    kpis.push({
      clave: "resenas",
      etiqueta: "Reseñas del mes",
      valor: String(resenas.nuevasMes),
      detalle: <span className="text-[#A9B4C2]">{resenas.nuevasMesPasado !== null ? `El mes pasado fueron ${resenas.nuevasMesPasado}` : "Mes en curso"}</span>,
    });
  }

  // Las series del gráfico: el color sigue a la serie y es siempre el mismo.
  const series: SeriePulso[] = [];
  if (serie) {
    if (club) series.push({ id: "sellos", nombre: "Visitas con sello", color: oscuro[0], valores: serie.sellos });
    if (serie.toques.some((v) => v > 0)) series.push({ id: "toques", nombre: "Toques a tus carteles", color: oscuro[1], valores: serie.toques });
    if (pagina) series.push({ id: "paginas", nombre: "Visitas a Connect", color: oscuro[2], valores: serie.paginas });
  }

  return (
    <div className="space-y-6">
      {/* Héroe: lo más importante de un vistazo, con el pulso de los últimos 30 días. */}
      <section
        aria-label="Resumen"
        className="relative overflow-hidden rounded-3xl p-6 text-white sm:p-8"
        style={{ background: "radial-gradient(900px 340px at 88% -12%, rgba(51,140,237,0.30), transparent 62%), radial-gradient(600px 300px at -8% 112%, rgba(0,168,136,0.16), transparent 60%), #151A22" }}
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7E8A99]">{fechaDeHoy()}</p>
        <h2 className="mt-1.5 text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">Así viene {nombreLocal}</h2>
        {hoy.length > 0 && (
          <p className="mt-2 text-[13px] text-[#A9B4C2]">
            <span className="font-semibold text-white">Hoy</span> · {hoy.join(" · ")}
          </p>
        )}

        {kpis.length > 0 && (
          <div className="mt-7 grid grid-cols-2 gap-y-7 lg:grid-cols-4">
            {kpis.map((k, i) => (
              <div key={k.clave} className={`min-w-0 pr-4 ${i > 0 ? "lg:border-l lg:border-white/10 lg:pl-6" : ""} ${i % 2 === 1 ? "border-l border-white/10 pl-5 lg:pl-6" : ""}`}>
                <p className="min-h-[2.6em] text-[10.5px] font-semibold uppercase leading-[1.3] tracking-[0.09em] text-[#8A97A8] sm:min-h-0 sm:text-[11px]">{k.etiqueta}</p>
                <div className="mt-2 flex flex-col items-start gap-2.5 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
                  <span className="text-[38px] font-semibold leading-none tracking-tight tabular-nums">{k.valor}</span>
                  {k.spark && <Sparkline valores={k.spark.valores} color={k.spark.color} tema="oscuro" ancho={84} alto={32} />}
                </div>
                <p className="mt-2 text-xs">{k.detalle}</p>
              </div>
            ))}
          </div>
        )}

        {series.length > 0 && (
          <div className="mt-8 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4 sm:p-5">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold">Pulso de los últimos 30 días</h3>
              <span className="text-xs text-[#7E8A99]">Pasá el mouse o el dedo por el gráfico</span>
            </div>
            <PulsoChart dias={serie!.dias} series={series} tema="oscuro" />
          </div>
        )}
      </section>

      {/* Debajo: una tarjeta por lo que importa, cada una con su gráfico. */}
      <div className="grid gap-5 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        {resenas && (
          <Tarjeta titulo="Calificación en Google" sub="Que te elijan" ir={{ href: "#rating", texto: "Detalle" }}>
            <AnilloCalificacion
              valor={resenas.calificacion}
              total={resenas.totalResenas}
              detalle={<Variacion c={resenas.cambioCalificacion} sinDato="sin mes anterior" />}
            />
            <a
              href="#resenas"
              className={`mt-5 flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-[13px] font-medium ${resenas.pendientes > 0 ? "bg-[#FFF4E8] text-[#8A3F00]" : "bg-[#EAF7F0] text-[#0B5E40]"}`}
            >
              <span>{resenas.pendientes > 0 ? `${resenas.pendientes.toLocaleString("es-AR")} reseña${resenas.pendientes === 1 ? "" : "s"} sin responder` : "Todas las reseñas respondidas"}</span>
              <span aria-hidden>→</span>
            </a>
            <p className="mt-3 text-xs text-slate-500">{resenas.nuevasMes} nuevas este mes · {resenas.toquesMes} toques a los carteles</p>
          </Tarjeta>
        )}

        {club && (
          <Tarjeta titulo="Del toque al socio" sub="Últimos 30 días" ir={{ href: "#seguimiento", texto: "Seguimiento" }}>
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
            <p className="mt-5 text-xs text-slate-500">
              {club.retorno !== "—" ? <><b className="text-slate-800">{club.retorno}</b> de tus socios volvió · </> : null}
              {club.canjes30d} premio{club.canjes30d === 1 ? "" : "s"} entregado{club.canjes30d === 1 ? "" : "s"}
            </p>
          </Tarjeta>
        )}

        {club && (
          <Tarjeta titulo="Tus días fuertes" sub="Visitas con sello por día de la semana">
            <BarrasSemana valores={club.visitasPorDia} />
          </Tarjeta>
        )}

        {pagina && (
          <Tarjeta titulo="Connect" sub="Tu página pública, últimos 30 días" ir={{ href: "#pagina", texto: "Editar" }}>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Clics en botones</dt>
                <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-slate-900">{pagina.clics30d}</dd>
                <dd className="mt-1 text-xs"><Variacion c={pagina.cambios.clics} /></dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Visitas con clic</dt>
                <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-slate-900">{pagina.conClic}</dd>
                <dd className="mt-1 text-xs text-slate-500">Mide interés, no ventas</dd>
              </div>
            </dl>
            <p className="mt-5 text-[13px] text-slate-700">
              {pagina.botonTop ? <>Botón más elegido: <b className="text-slate-900">{pagina.botonTop.etiqueta}</b> ({pagina.botonTop.n})</> : "Todavía sin clics en los botones."}
            </p>
            {pagina.origenes && <p className="mt-1 text-xs text-slate-500">Llegan desde: {pagina.origenes}</p>}
          </Tarjeta>
        )}
      </div>
    </div>
  );
}
