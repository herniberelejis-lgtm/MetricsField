// Tarjeta de sellos: la misma plata de siempre (puntos) vista como un cuadro
// de sellos. Cada visita suma `puntosPorVisita`; un sello = una visita. La meta
// es lo que cuesta el beneficio más barato, expresado en visitas. Todo se
// deriva de datos que ya existen: no hay un segundo contador que pueda
// desincronizarse del saldo.

export const COLOR_MARCA_DEFAULT = "#10131a";
export const ICONO_SELLO_DEFAULT = "⭐";
/** Sellos que se dibujan como casilleros; más que esto se vuelve ilegible en un celular. */
export const MAX_SELLOS_VISIBLES = 12;

/** Emojis que el equipo puede elegir (lista cerrada: se guarda en la base y se
 * pinta en la página pública, así que no aceptamos texto libre). */
export const ICONOS_SELLO = ["⭐", "☕", "🍕", "🍔", "🍦", "🥐", "🍺", "🍷", "💈", "💅", "🛍️", "❤️", "🌿", "🐾"] as const;

export function iconoSelloValido(v: unknown): v is (typeof ICONOS_SELLO)[number] {
  return typeof v === "string" && (ICONOS_SELLO as readonly string[]).includes(v);
}

/** #rrggbb en minúscula, o null. */
export function colorMarcaValido(v: unknown): string | null {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null;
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
