import type { EstadoSellos } from "@/lib/loyalty-sellos";

// Lo que las dos wallets muestran de una tarjeta, calculado en un solo lugar: la frase de progreso, la
// ubicación del local para los avisos de cercanía y los campos extra de Google. Puro y sin red, para
// poder probarlo sin credenciales de nadie.

/** La frase de progreso que se muestra en el pase: "Te faltan 7 sellos", "¡Tarjeta completa!…". */
export function fraseDelPase(estado: EstadoSellos, saldo: number, costoPremio: number | null): string {
  if (estado.modo === "sellos") {
    if (estado.completa) return "¡Tarjeta completa! Canjeala en caja";
    return estado.faltan === 1 ? "Te falta 1 sello" : `Te faltan ${estado.faltan} sellos`;
  }
  if (costoPremio && saldo >= costoPremio) return "¡Ya podés canjear tu premio!";
  if (costoPremio) return `Te faltan ${costoPremio - saldo} puntos`;
  return "Sumás puntos en cada visita";
}

export interface Ubicacion {
  lat: number;
  lng: number;
}

/** Coordenadas de un local, o null si no sirven. Un valor inválido en un pase lo rompe entero (Apple lo
 * rechaza y Google responde 400), así que acá se descarta todo lo dudoso: no números, fuera de rango y
 * el (0, 0), que es lo que queda cuando una geocodificación falla. */
export function ubicacionValida(lat: unknown, lng: unknown): Ubicacion | null {
  const la = typeof lat === "string" && lat.trim() !== "" ? Number(lat) : lat;
  const lo = typeof lng === "string" && lng.trim() !== "" ? Number(lng) : lng;
  if (typeof la !== "number" || typeof lo !== "number") return null;
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  if (la < -90 || la > 90 || lo < -180 || lo > 180) return null;
  if (Math.abs(la) < 0.0001 && Math.abs(lo) < 0.0001) return null;
  return { lat: la, lng: lo };
}

const MAX_TEXTO_UBICACION = 100;

/** El texto que el celular muestra en la pantalla bloqueada al pasar cerca del local. */
export function textoDeCercania(nombreComercio: string, estado: EstadoSellos, frase: string): string {
  const nombre = String(nombreComercio ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  const texto = estado.completa ? `¡Tu premio te espera en ${nombre}! Mostrá tu QR en la caja.` : `Estás cerca de ${nombre}. ${frase}.`;
  return texto.length > MAX_TEXTO_UBICACION ? `${texto.slice(0, MAX_TEXTO_UBICACION - 1).trimEnd()}…` : texto;
}

export interface VistaGoogle {
  estado: EstadoSellos;
  saldo: number;
  premio: string | null;
  frase: string;
  ubicacion: Ubicacion | null;
  /** Misiones activas ya redactadas (lib/loyalty-misiones.ts); van como un módulo de texto más. */
  misiones?: string[];
}

/** Los campos que se le suman a la tarjeta de Google: "Sellos 3", el premio y cuánto falta, y la ubicación
 * del local para los avisos de cercanía (los dispara Google, no nosotros).
 *
 * El saldo va SIEMPRE como entero: la tarjeta nace con `balance.int` y Google rechaza (400, "More than one
 * type of loyalty point balances cannot be set") un PATCH que le agregue `balance.string`, porque fusiona el
 * balance en vez de reemplazarlo. El "de 8" ya lo dice la frase del módulo de progreso ("Te faltan 5 sellos"). */
export function camposTarjetaGoogle(v: VistaGoogle): Record<string, unknown> {
  const sellos = v.estado.modo === "sellos";
  const campos: Record<string, unknown> = {
    loyaltyPoints: sellos
      ? { label: "Sellos", balance: { int: v.estado.conseguidos } }
      : { label: "Puntos", balance: { int: v.saldo } },
  };
  // Google reemplaza la lista de módulos entera en cada actualización: premio, progreso y misiones van juntos.
  const modulos: { id: string; header: string; body: string }[] = [];
  if (v.premio) {
    modulos.push(
      { id: "premio", header: "PREMIO", body: v.premio.slice(0, 60) },
      { id: "progreso", header: v.estado.completa ? "¡LISTO!" : "PROGRESO", body: v.frase },
    );
  }
  if (v.misiones && v.misiones.length > 0) {
    modulos.push({ id: "misiones", header: "SUMÁ MÁS SELLOS", body: v.misiones.map((l) => `• ${l}`).join("\n").slice(0, 500) });
  }
  if (modulos.length > 0) campos.textModulesData = modulos;
  if (v.ubicacion) campos.merchantLocations = [{ latitude: v.ubicacion.lat, longitude: v.ubicacion.lng }];
  return campos;
}

/** El aviso (con notificación) que Google le muestra al socio cuando completa la tarjeta. Google deja
 * 3 avisos con notificación por tarjeta cada 24 horas: este se manda una sola vez, al completarla. */
export function avisoPremioListo(nombreComercio: string, premio: string | null): { header: string; body: string } {
  const nombre = String(nombreComercio ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  return {
    header: "¡Completaste la tarjeta!",
    body: premio ? `Tu premio (${premio.slice(0, 50)}) te espera en ${nombre}. Mostrá tu QR en la caja.` : `Tu premio te espera en ${nombre}. Mostrá tu QR en la caja.`,
  };
}
