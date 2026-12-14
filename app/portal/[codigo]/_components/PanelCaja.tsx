import { Card } from "@/components/ui";
import CajaCanje from "@/components/portal/CajaCanje";
import CajaSellos from "@/components/portal/CajaSellos";
import CajaMovimientos, { type FilaVista } from "@/components/portal/CajaMovimientos";
import PremiosEntregados from "@/components/portal/PremiosEntregados";
import type { FilaMovimientoCaja, PremioEntregado } from "@/lib/db/loyalty";
import { MAX_CANJES_LOCAL_DIA, MAX_CANJES_SOCIO_DIA, MAX_SELLOS_LOCAL_DIA, MAX_SELLOS_SOCIO_DIA, RECHAZOS_ALERTA_HORA, puedeDeshacer } from "@/lib/loyalty-caja";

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
  premiosEntregados,
  inicioDelDia,
  migracionPendiente,
  pv,
  rechazosHora,
  identificado,
  esDuena,
  localActual,
  nombresLocales,
}: {
  codigoAcceso: string;
  comercioId: string;
  movimientos: FilaMovimientoCaja[];
  /** Premios que se entregaron, en su propio registro: no se mezclan con las compras del día. */
  premiosEntregados: PremioEntregado[];
  inicioDelDia: number;
  migracionPendiente: boolean;
  pv: number;
  rechazosHora: number;
  /** true si el portal pide ingreso con Google: cada movimiento queda a nombre de una persona. */
  identificado: boolean;
  /** La dueña o el dueño (no un empleado): es quien puede deshacer un premio entregado por error. */
  esDuena: boolean;
  /** Nombre del local en el que se está operando (solo si la marca tiene más de uno). */
  localActual?: string | null;
  /** id de local → nombre, para mostrar dónde se hizo cada movimiento. */
  nombresLocales?: Record<string, string>;
}) {
  const ahora = Date.now();
  const filas: FilaVista[] = movimientos.map((m) => ({
    id: m.id,
    hora: hora(m.creadoEn),
    socio: m.socio,
    texto:
      m.motivo === "compra"
        ? `Sumó ${Math.round(m.delta / pv)} ${Math.round(m.delta / pv) === 1 ? "sello" : "sellos"} por compra`
        : `Ajuste: ${m.delta < 0 ? "restó" : "sumó"} ${Math.round(Math.abs(m.delta) / pv)}`,
    actor: m.actor,
    local: m.localId ? nombresLocales?.[m.localId] : undefined,
    deshecho: m.deshecho,
    reversible: puedeDeshacer({ id: m.id, motivo: m.motivo, delta: m.delta, creadoEn: m.creadoEn, deshecho: m.deshecho }, ahora, inicioDelDia),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[15px] font-bold text-slate-900">Caja</h2>
        {localActual && (
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#EAF1FA] px-3 py-1 text-[12.5px] font-semibold text-[#1F4E80]">
            Estás operando en: {localActual}
          </p>
        )}
        <p className="mt-0.5 text-[13px] text-slate-600">Son dos cosas separadas: sellar una compra y canjear un premio, cada una con su escáner. Todo queda registrado con la hora y quién lo hizo.</p>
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
          <h3 className="text-sm font-semibold text-slate-900">Sellar una compra</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">
            Escaneá el QR del socio (o buscalo por nombre) y sumale 1 o 2 sellos por una compra, hasta {MAX_SELLOS_SOCIO_DIA} por día. Acá también confirmás sus misiones.
          </p>
          <CajaSellos codigo={codigoAcceso} comercioId={comercioId} modo="sellar" />
        </Card>
        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Canjear un premio</h3>
          <p className="mb-4 mt-0.5 text-xs text-slate-600">
            Escaneá el QR del socio (o buscalo por nombre) y, si ya le alcanza, entregale el premio. Se le descuenta de la tarjeta y queda registrado a tu nombre.
          </p>
          <CajaSellos codigo={codigoAcceso} comercioId={comercioId} modo="canjear" />
          <details className="mt-5 border-t border-[#EEF0F3] pt-4">
            <summary className="cursor-pointer text-xs font-semibold text-slate-700">¿El cliente te muestra un código de 6 letras?</summary>
            <p className="mb-3 mt-2 text-xs text-slate-600">Es la otra forma de canjear. El código vale 15 minutos y se usa una sola vez.</p>
            <CajaCanje codigo={codigoAcceso} comercioId={comercioId} />
          </details>
        </Card>
      </div>

      <Card variant="glass">
        <h3 className="text-sm font-semibold text-slate-900">Premios entregados</h3>
        <p className="mb-4 mt-0.5 text-xs text-slate-600">Qué premio se dio, a quién, cuándo y quién lo entregó. Es un registro aparte de las compras. Si un premio se entregó por error, la dueña o el dueño puede deshacerlo el mismo día: no se borra nada, se devuelven los sellos.</p>
        <PremiosEntregados premios={premiosEntregados} pv={pv} acciones={{ codigo: codigoAcceso, comercioId, esDuena, inicioDelDia }} nombresLocales={nombresLocales} />
      </Card>

      <Card variant="glass">
        <h3 className="text-sm font-semibold text-slate-900">Compras de hoy</h3>
        <p className="mb-4 mt-0.5 text-xs text-slate-600">Si te equivocaste al sumar, podés deshacerlo hoy. No se borra nada: queda un ajuste que lo compensa.</p>
        <CajaMovimientos codigo={codigoAcceso} comercioId={comercioId} filas={filas} />
      </Card>

      <Card variant="glass">
        <h3 className="text-sm font-semibold text-slate-900">Cómo cuidamos tu caja</h3>
        <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
          <li>Cada operación suma 1 o 2 sellos. Tope por socio: {MAX_SELLOS_SOCIO_DIA} por día. Tope del local: {MAX_SELLOS_LOCAL_DIA} por día.</li>
          <li>Un premio se descuenta de la tarjeta al entregarlo: el mismo QR no sirve para cobrarlo dos veces. Un código de canje sirve una sola vez, solo en tu local, y vence a los 15 minutos. Los códigos inválidos quedan anotados.</li>
          <li>Antes de entregar, la Caja te avisa si es el primer premio del socio, si ya canjeó otros o si algo conviene mirar dos veces (otro premio el mismo día, cuenta recién creada). Tope: {MAX_CANJES_SOCIO_DIA} premios por socio por día y {MAX_CANJES_LOCAL_DIA} por local.</li>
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
