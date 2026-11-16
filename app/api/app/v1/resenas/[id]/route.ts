import { actualizarResena, getResenas, responderResenaEnGoogle } from "@/lib/db";
import { accesoApp, errorApp, localDeApp, okApp } from "@/lib/app-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Aprobar (y publicar en Google si se puede) o descartar una reseña.
 * Mismo comportamiento que el portal web (app/portal/actions.ts). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const acceso = await accesoApp(request);
  if (!acceso.ok) return acceso.respuesta;

  const body = (await request.json().catch(() => null)) as
    | { local?: unknown; accion?: unknown; respuesta?: unknown }
    | null;
  const local = await localDeApp(acceso.cuenta, typeof body?.local === "string" ? body.local : null);
  if (!local) return errorApp(404, "local_invalido", "Ese local no pertenece a tu cuenta.");

  const id = Number((await params).id);
  const resena = Number.isInteger(id) ? (await getResenas(local.id)).find((r) => r.id === id) : undefined;
  if (!resena) return errorApp(404, "resena_invalida", "Esa reseña no pertenece a este local.");

  if (body?.accion === "descartar") {
    await actualizarResena(id, { estado: "escalada" });
    return okApp({ ok: true, publicada: false });
  }
  if (body?.accion !== "aprobar") return errorApp(400, "accion_invalida", "Acción no reconocida.");

  const respuesta = String(body.respuesta ?? "").trim().slice(0, 2000);
  if (!respuesta) return errorApp(400, "respuesta_vacia", "La respuesta no puede quedar vacía.");

  // Si Google todavía no habilitó publicar (o la rechaza), queda aprobada
  // para copiar y pegar: la app le avisa al dueño cuál de las dos pasó.
  const publicada = resena.origenGoogleId
    ? await responderResenaEnGoogle(local.id, resena.origenGoogleId, respuesta)
    : false;
  await actualizarResena(id, { respuestaSugerida: respuesta, respuestaPublicada: publicada, estado: "respondida" });
  return okApp({ ok: true, publicada });
}
