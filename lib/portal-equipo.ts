// Las reglas de quién puede estar en el equipo de un portal y qué se le puede hacer a cada
// cuenta. Puro y sin base, para poder testearlo: es lo que evita que una dueña se quede sin
// acceso a su propio portal, o que alguien se agregue por una puerta lateral.
//
// Quién administra el equipo: solo una dueña o un dueño identificado con su cuenta de Google.
// Un portal sin ninguna cuenta cargada (que abre solo con el código) NO se puede administrar
// desde acá: si no, cualquiera con el código se agregaría como dueño. La primera cuenta la carga
// el equipo de MetricsField desde /admin.

import type { RolPortal } from "./portal-roles";

export const MAX_EQUIPO = 15;
export const MAX_NOMBRE_MIEMBRO = 60;

export type MiembroEquipo = { email: string; nombre: string; rol: RolPortal };

/** Mismo juego de caracteres estricto que el de quien carga una operación en la Caja: este valor
 * se guarda en la base y se muestra en pantallas. */
export function emailMiembroValido(valor: unknown): string | null {
  const e = String(valor ?? "").trim().toLowerCase();
  return /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,}$/.test(e) && e.length <= 254 ? e : null;
}

/** Sin caracteres de control (un NUL rompe Postgres) y con largo acotado. */
export function nombreMiembroLimpio(valor: unknown): string {
  return String(valor ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NOMBRE_MIEMBRO);
}

export type CambioEquipo =
  | { tipo: "agregar"; email: string }
  | { tipo: "cambiar_rol"; email: string; rol: RolPortal }
  | { tipo: "quitar"; email: string };

/** null si el cambio se puede hacer; si no, el motivo en palabras para quien lo pidió.
 * `miembros` es el equipo ACTUAL (leído dentro de la misma transacción que el cambio). */
export function motivoDeRechazo(miembros: MiembroEquipo[], cambio: CambioEquipo, actorEmail: string): string | null {
  const actor = actorEmail.trim().toLowerCase();
  const objetivo = miembros.find((m) => m.email === cambio.email);
  const duenos = miembros.filter((m) => m.rol === "dueno");

  if (cambio.tipo === "agregar") {
    if (objetivo) return "Esa cuenta ya está en el equipo.";
    if (miembros.length >= MAX_EQUIPO) return `El equipo puede tener hasta ${MAX_EQUIPO} cuentas. Quitá alguna antes de sumar otra.`;
    return null;
  }

  if (!objetivo) return "Esa cuenta no está en el equipo.";

  if (cambio.email === actor) {
    // Evita quedarse afuera o sin poder administrar por un toque equivocado: lo hace otra dueña u otro dueño.
    return cambio.tipo === "quitar"
      ? "No podés quitarte a vos mismo. Pedile a otra dueña u otro dueño que lo haga."
      : "No podés cambiar tu propio rol. Pedile a otra dueña u otro dueño que lo haga.";
  }

  const esUltimoDueno = objetivo.rol === "dueno" && duenos.length <= 1;
  if (cambio.tipo === "quitar" && esUltimoDueno) return "Tiene que quedar al menos una dueña o un dueño en el equipo.";
  if (cambio.tipo === "cambiar_rol") {
    if (objetivo.rol === cambio.rol) return "Esa cuenta ya tiene ese rol.";
    if (cambio.rol === "empleado" && esUltimoDueno) return "Tiene que quedar al menos una dueña o un dueño en el equipo.";
  }
  return null;
}
