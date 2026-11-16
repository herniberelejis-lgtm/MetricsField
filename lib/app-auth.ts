import "server-only";
import { NextResponse } from "next/server";
import { esEmailAutorizadoPortal, getCliente, portalRequiereLoginGoogle } from "./db";
import { ipDelRequest, limpiarVencidos, permitir } from "./ratelimit";
import { leerTokenApp } from "./app-sesion";
import type { Cliente } from "./types";

// Guardia de la API de la app móvil (/api/app/v1/*). Mismas reglas que las
// acciones del portal (app/portal/actions.ts), pero con el token de la app
// en vez del código en cada pedido.

/** Clave propia si está cargada; si no, la misma que firma el resto de las
 * sesiones. Sin ninguna de las dos, la app no puede iniciar sesión. */
export function claveSesionApp(): string {
  return process.env.APP_SESSION_SECRET || process.env.GOOGLE_OAUTH_CLIENT_SECRET || "";
}

export function errorApp(status: number, error: string, mensaje: string): NextResponse {
  return NextResponse.json({ error, mensaje }, { status, headers: { "Cache-Control": "no-store" } });
}

export function okApp<T>(datos: T): NextResponse {
  return NextResponse.json(datos, { headers: { "Cache-Control": "no-store" } });
}

export type AccesoApp = { ok: true; cuenta: Cliente; email: string | null } | { ok: false; respuesta: NextResponse };

/** Quién hace el pedido. Vuelve a mirar la base en CADA pedido: una cuenta
 * dada de baja, o un mail que el equipo sacó de la lista, pierde el acceso
 * aunque el token todavía no haya vencido. */
export async function accesoApp(request: Request): Promise<AccesoApp> {
  limpiarVencidos();
  const ip = ipDelRequest(request.headers);
  if (!(await permitir(`app-api:${ip}`, 240, 10 * 60_000))) {
    return { ok: false, respuesta: errorApp(429, "demasiados_pedidos", "Demasiados pedidos. Probá de nuevo en un rato.") };
  }
  const cabecera = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(cabecera)?.[1] ?? "";
  const sesion = leerTokenApp(token, claveSesionApp());
  const sinSesion = { ok: false as const, respuesta: errorApp(401, "sesion_invalida", "Volvé a iniciar sesión.") };
  if (!sesion) return sinSesion;
  const cuenta = await getCliente(sesion.cuentaId);
  if (!cuenta || cuenta.estado === "baja" || cuenta.comercioPadreId) return sinSesion;
  if (await portalRequiereLoginGoogle(cuenta.id)) {
    if (!sesion.email || !(await esEmailAutorizadoPortal(cuenta.id, sesion.email))) return sinSesion;
  }
  return { ok: true, cuenta, email: sesion.email };
}

/** El local sobre el que opera el pedido: la cuenta misma o una sucursal
 * suya. Nunca se confía en un id suelto que manda el teléfono. */
export async function localDeApp(cuenta: Cliente, localId: string | null): Promise<Cliente | null> {
  if (!localId || localId === cuenta.id) return cuenta;
  const sucursal = await getCliente(localId);
  if (!sucursal || sucursal.comercioPadreId !== cuenta.id || sucursal.estado === "baja") return null;
  return sucursal;
}

/** Verifica un ID token de Google emitido para la app móvil. Devuelve el
 * mail verificado, o null. Los client IDs aceptados (Android, iOS) van en
 * GOOGLE_APP_CLIENT_IDS, separados por coma. */
export async function emailDeIdTokenGoogle(idToken: string): Promise<string | null> {
  const permitidos = (process.env.GOOGLE_APP_CLIENT_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (permitidos.length === 0 || !idToken || idToken.length > 4000) return null;
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const d = (await res.json()) as Record<string, string>;
    if (!permitidos.includes(d.aud)) return null;
    if (d.iss !== "accounts.google.com" && d.iss !== "https://accounts.google.com") return null;
    if (String(d.email_verified) !== "true" || !d.email) return null;
    if (!(Number(d.exp) * 1000 > Date.now())) return null;
    return d.email.toLowerCase();
  } catch {
    return null;
  }
}
