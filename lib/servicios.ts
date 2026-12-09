// Qué servicios tiene contratados cada comercio: reseñas, club o los dos.
// Puro y sin base, para que lo usen el panel del equipo, el portal y los tests.
// Siempre hay al menos uno: un comercio sin ningún servicio no tiene qué mostrar.

export type Servicios = { resenas: boolean; club: boolean };
export type PlanServicios = "resenas" | "resenas_club" | "club";

export const PLANES: { id: PlanServicios; nombre: string; detalle: string }[] = [
  { id: "resenas", nombre: "Solo reseñas", detalle: "Panel de reseñas en Google, como hasta ahora." },
  { id: "resenas_club", nombre: "Reseñas y club", detalle: "Todo el panel: reseñas, club de clientes y caja." },
  { id: "club", nombre: "Solo club", detalle: "Club de clientes y caja, sin el panel de reseñas." },
];

export function serviciosDePlan(plan: PlanServicios): Servicios {
  if (plan === "club") return { resenas: false, club: true };
  if (plan === "resenas_club") return { resenas: true, club: true };
  return { resenas: true, club: false };
}

export function planDe(s: Servicios): PlanServicios {
  if (s.club && !s.resenas) return "club";
  if (s.club && s.resenas) return "resenas_club";
  // Sin club (o, por un dato roto, sin nada): reseñas, que es lo que tenía todo cliente hasta hoy.
  return "resenas";
}

/** Lo que llega de un formulario: solo uno de los tres planes, o null. */
export function planValido(v: unknown): PlanServicios | null {
  return v === "resenas" || v === "resenas_club" || v === "club" ? v : null;
}
