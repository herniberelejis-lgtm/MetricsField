// Reglas de lo que el dueño puede cargar desde su portal (beneficios y puntos
// a mano). Puro y sin base: se testea solo. Los topes existen porque estas
// escrituras mueven valor del comercio y la credencial es el código del portal.

export const MAX_BENEFICIOS = 20;
export const MAX_NOMBRE_BENEFICIO = 80;
export const MAX_COSTO_BENEFICIO = 100_000;

export function nombreBeneficioValido(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const limpio = v.replace(/\s+/g, " ").trim();
  return limpio.length >= 2 && limpio.length <= MAX_NOMBRE_BENEFICIO ? limpio : null;
}

function enteroEnRango(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : null;
}

export const costoBeneficioValido = (v: unknown) => enteroEnRango(v, 1, MAX_COSTO_BENEFICIO);

// ---------- Constructor de tarjeta ----------

/** Meta de sellos que entra como casilleros en un celular (ver MAX_SELLOS_VISIBLES). */
export const MIN_SELLOS_META = 2;
export const MAX_SELLOS_META = 12;

export const sellosMetaValida = (v: unknown) => enteroEnRango(v, MIN_SELLOS_META, MAX_SELLOS_META);

/** Sellos de regalo al registrarse: de 0 a uno menos que la meta (si no, la
 * tarjeta nacería completa). Se valida contra la meta ya validada. */
export function sellosBienvenidaValida(v: unknown, meta: number): number | null {
  return enteroEnRango(v, 0, Math.max(0, meta - 1));
}

/** Premio intermedio del constructor ("a los 5 sellos, 20 % off"). Sin nombre = no hay intermedio (se apaga
 * el que hubiera). Con nombre: los sellos van de 1 a uno menos que la meta, para que quede en el camino. */
export function premioIntermedioValido(
  nombre: unknown,
  sellos: unknown,
  meta: number,
): { ok: true; intermedio: { nombre: string; sellos: number } | null } | { ok: false; error: string } {
  const texto = typeof nombre === "string" ? nombre.replace(/\s+/g, " ").trim() : "";
  if (texto === "") return { ok: true, intermedio: null };
  const limpio = nombreBeneficioValido(texto);
  if (!limpio) return { ok: false, error: `El premio intermedio va de 2 a ${MAX_NOMBRE_BENEFICIO} letras.` };
  const n = enteroEnRango(sellos, 1, Math.max(1, meta - 1));
  if (n === null || n >= meta) return { ok: false, error: `El premio intermedio va de 1 a ${Math.max(1, meta - 1)} sellos: tiene que llegar antes que el premio final.` };
  return { ok: true, intermedio: { nombre: limpio, sellos: n } };
}

export const LOGO_TAMANO_MAXIMO = 2 * 1024 * 1024; // 2 MB, igual que en el panel del equipo
export const LOGO_TIPOS = ["image/png", "image/jpeg", "image/webp"] as const;

/** El formato REAL de una imagen según sus primeros bytes. El `type` que manda
 * el navegador lo controla quien sube el archivo; con el código del portal como
 * única credencial no alcanza para confiar en él. */
export function tipoImagenReal(b: Uint8Array): (typeof LOGO_TIPOS)[number] | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return "image/webp";
  }
  return null;
}
