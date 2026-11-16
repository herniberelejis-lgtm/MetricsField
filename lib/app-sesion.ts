import { createHmac, timingSafeEqual } from "node:crypto";

// Sesión de la APP MÓVIL del dueño del comercio. A diferencia del portal web
// (cookie), el teléfono guarda un token y lo manda en cada pedido como
// "Authorization: Bearer <token>". Formato: "payload.firma", con el payload
// en base64url y la firma HMAC-SHA256. Lleva audiencia "app" adentro del
// payload Y en la entrada del HMAC: un token de la app nunca sirve como
// cookie del panel ni del portal, y viceversa.
//
// Acá no hay env vars ni base: la clave llega por parámetro (igual que
// lib/sesion.ts), así se puede probar sin levantar nada.

/** 90 días: en un teléfono se espera no tener que volver a entrar seguido.
 * El acceso igual se corta antes si la cuenta se da de baja o si le sacan
 * el mail de la lista (se vuelve a chequear en cada pedido). */
export const SESION_APP_MAX_MS = 1000 * 60 * 60 * 24 * 90;

export interface SesionApp {
  /** Id de la cuenta raíz (nunca una sucursal). */
  cuentaId: string;
  /** Mail de Google con el que entró; null si entró solo con el código. */
  email: string | null;
  exp: number;
}

function firmar(clave: string, payload: string): string {
  return createHmac("sha256", clave).update(`app.${payload}`).digest("base64url");
}

export function crearTokenApp(datos: { cuentaId: string; email: string | null }, clave: string): string {
  if (!clave) throw new Error("Falta la clave para firmar la sesión de la app.");
  const payload = Buffer.from(
    JSON.stringify({ aud: "app", c: datos.cuentaId, e: datos.email, exp: Date.now() + SESION_APP_MAX_MS }),
  ).toString("base64url");
  return `${payload}.${firmar(clave, payload)}`;
}

export function leerTokenApp(token: string, clave: string): SesionApp | null {
  if (!clave || typeof token !== "string" || token.length > 2000) return null;
  const partes = token.split(".");
  if (partes.length !== 2 || !partes[0] || !partes[1]) return null;
  const [payload, firma] = partes;
  const esperada = Buffer.from(firmar(clave, payload));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
    if (d.aud !== "app" || typeof d.c !== "string" || !d.c) return null;
    if (typeof d.exp !== "number" || Date.now() > d.exp) return null;
    if (d.e !== null && typeof d.e !== "string") return null;
    return { cuentaId: d.c, email: (d.e as string | null) ?? null, exp: d.exp };
  } catch {
    return null;
  }
}

/** El dueño puede pegar el link entero de su portal o solo el código. */
export function codigoDesdeEntrada(entrada: string): string {
  const limpio = String(entrada ?? "").trim();
  const enLink = /\/portal\/([A-Za-z0-9_-]{6,64})/.exec(limpio);
  const codigo = enLink ? enLink[1] : limpio;
  return /^[A-Za-z0-9_-]{6,64}$/.test(codigo) ? codigo : "";
}
