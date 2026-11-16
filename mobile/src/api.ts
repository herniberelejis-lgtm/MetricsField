import Constants from "expo-constants";

// Cliente de la API de la app (/api/app/v1 en el servidor de MetricsField).
// EXPO_PUBLIC_API_URL permite apuntar a una preview o a tu PC al desarrollar.
const BASE = (
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ||
  "https://app.metricsfield.com"
).replace(/\/+$/, "");

export class ErrorApi extends Error {
  constructor(public codigo: string, mensaje: string, public status: number) {
    super(mensaje);
  }
}

async function pedir<T>(ruta: string, opciones: { token?: string; metodo?: string; cuerpo?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/app/v1${ruta}`, {
      method: opciones.metodo ?? "GET",
      headers: {
        Accept: "application/json",
        ...(opciones.cuerpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(opciones.token ? { Authorization: `Bearer ${opciones.token}` } : {}),
      },
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi("sin_conexion", "No hay conexión. Revisá internet y probá de nuevo.", 0);
  }
  const datos = (await res.json().catch(() => null)) as (T & { error?: string; mensaje?: string }) | null;
  if (!res.ok || !datos) {
    throw new ErrorApi(datos?.error ?? "error", datos?.mensaje ?? "Algo salió mal. Probá de nuevo.", res.status);
  }
  return datos;
}

export interface Local { id: string; nombre: string }
export interface Resumen {
  cuenta: Local;
  locales: Local[];
  local: Local & {
    calificacion: number | null;
    resenasGoogle: number | null;
    actualizadoEn: string | null;
    toquesMes: number;
    carteles: number;
    resenasSinResponder: number;
  };
}
export interface Resena {
  id: number;
  autor: string;
  estrellas: number;
  texto: string;
  fecha: string;
  estado: "nueva" | "respondida" | "escalada" | "resuelta";
  respuestaSugerida: string | null;
  respuestaPublicada: boolean;
  deGoogle: boolean;
}
export interface Cartel {
  id: string;
  nombre: string;
  tipo: "nfc" | "qr" | "ambos";
  activo: boolean;
  toques: number;
  urlDestino: string | null;
  urlChip: string;
}

const q = (local: string | null) => (local ? `?local=${encodeURIComponent(local)}` : "");

export const api = {
  entrar: (codigo: string) =>
    pedir<{ token: string; cuenta: Local }>("/sesion", { metodo: "POST", cuerpo: { codigo } }),
  resumen: (token: string, local: string | null) => pedir<Resumen>(`/resumen${q(local)}`, { token }),
  resenas: (token: string, local: string | null) => pedir<{ resenas: Resena[] }>(`/resenas${q(local)}`, { token }),
  responderResena: (token: string, local: string, id: number, accion: "aprobar" | "descartar", respuesta = "") =>
    pedir<{ ok: true; publicada: boolean }>(`/resenas/${id}`, { token, metodo: "POST", cuerpo: { local, accion, respuesta } }),
  carteles: (token: string, local: string | null) =>
    pedir<{ carteles: Cartel[]; destinoPorDefecto: string | null }>(`/carteles${q(local)}`, { token }),
  guardarCartel: (token: string, local: string, id: string, nombre: string, urlDestino: string) =>
    pedir<{ ok: true }>(`/carteles/${encodeURIComponent(id)}`, { token, metodo: "PATCH", cuerpo: { local, nombre, urlDestino } }),
};
