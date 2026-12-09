import "server-only";
import {
  borrarDispositivoApple,
  dispositivosDeMembresias,
  marcarPaseAppleActualizado,
  marcarPasesAppleDeComercio,
  type DispositivoApple,
} from "@/lib/db/apple";
import { enviarPushsPase, type OpcionesApns } from "@/lib/wallet/apns";
import { credencialesApple } from "@/lib/wallet/apple";

// Avisos al pase de Apple cuando cambia algo. Best-effort: la base ya tiene el
// dato nuevo; si el aviso falla, el pase se actualiza la próxima vez que el
// celular consulte. Nada de acá tira hacia afuera ni frena la Caja.

function appleConfigurado(): boolean {
  try {
    credencialesApple();
    return true;
  } catch {
    return false;
  }
}

/** Manda el aviso a los celulares y olvida los que Apple dice que ya no existen. */
export async function avisarADispositivos(dispositivos: DispositivoApple[], opc?: OpcionesApns): Promise<{ enviados: number; olvidados: number }> {
  const porToken = new Map(dispositivos.map((d) => [d.pushToken, d]));
  const resultados = await enviarPushsPase([...porToken.keys()], opc);
  let enviados = 0;
  let olvidados = 0;
  for (const [token, r] of resultados) {
    if (r === "ok") enviados++;
    if (r === "invalido") {
      olvidados++;
      const d = porToken.get(token);
      if (d) await borrarDispositivoApple(d.dispositivoId).catch(() => {});
    }
  }
  return { enviados, olvidados };
}

/** Cambió el saldo de una tarjeta (la Caja, un canje, una misión). */
export async function avisarSaldoAApple(membresiaId: string, opc?: OpcionesApns): Promise<void> {
  if (!appleConfigurado()) return;
  try {
    await marcarPaseAppleActualizado(membresiaId);
    const dispositivos = await dispositivosDeMembresias([membresiaId]);
    await avisarADispositivos(dispositivos, opc);
  } catch (e) {
    console.error("apple wallet: no se pudo avisar el saldo nuevo:", e instanceof Error ? e.message : e);
  }
}

/** Cambió el diseño o el premio del comercio: se actualizan todas sus tarjetas guardadas. */
export async function avisarDisenoAApple(comercioId: string, opc?: OpcionesApns): Promise<void> {
  if (!appleConfigurado()) return;
  try {
    const ids = await marcarPasesAppleDeComercio(comercioId);
    const dispositivos = await dispositivosDeMembresias(ids);
    await avisarADispositivos(dispositivos, opc);
  } catch (e) {
    console.error("apple wallet: no se pudo avisar el cambio de diseño:", e instanceof Error ? e.message : e);
  }
}
