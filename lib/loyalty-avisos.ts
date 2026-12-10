// Reglas de los avisos del club (promos y novedades que el dueño manda a sus socios por la
// Wallet). Puras y sin base: se testean solas. El envío real está en lib/loyalty-avisos-envio.ts.
//
// Qué se quiere impedir, en orden de gravedad:
//  1. Escribirle publicidad a quien no la aceptó: solo se manda a quien marcó "Quiero recibir
//     promociones" al registrarse (Ley 25.326). Sin esa casilla no hay aviso, con ningún segmento.
//  2. Que el aviso se vuelva spam: pocos por socio, pocos por local, solo de día. Si molesta, el cliente
//     borra el pase y se pierde el canal. Los topes los hace el servidor; la pantalla solo los muestra.
//  3. Que el aviso sea un vehículo de engaño: sin links (en la pantalla bloqueada no se pueden revisar),
//     sin MAYÚSCULAS GRITADAS y sin pedir ni premiar reseñas (Google no permite reseñas incentivadas).
//  4. Que se mande dos veces lo mismo (doble clic, dos pestañas): lo resuelve la base, no la pantalla.

import type { FilaSegmento, IdSegmento, SocioSeguimiento } from "@/lib/loyalty-seguimiento";

export const TEXTO_AVISO_MIN = 8;
/** Entra completo en la pantalla bloqueada del celular. */
export const TEXTO_AVISO_MAX = 110;
/** Promociones que puede recibir UN socio en 30 días. */
export const MAX_AVISOS_SOCIO_30D = 2;
/** Días mínimos entre dos avisos al mismo socio. */
export const DIAS_ENTRE_AVISOS_SOCIO = 7;
/** Avisos que puede mandar UN local en 7 días. Tope de daño si el acceso del portal se filtra. */
export const MAX_AVISOS_LOCAL_7D = 2;
/** Cuánto tiempo queda el aviso a la vista en el pase. */
export const VIGENCIA_AVISO_DIAS = 7;
/** Hora de Córdoba en la que se puede mandar (de 9:00 a 20:59). */
export const HORA_DESDE = 9;
export const HORA_HASTA = 21;

export type SegmentoAviso = "todos" | IdSegmento;

export const SEGMENTOS_AVISO: { id: SegmentoAviso; titulo: string; descripcion: string }[] = [
  { id: "todos", titulo: "Todos los que aceptaron promociones", descripcion: "Cualquier socio del club que marcó la casilla de promociones." },
  { id: "cerca", titulo: "Cerca del premio", descripcion: "Les faltan 1 o 2 sellos para el premio." },
  { id: "riesgo", titulo: "En riesgo", descripcion: "Venían seguido y hace más de 30 días que no pasan." },
  { id: "nuevos", titulo: "Nuevos de la semana", descripcion: "Se sumaron en los últimos 7 días." },
  { id: "mejores", titulo: "Mejores clientes", descripcion: "Ocho visitas o más." },
];

export function segmentoAvisoValido(v: unknown): SegmentoAviso | null {
  return SEGMENTOS_AVISO.some((s) => s.id === v) ? (v as SegmentoAviso) : null;
}

const TZ = "America/Argentina/Cordoba";
const DIA_MS = 24 * 60 * 60 * 1000;

/** La hora (0-23) en Córdoba. */
export function horaEnCordoba(ahora: number): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date(ahora));
  return Number(h) % 24;
}

export function enHorarioDeAvisos(ahora: number): boolean {
  const h = horaEnCordoba(ahora);
  return h >= HORA_DESDE && h < HORA_HASTA;
}

