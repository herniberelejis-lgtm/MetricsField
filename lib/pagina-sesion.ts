import "server-only";
import type { NextRequest, NextResponse } from "next/server";

// Sesión pseudónima de la página pública: un código al azar, sin datos personales, que vence a los
// 30 minutos y se renueva con cada visita o clic. Sirve para no contar dos veces una recarga.

export const COOKIE_SESION_PAGINA = "mfp_s";
const VIDA_SEGUNDOS = 30 * 60;

export function leerSesionPagina(req: NextRequest): { token: string; nueva: boolean } {
  const actual = req.cookies.get(COOKIE_SESION_PAGINA)?.value;
  if (actual && /^[0-9a-f-]{36}$/.test(actual)) return { token: actual, nueva: false };
  return { token: crypto.randomUUID(), nueva: true };
}

export function escribirSesionPagina(res: NextResponse, token: string): void {
  res.cookies.set(COOKIE_SESION_PAGINA, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: VIDA_SEGUNDOS,
    path: "/",
  });
}
