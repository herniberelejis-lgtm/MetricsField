import type { NextRequest } from "next/server";
import { dentroDelLimite, respuesta } from "@/lib/wallet/apple-http";

// Apple manda acá los errores que le da el celular al actualizar un pase.
// Solo se anotan en el log del servidor, recortados.

export async function POST(req: NextRequest) {
  if (!(await dentroDelLimite(req, "log"))) return respuesta(429);
  try {
    const texto = (await req.text()).slice(0, 4000);
    const logs = (JSON.parse(texto) as { logs?: unknown }).logs;
    if (Array.isArray(logs)) for (const l of logs.slice(0, 20)) console.warn("apple wallet (celular):", String(l).slice(0, 300));
  } catch {
    // Cuerpo que no es JSON: no hay nada que anotar.
  }
  return respuesta(200);
}
