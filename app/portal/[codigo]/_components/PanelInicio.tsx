import type { ReactNode } from "react";
import TiraMetricas from "@/components/portal/TiraMetricas";
import type { Cambio } from "@/lib/comparar-periodos";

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

type Accion = { texto: string; href: string; tono: "urgente" | "atencion" | "info" };

const TONO: Record<Accion["tono"], string> = {
  urgente: "bg-[#FFF4E8] text-[#8A3F00]",
  atencion: "bg-[#FFF4E8] text-[#8A3F00]",
  info: "bg-[#F4F7FB] text-slate-700",
};

/** Cómo cambió contra el período anterior. Sin dato con qué comparar, un guion gris (DESIGN.md §2). */
function Variacion({ c, sinDato = "sin período anterior para comparar" }: { c: Cambio | null; sinDato?: string }) {
  if (!c) return <span className="text-slate-600">— {sinDato}</span>;
  const flecha = c.dir === "up" ? "▲" : c.dir === "down" ? "▼" : "→";
  const color = c.dir === "flat" ? "text-slate-600" : c.bueno ? "font-semibold text-[#0B5E40]" : "font-semibold text-[#8A3F00]";
  return (
    <span className={color}>
      {flecha} {c.texto}
    </span>
  );
}

function Seccion({ titulo, sub, ir, children }: { titulo: string; sub: string; ir?: { href: string; texto: string }; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
          <p className="text-xs text-slate-600">{sub}</p>
        </div>
        {ir && (
          <a href={ir.href} className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#1F4E80] hover:underline">
            {ir.texto} →
          </a>
        )}
      </div>
      {children}
    </section>
  );
}

