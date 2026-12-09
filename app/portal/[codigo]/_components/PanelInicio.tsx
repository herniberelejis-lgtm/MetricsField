import type { Cambio } from "@/lib/comparar-periodos";
import type { SerieDiaria } from "@/lib/db/serie";
import TiraMetricas, { type CeldaMetrica } from "@/components/portal/TiraMetricas";
import Variacion from "@/components/portal/Variacion";
import SerieInicio, { type SerieElegible } from "@/components/portal/graficos/SerieInicio";
import BarrasSemana from "@/components/portal/graficos/BarrasSemana";
import Embudo from "@/components/portal/graficos/Embudo";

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

function Tarjeta({ titulo, sub, children }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[#E4E6EA] bg-white p-5 sm:p-6">
      <h3 className="text-[15px] font-bold text-slate-900">{titulo}</h3>
      {sub && <p className="mt-0.5 text-xs text-slate-600">{sub}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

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
  const celdasClub: CeldaMetrica[] = club
    ? [
        { etiqueta: "Visitas con sello", valor: club.visitas30d.toLocaleString("es-AR"), detalle: <Variacion c={club.cambios.visitas} /> },
        { etiqueta: "Socios", valor: club.socios.toLocaleString("es-AR"), detalle: `${plural(club.nuevos30d, "nuevo", "nuevos")} en 30 días` },
        { etiqueta: "Premios entregados", valor: club.canjes30d.toLocaleString("es-AR"), detalle: <Variacion c={club.cambios.canjes} /> },
        { etiqueta: "Socios que vuelven", valor: club.retorno, detalle: club.retornoDetalle },
      ]
    : [];

  const celdasResenas: CeldaMetrica[] = resenas
    ? [
        {
          etiqueta: "Calificación en Google",
          valor: resenas.calificacion === null ? "—" : `${resenas.calificacion.toFixed(1).replace(".", ",")} ★`,
          detalle: <Variacion c={resenas.cambioCalificacion} sinDato="sin mes anterior" />,
        },
        {
          etiqueta: "Reseñas del mes",
          valor: resenas.nuevasMes.toLocaleString("es-AR"),
          detalle: resenas.nuevasMesPasado !== null ? `El mes pasado fueron ${resenas.nuevasMesPasado}` : "Mes en curso",
        },
        {
          etiqueta: "Sin responder",
          valor: resenas.pendientes.toLocaleString("es-AR"),
          detalle:
            resenas.pendientes > 0 ? (
              <a href="#resenas" className="font-semibold text-[#8A3F00] hover:underline">
                Responderlas →
              </a>
            ) : (
              <span className="font-semibold text-[#0B5E40]">Todas respondidas</span>
            ),
        },
        { etiqueta: "Toques a los carteles", valor: resenas.toquesMes.toLocaleString("es-AR"), detalle: "Este mes" },
      ]
    : [];

  const celdasPagina: CeldaMetrica[] = pagina
    ? [
        { etiqueta: "Visitas a Connect", valor: pagina.visitas30d.toLocaleString("es-AR"), detalle: <Variacion c={pagina.cambios.visitas} /> },
        { etiqueta: "Clics en botones", valor: pagina.clics30d.toLocaleString("es-AR"), detalle: <Variacion c={pagina.cambios.clics} /> },
        { etiqueta: "Visitas con clic", valor: pagina.conClic, detalle: "Mide interés, no ventas" },
        { etiqueta: "Visitas de hoy", valor: pagina.visitasHoy.toLocaleString("es-AR"), detalle: pagina.publicada ? "Página publicada" : "Todavía sin publicar" },
      ]
    : [];

  // Una pestaña por cosa contratada. El color es siempre el del dato: un gráfico, un tono.
  const series: SerieElegible[] = [];
  if (serie) {
    if (club) {
      series.push({ id: "sellos", etiqueta: "Visitas con sello", titulo: "Visitas con sello por día", valores: serie.sellos });
      series.push({ id: "socios", etiqueta: "Socios nuevos", titulo: "Socios nuevos por día", valores: serie.socios });
    }
    if (serie.toques.some((v) => v > 0)) series.push({ id: "toques", etiqueta: "Toques a carteles", titulo: "Toques a tus carteles por día", valores: serie.toques });
    if (pagina) series.push({ id: "paginas", etiqueta: "Visitas a Connect", titulo: "Visitas a Connect por día", valores: serie.paginas });
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-[15px] font-bold text-slate-900">Así viene {nombreLocal}</h1>
        <p className="mt-0.5 text-xs text-slate-600">Lo importante de cada servicio, de un vistazo.</p>
      </header>

      {club && (
        <Seccion titulo="Club de clientes" sub="Últimos 30 días contra los 30 anteriores" ir={{ href: "#seguimiento", texto: "Seguimiento" }}>
          <TiraMetricas etiqueta="Club de clientes" celdas={celdasClub} />
        </Seccion>
      )}

      {resenas && (
        <Seccion titulo="Reseñas en Google" sub="Que te elijan" ir={{ href: "#rating", texto: "Detalle" }}>
          <TiraMetricas etiqueta="Reseñas en Google" celdas={celdasResenas} />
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
        </Seccion>
      )}

      {serie && series.length > 0 && (
        <Seccion titulo="Cómo evolucionó" sub="Pasá el mouse o el dedo por el gráfico para ver cada día">
          <SerieInicio dias={serie.dias} series={series} />
        </Seccion>
      )}

      {club && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Tarjeta titulo="Del toque al socio" sub="Últimos 30 días">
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
          </Tarjeta>
          <Tarjeta titulo="Tus días fuertes" sub="Visitas con sello por día de la semana">
            <BarrasSemana valores={club.visitasPorDia} />
          </Tarjeta>
        </div>
      )}
    </div>
  );
}
