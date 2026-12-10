// Reglas de seguridad de la Caja (mostrador). Puras y sin base: se testean solas.
//
// Qué se quiere impedir, en orden de gravedad:
//  1. Fabricar sellos: con el código del portal filtrado, o con un cajero
//     deshonesto. Por eso cada operación suma pocos sellos, hay un tope por
//     socio y por local por día, y todo queda registrado con quién lo hizo.
//  2. Entregar un premio que no corresponde: el canje se CONSULTA primero (se ve
//     de quién es y qué premio es) y recién después se confirma. Una captura de
//     pantalla de la tarjeta no vale nada: solo vale lo que dice el sistema.
//  3. Meter datos por la ventana: todo lo que llega de afuera se valida acá antes
//     de tocar la base, y la base solo recibe parámetros (nunca texto armado).
//  4. Exponer datos personales de más: la búsqueda devuelve el celular enmascarado.

/** Sellos que puede sumar una sola operación de caja. Una compra, un sello; hasta 2 para un ticket grande. */
export const MAX_SELLOS_POR_OPERACION = 2;
/** Sellos por compra que puede recibir UN socio en el día (hora de Córdoba). */
export const MAX_SELLOS_SOCIO_DIA = 5;
/** Sellos por compra que puede sumar un LOCAL en el día. Tope de daño si el acceso se filtra. */
export const MAX_SELLOS_LOCAL_DIA = 300;
/** Premios que puede recibir UN socio en el día entregados desde la Caja (hora de Córdoba). */
export const MAX_CANJES_SOCIO_DIA = 2;
/** Premios que puede entregar un LOCAL en el día. Tope de daño si el acceso se filtra. */
export const MAX_CANJES_LOCAL_DIA = 100;
/** Largo mínimo de lo que se busca: con menos se podría recorrer la lista de socios letra por letra. */
/** Misiones que la Caja puede confirmar por socio por día. Aparte del tope de sellos por compra: una misión
 * se cobra una sola vez por socio, pero un cajero distraído (o deshonesto) podría confirmar todas de golpe. El panel ofrece tres misiones que confirma la Caja (redes, historia y reseña):
 * con 2 por día el tope se nota de verdad. */
export const MAX_MISIONES_SOCIO_DIA = 2;
/** Misiones confirmadas por la Caja en todo el local por día. */
export const MAX_MISIONES_LOCAL_DIA = 100;

export const MIN_BUSQUEDA = 3;
export const MAX_BUSQUEDA = 40;
export const MAX_RESULTADOS_BUSQUEDA = 8;
/** Cuántos códigos de canje inválidos en una hora disparan el aviso de "alguien está probando códigos". */
export const RECHAZOS_ALERTA_HORA = 5;

export type Consulta = { tipo: "telefono"; valor: string } | { tipo: "nombre"; valor: string };

/** Lo que el cajero escribió en el buscador, listo para la base, o null si no sirve.
 * - Con 4 o más dígitos (y casi nada de letras) se busca por celular.
 * - Si no, por nombre. Se descartan caracteres de control y se escapan los comodines
 *   de LIKE (% y _), para que nadie pueda armar un patrón que recorra la lista. */
export function normalizarConsulta(crudo: unknown): Consulta | null {
  if (typeof crudo !== "string") return null;
  const limpio = crudo.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_BUSQUEDA);
  const digitos = limpio.replace(/\D/g, "");
  const letras = limpio.replace(/[^\p{L}]/gu, "");
  if (digitos.length >= 4 && letras.length === 0) return { tipo: "telefono", valor: digitos.slice(0, 15) };
  if (letras.length < MIN_BUSQUEDA) return null;
  const nombre = limpio.replace(/[%_\\]/g, (c) => `\\${c}`);
  return { tipo: "nombre", valor: nombre };
}

/** "3515505592" → "··· 5592". El cajero reconoce al socio por nombre y últimos dígitos; el número completo no sale de acá. */
export function enmascararTelefono(tel: string): string {
  const d = String(tel ?? "").replace(/\D/g, "");
  return d.length >= 4 ? `··· ${d.slice(-4)}` : "···";
}

export function sellosOperacionValidos(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_SELLOS_POR_OPERACION ? n : null;
}

export type ResultadoTope = { ok: true } | { ok: false; error: string };