function fechaDeHoy(): string {
  const t = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Cordoba" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function PanelInicio({
  nombreLocal,
  resenas,
  club,
  pagina,
}: {
  nombreLocal: string;
  resenas: ResumenResenasInicio | null;
  club: ResumenClubInicio | null;
  pagina: ResumenPaginaInicio | null;
}) {
  const acciones: Accion[] = [];
  if (resenas && resenas.pendientes > 0) {
    acciones.push({
      texto: `${resenas.pendientes} reseña${resenas.pendientes === 1 ? "" : "s"} esperando tu respuesta`,
      href: "#resenas",
      tono: "urgente",
    });
  }
  if (club && club.enRiesgo > 0) {
    acciones.push({
      texto: `${club.enRiesgo} cliente${club.enRiesgo === 1 ? "" : "s"} que venían seguido no vuelven hace más de 30 días`,
      href: "#seguimiento",
      tono: "atencion",
    });
  }
  if (club && club.cercaDelPremio > 0) {
    acciones.push({
      texto: `${club.cercaDelPremio} cliente${club.cercaDelPremio === 1 ? "" : "s"} a uno o dos sellos de su premio: buen momento para avisarles`,
      href: "#seguimiento",
      tono: "info",
    });
  }
  if (pagina && !pagina.publicada) {
    acciones.push({ texto: "Tu página de menú y links todavía no está publicada", href: "#pagina", tono: "atencion" });
  }
  if (club && !club.conCartel) {
    acciones.push({ texto: "Todavía no hay un cartel que lleve al club: armá uno en Tarjeta del club", href: "#tarjeta", tono: "info" });
  }

  const celdasHoy = [
    ...(club
      ? [
          { etiqueta: "Visitas con sello", valor: String(club.hoy.visitas) },
          { etiqueta: "Premios entregados", valor: String(club.hoy.canjes) },
          { etiqueta: "Socios nuevos", valor: String(club.hoy.nuevos) },
        ]
      : []),
    ...(pagina ? [{ etiqueta: "Visitas a tu página", valor: String(pagina.visitasHoy) }] : []),
    ...(resenas ? [{ etiqueta: "Reseñas nuevas", valor: resenas.hoy !== null ? String(resenas.hoy) : "—", detalle: resenas.hoy === null ? "Todavía sin dato de hoy" : undefined }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Así viene {nombreLocal}</h1>
        <p className="mt-0.5 text-sm text-slate-600">{fechaDeHoy()}</p>
      </div>

      {/* 1. Lo que pide una acción: arriba de todo. */}
      <section className="space-y-2" aria-label="Para hoy">
        <h2 className="text-base font-semibold text-slate-900">Para hoy</h2>
        {acciones.length === 0 ? (
          <p className="rounded-xl bg-[#EAF7F0] px-4 py-3 text-sm text-[#0B5E40]">Todo al día: no hay nada urgente.</p>
        ) : (
          <ul className="space-y-2">
            {acciones.map((a) => (
              <li key={a.texto}>
                <a href={a.href} className={`flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium ${TONO[a.tono]}`}>
                  <span>{a.texto}</span>
                  <span aria-hidden>→</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 2. Lo de hoy. */}
      {celdasHoy.length > 0 && (
        <Seccion titulo="Hoy" sub="Desde la medianoche.">
          <TiraMetricas etiqueta="Hoy" celdas={celdasHoy} />
        </Seccion>
      )}

      {/* 3. El mes contra el anterior, un servicio por vez. */}
      {club && (
        <Seccion titulo="Club de clientes" sub="Que vuelvan. Últimos 30 días contra los 30 anteriores." ir={{ href: "#clientes", texto: "Ver los clientes" }}>
          <TiraMetricas
            etiqueta="Club de clientes"
            celdas={[
              {
                etiqueta: "Socios",
                valor: String(club.socios),
                detalle: (
                  <>
                    <span className="block">{club.nuevos30d} nuevos en 30 días</span>
                    <Variacion c={club.cambios.nuevos} />
                  </>
                ),
              },
              {
                etiqueta: "Visitas con sello",
                valor: String(club.visitas30d),
                detalle: <Variacion c={club.cambios.visitas} />,
              },
              { etiqueta: "Volvieron", valor: club.retorno, detalle: club.retornoDetalle },
              {
                etiqueta: "Premios entregados",
                valor: String(club.canjes30d),
                detalle: <Variacion c={club.cambios.canjes} />,
              },
            ]}
          />
        </Seccion>
      )}

      {pagina && (
        <Seccion titulo="Menú y links" sub="Tu página pública. Últimos 30 días contra los 30 anteriores." ir={{ href: "#pagina", texto: "Editar mi página" }}>
          <TiraMetricas
            etiqueta="Menú y links"
            celdas={[
              { etiqueta: "Visitas a tu página", valor: String(pagina.visitas30d), detalle: <Variacion c={pagina.cambios.visitas} /> },
              { etiqueta: "Clics en botones", valor: String(pagina.clics30d), detalle: <Variacion c={pagina.cambios.clics} /> },
              { etiqueta: "Visitas con clic", valor: pagina.conClic, detalle: "Mide interés, no ventas" },
              {
                etiqueta: "Botón más elegido",
                valor: pagina.botonTop ? String(pagina.botonTop.n) : "—",
                detalle: pagina.botonTop ? pagina.botonTop.etiqueta : "Todavía sin clics",
              },
            ]}
          />
          {pagina.origenes && <p className="text-xs text-slate-600">Desde dónde llegan: {pagina.origenes}</p>}
        </Seccion>
      )}

      {resenas && (
        <Seccion titulo="Reseñas en Google" sub="Que te elijan. El mes en curso." ir={{ href: "#resumen", texto: "Ver el resumen de reseñas" }}>
          <TiraMetricas
            etiqueta="Reseñas en Google"
            celdas={[
              {
                etiqueta: "Calificación",
                valor: resenas.calificacion !== null ? resenas.calificacion.toFixed(1).replace(".", ",") : "—",
                detalle: (
                  <>
                    <span className="block">{resenas.totalResenas} reseñas en total</span>
                    <Variacion c={resenas.cambioCalificacion} sinDato="sin mes anterior para comparar" />
                  </>
                ),
              },
              {
                etiqueta: "Reseñas nuevas",
                valor: String(resenas.nuevasMes),
                detalle: resenas.nuevasMesPasado !== null ? `El mes pasado fueron ${resenas.nuevasMesPasado}` : undefined,
              },
              { etiqueta: "Toques a los carteles", valor: String(resenas.toquesMes), detalle: "En lo que va del mes" },
              {
                etiqueta: "Sin responder",
                valor: String(resenas.pendientes),
                detalle: resenas.pendientes > 0 ? "Conviene responder hoy" : "Al día",
              },
            ]}
          />
        </Seccion>
      )}
    </div>
  );
}
