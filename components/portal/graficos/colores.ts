// Colores de los gráficos del portal. Las tres series salen de la paleta categórica validada
// (scripts/validate_palette.js: azul, naranja, aqua), en su paso claro y su paso oscuro. El orden es fijo
// y el color sigue a la serie, nunca a su posición. El héroe oscuro del Inicio usa superficie #151A22.
export const SERIE = {
  claro: ["#257de0", "#f47230", "#00b894"],
  oscuro: ["#338ced", "#e76624", "#00a888"],
} as const;

export const TEMA = {
  claro: { superficie: "#FFFFFF", texto: "#1A1A1A", suave: "#5B6470", rejilla: "#E9ECF0", ejes: "#8A929D" },
  oscuro: { superficie: "#151A22", texto: "#F2F4F7", suave: "#A9B4C2", rejilla: "#262E3A", ejes: "#7E8A99" },
} as const;

export type TemaGrafico = keyof typeof TEMA;

/** Techo "redondo" para el eje: 4, 5, 10, 20, 50, 100… */
export function techoLindo(max: number): number {
  if (max <= 4) return 4;
  const pot = 10 ** Math.floor(Math.log10(max));
  const n = max / pot;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pot;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "2026-12-09" → "9 dic". */
export function fechaCorta(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MESES[(m || 1) - 1]}`;
}
