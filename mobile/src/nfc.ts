import { Platform } from "react-native";
import NfcManager, { Ndef, NfcTech } from "react-native-nfc-manager";

// Grabado del chip NFC de un cartel. El chip viene vacío de fábrica: hay que
// escribirle la dirección fija del cartel (app.metricsfield.com/t/<id>).
// Esa dirección no cambia nunca; a dónde manda se cambia desde la app.

let iniciado = false;

export async function nfcDisponible(): Promise<"ok" | "apagado" | "no_soportado"> {
  try {
    if (!(await NfcManager.isSupported())) return "no_soportado";
    if (!iniciado) {
      await NfcManager.start();
      iniciado = true;
    }
    // En iOS no hay un interruptor de NFC que consultar.
    if (Platform.OS === "android" && !(await NfcManager.isEnabled())) return "apagado";
    return "ok";
  } catch {
    // En Expo Go no está el módulo nativo: hace falta un build propio.
    return "no_soportado";
  }
}

/** Espera a que acerquen un chip y le graba `url`. Tira un Error con un
 * mensaje para mostrarle al dueño si algo falla. */
export async function grabarChip(url: string): Promise<void> {
  const bytes = Ndef.encodeMessage([Ndef.uriRecord(url)]);
  if (!bytes) throw new Error("No se pudo preparar el dato a grabar.");
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage: "Acercá el teléfono al cartel" });
    await NfcManager.ndefHandler.writeNdefMessage(bytes);
    if (Platform.OS === "ios") await NfcManager.setAlertMessageIOS("Cartel grabado");
  } catch (e) {
    const texto = String((e as Error)?.message ?? e);
    if (/cancel/i.test(texto)) throw new Error("Cancelaste el grabado.");
    throw new Error("No se pudo grabar el chip. Apoyá el teléfono sobre el cartel y dejalo quieto un segundo.");
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => {});
  }
}

export async function cancelarGrabado(): Promise<void> {
  await NfcManager.cancelTechnologyRequest().catch(() => {});
}
