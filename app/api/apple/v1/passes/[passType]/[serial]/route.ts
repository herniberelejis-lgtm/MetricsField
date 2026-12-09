import { NextResponse, type NextRequest } from "next/server";
import { armarPaseApple } from "@/lib/wallet/pase-apple";
import { marcaPaseApple } from "@/lib/db/apple";
import { dentroDelLimite, exigirPaseValido, respuesta } from "@/lib/wallet/apple-http";

// El pase actualizado, para el celular que ya lo tiene. Exige el token del pase.
// Si no cambió desde lo último que bajó el celular, responde 304 sin armarlo.

export async function GET(req: NextRequest, { params }: { params: Promise<{ passType: string; serial: string }> }) {
  const { passType, serial } = await params;
  if (!(await dentroDelLimite(req, "pase"))) return respuesta(429);
  const error = await exigirPaseValido(req, passType, serial);
  if (error) return error;

  try {
    const desde = Date.parse(req.headers.get("if-modified-since") ?? "");
    if (Number.isFinite(desde)) {
      const marca = await marcaPaseApple(serial).catch(() => null);
      // Estricto: si el cambio cayó en el mismo segundo que lo último que bajó el celular, se lo manda igual.
      if (marca !== null && Math.floor(marca / 1000) < Math.floor(desde / 1000)) return respuesta(304);
    }
    const pase = await armarPaseApple(serial);
    if (!pase) return respuesta(404);
    return new NextResponse(new Uint8Array(pase.pkpass), {
      headers: {
        "Content-Type": "application/vnd.apple.pkpass",
        "Cache-Control": "no-store",
        ...(pase.marca !== null ? { "Last-Modified": new Date(pase.marca).toUTCString() } : {}),
      },
    });
  } catch (e) {
    console.error("apple wallet: no se pudo armar el pase actualizado:", e instanceof Error ? e.message : e);
    return respuesta(500);
  }
}
