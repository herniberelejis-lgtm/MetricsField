import type { NextRequest } from "next/server";
import { registrarDispositivoApple, quitarRegistroApple } from "@/lib/db/apple";
import { pushTokenValido } from "@/lib/wallet/apple-servicio";
import { dentroDelLimite, dispositivoOk, exigirPaseValido, respuesta } from "@/lib/wallet/apple-http";

// Apple registra (POST) o saca (DELETE) un celular para un pase. Solo se acepta
// con el token del propio pase: sin él nadie puede anotar un celular a una tarjeta ajena.

type Ctx = { params: Promise<{ dispositivo: string; passType: string; serial: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const { dispositivo, passType, serial } = await params;
  if (!(await dentroDelLimite(req, "reg"))) return respuesta(429);
  if (!dispositivoOk(dispositivo)) return respuesta(400);
  const error = await exigirPaseValido(req, passType, serial);
  if (error) return error;

  let pushToken: unknown;
  try {
    pushToken = (await req.json())?.pushToken;
  } catch {
    return respuesta(400);
  }
  if (!pushTokenValido(pushToken)) return respuesta(400);

  try {
    const nuevo = await registrarDispositivoApple(dispositivo, pushToken, serial);
    return respuesta(nuevo ? 201 : 200);
  } catch (e) {
    console.error("apple wallet: no se pudo registrar el celular:", e instanceof Error ? e.message : e);
    return respuesta(500);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { dispositivo, passType, serial } = await params;
  if (!(await dentroDelLimite(req, "reg"))) return respuesta(429);
  if (!dispositivoOk(dispositivo)) return respuesta(400);
  const error = await exigirPaseValido(req, passType, serial);
  if (error) return error;
  try {
    await quitarRegistroApple(dispositivo, serial);
    return respuesta(200);
  } catch (e) {
    console.error("apple wallet: no se pudo quitar el registro:", e instanceof Error ? e.message : e);
    return respuesta(500);
  }
}
