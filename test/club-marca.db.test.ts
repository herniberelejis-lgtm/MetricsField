import { afterAll, beforeAll, describe, expect, it } from "vitest";

// El Club es de la CUENTA (la marca) y se usa en cualquiera de sus locales. Contra un Postgres REAL: a qué club
// pertenece cada local, que el guardia siga exigiendo las cuatro condiciones, que dos marcas no se mezclen y
// que una sucursal que ya tenía socios propios conserve su club. Se activa con TEST_DATABASE_URL (base de
// prueba; nunca la de producción).

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Club por marca contra base real", () => {
  let L: typeof import("@/lib/loyalty");
  let D: typeof import("@/lib/db/loyalty");
  let sql: typeof import("@/lib/sql").sql;
  const id = {
    raiz: "zz-club-raiz", valle: "zz-club-valle", gauss: "zz-club-gauss", gauss2: "zz-club-gauss-viejo", caida: "zz-club-caida",
    otraRaiz: "zz-club-otra", otraSuc: "zz-club-otra-suc",
  };
  const todos = Object.values(id);

  async function comercio(cid: string, o: { padre?: string; estado?: string; loyalty?: boolean } = {}) {
    await sql`
      INSERT INTO comercios (id, codigo_acceso, nombre, rubro, zona, plan, estado, contacto, google_review_url, busqueda_clave, fee, tono_marca, fecha_alta, comercio_padre_id, tiene_loyalty)
      VALUES (${cid}, ${`cod-${cid}`}, ${`Marca ${cid}`}, 'Restaurante / Bar', 'Nueva Córdoba', 'Premium', ${o.estado ?? "activo"}, '', '', ${cid}, 0, 'cercano', '2026-01-01', ${o.padre ?? null}, ${o.loyalty ?? false})
    `;
  }
  async function programa(cid: string, activo = true) {
    await sql`INSERT INTO programas_loyalty (comercio_id, activo) VALUES (${cid}, ${activo})`;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    process.env.LOYALTY_ENABLED = "true";
    L = await import("@/lib/loyalty");
    D = await import("@/lib/db/loyalty");
    sql = (await import("@/lib/sql")).sql;
    for (const c of [...todos].reverse()) await sql`DELETE FROM comercios WHERE id = ${c}`;
    await sql`DELETE FROM clientes_finales WHERE telefono LIKE '+549000%'`;

    await comercio(id.raiz, { loyalty: true });
    await programa(id.raiz);
    await comercio(id.valle, { padre: id.raiz });                       // local activo de la marca
    await comercio(id.gauss, { padre: id.raiz, estado: "pausado" });    // local pausado
    await comercio(id.caida, { padre: id.raiz, estado: "baja" });       // local dado de baja
    // Una sucursal que ya tenía un club propio con socios (de antes de que el club fuera de la marca).
    await comercio(id.gauss2, { padre: id.raiz, loyalty: true });
    await programa(id.gauss2);
    const persona = await D.crearClienteFinal({ telefono: "+549000111", nombre: "Socia vieja", email: "" });
    await D.obtenerOCrearMembresia(persona.id, id.gauss2);
    // Otra marca, con su propio local.
    await comercio(id.otraRaiz, { loyalty: true });
    await programa(id.otraRaiz);
    await comercio(id.otraSuc, { padre: id.otraRaiz });
  });

  afterAll(async () => {
    for (const c of [...todos].reverse()) await sql`DELETE FROM comercios WHERE id = ${c}`;
    await sql`DELETE FROM clientes_finales WHERE telefono LIKE '+549000%'`;
  });

  it("un local usa el club de su cuenta; una cuenta es su propio club", async () => {
    expect(await D.clubDeLocal(id.raiz)).toBe(id.raiz);
    expect(await D.clubDeLocal(id.valle)).toBe(id.raiz);
    expect(await D.clubDeLocal("zz-no-existe")).toBe("zz-no-existe");
  });

  it("una sucursal que ya tiene socios propios conserva su club (nadie queda huérfano)", async () => {
    expect(await D.clubDeLocal(id.gauss2)).toBe(id.gauss2);
  });

  it("el guardia devuelve el club de la cuenta cuando se pide desde un local", async () => {
    const desdeLocal = await L.comercioConLoyalty(id.valle);
    const desdeCuenta = await L.comercioConLoyalty(id.raiz);
    expect(desdeLocal?.comercio.id).toBe(id.raiz);
    expect(desdeLocal?.programa.comercioId).toBe(id.raiz);
    expect(desdeCuenta?.comercio.id).toBe(id.raiz);
  });

  it("un local pausado o dado de baja no atiende, aunque la cuenta sí", async () => {
    expect(await L.comercioConLoyalty(id.gauss)).toBeNull();
    expect(await L.comercioConLoyalty(id.caida)).toBeNull();
    expect(await L.comercioConLoyalty(id.valle)).not.toBeNull();
  });

  it("dos marcas no se mezclan", async () => {
    expect((await L.comercioConLoyalty(id.otraSuc))?.comercio.id).toBe(id.otraRaiz);
    expect(await D.clubDeLocal(id.otraSuc)).not.toBe(id.raiz);
  });

  it("sigue exigiendo las cuatro condiciones sobre el club de la cuenta", async () => {
    await sql`UPDATE programas_loyalty SET activo = FALSE WHERE comercio_id = ${id.raiz}`;
    expect(await L.comercioConLoyalty(id.valle)).toBeNull();
    await sql`UPDATE programas_loyalty SET activo = TRUE WHERE comercio_id = ${id.raiz}`;

    await sql`UPDATE comercios SET tiene_loyalty = FALSE WHERE id = ${id.raiz}`;
    expect(await L.comercioConLoyalty(id.valle)).toBeNull();
    await sql`UPDATE comercios SET tiene_loyalty = TRUE WHERE id = ${id.raiz}`;

    await sql`UPDATE comercios SET estado = 'baja' WHERE id = ${id.raiz}`;
    expect(await L.comercioConLoyalty(id.valle)).toBeNull();
    expect(await L.comercioConLoyalty(id.raiz)).toBeNull();
    await sql`UPDATE comercios SET estado = 'activo' WHERE id = ${id.raiz}`;

    expect(await L.comercioConLoyalty(id.valle)).not.toBeNull();
  });

  it("la tarjeta de un socio de la marca se encuentra pidiéndola desde cualquier local", async () => {
    const persona = await D.crearClienteFinal({ telefono: "+549000222", nombre: "Socio", email: "" });
    const alta = await D.obtenerOCrearMembresia(persona.id, (await L.comercioConLoyalty(id.valle))!.comercio.id);
    const encontrada = await D.getMembresia(persona.id, await D.clubDeLocal(id.valle));
    expect(encontrada?.id).toBe(alta.id);
    expect(encontrada?.comercioId).toBe(id.raiz);
  });
});
