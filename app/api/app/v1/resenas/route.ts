import { getResenas } from "@/lib/db";
import { accesoApp, errorApp, localDeApp, okApp } from "@/lib/app-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Últimas reseñas del local, con la respuesta sugerida si la hay. */
export async function GET(request: Request) {
  const acceso = await accesoApp(request);
  if (!acceso.ok) return acceso.respuesta;
  const local = await localDeApp(acceso.cuenta, new URL(request.url).searchParams.get("local"));
  if (!local) return errorApp(404, "local_invalido", "Ese local no pertenece a tu cuenta.");

  const resenas = (await getResenas(local.id)).slice(0, 100).map((r) => ({
    id: r.id,
    autor: r.autor,
    estrellas: r.estrellas,
    texto: r.texto,
    fecha: r.creadoEn ?? r.fecha,
    estado: r.estado,
    respuestaSugerida: r.respuestaSugerida,
    respuestaPublicada: r.respuestaPublicada,
    // Solo las que vinieron de Google se pueden publicar desde acá.
    deGoogle: Boolean(r.origenGoogleId),
  }));
  return okApp({ resenas });
}
