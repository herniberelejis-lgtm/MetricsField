import { NextResponse, type NextRequest } from "next/server";
import { pasesActualizadosApple } from "@/lib/db/apple";
import { marcaDesde } from "@/lib/wallet/apple-servicio";
import { dentroDelLimite, dispositivoOk, passTypeConfigurado, respuesta } from "@/lib/wallet/apple-http";

// "¿Qué pases de este celular cambiaron desde la última vez?" Apple lo pregunta
// sin credenciales (así lo define su protocolo). Solo devuelve números de serie
// ya registrados para ese celular; el contenido del pase siempre pide el token.

export async function GET(req: NextRequest, { params }: { params: Promise<{ dispositivo: string; passType: string }> }) {
  const { dispositivo, passType } = await params;
  if (!(await dentroDelLimite(req, "lista"))) return respuesta(429);
  const esperado = passTypeConfigurado();
  if (!esperado || passType !== esperado || !dispositivoOk(dispositivo)) return respuesta(404);

  const desde = marcaDesde(req.nextUrl.searchParams.get("passesUpdatedSince"));
  try {
    const { seriales, marca } = await pasesActualizadosApple(dispositivo, desde);
    if (seriales.length === 0) return respuesta(204);
    return NextResponse.json({ serialNumbers: seriales, lastUpdated: String(marca) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("apple wallet: no se pudo listar los pases:", e instanceof Error ? e.message : e);
    return respuesta(500);
  }
}
