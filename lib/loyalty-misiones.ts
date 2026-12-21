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

/** Redes donde se pueden subir historias y etiquetar a un local (YouTube no tiene). */
const REDES_CON_HISTORIAS = ["instagram", "facebook", "tiktok"];

/** Valida el link del perfil: https, de una red conocida, sin credenciales ni puerto raro. Con
 * `conHistorias`, solo las redes donde se pueden subir historias. */
export function validarUrlRed(crudo: unknown, opciones: { conHistorias?: boolean } = {}): ResultadoUrlRed {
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
    if (red.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
      if (opciones.conHistorias && !REDES_CON_HISTORIAS.includes(clave)) {
        return { ok: false, error: "Para una historia hace falta el perfil de Instagram, Facebook o TikTok." };
      }
      return { ok: true, url: u.toString(), red: clave };
    }
  }
  return {
    ok: false,
    error: opciones.conHistorias ? "Para una historia hace falta el perfil de Instagram, Facebook o TikTok." : "Por ahora aceptamos links de Instagram, TikTok, Facebook y YouTube.",
  };
}

/** El @usuario de un perfil ("https://www.instagram.com/lagranferia/" → "@lagranferia"), o null si no se
 * puede leer con seguridad. Se usa para decirle al cliente a quién etiquetar. */
export function usuarioDeRed(url: unknown): string | null {
  const r = validarUrlRed(url);
  if (!r.ok) return null;
  const partes = new URL(r.url).pathname.split("/").filter(Boolean);
  const primera = partes[0]?.replace(/^@/, "") ?? "";
  if (!/^[A-Za-z0-9._]{1,40}$/.test(primera) || /^(p|reel|reels|stories|explore|watch|channel|c|user|profile\.php)$/i.test(primera)) return null;
  return `@${primera}`;
}

export function nombreDeRed(red: string): string {
  return REDES[red]?.nombre ?? "redes";
}

export function puntosMisionValidos(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,4}$/.test(v.trim()) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_PUNTOS_MISION ? n : null;
}

export const TIPOS_MISION: readonly TipoMisionLoyalty[] = ["seguir_redes", "historia", "resena_google", "referido"];

export function tipoMisionValido(v: unknown): v is TipoMisionLoyalty {
  return typeof v === "string" && (TIPOS_MISION as readonly string[]).includes(v);
}

/** ¿La confirma el cajero? Todo lo que no se verifica solo. El referido se acredita solo cuando el amigo se registra. */
export function confirmaElCajero(tipo: TipoMisionLoyalty): boolean {
  return tipo !== "referido";
}

/** Texto corto para la Caja y el panel: "Seguir en Instagram", "Subir una historia en Instagram"… */
export function etiquetaMision(m: { tipo: TipoMisionLoyalty; url: string }): string {
  if (m.tipo === "resena_google") return "Opinar en Google";
  if (m.tipo === "referido") return "Traer a un amigo";
  const r = validarUrlRed(m.url);
  if (m.tipo === "historia") return r.ok ? `Subir una historia en ${nombreDeRed(r.red)}` : "Subir una historia";
  return r.ok ? `Seguir en ${nombreDeRed(r.red)}` : "Seguir en redes";
}

/** Lo que dice la misión en la tarjeta del cliente: concreta, con la red y el @usuario cuando se conocen. */
export function descripcionParaCliente(m: { tipo: TipoMisionLoyalty; url: string }): string {
  const r = validarUrlRed(m.url);
  const red = r.ok ? nombreDeRed(r.red) : "redes";
  const usuario = usuarioDeRed(m.url);
  if (m.tipo === "resena_google") return "Dejá tu opinión en Google, la que sea.";
  if (m.tipo === "referido") return "Invitá a un amigo: sumás cuando se registra.";
  if (m.tipo === "historia") return usuario ? `Subí una historia en ${red} y etiquetá a ${usuario}.` : `Subí una historia en ${red} y etiquetanos.`;
  return usuario ? `Seguinos en ${red}: ${usuario}.` : `Seguinos en ${red}.`;
}

/** Cuántas misiones entran en el pase de la Wallet: es un texto corto, no la lista completa. */
export const MAX_MISIONES_EN_PASE = 4;

/** Las misiones activas en renglones cortos para el pase de la Wallet (dorso de Apple, módulo de Google):
 * "Subí una historia en Instagram y etiquetá a @local. (+1 sello)". Mismas reglas que la tarjeta web: una
 * misión de redes sin link válido no se muestra, porque el cliente no tendría adónde ir. */
export function lineasDeMisionesParaPase(
  misiones: { tipo: TipoMisionLoyalty; url: string; puntos: number; activa: boolean }[],
  puntosPorVisita: number,
  enSellos: boolean,
): string[] {
  const lineas: string[] = [];
  for (const m of misiones) {
    if (!m.activa) continue;
    if ((m.tipo === "seguir_redes" || m.tipo === "historia") && !validarUrlRed(m.url).ok) continue;
    const texto = `${descripcionParaCliente(m)} (+${valorDeMision(m.puntos, puntosPorVisita, enSellos)})`;
    lineas.push(texto.length > 110 ? `${texto.slice(0, 109).trimEnd()}…` : texto);
    if (lineas.length >= MAX_MISIONES_EN_PASE) break;
  }
  return lineas;
}

/** Lo que dice el botón de la misión en la tarjeta del cliente. */
export function botonParaCliente(tipo: TipoMisionLoyalty): string {
  return { resena_google: "Opinar en Google", seguir_redes: "Seguir", historia: "Abrir", referido: "Invitar" }[tipo];
}

/** Qué le pide el cajero al socio para confirmar la misión: se confirma mirando, no creyendo. */
export function pedidoDelCajero(tipo: TipoMisionLoyalty): string {
  switch (tipo) {
    case "seguir_redes":
      return "Pedile que te muestre en su celular que ya sigue al local.";
    case "historia":
      return "Pedile que te muestre la historia publicada, con el local etiquetado.";
    case "resena_google":
      return "Pedile que te muestre la opinión publicada en Google.";
    default:
      return "";
  }
}

/** "1 sello" / "2 sellos" cuando los puntos son sellos enteros de la tarjeta; si no, en puntos. */
export function valorDeMision(puntos: number, puntosPorVisita: number, enSellos: boolean): string {
  const pv = Math.max(1, Math.floor(puntosPorVisita) || 1);
  if (enSellos && puntos % pv === 0) {
    const n = puntos / pv;
    return `${n} ${n === 1 ? "sello" : "sellos"}`;
  }
  return `${puntos} ${puntos === 1 ? "punto" : "puntos"}`;
}

/** ¿Pide el link de un perfil? Seguir en redes y subir una historia. */
export function pideLinkDePerfil(tipo: TipoMisionLoyalty): boolean {
  return tipo === "seguir_redes" || tipo === "historia";
}

/** Aviso que el dueño tiene que leer antes de activar la misión de reseñas. */
export const AVISO_RESENA_GOOGLE =
  "Google no permite premiar las reseñas: puede borrarlas y, si se repite, dejar de mostrar las reseñas de tu local. " +
  "Activala solo si lo decidiste con ese riesgo en cuenta.";