/** Decide si una operación entra dentro de los topes, dado lo ya sumado hoy. */
export function verificarTopes(args: { sellos: number; sellosSocioHoy: number; sellosLocalHoy: number }): ResultadoTope {
  const { sellos, sellosSocioHoy, sellosLocalHoy } = args;
  if (sellosSocioHoy + sellos > MAX_SELLOS_SOCIO_DIA) {
    const quedan = Math.max(0, MAX_SELLOS_SOCIO_DIA - sellosSocioHoy);
    return {
      ok: false,
      error:
        quedan === 0
          ? `Este socio ya recibió ${MAX_SELLOS_SOCIO_DIA} sellos por compra hoy: es el máximo por día.`
          : `Este socio puede recibir ${quedan} ${quedan === 1 ? "sello" : "sellos"} más hoy (máximo ${MAX_SELLOS_SOCIO_DIA} por día).`,
    };
  }
  if (sellosLocalHoy + sellos > MAX_SELLOS_LOCAL_DIA) {
    return { ok: false, error: "El local llegó al tope diario de sellos por compra. Si es un error, avisale al equipo de MetricsField." };
  }
  return { ok: true };
}

/** Un identificador de operación generado por el formulario: un doble toque o un reintento de red no suma dos veces. */
export function operacionValida(v: unknown): string | null {
  return typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null;
}

export type MovimientoCaja = {
  id: number;
  motivo: string;
  delta: number;
  creadoEn: string;
  /** Ya existe un ajuste que lo deshizo. */
  deshecho: boolean;
};

/** Solo se puede deshacer una suma por compra, del día, que no se haya deshecho ya.
 * Los canjes no se deshacen desde acá (ya se entregó el premio) y los ajustes tampoco. */
export function puedeDeshacer(m: MovimientoCaja, ahora: number, inicioDelDia: number): boolean {
  if (m.motivo !== "compra" || m.delta <= 0 || m.deshecho) return false;
  const t = new Date(m.creadoEn).getTime();
  return Number.isFinite(t) && t >= inicioDelDia && t <= ahora;
}

/** Quién hizo la operación, para el registro. Con login de Google, el mail; si no, el código del portal. */
export function actorDeOperacion(email: string | null | undefined): string {
  const e = String(email ?? "").trim().toLowerCase();
  // Juego de caracteres estricto: este valor se guarda en la base y se muestra en pantallas.
  return /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,}$/.test(e) ? e.slice(0, 254) : "código del portal";
}

/** Decide si confirmar una misión más entra dentro de los topes, dado lo ya confirmado hoy por la Caja. */
export function verificarTopesMision(args: { misionesSocioHoy: number; misionesLocalHoy: number }): ResultadoTope {
  if (args.misionesSocioHoy >= MAX_MISIONES_SOCIO_DIA) {
    return { ok: false, error: `Este socio ya tiene ${MAX_MISIONES_SOCIO_DIA} misiones confirmadas hoy: es el máximo por día. Probá mañana.` };
  }
  if (args.misionesLocalHoy >= MAX_MISIONES_LOCAL_DIA) {
    return { ok: false, error: "El local llegó al tope diario de misiones confirmadas. Si es un error, avisale al equipo de MetricsField." };
  }
  return { ok: true };
}

/** Un premio entregado se puede deshacer solo si es de hoy, no se deshizo ya y lo pide la dueña o el dueño.
 * Un empleado no deshace premios: mueven valor del local. */
export function puedeDeshacerPremio(args: { entregadoEn: string; deshecho: boolean; esDuena: boolean; ahora: number; inicioDelDia: number }): boolean {
  if (!args.esDuena || args.deshecho) return false;
  const t = new Date(args.entregadoEn).getTime();
  return Number.isFinite(t) && t >= args.inicioDelDia && t <= args.ahora;
}

/** Decide si entregar un premio más entra dentro de los topes, dado lo ya entregado hoy. */
export function verificarTopesCanje(args: { canjesSocioHoy: number; canjesLocalHoy: number }): ResultadoTope {
  if (args.canjesSocioHoy >= MAX_CANJES_SOCIO_DIA) {
    return { ok: false, error: `Este socio ya canjeó ${MAX_CANJES_SOCIO_DIA} premios hoy: es el máximo por día.` };
  }
  if (args.canjesLocalHoy >= MAX_CANJES_LOCAL_DIA) {
    return { ok: false, error: "El local llegó al tope diario de premios entregados. Si es un error, avisale al equipo de MetricsField." };
  }
  return { ok: true };
}
