import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Prueba del equipo del portal contra un Postgres REAL: las reglas (última dueña, uno mismo, tope) y,
// sobre todo, que dos cambios a la vez no puedan dejar el portal sin ninguna dueña. No corre en la
// verificación común porque necesita una base; se activa con TEST_DATABASE_URL apuntando a una base de
// prueba con db/schema.sql y db/seed.sql cargados. NUNCA la apuntes a producción: crea y borra datos.

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Equipo del portal contra base real", () => {
  const comercio = "barberia-guemes";
  const otro = "resto-nueva-cordoba";
  const d1 = "dueno1@prueba-equipo.test";
  const d2 = "dueno2@prueba-equipo.test";
  const emp = "empleado@prueba-equipo.test";
  let sql: typeof import("@/lib/sql").sql;
  let E: typeof import("@/lib/db/portal-usuarios");

  const mails = async (c = comercio) =>
    (await sql`SELECT email, rol FROM portal_usuarios WHERE comercio_id = ${c} ORDER BY email`).map((r) => `${r.email}:${r.rol}`);

  // Las reglas cuentan a TODO el equipo del local (la última dueña, el tope), así que la prueba parte de un
  // equipo vacío: respalda las cuentas que ya hubiera en estos dos locales y las restaura al terminar.
  let respaldo: { comercio_id: string; email: string; nombre: string; rol: string }[] = [];

  async function limpiar() {
    await sql`DELETE FROM portal_usuarios WHERE comercio_id IN (${comercio}, ${otro})`;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ sql } = await import("@/lib/sql"));
    E = await import("@/lib/db/portal-usuarios");
    respaldo = (await sql`SELECT comercio_id, email, nombre, rol FROM portal_usuarios WHERE comercio_id IN (${comercio}, ${otro})`) as unknown as typeof respaldo;
    await limpiar();
  });
  afterAll(async () => {
    if (!sql) return;
    await limpiar();
    for (const r of respaldo) {
      await sql`INSERT INTO portal_usuarios (comercio_id, email, nombre, rol) VALUES (${r.comercio_id}, ${r.email}, ${r.nombre}, ${r.rol})`;
    }
    await sql.end({ timeout: 2 });
  });

  it("suma, cambia el rol y quita, y cada paso queda como corresponde", async () => {
    await sql`INSERT INTO portal_usuarios (comercio_id, email, nombre, rol) VALUES (${comercio}, ${d1}, 'Dueña uno', 'dueno')`;
    let r = await E.sumarMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: emp, nombre: "Pedro", rol: "empleado" });
    expect(r.ok).toBe(true);
    expect(await mails()).toEqual([`${d1}:dueno`, `${emp}:empleado`]);

    r = await E.cambiarRolMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: emp, rol: "dueno" });
    expect(r.ok).toBe(true);
    expect(await mails()).toEqual([`${d1}:dueno`, `${emp}:dueno`]);

    r = await E.quitarMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: emp });
    expect(r.ok).toBe(true);
    expect(await mails()).toEqual([`${d1}:dueno`]);
  });

  it("no se puede sumar a quien ya está, ni quitar a la última dueña, ni a uno mismo", async () => {
    const repetido = await E.sumarMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: d1, nombre: "", rol: "empleado" });
    expect(repetido).toEqual({ ok: false, error: expect.stringMatching(/ya está/) });
    const sola = await E.quitarMiembroEquipo({ comercioId: comercio, actorEmail: "otra@x.com", email: d1 });
    expect(sola).toEqual({ ok: false, error: expect.stringMatching(/al menos una dueña/) });
    const yo = await E.cambiarRolMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: d1, rol: "empleado" });
    expect(yo.ok).toBe(false);
    expect(await mails()).toEqual([`${d1}:dueno`]);
  });

  it("dos dueñas quitándose a la vez: una sola gana y siempre queda una", async () => {
    await E.sumarMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: d2, nombre: "", rol: "dueno" });
    const [a, b] = await Promise.all([
      E.quitarMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: d2 }),
      E.quitarMiembroEquipo({ comercioId: comercio, actorEmail: d2, email: d1 }),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const quedan = await mails();
    expect(quedan).toHaveLength(1);
    expect(quedan[0]).toMatch(/:dueno$/);
  });

  it("dos dueñas bajándose el rol a la vez: queda al menos una", async () => {
    await limpiar();
    await sql`INSERT INTO portal_usuarios (comercio_id, email, rol) VALUES (${comercio}, ${d1}, 'dueno'), (${comercio}, ${d2}, 'dueno')`;
    const [a, b] = await Promise.all([
      E.cambiarRolMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: d2, rol: "empleado" }),
      E.cambiarRolMiembroEquipo({ comercioId: comercio, actorEmail: d2, email: d1, rol: "empleado" }),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect((await mails()).filter((m) => m.endsWith(":dueno"))).toHaveLength(1);
  });

  it("el tope del equipo se respeta aunque lleguen muchas altas juntas", async () => {
    await limpiar();
    await sql`INSERT INTO portal_usuarios (comercio_id, email, rol) VALUES (${comercio}, ${d1}, 'dueno')`;
    const altas = await Promise.all(
      Array.from({ length: 25 }, (_, i) => E.sumarMiembroEquipo({ comercioId: comercio, actorEmail: d1, email: `emp${i}@prueba-equipo.test`, nombre: "", rol: "empleado" })),
    );
    expect(altas.filter((r) => r.ok)).toHaveLength(14); // 1 dueña + 14 = 15
    expect(await mails()).toHaveLength(15);
  });

  it("un cambio en el equipo de un local no toca el de otro", async () => {
    await limpiar();
    await sql`INSERT INTO portal_usuarios (comercio_id, email, rol) VALUES (${comercio}, ${d1}, 'dueno'), (${otro}, ${d1}, 'dueno'), (${otro}, ${emp}, 'empleado')`;
    const r = await E.quitarMiembroEquipo({ comercioId: comercio, actorEmail: "x@x.com", email: emp });
    expect(r.ok).toBe(false); // emp no está en `comercio`
    expect(await mails(otro)).toEqual([`${d1}:dueno`, `${emp}:empleado`]);
  });
});
