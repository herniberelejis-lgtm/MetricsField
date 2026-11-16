import * as SecureStore from "expo-secure-store";

// El token vive en el almacenamiento seguro del teléfono (Keychain en iOS,
// Keystore en Android), nunca en texto plano.
const CLAVE = "mf_sesion";

export interface Sesion { token: string; cuenta: { id: string; nombre: string } }

export async function leerSesion(): Promise<Sesion | null> {
  try {
    const crudo = await SecureStore.getItemAsync(CLAVE);
    return crudo ? (JSON.parse(crudo) as Sesion) : null;
  } catch {
    return null;
  }
}

export async function guardarSesion(sesion: Sesion): Promise<void> {
  await SecureStore.setItemAsync(CLAVE, JSON.stringify(sesion));
}

export async function borrarSesion(): Promise<void> {
  await SecureStore.deleteItemAsync(CLAVE).catch(() => {});
}
