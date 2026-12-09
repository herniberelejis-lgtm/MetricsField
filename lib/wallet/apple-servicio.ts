import crypto from "node:crypto";
import { claveLoyalty } from "@/lib/loyalty-firma";

// Reglas del servicio web de pases de Apple (PassKit): token por pase y
// validación de todo lo que manda el celular. Sin base ni red, así que se
// testea sin DATABASE_URL (test/apple-servicio.test.ts).
//
// Quién es quién: el celular (Apple) llama a nuestros endpoints sin sesión de
// MetricsField. Lo único que prueba que el pase es legítimo es el
// `authenticationToken` que va dentro del propio pase: un HMAC del número de
// serie con LOYALTY_PII_KEY. Sin la clave nadie puede fabricar uno, y el de un
// pase no sirve para otro (el serial entra en la firma).

/** Largo mínimo que exige Apple para el authenticationToken: 16 caracteres. */
export const LARGO_MINIMO_TOKEN_APPLE = 16;

const SERIAL = /^[A-Za-z0-9-]{8,64}$/;
const DISPOSITIVO = /^[A-Za-z0-9._-]{8,200}$/;
const PUSH_TOKEN = /^[0-9a-fA-F]{32,200}$/;

export function serialValido(v: unknown): v is string {
  return typeof v === "string" && SERIAL.test(v);
}

export function dispositivoValido(v: unknown): v is string {
  return typeof v === "string" && DISPOSITIVO.test(v);
}

export function pushTokenValido(v: unknown): v is string {
  return typeof v === "string" && PUSH_TOKEN.test(v);
}

function firmar(serial: string, clave: string): string {
  return crypto.createHmac("sha256", clave).update(`apple-pase:${serial}`).digest("base64url");
}

/** El token que viaja dentro del pase. Tira si falta LOYALTY_PII_KEY: nunca
 * se emite un pase con un token que cualquiera pueda adivinar. */
export function tokenPaseApple(serial: string): string {
  const clave = claveLoyalty();
  if (!clave) throw new Error("Falta LOYALTY_PII_KEY: no se puede firmar el pase de Apple.");
  return firmar(serial, clave);
}

/** Compara en tiempo constante. Falso ante cualquier duda (sin clave, sin token, largo raro). */
export function tokenPaseAppleValido(serial: string, token: string | null | undefined): boolean {
  const clave = claveLoyalty();
  if (!clave || !token || !serialValido(serial)) return false;
  const esperado = Buffer.from(firmar(serial, clave));
  const recibido = Buffer.from(token);
  return esperado.length === recibido.length && crypto.timingSafeEqual(esperado, recibido);
}

/** "ApplePass <token>" → el token, o null. */
export function leerAutorizacionApple(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^ApplePass\s+(\S{16,200})$/.exec(header.trim());
  return m ? m[1] : null;
}

/** La marca `passesUpdatedSince` que vuelve a mandar el celular: milisegundos
 * desde 1970, o null si falta o no es un número razonable. */
export function marcaDesde(v: string | null | undefined): number | null {
  if (!v || !/^\d{1,15}$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

/** La URL del servicio que va dentro del pase (Apple le agrega /v1/...). Solo
 * https: Apple no habla con servicios sin TLS. En local queda sin servicio. */
export function urlServicioApple(origen: string): string | null {
  try {
    const u = new URL(origen);
    if (u.protocol !== "https:") return null;
    return `${u.origin}/api/apple`;
  } catch {
    return null;
  }
}
