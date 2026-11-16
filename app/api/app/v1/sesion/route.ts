import { esEmailAutorizadoPortal, getClientePorCodigo, portalRequiereLoginGoogle } from "@/lib/db";
import { claveSesionApp, emailDeIdTokenGoogle, errorApp, okApp } from "@/lib/app-auth";
import { codigoDesdeEntrada, crearTokenApp } from "@/lib/app-sesion";
import { ipDelRequest, limpiarVencidos, permitir } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Inicio de sesión de la app móvil. Misma regla que el portal web:
// - comercio SIN mails autorizados: alcanza con el código de su portal;
// - comercio CON mails autorizados: además hay que entrar con Google con
//   uno de esos mails (el código solo no alcanza).
// La respuesta de "código inválido" es la misma para un código que no
// existe y para una cuenta dada de baja: no se le confirma nada a quien prueba.
export async function POST(request: Request) {
  limpiarVencidos();
  const ip = ipDelRequest(request.headers);
  if (!(await permitir(`app-login:${ip}`, 10, 10 * 60_000))) {
    return errorApp(429, "demasiados_intentos", "Demasiados intentos. Probá de nuevo en un rato.");
  }
  const clave = claveSesionApp();
  if (!clave) return errorApp(503, "no_disponible", "El inicio de sesión de la app todavía no está configurado.");

  const body = (await request.json().catch(() => null)) as { codigo?: unknown; idToken?: unknown } | null;
  const codigo = codigoDesdeEntrada(typeof body?.codigo === "string" ? body.codigo : "");
  const invalido = errorApp(401, "codigo_invalido", "Ese código no es válido. Copiá el link de tu portal tal cual.");
  if (!codigo) return invalido;

  const cuenta = await getClientePorCodigo(codigo);
  if (!cuenta || cuenta.estado === "baja") return invalido;

  let email: string | null = null;
  if (await portalRequiereLoginGoogle(cuenta.id)) {
    const idToken = typeof body?.idToken === "string" ? body.idToken : "";
    if (!idToken) return errorApp(401, "requiere_google", "Este comercio pide entrar con Google.");
    email = await emailDeIdTokenGoogle(idToken);
    if (!email || !(await esEmailAutorizadoPortal(cuenta.id, email))) {
      return errorApp(403, "google_no_autorizado", "Esa cuenta de Google no está autorizada para este comercio.");
    }
  }

  return okApp({
    token: crearTokenApp({ cuentaId: cuenta.id, email }, clave),
    cuenta: { id: cuenta.id, nombre: cuenta.nombre },
  });
}