function sinTildes(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Valida y limpia el texto de un aviso. Devuelve el texto listo o por qué no sirve. */
export function validarTextoAviso(crudo: unknown): { ok: true; texto: string } | { ok: false; error: string } {
  // Sin caracteres de control (NUL rompe Postgres) y con los espacios en limpio.
  const texto = String(crudo ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (texto.length < TEXTO_AVISO_MIN) return { ok: false, error: `Escribí al menos ${TEXTO_AVISO_MIN} letras.` };
  if (texto.length > TEXTO_AVISO_MAX) return { ok: false, error: `Máximo ${TEXTO_AVISO_MAX} letras: tiene que entrar en la pantalla bloqueada.` };

  const plano = sinTildes(texto);
  if (/(https?:|www\.|\.com\b|\.ar\b|\.net\b|\b\w+\.(io|me|ly|co)\b|wa\.me)/.test(plano) || plano.includes("://")) {
    return { ok: false, error: "Sin links: en la pantalla bloqueada no se pueden revisar y los clientes desconfían. Contá la promo en palabras." };
  }
  // Reseñas: Google no permite premiar ni pedir reseñas a cambio de algo, y un aviso a todo el club lo es.
  if (/\b(resena|resenas|review|reviews|opinion|opiniones|estrellas|calificanos|califica)\w*/.test(plano)) {
    return { ok: false, error: "No se puede pedir ni premiar reseñas en un aviso: Google lo penaliza. Hablales de la promo." };
  }
  const letras = texto.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, "");
  const mayus = letras.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, "");
  if (letras.length >= 12 && mayus.length / letras.length > 0.6) {
    return { ok: false, error: "Evitá escribir todo en MAYÚSCULAS: parece spam y se lee peor." };
  }
  if (/([!¡?¿])\1{2,}/.test(texto) || /[\p{Extended_Pictographic}]{4,}/u.test(texto)) {
    return { ok: false, error: "Menos signos y emojis seguidos: un aviso sobrio se abre más." };
  }
  return { ok: true, texto };
}

/** Lo que ya recibió cada socio de este local, para aplicar los topes. */
export type HistorialAvisoSocio = { ultimoEnMs: number | null; en30d: number };

export type ResultadoAudiencia = {
  /** A quiénes sí se les manda. */
  destinatarios: string[];
  /** Cuántos del segmento quedaron afuera y por qué (para mostrárselo al dueño). */
  afuera: { sinPromos: number; porTope: number };
  /** Cuántos socios tiene el segmento en total. */
  enSegmento: number;
};

/** Arma la lista de a quiénes se manda. Nunca incluye a quien no aceptó promociones ni a quien
 * ya llegó a su tope. `segmentos` viene de clasificarSocios; "todos" usa la lista completa. */
export function armarAudiencia(args: {
  socios: SocioSeguimiento[];
  segmentos: { id: IdSegmento; socios: FilaSegmento[] }[];
  segmento: SegmentoAviso;
  historial: Map<string, HistorialAvisoSocio>;
  ahora: number;
}): ResultadoAudiencia {
  const { socios, segmentos, segmento, historial, ahora } = args;
  const base: { membresiaId: string; aceptaPromos: boolean }[] =
    segmento === "todos" ? socios : (segmentos.find((s) => s.id === segmento)?.socios ?? []);
  const vistos = new Set<string>();
  const destinatarios: string[] = [];
  let sinPromos = 0;
  let porTope = 0;
  for (const s of base) {
    if (vistos.has(s.membresiaId)) continue;
    vistos.add(s.membresiaId);
    if (!s.aceptaPromos) {
      sinPromos++;
      continue;
    }
    const h = historial.get(s.membresiaId);
    if (h && (h.en30d >= MAX_AVISOS_SOCIO_30D || (h.ultimoEnMs !== null && ahora - h.ultimoEnMs < DIAS_ENTRE_AVISOS_SOCIO * DIA_MS))) {
      porTope++;
      continue;
    }
    destinatarios.push(s.membresiaId);
  }
  return { destinatarios, afuera: { sinPromos, porTope }, enSegmento: vistos.size };
}

/** ¿Puede este local mandar un aviso ahora? Devuelve el motivo si no. */
export function puedeEnviarAviso(args: { ahora: number; enviadosLocal7d: number }): { ok: true } | { ok: false; error: string } {
  if (!enHorarioDeAvisos(args.ahora)) {
    return { ok: false, error: `Los avisos salen de ${HORA_DESDE}:00 a ${HORA_HASTA - 1}:59 (hora de Córdoba), para no molestar de noche.` };
  }
  if (args.enviadosLocal7d >= MAX_AVISOS_LOCAL_7D) {
    return { ok: false, error: `Ya mandaste ${MAX_AVISOS_LOCAL_7D} avisos esta semana. Esperá unos días: pocos avisos se abren más.` };
  }
  return { ok: true };
}

/** Hasta cuándo queda el aviso a la vista en el pase. */
export function venceElAviso(ahora: number): Date {
  return new Date(ahora + VIGENCIA_AVISO_DIAS * DIA_MS);
}
