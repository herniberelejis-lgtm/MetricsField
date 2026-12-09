// Connect de cada comercio: una página pública propia (/p/<comercio>) con botones a donde el
// cliente quiere ir y una carta que el dueño edita cuando quiere. Reglas puras y sin base, para que
// las usen el editor, la página pública, las acciones del servidor y los tests.
//
// Lo que se registra es interés, no ventas: un clic en "Reservar" no es una reserva confirmada.

import { urlSegura } from "./url";

export const CATEGORIAS = [
  { id: "menu", nombre: "Carta o menú" },
  { id: "whatsapp", nombre: "WhatsApp" },
  { id: "maps", nombre: "Cómo llegar" },
  { id: "reservas", nombre: "Reservas" },
  { id: "resenas", nombre: "Dejanos tu reseña" },
  { id: "instagram", nombre: "Instagram" },
  { id: "tienda", nombre: "Tienda o catálogo" },
  { id: "otro", nombre: "Otro" },
] as const;
export type CategoriaLink = (typeof CATEGORIAS)[number]["id"];
const IDS_CATEGORIA = new Set<string>(CATEGORIAS.map((c) => c.id));

export const MAX_LINKS = 20;
export const MAX_SECCIONES = 12;
export const MAX_ITEMS_POR_SECCION = 40;
export const MAX_ITEMS_TOTAL = 200;
/** Fotos de platos por local: acota lo que se guarda en la base (cada una pesa ~50 KB). */
export const MAX_FOTOS_POR_LOCAL = 80;

export const PRECIO_MAXIMO = 10_000_000;

export function categoriaDe(id: string): { id: CategoriaLink; nombre: string } {
  return CATEGORIAS.find((c) => c.id === id) ?? CATEGORIAS[CATEGORIAS.length - 1];
}

/** Texto de un campo: sin caracteres de control, recortado y con los espacios en limpio. */
export function limpiarTexto(valor: unknown, max: number): string {
  return String(valor ?? "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, max);
}

/** Solo https: un link a http o a otro esquema no se guarda. */
export function urlHttpsValida(valor: unknown): string | null {
  const limpia = urlSegura(String(valor ?? ""));
  if (!limpia || !/^https:\/\//i.test(limpia) || limpia.length > 500) return null;
  return limpia;
}

export type LinkValido = { etiqueta: string; subtitulo: string; categoria: CategoriaLink; url: string; activo: boolean };

export function validarLink(entrada: { etiqueta?: unknown; subtitulo?: unknown; categoria?: unknown; url?: unknown; activo?: unknown }):
  | { ok: true; link: LinkValido }
  | { ok: false; error: string } {
  const etiqueta = limpiarTexto(entrada.etiqueta, 60);
  if (!etiqueta) return { ok: false, error: "Cada botón necesita un título." };
  const url = urlHttpsValida(entrada.url);
  if (!url) return { ok: false, error: `«${etiqueta}»: el link tiene que empezar con https://` };
  const categoria = IDS_CATEGORIA.has(String(entrada.categoria)) ? (String(entrada.categoria) as CategoriaLink) : "otro";
  return {
    ok: true,
    link: { etiqueta, subtitulo: limpiarTexto(entrada.subtitulo, 90), categoria, url, activo: entrada.activo !== false },
  };
}

/** Precio en pesos enteros. Vacío = sin precio (se muestra "Consultar"); inválido = null. */
export function precioValido(valor: unknown): { ok: true; precio: number | null } | { ok: false } {
  const crudo = String(valor ?? "").trim().replace(/[$\s]/g, "");
  if (crudo === "") return { ok: true, precio: null };
  // "1.500" y "1500" son 1500; los centavos no se usan en una carta.
  const normal = crudo.replace(/\.(?=\d{3}(\D|$))/g, "").replace(/,\d{1,2}$/, "");
  if (!/^\d+$/.test(normal)) return { ok: false };
  const n = Number(normal);
  return Number.isSafeInteger(n) && n >= 0 && n <= PRECIO_MAXIMO ? { ok: true, precio: n } : { ok: false };
}

export function formatearPrecio(precio: number | null): string {
  return precio === null ? "Consultar" : `$ ${precio.toLocaleString("es-AR")}`;
}

export type ItemValido = { nombre: string; descripcion: string; precio: number | null; disponible: boolean };

export function validarItem(entrada: { nombre?: unknown; descripcion?: unknown; precio?: unknown; disponible?: unknown }):
  | { ok: true; item: ItemValido }
  | { ok: false; error: string } {
  const nombre = limpiarTexto(entrada.nombre, 60);
  if (!nombre) return { ok: false, error: "El plato necesita un nombre." };
  const p = precioValido(entrada.precio);
  if (!p.ok) return { ok: false, error: `«${nombre}»: el precio tiene que ser un número entero, por ejemplo 4500.` };
  return { ok: true, item: { nombre, descripcion: limpiarTexto(entrada.descripcion, 180), precio: p.precio, disponible: entrada.disponible !== false } };
}

export function nombreSeccionValido(valor: unknown): string | null {
  const n = limpiarTexto(valor, 45);
  return n.length >= 1 ? n : null;
}

/** ?src=instagram | qr | nfc | pieza | directo, con una etiqueta opcional: qr_mesa, nfc_mostrador. "pieza" es un cartel o chip
 * que entra por /t/<código>, donde no se distingue si fue un toque NFC o un QR. */
export function normalizarOrigen(crudo: string | null | undefined): string {
  if (!crudo) return "directo";
  const v = crudo.toLowerCase().trim();
  return /^(instagram|qr|nfc|pieza|directo)(_[a-z0-9]{1,20})?$/.test(v) ? v : "desconocido";
}

export const ETIQUETAS_ORIGEN: Record<string, string> = {
  instagram: "Instagram",
  qr: "Código QR",
  nfc: "NFC",
  pieza: "Cartel o chip",
  directo: "Directo u otro",
  desconocido: "Sin identificar",
};

/** El origen sin la etiqueta del lugar: "qr_mesa" cuenta como "qr". */
export function origenBase(origen: string): string {
  return origen.split("_")[0] || "desconocido";
}

const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|discord|slack|preview|headless|lighthouse|curl|wget|python|httpclient|axios|node-fetch/i;

/** Robots, previsualizadores de links y prefetch no cuentan como visitas ni clics. */
export function debeIgnorarse(userAgent: string | null | undefined, proposito: string | null | undefined): boolean {
  if (!userAgent || BOTS.test(userAgent)) return true;
  return /prefetch|prerender/i.test(proposito ?? "");
}

export const COLOR_PAGINA_DEFAULT = "#1F4E80";
export type TemaPagina = "claro" | "oscuro";
export function temaValido(v: unknown): TemaPagina {
  return v === "oscuro" ? "oscuro" : "claro";
}

/** Color del texto que se lee sobre un fondo: oscuro sobre fondos claros, blanco sobre oscuros. */
export function textoSobre(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#1A1A1A" : "#FFFFFF";
}
