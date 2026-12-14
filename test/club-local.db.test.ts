import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// En qué local se hizo cada sello o canje (migración 029), contra un Postgres REAL. Prueba las dos situaciones:
// SIN la migración (todo se registra igual, solo que sin el local; se simula con un interruptor de prueba, sin tocar el
// esquema de la base compartida) y CON ella (cada cosa queda con su local, el desglose por local sale bien y lo que se
// deshace no cuenta). Se activa con TEST_DATABASE_URL (base de prueba; nunca la de producción).

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Local de cada sello y canje contra base real", () => {
  let L: typeof import("@/lib/db/loyalty");
  let sql: typeof import("@/lib/sql").sql;
  const id = { raiz: "zz-loc-raiz", a: "zz-loc-a", b: "zz-loc-b" };
  const cf = "cf-zz-loc";
  const mem = "mb-zz-loc";
  const actor = "caja@prueba.com";
  const movLocal = async (idem: string) => (await sql`SELECT local_id FROM movimientos_puntos WHERE idem_clave = ${idem}`)[0]?.local_id ?? null;
  const saldo = async () => Number((await sql`SELECT COALESCE(SUM(delta),0) AS s FROM movimientos_puntos WHERE membresia_id = ${mem}`)[0].s);

  async function comercio(cid: string, padre?: string) {
    await sql`
      INSERT INTO comercios (id, codigo_acceso, nombre, rubro, zona, plan, estado, contacto, google_review_url, busqueda_clave, fee, tono_marca, fecha_alta, comercio_padre_id, tiene_loyalty)
      VALUES (${cid}, ${`cod-${cid}`}, ${`Local ${cid}`}, 'Restaurante / Bar', 'Nueva Córdoba', 'Premium', 'activo', '', '', ${cid}, 0, 'cercano', '2026-01-01', ${padre ?? null}, ${!padre})
    `;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    L = await import("@/lib/db/loyalty");
    sql = (await import("@/lib/sql")).sql;
    for (const c of [id.b, id.a, id.raiz]) await sql`DELETE FROM comercios WHERE id = ${c}`;
    await sql`DELETE FROM clientes_finales WHERE id = ${cf}`;
    // La migración se corre una vez (es idempotente y aditiva) y la situación de partida SIN ella se simula.
    await sql.unsafe(readFileSync("db/migrations/029_club_por_local.sql", "utf8"));
    L.forzarColumnasDeLocalParaPruebas(false);

    await comercio(id.raiz);
    await comercio(id.a, id.raiz);
    await comercio(id.b, id.raiz);
    await sql`INSERT INTO programas_loyalty (comercio_id, puntos_por_visita, puntos_bienvenida) VALUES (${id.raiz}, 10, 0)`;
    await L.crearBeneficio(id.raiz, "Café gratis", 20);
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES (${cf}, '+549000333', 'Socia Local')`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES (${mem}, ${cf}, ${id.raiz})`;
  });

  afterAll(async () => {
    L.forzarColumnasDeLocalParaPruebas(null);
    for (const c of [id.b, id.a, id.raiz]) await sql`DELETE FROM comercios WHERE id = ${c}`;
    await sql`DELETE FROM clientes_finales WHERE id = ${cf}`;
  });

  const sellar = (clave: string, localId: string | undefined, sellos = 1) =>
    L.acreditarSellosCaja({ comercioId: id.raiz, membresiaId: mem, sellos, puntosPorVisita: 10, clave, actor, localId });

  it("SIN la migración: el sello se registra igual y el desglose avisa que falta", async () => {
    expect(await L.columnasDeLocalDisponibles()).toBe(false);
    const r = await sellar("sin-migracion", id.a);
    expect(r.ok).toBe(true);
    expect(await saldo()).toBe(10);
    expect((await L.getActividadPorLocal(id.raiz)).disponible).toBe(false);
    const caja = await L.getMovimientosCaja(id.raiz);
    expect(caja.filas.length).toBe(1);
    expect(caja.filas[0].localId).toBeNull();
    expect(await L.getPremiosEntregados(id.raiz)).toEqual([]);
  });

  it("la migración es idempotente: se puede correr dos veces", async () => {
    const texto = readFileSync("db/migrations/029_club_por_local.sql", "utf8");
    await sql.unsafe(texto);
    await sql.unsafe(texto);
    // Ahora sí se mira la base de verdad: las columnas existen.
    L.forzarColumnasDeLocalParaPruebas(null);
    expect(await L.columnasDeLocalDisponibles()).toBe(true);
  });

  it("CON la migración: cada sello queda con su local y lo viejo queda sin local", async () => {
    expect((await sellar("a2", id.a)).ok).toBe(true);
    expect((await sellar("b1", id.b)).ok).toBe(true);
    expect(await movLocal("compra:" + mem + ":a2")).toBe(id.a);
    expect(await movLocal("compra:" + mem + ":b1")).toBe(id.b);
    expect(await movLocal("compra:" + mem + ":sin-migracion")).toBeNull();
    const act = await L.getActividadPorLocal(id.raiz);
    expect(act.disponible).toBe(true);
    const por = (l: string | null) => act.filas.find((f) => f.localId === l);
    expect([por(id.a)?.visitas, por(id.b)?.visitas, por(null)?.visitas]).toEqual([1, 1, 1]);
  });

  it("repetir la misma operación no suma otra ni cambia el local", async () => {
    const r = await sellar("a2", id.b);
    expect(r.ok && r.repetido).toBe(true);
    expect(await saldo()).toBe(30);
    expect(await movLocal("compra:" + mem + ":a2")).toBe(id.a);
  });

  it("un canje con código deja el local en el canje y en el libro", async () => {
    const beneficios = await L.getBeneficios(id.raiz, true);
    const c = await L.crearCanje(mem, id.raiz, beneficios[0]);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const v = await L.validarCanje(id.raiz, c.canje.codigo, actor, id.a);
    expect(v.ok).toBe(true);
    expect((await sql`SELECT local_id FROM canjes WHERE id = ${c.canje.codigo}`)[0].local_id).toBe(id.a);
    expect(await movLocal(`canje:${c.canje.codigo}`)).toBe(id.a);
    expect(await saldo()).toBe(10);
  });

  it("un canje con el QR del socio deja el local en el canje y en el libro", async () => {
    expect((await sellar("b2", id.b, 2)).ok).toBe(true);
    const beneficios = await L.getBeneficios(id.raiz, true);
    const r = await L.canjearPremioCaja({ comercioId: id.raiz, membresiaId: mem, beneficioId: beneficios[0].id, clave: "qr1", actor, localId: id.b });
    expect(r.ok).toBe(true);
    expect((await sql`SELECT local_id FROM canjes WHERE id = 'qr-qr1'`)[0].local_id).toBe(id.b);
    expect(await movLocal("canje:qr-qr1")).toBe(id.b);
  });

  it("los premios entregados muestran en qué local se entregó cada uno", async () => {
    const premios = await L.getPremiosEntregados(id.raiz);
    expect(premios.length).toBe(2);
    expect(premios.map((p) => p.localId).sort()).toEqual([id.a, id.b].sort());
    expect(premios.find((p) => p.via === "qr")?.localId).toBe(id.b);
    expect(premios.find((p) => p.via === "codigo")?.localId).toBe(id.a);
  });

  it("el desglose cuenta visitas y premios por local y no cuenta lo que se deshizo", async () => {
    let act = await L.getActividadPorLocal(id.raiz);
    const por = (l: string | null) => act.filas.find((f) => f.localId === l);
    expect([por(id.a)?.visitas, por(id.a)?.premios]).toEqual([1, 1]);
    expect([por(id.b)?.visitas, por(id.b)?.premios]).toEqual([2, 1]);

    const caja = await L.getMovimientosCaja(id.raiz);
    const deA = caja.filas.find((f) => f.localId === id.a && f.motivo === "compra");
    expect(deA).toBeDefined();
    const d = await L.deshacerCompraCaja({ comercioId: id.raiz, movimientoId: deA!.id, actor, localId: id.a });
    expect(d.ok).toBe(true);
    act = await L.getActividadPorLocal(id.raiz);
    expect(act.filas.find((f) => f.localId === id.a)?.visitas ?? 0).toBe(0);
    expect(await movLocal(`deshacer:${deA!.id}`)).toBe(id.a);
  });

  it("los movimientos de hoy muestran en qué local se hizo cada uno", async () => {
    const caja = await L.getMovimientosCaja(id.raiz);
    const locales = new Set(caja.filas.map((f) => f.localId));
    expect(locales.has(id.a)).toBe(true);
    expect(locales.has(id.b)).toBe(true);
  });

  it("el libro de puntos sigue sin aceptar ediciones", async () => {
    await expect(sql`UPDATE movimientos_puntos SET local_id = 'otro' WHERE membresia_id = ${mem}`).rejects.toThrow();
  });

  it("borrar un local no falla por el libro (la columna es una etiqueta, sin clave foránea)", async () => {
    await expect(sql`DELETE FROM comercios WHERE id = ${id.b}`).resolves.toBeDefined();
  });
});
