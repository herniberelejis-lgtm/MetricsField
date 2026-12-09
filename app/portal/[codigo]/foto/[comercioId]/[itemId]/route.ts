import { getCliente, getClientePorCodigo } from "@/lib/db";
import { getFotoPlato } from "@/lib/db/pagina";
import { emailSesionPortal, portalRequiereLoginGoogle, rolSesionPortal } from "@/lib/portal-auth";
import { ipDelRequest, permitir } from "@/lib/ratelimit";

// Foto de un plato para el EDITOR del portal (la página pública solo sirve páginas publicadas, y la
// dueña tiene que ver sus fotos antes de publicar). Mismas guardas que el portal: código válido,
// cuenta no dada de baja, sesión de Google con rol de dueña/dueño si el local la exige, y el local
// tiene que ser la cuenta o una de sus sucursales. Cualquier falla es un 404 igual.
export async function GET(req: Request, { params }: { params: Promise<{ codigo: string; comercioId: string; itemId: string }> }) {
  const { codigo, comercioId, itemId } = await params;
  const noEncontrado = () => new Response("No encontrado", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!/^[0-9a-f-]{36}$/.test(itemId)) return noEncontrado();

  const email = await emailSesionPortal();
  const clave = email ? `portal-foto-ver:${email}` : `portal-foto-ver:${ipDelRequest(req.headers)}`;
  if (!(await permitir(clave, email ? 1000 : 300, 10 * 60_000))) return noEncontrado();

  const cuenta = await getClientePorCodigo(codigo);
  if (!cuenta || cuenta.estado === "baja") return noEncontrado();
  if (await portalRequiereLoginGoogle(cuenta.id)) {
    if ((await rolSesionPortal(cuenta.id)) !== "dueno") return noEncontrado();
  }
  if (comercioId !== cuenta.id) {
    const sucursal = await getCliente(comercioId);
    if (!sucursal || sucursal.comercioPadreId !== cuenta.id || sucursal.estado === "baja") return noEncontrado();
  }
  const foto = await getFotoPlato(comercioId, itemId);
  if (!foto) return noEncontrado();
  return new Response(new Uint8Array(foto), {
    headers: {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
