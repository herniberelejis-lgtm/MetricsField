import "server-only";
import crypto from "node:crypto";
import { PAGINA_CONFIG, type TipoChip } from "./chip-protocolo";

// Blindaje de escritura de los chips NFC (NTAG213/215/216).
//
// Problema: un chip virgen o sin protección lo puede reescribir cualquiera con
// una app gratis (NFC Tools) y apuntar el cartel a otro lado. El servidor no
// puede impedirlo: si el chip manda a otro dominio, el pedido ni pasa por
// nosotros. La única defensa real está EN el chip: contraseña de escritura.
//
// Diseño: cada chip tiene una contraseña PROPIA, derivada con HMAC-SHA256 del
// UID del chip y de un secreto que solo vive en el servidor (CHIP_SECRET). No
// se guarda en ningún lado: se recalcula cuando hace falta. Quien no pase por
// MetricsField (login de admin) no la puede obtener, y conocer la de un chip
// no sirve para ningún otro. Las lecturas siguen libres (el teléfono del
// cliente final tiene que poder leer el link sin contraseña).

// El modelo y las páginas de configuración de cada NTAG viven en lib/chip-protocolo.ts (puro, para
// poder copiarlo a la app y probarlo contra un chip simulado). Acá solo se derivan las contraseñas.
export type { TipoChip };

export function tipoChipValido(t: unknown): t is TipoChip {
  return t === "ntag213" || t === "ntag215" || t === "ntag216";
}

/** UID de 7 bytes (NTAG21x) en hex, con o sin ":" — se normaliza a minúscula. */
export function normalizarUid(uid: string): string | null {
  const limpio = uid.replace(/[:\s-]/g, "").toLowerCase();
  return /^[0-9a-f]{14}$/.test(limpio) ? limpio : null;
}

function secreto(): Buffer {
  const hex = process.env.CHIP_SECRET ?? "";
  const buf = Buffer.from(hex, "hex");
  if (buf.length < 32) {
    throw new Error("Falta CHIP_SECRET (64 caracteres hex) — generala con: openssl rand -hex 32");
  }
  return buf;
}

export type CredencialesChip = {
  /** Contraseña de 4 bytes (8 hex). */
  pwd: string;
  /** Confirmación de 2 bytes (4 hex): el chip la devuelve si la clave fue correcta. */
  pack: string;
};

/** Contraseña y PACK propios de un chip, a partir de su UID. Determinista:
 * el mismo UID da siempre lo mismo mientras no cambie CHIP_SECRET. */
export function credencialesDeChip(uid: string): CredencialesChip {
  const u = normalizarUid(uid);
  if (!u) throw new Error("UID de chip inválido (se esperan 7 bytes en hex).");
  const mac = crypto.createHmac("sha256", secreto()).update(`chip-v1:${u}`).digest();
  // pwd = 0xFFFFFFFF es el valor de fábrica: nunca lo usamos como clave real.
  const pwd = mac.subarray(0, 4);
  if (pwd.every((b) => b === 0xff)) pwd[0] = 0x00;
  return { pwd: pwd.toString("hex"), pack: mac.subarray(4, 6).toString("hex") };
}

/** Qué páginas hay que escribir para dejar el chip con escritura protegida.
 * ORIENTATIVO: lo que se escribe y en qué orden. La app NO tiene que volcar estas páginas a ciegas
 * sino usar protegerChip (lib/chip-protocolo.ts), que además comprueba el modelo del chip y conserva los
 * bits de configuración que no le corresponden (este volcado pisa el byte MIRROR, que en el 215/216
 * trae de fábrica el bit de modulación fuerte).
 * Orden importa: primero PWD y PACK, después ACCESS y por último AUTH0, que es
 * la que activa la protección (si se activara antes, el resto de las
 * escrituras se rechazarían). Cada página son 4 bytes en hex.
 *
 *  - PWD  → contraseña propia del chip.
 *  - PACK → confirmación (2 bytes) + 2 bytes en cero.
 *  - ACCESS → (byte 1 = 0x05, el VCTID de fábrica, se conserva)
 *             PROT=0 (la contraseña se pide solo para ESCRIBIR; leer es libre),
 *             CFGLCK=0, AUTHLIM=7 (a los 7 intentos fallidos el chip deja de
 *             aceptar claves para siempre: frena la fuerza bruta; el chip
 *             sigue siendo legible y sigue apuntando a nuestro link).
 *  - AUTH0 → 0x04: protege desde la primera página de datos en adelante,
 *            incluida la propia configuración.
 */
export function planProteccion(tipo: TipoChip, uid: string): { pagina: number; datos: string }[] {
  const base = PAGINA_CONFIG[tipo];
  const { pwd, pack } = credencialesDeChip(uid);
  return [
    { pagina: base + 2, datos: pwd },
    { pagina: base + 3, datos: `${pack}0000` },
    { pagina: base + 1, datos: "07050000" },
    { pagina: base, datos: "000000" + "04" },
  ];
}
