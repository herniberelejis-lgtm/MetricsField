import TiraMetricas from "@/components/portal/TiraMetricas";

// Inicio del portal para quien tiene el club (solo o junto con las reseñas):
// cómo viene cada servicio, y lo que conviene hacer hoy. Quien tiene solo
// reseñas conserva su Resumen de siempre.

export type ResumenResenasInicio = {
  calificacion: number | null;
  totalResenas: number;
  nuevasMes: number;
  pendientes: number;
  toquesMes: number;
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
};

type Accion = { texto: string; href: string };

function Seccion({ titulo, sub, ir, children }: { titulo: string; sub: string; ir: { href: string; texto: string }; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
          <p className="text-xs text-slate-600">{sub}</p>
        </div>
        <a href={ir.href} className="text-xs font-semibold text-[#1F4E80] hover:underline">
          {ir.texto} →
        </a>
      </div>
      {children}
    </section>
  );
}

export default function PanelInicio({
  nombreLocal,
  resenas,
  club,
}: {
  nombreLocal: string;
  resenas: ResumenResenasInicio | null;
  club: ResumenClubInicio | null;
}) {
  const acciones: Accion[] = [];
  if (resenas && resenas.pendientes > 0) {
    acciones.push({
      texto: `${resenas.pendientes} reseña${resenas.pendientes === 1 ? "" : "s"} esperando tu respuesta`,
      href: "#resenas",
    });
  }
  if (club && club.cercaDelPremio > 0) {
    acciones.push({
      texto: `${club.cercaDelPremio} cliente${club.cercaDelPremio === 1 ? "" : "s"} a uno o dos sellos de su premio: es buen momento para avisarles`,
      href: "#seguimiento",
    });
  }
  if (club && club.enRiesgo > 0) {
    acciones.push({
      texto: `${club.enRiesgo} cliente${club.enRiesgo === 1 ? "" : "s"} que venían seguido no vuelven hace más de 30 días`,
      href: "#seguimiento",
    });
  }
  if (club && !club.conCartel) {
    acciones.push({ texto: "Todavía no hay un cartel que lleve al club: armá uno en Tarjeta del club", href: "#tarjeta" });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Así viene {nombreLocal}</h1>
        <p className="mt-0.5 text-sm text-slate-600">
          {resenas && club
            ? "Reseñas en Google y club de clientes, juntos."
            : club
              ? "Tu club de clientes."
              : "Tus reseñas en Google."}
        </p>
      </div>

      {resenas && (
        <Seccion titulo="Reseñas en Google" sub="Que te elijan: lo que pasa con tu ficha." ir={{ href: "#resumen", texto: "Ver el resumen de reseñas" }}>
          <TiraMetricas
            etiqueta="Reseñas en Google"
            celdas={[
              {
                etiqueta: "Calificación",
                valor: resenas.calificacion !== null ? resenas.calificacion.toFixed(1).replace(".", ",") : "—",
                detalle: `${resenas.totalResenas} reseñas en total`,
              },
              { etiqueta: "Reseñas nuevas del mes", valor: String(resenas.nuevasMes) },
              { etiqueta: "Toques al cartel (mes)", valor: String(resenas.toquesMes) },
              {
                etiqueta: "Sin responder",
                valor: String(resenas.pendientes),
                detalle: resenas.pendientes > 0 ? "Conviene responder hoy" : "Al día",
              },
            ]}
          />
        </Seccion>
      )}

      {club && (
        <Seccion titulo="Club de clientes" sub="Que vuelvan: cómo viene tu tarjeta de sellos." ir={{ href: "#caja", texto: "Abrir la Caja" }}>
          <TiraMetricas
            etiqueta="Club de clientes"
            celdas={[
              { etiqueta: "Socios", valor: String(club.socios), detalle: `+${club.nuevos30d} en 30 días` },
              { etiqueta: "Visitas (30 días)", valor: String(club.visitas30d), detalle: "Sellos cargados en la Caja" },
              { etiqueta: "Volvieron", valor: club.retorno, detalle: club.retornoDetalle },
              { etiqueta: "Canjes (30 días)", valor: String(club.canjes30d) },
            ]}
          />
        </Seccion>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Para hoy</h2>
        {acciones.length === 0 ? (
          <p className="rounded-xl border border-[#E4E6EA] bg-white px-4 py-3 text-sm text-slate-600">Nada urgente: todo al día.</p>
        ) : (
          <ul className="divide-y divide-[#EEF0F3] overflow-hidden rounded-xl border border-[#E4E6EA] bg-white">
            {acciones.map((a) => (
              <li key={a.texto}>
                <a href={a.href} className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-slate-800 hover:bg-[#F7F9FC]">
                  <span>{a.texto}</span>
                  <span aria-hidden className="text-slate-400">
                    →
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
