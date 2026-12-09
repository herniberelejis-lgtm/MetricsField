import type { TipoMisionLoyalty } from "./types";

// Reglas de las misiones que arma el dueño desde su portal. Puras y sin base:
// se testean solas (test/loyalty-misiones.test.ts).
//
// Qué se quiere impedir:
//  1. Un link que mande al cliente a cualquier lado: "seguir en redes" solo acepta
//     https de redes conocidas, sin usuario ni clave dentro del link.
//  2. Puntos infinitos: tope de puntos por misión y de misiones por local; cada una
//     se cobra una sola vez por socio (lo garantiza la base con la clave de idempotencia).
//  3. Una misión que no se puede comprobar sumando sola: reseña y redes las confirma
//     el cajero con su usuario. Solo "traer a un amigo" se acredita solo.

export const MAX_PUNTOS_MISION = 100;
export const MAX_MISIONES = 6;
/** Confirmaciones de misión que puede hacer un local por día: tope de daño si alguien filtra el acceso. */
export const MAX_CONFIRMACIONES_LOCAL_DIA = 100;

const REDES: Record<string, { nombre: string; hosts: string[] }> = {
  instagram: { nombre: "Instagram", hosts: ["instagram.com"] },
  tiktok: { nombre: "TikTok", hosts: ["tiktok.com"] },
  facebook: { nombre: "Facebook", hosts: ["facebook.com", "fb.com"] },
  youtube: { nombre: "YouTube", hosts: ["youtube.com", "youtu.be"] },
};

export type ResultadoUrlRed = { ok: true; url: string; red: string } | { ok: false; error: string };

/** Valida el link de "seguir en redes": https, de una red conocida, sin credenciales ni puerto raro. */
export function validarUrlRed(crudo: unknown): ResultadoUrlRed {
  const texto = typeof crudo === "string" ? crudo.trim() : "";
  if (!texto || texto.length > 200) return { ok: false, error: "Pegá el link de tu perfil (Instagram, TikTok, Facebook o YouTube)." };
  let u: URL;
  try {
    u = new URL(texto);
  } catch {
    return { ok: false, error: "Ese link no es válido. Copialo completo, con https://." };
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) {
    return { ok: false, error: "El link tiene que empezar con https:// y no puede tener usuario ni puerto." };
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  for (const [clave, red] of Object.entries(REDES)) {
    if (red.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return { ok: true, url: u.toString(), red: clave };
  }
  return { ok: false, error: "Por ahora aceptamos links de Instagram, TikTok, Facebook y YouTube." };
}

export function nombreDeRed(red: string): string {
  return REDES[red]?.nombre ?? "redes";
}

export function puntosMisionValidos(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,4}$/.test(v.trim()) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_PUNTOS_MISION ? n : null;
}

export const TIPOS_MISION: readonly TipoMisionLoyalty[] = ["seguir_redes", "resena_google", "referido"];

export function tipoMisionValido(v: unknown): v is TipoMisionLoyalty {
  return typeof v === "string" && (TIPOS_MISION as readonly string[]).includes(v);
}

/** ¿La confirma el cajero? Todo lo que no se verifica solo. El referido se acredita solo cuando el amigo se registra. */
export function confirmaElCajero(tipo: TipoMisionLoyalty): boolean {
  return tipo !== "referido";
}

/** Texto corto para la Caja y el panel: "Seguir en Instagram", "Opinar en Google"… */
export function etiquetaMision(m: { tipo: TipoMisionLoyalty; url: string }): string {
  if (m.tipo === "resena_google") return "Opinar en Google";
  if (m.tipo === "referido") return "Traer a un amigo";
  const r = validarUrlRed(m.url);
  return r.ok ? `Seguir en ${nombreDeRed(r.red)}` : "Seguir en redes";
}

/** Aviso que el dueño tiene que leer antes de activar la misión de reseñas. */
export const AVISO_RESENA_GOOGLE =
  "Google no permite premiar las reseñas: puede borrarlas y, si se repite, dejar de mostrar las reseñas de tu local. " +
  "Activala solo si lo decidiste con ese riesgo en cuenta.";
