// Tarjeta de sellos: la misma plata de siempre (puntos) vista como un cuadro
// de sellos. Cada visita suma `puntosPorVisita`; un sello = una visita. La meta
// es lo que cuesta el beneficio más barato, expresado en visitas. Todo se
// deriva de datos que ya existen: no hay un segundo contador que pueda
// desincronizarse del saldo.

export const COLOR_MARCA_DEFAULT = "#10131a";
/** Sellos que se dibujan como casilleros; más que esto se vuelve ilegible en un celular. */
export const MAX_SELLOS_VISIBLES = 12;

/** Íconos de sello que puede elegir el dueño: de línea, sobrios, sin emojis (el
 * manual de marca no los admite en la interfaz). Lista cerrada: el id se guarda
 * en la base y se pinta en la página pública, así que no aceptamos texto libre.
 * `trazo` es el dibujo en una grilla de 24 x 24 (se pinta con `stroke`). */
export const ICONOS_SELLO = [
  { id: "estrella", nombre: "Estrella", trazo: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z" },
  { id: "taza", nombre: "Taza", trazo: "M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3" },
  { id: "corazon", nombre: "Corazón", trazo: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" },
  { id: "check", nombre: "Tilde", trazo: "M5 12.5l4.5 4.5L19 7.5" },
  { id: "hoja", nombre: "Hoja", trazo: "M5 19c0-8 5-14 14-14 0 9-6 14-14 14zM5 19l7-7" },
  { id: "bolsa", nombre: "Bolsa", trazo: "M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" },
  { id: "copa", nombre: "Copa", trazo: "M7 3h10v5a5 5 0 0 1-10 0zM12 13v7M8 20h8" },
  { id: "corona", nombre: "Corona", trazo: "M4 18h16M4 18L3 8l5 4 4-7 4 7 5-4-1 10" },
  { id: "rayo", nombre: "Rayo", trazo: "M13 3L5 13h6l-1 8 8-10h-6z" },
  { id: "diamante", nombre: "Diamante", trazo: "M6 4h12l3 5-9 11L3 9zM3 9h18" },
] as const;

/** El regalo que ocupa el último casillero de la tarjeta: es el premio al que se llega. No se puede elegir
 * (todos los locales lo comparten): en una grilla de 24 x 24, para pintar con `stroke`. */
export const TRAZO_PREMIO = "M5 11.5V20h14v-8.5M4 7.5h16v4H4zM12 7.5V20M12 7.5C10.4 4 7 4.2 8 6.3c.6 1.2 4 1.2 4 1.2zM12 7.5c1.6-3.5 5-3.3 4-1.2-.6 1.2-4 1.2-4 1.2z";

export type IconoSelloId = (typeof ICONOS_SELLO)[number]["id"];
export const ICONO_SELLO_DEFAULT: IconoSelloId = "estrella";

/** Emojis que se guardaron antes de que existieran los íconos (migración 017
 * dejaba "⭐" por defecto): se siguen entendiendo, sin tocar la base. */
const EMOJI_VIEJOS: Record<string, IconoSelloId> = {
  "⭐": "estrella", "☕": "taza", "❤️": "corazon", "🌿": "hoja", "🛍️": "bolsa", "🍺": "copa", "🍷": "copa",
  "🍕": "estrella", "🍔": "estrella", "🍦": "estrella", "🥐": "taza", "💈": "estrella", "💅": "estrella", "🐾": "corazon",
};

/** El id de ícono que corresponde a lo guardado (un id nuevo o un emoji viejo), o null. */
export function normalizarIconoSello(v: unknown): IconoSelloId | null {
  if (typeof v !== "string") return null;
  const directo = ICONOS_SELLO.find((i) => i.id === v);
  if (directo) return directo.id;
  return EMOJI_VIEJOS[v] ?? null;
}

export function iconoSelloValido(v: unknown): v is IconoSelloId {
  return typeof v === "string" && ICONOS_SELLO.some((i) => i.id === v);
}

export function trazoDeIcono(id: unknown): string {
  return (ICONOS_SELLO.find((i) => i.id === normalizarIconoSello(id)) ?? ICONOS_SELLO[0]).trazo;
}

/** #rrggbb en minúscula, o null. */
export function colorMarcaValido(v: unknown): string | null {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null;
}

/** El verde con el que se muestra la tarjeta cuando el socio ya puede cobrar su premio. Es fijo y no
 * depende del color del local: así se reconoce de un vistazo que ganó, sea cual sea la marca. Con texto
 * blanco da 5:1 de contraste (WCAG AA). */
export const COLOR_PREMIO_LISTO = "#15803d";

/** El color con el que se pinta la tarjeta: el del local, o el verde de "premio listo" si ya ganó. Vale
 * para la tarjeta web y para el pase de Apple, así las dos cambian a la vez. */
export function colorDeTarjeta(colorMarca: unknown, premioListo: boolean): string {
  return premioListo ? COLOR_PREMIO_LISTO : (colorMarcaValido(colorMarca) ?? COLOR_MARCA_DEFAULT);
}

/** Texto blanco o casi negro según qué contraste mejor contra el color de fondo (WCAG). */
export function colorSobre(fondo: string): "#ffffff" | "#111827" {
  const hex = colorMarcaValido(fondo) ?? COLOR_MARCA_DEFAULT;
  const canal = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luz = 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
  // Blanco rinde mejor mientras el fondo sea más oscuro que ~0.18 de luminancia.
  return luz > 0.18 ? "#111827" : "#ffffff";
}

export type EstadoSellos = {
  /** Cuadro de sellos si la meta entra; si no, se muestra solo el saldo en puntos. */
  modo: "sellos" | "puntos";
  meta: number;
  conseguidos: number;
  faltan: number;
  completa: boolean;
};

export function calcularSellos(args: {
  saldo: number;
  puntosPorVisita: number;
  /** Costo del beneficio activo más barato; null si no hay ninguno cargado. */
  costoMasBarato: number | null;
}): EstadoSellos {
  const { saldo, puntosPorVisita, costoMasBarato } = args;
  if (!costoMasBarato || puntosPorVisita <= 0) return { modo: "puntos", meta: 0, conseguidos: 0, faltan: 0, completa: false };
  const meta = Math.ceil(costoMasBarato / puntosPorVisita);
  if (meta > MAX_SELLOS_VISIBLES) return { modo: "puntos", meta, conseguidos: 0, faltan: 0, completa: saldo >= costoMasBarato };
  const conseguidos = Math.min(meta, Math.floor(Math.max(0, saldo) / puntosPorVisita));
  return { modo: "sellos", meta, conseguidos, faltan: meta - conseguidos, completa: saldo >= costoMasBarato };
}
