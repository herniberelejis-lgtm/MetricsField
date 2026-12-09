// Reglas de lo que el dueño puede cargar desde su portal (beneficios y puntos
// a mano). Puro y sin base: se testea solo. Los topes existen porque estas
// escrituras mueven valor del comercio y la credencial es el código del portal.

export const MAX_BENEFICIOS = 20;
export const MAX_NOMBRE_BENEFICIO = 80;
export const MAX_COSTO_BENEFICIO = 100_000;
/** Puntos que se pueden sumar de una sola vez a un socio (un ticket grande, no un regalo infinito). */
export const MAX_PUNTOS_MANUAL = 500;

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
export const puntosManualValido = (v: unknown) => enteroEnRango(v, 1, MAX_PUNTOS_MANUAL);

/** Identificador de una operación (lo genera el formulario): hace que un doble toque no sume dos veces. */
export function nonceValido(v: unknown): string | null {
  return typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null;
}
