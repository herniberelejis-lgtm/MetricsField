import { NextResponse, type NextRequest } from "next/server";
import { getDestinoDeLink, registrarClic } from "@/lib/db/pagina";
import { debeIgnorarse, normalizarOrigen, urlHttpsValida } from "@/lib/pagina";
import { leerSesionPagina, escribirSesionPagina } from "@/lib/pagina-sesion";
import { ipDelRequest, permitir } from "@/lib/ratelimit";

// Cuenta el clic en un botón y manda a su destino GUARDADO. Nunca acepta un destino por parámetro
// (sería una redirección abierta): el único dato que viene de afuera es el id del botón.

export async function GET(req: NextRequest, ctx: { params: Promise<{ comercio: string; linkId: string }> }) {
  const { comercio, linkId } = await ctx.params;
  const volver = () => NextResponse.redirect(new URL(`/p/${encodeURIComponent(comercio)}`, req.url), { status: 302 });
  if (!/^[0-9a-f-]{36}$/.test(linkId)) return volver();

  const destino = await getDestinoDeLink(linkId);
  // El botón tiene que ser de ESTE comercio: no sirve el id de otro con la ruta de uno propio.
  if (!destino || destino.comercioId !== comercio) return volver();
  const url = urlHttpsValida(destino.url);
  if (!url) return volver();

  const res = NextResponse.redirect(url, { status: 302 });
  res.headers.set("cache-control", "no-store");
  if (debeIgnorarse(req.headers.get("user-agent"), req.headers.get("sec-purpose") ?? req.headers.get("purpose"))) return res;
  if (!(await permitir(`pagina-clic:${ipDelRequest(req.headers)}`, 120, 10 * 60_000))) return res;
  const sesion = leerSesionPagina(req);
  await registrarClic(comercio, linkId, normalizarOrigen(req.nextUrl.searchParams.get("src")), sesion.token);
  escribirSesionPagina(res, sesion.token);
  return res;
}
