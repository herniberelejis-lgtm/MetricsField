import { NextResponse, type NextRequest } from "next/server";
import { emailAdminActual, requireAdmin } from "@/lib/auth";
import { credencialesDeChip, normalizarUid, planProteccion, tipoChipValido } from "@/lib/chip";
import { ipDelRequest, permitir } from "@/lib/ratelimit";
import { registrarAuditoria } from "@/lib/db";

// Entrega el plan de blindaje (contraseña de escritura) de UN chip. Es la
// única puerta a esa contraseña: solo con sesión de admin del equipo, nunca
// desde el portal del cliente. Responde sin cache y deja rastro de auditoría.
export async function POST(req: NextRequest): Promise<NextResponse> {
  const sinCache = { "Cache-Control": "no-store" };
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 401, headers: sinCache });
  }
  if (!(await permitir(`chip-cred:${ipDelRequest(req.headers)}`, 60, 10 * 60_000))) {
    return NextResponse.json({ error: "Demasiados pedidos" }, { status: 429, headers: sinCache });
  }

  const cuerpo = (await req.json().catch(() => null)) as { uid?: unknown; tipo?: unknown } | null;
  const uid = typeof cuerpo?.uid === "string" ? normalizarUid(cuerpo.uid) : null;
  if (!uid || !tipoChipValido(cuerpo?.tipo)) {
    return NextResponse.json({ error: "Faltan uid (7 bytes hex) o tipo (ntag213/215/216)" }, { status: 400, headers: sinCache });
  }

  let plan;
  try {
    plan = planProteccion(cuerpo.tipo, uid);
    credencialesDeChip(uid);
  } catch (e) {
    console.error("chip: no se pudo calcular el plan:", e);
    return NextResponse.json({ error: "El servidor no tiene CHIP_SECRET configurado" }, { status: 500, headers: sinCache });
  }

  await registrarAuditoria(await emailAdminActual(), "chip_credenciales", `uid=${uid} tipo=${cuerpo.tipo}`).catch(() => {});
  // `credenciales` es lo que consume protegerChip (lib/chip-protocolo.ts), que comprueba el modelo del chip y conserva
  // los bits de configuración. `plan` queda solo como referencia de qué se escribe: no hay que volcarlo a ciegas.
  return NextResponse.json({ uid, tipo: cuerpo.tipo, credenciales: credencialesDeChip(uid), plan }, { headers: sinCache });
}
