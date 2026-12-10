import { colorMarcaValido, colorSobre, COLOR_MARCA_DEFAULT } from "@/lib/loyalty-sellos";

// La paleta de la tarjeta: a partir del color de fondo que eligió el local se derivan, en el mismo tono,
// el color de los sellos y del texto, el texto secundario y los huecos. Antes la tinta era blanco o negro
// puros: sobre un fondo pastel el negro puro desentona y el gris genérico se ve apagado. Acá todo sale
// del tono del fondo (en OKLab, donde un cambio de claridad se ve parejo a cualquier tono), siguiendo la
// regla de las guías de diseño: sobre una superficie de color, el texto secundario toma el tono de la
// superficie, nunca un gris de repuesto. Puro y sin dependencias: lo usan la tarjeta web, la tira del
// pase de Apple y el encabezado del pase.

export interface PaletaTarjeta {
  fondo: string;
  /** "claro" = fondo claro con tinta oscura; "oscuro" = fondo oscuro con tinta clara. */
  modo: "claro" | "oscuro";
  /** Texto principal y relleno de los sellos conseguidos (contraste de 7:1 o más cuando se puede, nunca menos de 4,5:1). */
  tinta: string;
  /** Texto secundario: la tinta mezclada con el fondo (4,5:1 o más). */
  suave: string;
  /** Relleno de los sellos que faltan. */
  hueco: string;
  /** Borde de los sellos que faltan (3:1 o más contra el fondo). */
  borde: string;
}

/** Los colores que se ofrecen al armar la tarjeta: seis pasteles y cuatro profundos. Cualquier color vale; esto
 * es solo lo que se muestra de entrada. Con cualquiera de ellos el texto cumple el contraste (lo prueba el test). */
export const PRESETS_COLOR = [
  { id: "crema", nombre: "Crema", hex: "#f1e7d3" },
  { id: "durazno", nombre: "Durazno", hex: "#f7d8c3" },
  { id: "rosa", nombre: "Rosa", hex: "#f3d5da" },
  { id: "lavanda", nombre: "Lavanda", hex: "#ddd6f2" },
  { id: "celeste", nombre: "Celeste", hex: "#d3e5f6" },
  { id: "menta", nombre: "Menta", hex: "#d2ebdc" },
  { id: "azul", nombre: "Azul", hex: "#1f4e80" },
  { id: "bordo", nombre: "Bordó", hex: "#7a2a35" },
  { id: "bosque", nombre: "Bosque", hex: "#1f5a44" },
  { id: "tinta", nombre: "Tinta", hex: "#1b2030" },
] as const;

type Rgb = [number, number, number];
type Lab = { L: number; a: number; b: number };

function aRgb(hex: string): Rgb {
  const h = colorMarcaValido(hex) ?? COLOR_MARCA_DEFAULT;
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

const lineal = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function aLab(hex: string): Lab {
  const [r, g, b] = aRgb(hex).map((v) => lineal(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function deLab({ L, a, b }: Lab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const canal = (x: number) => Math.round(Math.min(1, Math.max(0, gamma(x))) * 255);
  const r = canal(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = canal(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = canal(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function luminancia(hex: string): number {
  const [r, g, b] = aRgb(hex).map((v) => lineal(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre dos colores (1 a 21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Mezcla `t` (0 a 1) de `hacia` sobre `desde`, hecha en OKLab. */
function mezclar(desde: string, hacia: string, t: number): string {
  const [x, y] = [aLab(desde), aLab(hacia)];
  return deLab({ L: x.L + (y.L - x.L) * t, a: x.a + (y.a - x.a) * t, b: x.b + (y.b - x.b) * t });
}

function conTono(base: Lab, L: number, cromaMax: number, factor: number): string {
  const c = Math.hypot(base.a, base.b);
  const h = Math.atan2(base.b, base.a);
  const cc = Math.min(cromaMax, c * factor);
  return deLab({ L, a: cc * Math.cos(h), b: cc * Math.sin(h) });
}

/** Sube la mezcla con la tinta hasta que el color cumpla el contraste pedido contra el fondo. */
function conContraste(fondo: string, tinta: string, desde: number, minimo: number): string {
  let t = desde;
  let color = mezclar(fondo, tinta, t);
  while (contraste(color, fondo) < minimo && t < 1) {
    t = Math.min(1, t + 0.04);
    color = mezclar(fondo, tinta, t);
  }
  return color;
}

const cache = new Map<string, PaletaTarjeta>();

/** Los colores de una tarjeta a partir del fondo. Un color inválido cae al de la marca. */
export function paletaTarjeta(color: unknown): PaletaTarjeta {
  const fondo = colorMarcaValido(color) ?? COLOR_MARCA_DEFAULT;
  const guardada = cache.get(fondo);
  if (guardada) return guardada;
  const modo = colorSobre(fondo) === "#ffffff" ? "oscuro" : "claro";
  const base = aLab(fondo);

  let tinta: string;
  if (modo === "claro") {
    // Una tinta oscura del mismo tono, en vez de negro puro; se oscurece hasta llegar a 7:1 (o hasta donde se pueda).
    let L = 0.27;
    tinta = conTono(base, L, 0.06, 0.55);
    while (contraste(tinta, fondo) < 7 && L > 0.08) {
      L -= 0.02;
      tinta = conTono(base, L, 0.06, 0.55);
    }
  } else {
    tinta = conTono(base, 0.98, 0.02, 0.12);
  }
  // En los tonos del medio (donde blanco y negro rinden parecido) la tinta teñida puede quedar apenas por
  // debajo del mínimo: ahí se usa blanco o negro puros, que son lo más contrastado que hay.
  if (contraste(tinta, fondo) < 4.5) tinta = modo === "claro" ? "#000000" : "#ffffff";

  const paleta: PaletaTarjeta = {
    fondo,
    modo,
    tinta,
    suave: conContraste(fondo, tinta, 0.66, 4.5),
    hueco: mezclar(fondo, tinta, modo === "claro" ? 0.1 : 0.14),
    borde: conContraste(fondo, tinta, 0.4, 3),
  };
  if (cache.size > 200) cache.clear();
  cache.set(fondo, paleta);
  return paleta;
}
