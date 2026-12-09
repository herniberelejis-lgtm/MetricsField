import "server-only";
import { NextResponse } from "next/server";
import { ipDelRequest, limpiarVencidos, permitir } from "@/lib/ratelimit";
import { getMembresiaPorId } from "@/lib/db/loyalty";
import { dispositivoValido, leerAutorizacionApple, serialValido, tokenPaseAppleValido } from "@/lib/wallet/apple-servicio";

// Pasos comunes de los endpoints del servicio web de Apple.

const sinCuerpo = (status: number) => new NextResponse(null, { status, headers: { "Cache-Control": "no-store" } });
export const respuesta = sinCuerpo;

/** El Pass Type ID configurado: lo único que este servicio atiende. */
export function passTypeConfigurado(): string | null {
  return process.env.APPLE_PASS_TYPE_ID || null;
}

/** Límite generoso por IP: los celulares salen por NAT de operadora y comparten dirección. */
export async function dentroDelLimite(req: Request, clave: string): Promise<boolean> {
  limpiarVencidos();
  return permitir(`apple-${clave}:${ipDelRequest(req.headers)}`, 300, 10 * 60_000);
}

/** Valida pass type y serial, y que el celular traiga el token de ESE pase.
 * Devuelve la respuesta de error (401/404) o null si todo está bien. */
export async function exigirPaseValido(req: Request, passType: string, serial: string): Promise<NextResponse | null> {
  const esperado = passTypeConfigurado();
  if (!esperado || passType !== esperado || !serialValido(serial)) return sinCuerpo(404);
  if (!tokenPaseAppleValido(serial, leerAutorizacionApple(req.headers.get("authorization")))) return sinCuerpo(401);
  const membresia = await getMembresiaPorId(serial);
  return membresia ? null : sinCuerpo(404);
}

export function dispositivoOk(v: string): boolean {
  return dispositivoValido(v);
}
