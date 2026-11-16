import { actualizarLink, getLink } from "@/lib/db";
import { accesoApp, errorApp, localDeApp, okApp } from "@/lib/app-auth";
import { urlSegura } from "@/lib/url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cambiar el nombre de un cartel y/o a dónde manda. Igual que en el portal
 * web: el campo de empleado no se toca desde acá. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const acceso = await accesoApp(request);
  if (!acceso.ok) return acceso.respuesta;

  const body = (await request.json().catch(() => null)) as
    | { local?: unknown; nombre?: unknown; urlDestino?: unknown }
    | null;
  const local = await localDeApp(acceso.cuenta, typeof body?.local === "string" ? body.local : null);
  if (!local) return errorApp(404, "local_invalido", "Ese local no pertenece a tu cuenta.");

  const { id } = await params;
  const link = await getLink(id);
  if (!link || link.comercioId !== local.id) return errorApp(404, "cartel_invalido", "Ese cartel no pertenece a este local.");

  const nombre = String(body?.nombre ?? "").trim().slice(0, 60);
  if (!nombre) return errorApp(400, "nombre_vacio", "El nombre no puede quedar vacío.");

  const pedida = String(body?.urlDestino ?? "").trim();
  let urlDestino: string | null = null;
  if (pedida) {
    urlDestino = urlSegura(pedida);
    if (!urlDestino) return errorApp(400, "url_invalida", "Esa dirección no parece válida. Revisala e intentá de nuevo.");
  }
  await actualizarLink(id, { etiqueta: nombre, urlDestino });
  return okApp({ ok: true });
}
