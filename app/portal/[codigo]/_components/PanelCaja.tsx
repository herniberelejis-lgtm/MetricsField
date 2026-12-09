import { Card } from "@/components/ui";
import CajaCanje from "@/components/portal/CajaCanje";
import CajaSellos from "@/components/portal/CajaSellos";
import CajaMovimientos, { type FilaVista } from "@/components/portal/CajaMovimientos";
import type { FilaMovimientoCaja } from "@/lib/db/loyalty";
import { MAX_SELLOS_LOCAL_DIA, MAX_SELLOS_SOCIO_DIA, RECHAZOS_ALERTA_HORA, puedeDeshacer } from "@/lib/loyalty-caja";

// Caja: lo que se hace en el mostrador. Es la parte más sensible del club, así que
// la pantalla es chica y explícita: entregar un premio, sumar una compra, y ver y
// corregir lo que pasó hoy. Los topes y los candados los pone el servidor.

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Argentina/Cordoba" });
}

export default function PanelCaja({
  codigoAcceso,
  comercioId,
  movimientos,
  inicioDelDia,
  migracionPendiente,
  pv,
  rechazosHora,
  identificado,
}: {
  codigoAcceso: string;
  comercioId: string;
  movimientos: FilaMovimientoCaja[];
  inicioDelDia: number;
  migracionPendiente: boolean;
  pv: number;
  rechazosHora: number;
  /** true si el portal pide ingreso con Google: cada movimiento queda a nombre de una persona. */
  identificado: boolean;
}) {
  const ahora = Date.now();
  const filas: FilaVista[] = movimientos.map((m) => ({
    id: m.id,
    hora: hora(m.creadoEn),
    socio: m.socio,
    texto:
      m.motivo === "compra"
        ? `Sumó ${Math.round(m.delta / pv)} ${Math.round(m.delta / pv) === 1 ? "sello" : "sellos"} por compra`
        : m.motivo === "canje"
          ? `Canje de premio (${Math.round(Math.abs(m.delta) / pv)} ${Math.round(Math.abs(m.delta) / pv) === 1 ? "sello" : "sellos"})`
          : `Ajuste: ${m.delta < 0 ? "restó" : "sumó"} ${Math.round(Math.abs(m.delta) / pv)}`,
    actor: m.actor,
    deshecho: m.deshecho,
    reversible: puedeDeshacer({ id: m.id, motivo: m.motivo, delta: m.delta, creadoEn: m.creadoEn, deshecho: m.deshecho }, ahora, inicioDelDia),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[15px] font-bold text-slate-900">Caja</h2>
        <p className="mt-0.5 text-[13px] text-slate-600">Escaneá la tarjeta del socio para sumar su compra, o entregá un premio. Todo queda registrado con la hora y quién lo hizo.</p>
      </div>

      {migracionPendiente && (
        <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">
          Falta aplicar una actualización de la base de datos (migración 018). Hasta entonces no se pueden sumar sellos ni deshacer. Avisale al equipo de MetricsField.
        </p>
      )}
      {rechazosHora >= RECHAZOS_ALERTA_HORA && (
        <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">
          En la última hora hubo {rechazosHora} códigos de canje inválidos. Si no fueron errores del equipo, alguien podría estar probando códigos: avisale a MetricsField.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Sumar sellos por una compra</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">
            Escaneá la tarjeta del socio (o buscalo por nombre) y sumale de 1 a 3 sellos. Máximo {MAX_SELLOS_SOCIO_DIA} por socio por día.
          </p>
          <CajaSellos codigo={codigoAcceso} comercioId={comercioId} />
        </Card>
        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Entregar un premio</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">El cliente te muestra un código de 6 letras y números. Vale 15 minutos y se usa una sola vez.</p>
          <CajaCanje codigo={codigoAcceso} comercioId={comercioId} />
        </Card>

      </div>

      <Card variant="glass">
        <h3 className="text-sm font-semibold text-slate-900">Lo que pasó hoy</h3>
        <p className="mb-4 mt-0.5 text-xs text-slate-600">Si te equivocaste al sumar, podés deshacerlo hoy. No se borra nada: queda un ajuste que lo compensa.</p>
        <CajaMovimientos codigo={codigoAcceso} comercioId={comercioId} filas={filas} />
      </Card>

      <Card variant="glass">
        <h3 className="text-sm font-semibold text-slate-900">Cómo cuidamos tu caja</h3>
        <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
          <li>Cada operación suma de 1 a 3 sellos. Tope por socio: {MAX_SELLOS_SOCIO_DIA} por día. Tope del local: {MAX_SELLOS_LOCAL_DIA} por día.</li>
          <li>Un código de canje sirve una sola vez, solo en tu local, y vence a los 15 minutos. Los códigos inválidos quedan anotados.</li>
          <li>Los sellos y los canjes no se editan: un error se corrige con un ajuste. El registro guarda la hora y quién lo hizo.</li>
          <li>El celular de los socios se muestra tapado en esta pantalla.</li>
        </ul>
        {!identificado && (
          <p className="mt-3 rounded-xl bg-[#F4F7FB] px-4 py-3 text-xs text-slate-700">
            Hoy las operaciones quedan a nombre del código del portal. Para saber qué persona hizo cada una, pedile al equipo de MetricsField que active el ingreso con Google para tu equipo.
          </p>
        )}
      </Card>
    </div>
  );
}
