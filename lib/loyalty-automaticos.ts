// Lo automático del club: el aviso después de cada sello, el "te extrañamos" de los lunes y el link de
// campaña que regala sellos al registrarse desde un anuncio. Puro y sin base (se testea solo): el envío
// está en lib/loyalty.ts (sello) y lib/loyalty-avisos-envio.ts (te extrañamos); los ajustes de cada
// local, en lib/db/club-ajustes.ts.
//
// Qué se cuida:
//  * El aviso del sello es de servicio (le cuenta al socio qué pasó con SU tarjeta), no publicidad: no
//    pide el consentimiento de promociones, pero sale como mucho uno por socio cada 20 horas, porque
//    Google deja 3 avisos con notificación por tarjeta por día y también los usan el premio listo y
//    los avisos del dueño.
//  * "Te extrañamos" SÍ es publicidad: solo a quien aceptó promociones, con los mismos topes por socio
//    que los avisos del dueño (los aplica la base al registrarlo), y una vez cada 60 días como mucho.
//  * La campaña no puede hacer nacer la tarjeta completa: bienvenida + campaña quedan por debajo de la meta.

import type { EstadoSellos } from "@/lib/loyalty-sellos";
import type { SocioSeguimiento } from "@/lib/loyalty-seguimiento";
import { DIAS_EN_RIESGO } from "@/lib/loyalty-seguimiento";

export type AjustesClub = {
  avisoSello: boolean;
  avisoExtranamos: boolean;
  /** Código del link de campaña (/l/<local>?c=<código>), o null si no hay campaña. */
  campaniaCodigo: string | null;
  /** Sellos de regalo extra para quien se registra desde el link de campaña. */
  campaniaSellos: number;
};

export const AJUSTES_CLUB_POR_DEFECTO: AjustesClub = { avisoSello: false, avisoExtranamos: false, campaniaCodigo: null, campaniaSellos: 0 };

/** Un aviso de sello por socio cada tantas horas, como mucho. */
export const HORAS_ENTRE_AVISOS_SELLO = 20;
/** "Te extrañamos": a quien no viene hace más de DIAS_EN_RIESGO días y menos de esto (más atrás ya no vuelve). */
export const DIAS_EXTRANAMOS_HASTA = 120;
/** Un "te extrañamos" por socio cada tantos días, como mucho. */
export const DIAS_ENTRE_EXTRANAMOS = 60;
/** El segmento con el que el "te extrañamos" queda registrado en avisos_club. Los que empiezan con
 * "auto-" no cuentan para el tope semanal del dueño (no los manda él), pero sí para los topes por socio. */
export const SEGMENTO_EXTRANAMOS = "auto-extranamos";

export function esSegmentoAutomatico(segmento: string): boolean {
  return segmento.startsWith("auto-");
}

const DIA_MS = 24 * 60 * 60 * 1000;

function corto(s: string | null | undefined, max: number): string {
  return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** El aviso que recibe el socio en su tarjeta de Google después de que le cargan un sello (o una misión).
 * El encabezado es el nombre del local; el texto dice cuánto falta, o que ya ganó. */
export function textoAvisoSello(args: {
  nombreComercio: string;
  estado: EstadoSellos;
  saldo: number;
  premio: string | null;
  costoPremio: number | null;
}): { header: string; body: string } {
  const { estado, saldo, costoPremio } = args;
  const header = corto(args.nombreComercio, 40) || "Tu tarjeta";
  const premio = corto(args.premio, 50);
  const para = premio ? ` para ${premio}` : " para tu premio";
  if (estado.completa || (estado.modo === "puntos" && costoPremio !== null && saldo >= costoPremio)) {
    return { header, body: `¡Completaste tu tarjeta! ${premio ? `${premio} te espera` : "Tu premio te espera"}: mostrá tu QR en la caja.` };
  }
  if (estado.modo === "sellos") {
    return { header, body: estado.faltan === 1 ? `¡Sumaste un sello! Te falta 1${para}.` : `¡Sumaste un sello! Te faltan ${estado.faltan}${para}.` };
  }
  if (costoPremio) return { header, body: `¡Sumaste puntos! Tenés ${saldo}: te faltan ${costoPremio - saldo}${para}.` };
  return { header, body: `¡Sumaste puntos! Ya tenés ${saldo}.` };
}

/** El texto del "te extrañamos" (uno por local: el progreso de cada socio ya lo muestra su tarjeta). */
export function textoExtranamos(nombreComercio: string): string {
  const nombre = corto(nombreComercio, 40) || "el local";
  return `Te extrañamos en ${nombre}. Tu tarjeta te espera: pasá y sumá tu próximo sello.`;
}

/** A quiénes les toca el "te extrañamos" hoy: aceptaron promociones, vinieron al menos una vez, hace entre
 * DIAS_EN_RIESGO y DIAS_EXTRANAMOS_HASTA días que no vienen, y no recibieron otro en DIAS_ENTRE_EXTRANAMOS.
 * `ultimoExtranamos` es, por membresía, cuándo recibió el último (ms). Los topes generales por socio los
 * vuelve a aplicar la base al registrar el aviso. */
export function elegiblesExtranamos(socios: SocioSeguimiento[], ultimoExtranamos: Map<string, number>, ahora: number): string[] {
  const out: string[] = [];
  for (const s of socios) {
    if (!s.aceptaPromos || s.visitas < 1 || !s.ultimaVisita) continue;
    const t = new Date(s.ultimaVisita).getTime();
    if (!Number.isFinite(t)) continue;
    const dias = Math.floor((ahora - t) / DIA_MS);
    if (dias <= DIAS_EN_RIESGO || dias > DIAS_EXTRANAMOS_HASTA) continue;
    const ultimo = ultimoExtranamos.get(s.membresiaId);
    if (ultimo !== undefined && ahora - ultimo < DIAS_ENTRE_EXTRANAMOS * DIA_MS) continue;
    out.push(s.membresiaId);
  }
  return out;
}

/** El código de un link de campaña: 2 a 30 letras minúsculas, números o guiones ("instagram", "volante-dic"). */
export function codigoCampaniaValido(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const c = v.trim().toLowerCase();
  return /^[a-z0-9-]{2,30}$/.test(c) ? c : null;
}

/** Sellos extra de la campaña: entero de 1 a 11 que, sumado a la bienvenida, deje la tarjeta sin completar.
 * Devuelve null si no sirve. `meta` = sellos del premio; sin premio cargado se acepta hasta 11. */
export function sellosCampaniaValidos(v: unknown, meta: number, sellosBienvenida: number): number | null {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  if (!Number.isInteger(n) || n < 1 || n > 11) return null;
  if (meta > 0 && sellosBienvenida + n >= meta) return null;
  return n;
}

/** Los sellos de campaña que corresponden a un registro: los de la campaña si el código coincide, o 0. Se
 * recorta para que la tarjeta nunca nazca completa aunque el premio haya cambiado después de armarla. */
export function sellosDeCampania(args: { codigoPedido: unknown; ajustes: AjustesClub; meta: number; sellosBienvenida: number }): number {
  const { ajustes, meta, sellosBienvenida } = args;
  const pedido = codigoCampaniaValido(args.codigoPedido);
  if (!pedido || !ajustes.campaniaCodigo || pedido !== ajustes.campaniaCodigo || ajustes.campaniaSellos <= 0) return 0;
  const tope = meta > 0 ? Math.max(0, meta - 1 - sellosBienvenida) : 11;
  return Math.min(ajustes.campaniaSellos, tope);
}
