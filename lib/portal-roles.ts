// Quién puede hacer qué en el portal de un comercio. Puro y sin base, para
// poder testearlo: es la regla que separa a la dueña de un empleado.
//
//   dueno     ve y cambia todo: reseñas, Google, carteles, base de clientes,
//             premios, tarjeta y Caja.
//   empleado  solo opera la Caja: escanea al socio, suma sellos, entrega
//             premios y deshace lo suyo. No ve la base de clientes ni sus
//             teléfonos.
//
// Por defecto toda acción exige "dueno": una acción nueva que alguien olvide
// clasificar queda cerrada para los empleados, no abierta.

export type RolPortal = "dueno" | "empleado";

/** Lo que viene de la base o de un formulario: solo 'empleado' da empleado; lo demás es
 * dueño (así eran todas las filas anteriores a la migración 021). */
export function rolPortalValido(valor: unknown): RolPortal {
  return valor === "empleado" ? "empleado" : "dueno";
}

const NIVEL: Record<RolPortal, number> = { empleado: 1, dueno: 2 };

/** true si `rol` alcanza para una acción que exige `requerido`. */
export function rolAlcanza(rol: RolPortal | null | undefined, requerido: RolPortal): boolean {
  if (!rol) return false;
  return NIVEL[rol] >= NIVEL[requerido];
}

/** Las pestañas que ve cada rol. El empleado solo ve la Caja. */
export const PANELES_EMPLEADO: readonly string[] = ["caja"];

export function panelesVisibles(rol: RolPortal | null, todos: string[]): string[] {
  if (rol === "empleado") return todos.filter((id) => PANELES_EMPLEADO.includes(id));
  return todos;
}

/** Solo la dueña o el dueño conecta la ficha de Google (Business Profile) del local.
 * El login por Google es el mismo para todos, pero el permiso que se guarda en el
 * comercio es de quien lo conecta: un empleado que inicia sesión no lo pisa. */
export function puedeConectarGoogle(rol: RolPortal | null | undefined): boolean {
  return rolAlcanza(rol, "dueno");
}
