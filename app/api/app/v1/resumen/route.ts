import { getLinks, getResenas, getSucursales, getTapsMesActual } from "@/lib/db";
import { accesoApp, errorApp, localDeApp, okApp } from "@/lib/app-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pantalla de inicio de la app: los números del local elegido y la lista
 * de locales de la cuenta para poder cambiar. */
export async function GET(request: Request) {
  const acceso = await accesoApp(request);
  if (!acceso.ok) return acceso.respuesta;
  const { cuenta } = acceso;

  const local = await localDeApp(cuenta, new URL(request.url).searchParams.get("local"));
  if (!local) return errorApp(404, "local_invalido", "Ese local no pertenece a tu cuenta.");

  const [sucursales, resenas, carteles, toquesMes] = await Promise.all([
    getSucursales(cuenta.id),
    getResenas(local.id),
    getLinks(local.id),
    getTapsMesActual(local.id),
  ]);

  return okApp({
    cuenta: { id: cuenta.id, nombre: cuenta.nombre },
    locales: [cuenta, ...sucursales.filter((s) => s.estado !== "baja")].map((l) => ({ id: l.id, nombre: l.nombre })),
    local: {
      id: local.id,
      nombre: local.nombre,
      calificacion: local.ratingGoogle,
      resenasGoogle: local.resenasGoogle,
      actualizadoEn: local.googleSyncEn,
      toquesMes,
      carteles: carteles.length,
      resenasSinResponder: resenas.filter((r) => r.estado === "nueva").length,
    },
  });
}
