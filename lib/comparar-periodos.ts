// Cómo se dice un cambio contra el período anterior en el portal (DESIGN.md §2):
// sin dato con qué comparar, un guion; nunca "+100%" desde cero ni un cero inventado.
// Puro y sin base, para que lo usen las pantallas y los tests.

export type Cambio = {
  dir: "up" | "down" | "flat";
  /** Qué se muestra después de la flecha, ya redactado. */
  texto: string;
  /** Todas las métricas del portal mejoran al subir. */
  bueno: boolean;
};

/** Cambio de un conteo contra el período anterior; null si no hay con qué comparar. */
export function cambioDeConteo(actual: number, anterior: number, referencia: string): Cambio | null {
  if (!Number.isFinite(actual) || !Number.isFinite(anterior) || anterior <= 0) return null;
  const dif = actual - anterior;
  if (dif === 0) return { dir: "flat", texto: `igual que ${referencia}`, bueno: true };
  const abs = Math.abs(dif);
  return dif > 0
    ? { dir: "up", texto: `${abs} más que ${referencia}`, bueno: true }
    : { dir: "down", texto: `${abs} menos que ${referencia}`, bueno: false };
}

/** Cambio de una calificación (1 a 5) contra el período anterior; null si no hay con qué comparar. */
export function cambioDeCalificacion(actual: number | null, anterior: number | null, referencia: string): Cambio | null {
  if (actual === null || anterior === null || !Number.isFinite(actual) || !Number.isFinite(anterior)) return null;
  const dif = Math.round((actual - anterior) * 10) / 10;
  const num = (n: number) => Math.abs(n).toFixed(1).replace(".", ",");
  if (dif === 0) return { dir: "flat", texto: `igual que ${referencia}`, bueno: true };
  return dif > 0
    ? { dir: "up", texto: `${num(dif)} más que ${referencia}`, bueno: true }
    : { dir: "down", texto: `${num(dif)} menos que ${referencia}`, bueno: false };
}
