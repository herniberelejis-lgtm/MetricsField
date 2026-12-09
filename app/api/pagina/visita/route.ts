import { NextResponse, type NextRequest } from "next/server";
import { paginaEsPublica, registrarVista } from "@/lib/db/pagina";
import { debeIgnorarse, normalizarOrigen } from "@/lib/pagina";
import { leerSesionPagina, escribirSesionPagina } from "@/lib/pagina-sesion";
import { ipDelRequest, permitir } from "@/lib/ratelimit";

// Cuenta una visita a la página pública (una por sesión cada 30 minutos). No acepta nada que no
// sea un comercio con la página publicada, y frena a quien manda demasiados pedidos desde una IP.

export async function POST(req: NextRequest) {
  const ok = new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
  if (debeIgnorarse(req.headers.get("user-agent"), req.headers.get("sec-purpose") ?? req.headers.get("purpose"))) return ok;
  let cuerpo: { c?: unknown; s?: unknown };
  try {
    cuerpo = await req.json();
  } catch {
    return ok;
  }
  const comercioId = typeof cuerpo.c === "string" ? cuerpo.c.slice(0, 80) : "";
  if (!comercioId) return ok;
  if (!(await permitir(`pagina-visita:${ipDelRequest(req.headers)}`, 60, 10 * 60_000))) return ok;
  if (!(await paginaEsPublica(comercioId))) return ok;
  const sesion = leerSesionPagina(req);
  await registrarVista(comercioId, normalizarOrigen(typeof cuerpo.s === "string" ? cuerpo.s : null), sesion.token);
  escribirSesionPagina(ok, sesion.token);
  return ok;
}
