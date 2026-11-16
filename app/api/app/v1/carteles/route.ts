import { getLinks } from "@/lib/db";
import { accesoApp, errorApp, localDeApp, okApp } from "@/lib/app-auth";
import { urlPublicaDeTap } from "@/lib/qr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Carteles del local. `urlChip` es lo que tiene que quedar grabado en el
 * chip NFC de cada uno: nunca cambia, aunque cambie a dónde manda. */
export async function GET(request: Request) {
  const acceso = await accesoApp(request);
  if (!acceso.ok) return acceso.respuesta;
  const url = new URL(request.url);
  const local = await localDeApp(acceso.cuenta, url.searchParams.get("local"));
  if (!local) return errorApp(404, "local_invalido", "Ese local no pertenece a tu cuenta.");

  const carteles = (await getLinks(local.id)).map((l) => ({
    id: l.id,
    nombre: l.etiqueta,
    tipo: l.tipo,
    activo: l.activo,
    toques: l.taps,
    // null = manda al link de reseñas de Google del local.
    urlDestino: l.urlDestino,
    urlChip: urlPublicaDeTap(l.id, url.origin),
  }));
  return okApp({ carteles, destinoPorDefecto: local.googleReviewUrl || null });
}
