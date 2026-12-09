import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_SELLOS_SOCIO_DIA } from "@/lib/loyalty-caja";

// Prueba de la Caja contra un Postgres REAL (carreras, topes, aislamiento entre
// locales, inmutabilidad del libro de puntos). No corre en la verificación común
// porque necesita una base: se activa con TEST_DATABASE_URL apuntando a una base
// de prueba con db/schema.sql y db/seed.sql cargados. Ejemplo:
//   TEST_DATABASE_URL=postgres://usuario:clave@localhost:5432/prueba npx vitest run test/caja.db.test.ts
// NUNCA la apuntes a producción: crea y borra datos.

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Caja contra base real", () => {
  const A = "barberia-guemes"; // local con el club
  const B = "resto-nueva-cordoba"; // otro local: no puede tocar lo de A
  const sufijo = Math.random().toString(36).slice(2, 8);
  let sql: typeof import("@/lib/sql").sql;
  let L: typeof import("@/lib/db/loyalty");
  let mem: string;
  let memB: string;
  const creados = { cf: [] as string[], ben: [] as string[] };

  async function crearSocio(comercio: string, etiqueta: string, tel: string) {
    const cf = `cf-t-${sufijo}-${etiqueta}`;
    const m = `mb-t-${sufijo}-${etiqueta}`;
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES (${cf}, ${tel}, ${`Socio ${etiqueta}`})`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES (${m}, ${cf}, ${comercio})`;
    creados.cf.push(cf);
    return m;
  }
  const saldo = async (m: string) => Number((await sql`SELECT COALESCE(SUM(delta),0) AS s FROM movimientos_puntos WHERE membresia_id = ${m}`)[0].s);
  const base = (m: string, clave: string, sellos = 1, comercioId = A) => ({ comercioId, membresiaId: m, sellos, puntosPorVisita: 1, clave, actor: "cajero@local.com" });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ sql } = await import("@/lib/sql"));
    L = await import("@/lib/db/loyalty");
    mem = await crearSocio(A, "a1", `35150${Math.floor(10000 + Math.random() * 89999)}`);
    memB = await crearSocio(B, "b1", `35151${Math.floor(10000 + Math.random() * 89999)}`);
  });

  afterAll(async () => {
    if (!sql) return;
    for (const b of creados.ben) await sql`DELETE FROM canjes WHERE beneficio_id = ${b}`;
    for (const b of creados.ben) await sql`DELETE FROM beneficios WHERE id = ${b}`;
    for (const cf of creados.cf) await sql`DELETE FROM clientes_finales WHERE id = ${cf}`; // cascada a membresías y movimientos
    await sql.end({ timeout: 2 });
  });

  it("suma un sello y deja registrado quién lo hizo", async () => {
    const r = await L.acreditarSellosCaja(base(mem, "op-un-sello-0001"));
    expect(r).toMatchObject({ ok: true, repetido: false, sellos: 1 });
    const fila = (await sql`SELECT actor, motivo, delta FROM movimientos_puntos WHERE idem_clave = ${`compra:${mem}:op-un-sello-0001`}`)[0];
    expect(fila).toMatchObject({ actor: "cajero@local.com", motivo: "compra", delta: 1 });
  });

  it("reenviar la misma operación no suma dos veces (doble toque, reintento)", async () => {
    const antes = await saldo(mem);
    const r = await L.acreditarSellosCaja(base(mem, "op-un-sello-0001"));
    expect(r).toMatchObject({ ok: true, repetido: true });
    expect(await saldo(mem)).toBe(antes);
  });

  it("otro local no puede sumarle sellos a un socio ajeno", async () => {
    const antes = await saldo(mem);
    const r = await L.acreditarSellosCaja(base(mem, "op-cruzada-0001", 1, B));
    expect(r).toMatchObject({ ok: false, error: "Ese socio no es de este local." });
    expect(await saldo(mem)).toBe(antes);
  });

  it("el tope por socio por día corta el sello que se pasa, aunque lleguen todos a la vez", async () => {
    const m = await crearSocio(A, "carrera", `35152${Math.floor(10000 + Math.random() * 89999)}`);
    // 10 cajeros pidiendo a la vez: tienen que entrar exactamente los del tope, ni uno más.
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => L.acreditarSellosCaja(base(m, `op-carrera-${String(i).padStart(4, "0")}`))));
    expect(rs.filter((r) => r.ok).length).toBe(MAX_SELLOS_SOCIO_DIA);
    expect(await saldo(m)).toBe(MAX_SELLOS_SOCIO_DIA);
    const rechazada = rs.find((r) => !r.ok);
    expect(rechazada && !rechazada.ok && rechazada.error).toMatch(/máximo por día/);
  });

  it("deshacer registra un ajuste compensatorio y no borra el original", async () => {
    const m = await crearSocio(A, "deshacer", `35153${Math.floor(10000 + Math.random() * 89999)}`);
    await L.acreditarSellosCaja(base(m, "op-deshacer-0001", 2));
    const id = Number((await sql`SELECT id FROM movimientos_puntos WHERE idem_clave = ${`compra:${m}:op-deshacer-0001`}`)[0].id);
    const r = await L.deshacerCompraCaja({ comercioId: A, movimientoId: id, actor: "cajero@local.com" });
    expect(r).toMatchObject({ ok: true, repetido: false, saldo: 0 });
    expect(await saldo(m)).toBe(0);
    // el original sigue ahí
    expect((await sql`SELECT 1 FROM movimientos_puntos WHERE id = ${id}`).length).toBe(1);
    // deshacer dos veces no resta dos veces
    expect(await L.deshacerCompraCaja({ comercioId: A, movimientoId: id, actor: "x@y.com" })).toMatchObject({ ok: true, repetido: true });
    expect(await saldo(m)).toBe(0);
    // y lo deshecho libera cupo del día: puede volver a recibir todo el tope, y ni un sello más
    for (let i = 0; i < MAX_SELLOS_SOCIO_DIA; i++) {
      expect((await L.acreditarSellosCaja(base(m, `op-deshacer-1${String(i).padStart(3, "0")}`))).ok).toBe(true);
    }
    expect((await L.acreditarSellosCaja(base(m, "op-deshacer-2000"))).ok).toBe(false);
  });

  it("otro local no puede deshacer una operación ajena", async () => {
    const id = Number((await sql`SELECT id FROM movimientos_puntos WHERE idem_clave = ${`compra:${mem}:op-un-sello-0001`}`)[0].id);
    const r = await L.deshacerCompraCaja({ comercioId: B, movimientoId: id, actor: "x@y.com" });
    expect(r).toMatchObject({ ok: false, error: "No encontramos esa operación en este local." });
  });

  it("no se deshace una compra cuyos sellos ya se gastaron en un canje", async () => {
    const m = await crearSocio(A, "gastado", `35154${Math.floor(10000 + Math.random() * 89999)}`);
    await L.acreditarSellosCaja(base(m, "op-gastado-0001", 2));
    const id = Number((await sql`SELECT id FROM movimientos_puntos WHERE idem_clave = ${`compra:${m}:op-gastado-0001`}`)[0].id);
    await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES (${m}, -2, 'canje', ${`canje:test-${sufijo}`})`;
    const r = await L.deshacerCompraCaja({ comercioId: A, movimientoId: id, actor: "x@y.com" });
    expect(r).toMatchObject({ ok: false });
    expect(await saldo(m)).toBe(0); // quedó como estaba: no se fue a negativo
  });

  it("el libro de puntos no se puede editar, ni siquiera con acceso directo a la base", async () => {
    await expect(sql`UPDATE movimientos_puntos SET delta = 999 WHERE membresia_id = ${mem}`).rejects.toThrow(/no se edita/);
    expect(await saldo(mem)).toBeLessThan(10);
  });

  it("el borrado por cascada (baja de un socio) sigue funcionando", async () => {
    const m = await crearSocio(A, "baja", `35155${Math.floor(10000 + Math.random() * 89999)}`);
    await L.acreditarSellosCaja(base(m, "op-baja-0001"));
    await sql`DELETE FROM membresias WHERE id = ${m}`;
    expect((await sql`SELECT 1 FROM movimientos_puntos WHERE membresia_id = ${m}`).length).toBe(0);
  });

  it("la búsqueda solo ve socios de su local y trata la entrada como texto, no como patrón", async () => {
    const delA = await L.buscarSociosCaja(A, { tipo: "nombre", valor: `Socio a1` });
    expect(delA.map((s) => s.membresiaId)).toContain(mem);
    const delB = await L.buscarSociosCaja(B, { tipo: "nombre", valor: `Socio a1` });
    expect(delB.map((s) => s.membresiaId)).not.toContain(mem);
    // comodín escapado: "Socio\%" no equivale a "todos"
    expect((await L.buscarSociosCaja(A, { tipo: "nombre", valor: "Socio\\%" })).length).toBe(0);
    // un intento de inyección es solo texto
    expect(await L.buscarSociosCaja(A, { tipo: "nombre", valor: "x'; DROP TABLE membresias;--" })).toEqual([]);
    expect((await sql`SELECT count(*)::int AS n FROM membresias`)[0].n).toBeGreaterThan(0);
  });

  describe("canjes", () => {
    let codigo: string;
    let benId: string;
    beforeAll(async () => {
      benId = `b-t-${sufijo}`;
      creados.ben.push(benId);
      await sql`INSERT INTO beneficios (id, comercio_id, nombre, costo_puntos) VALUES (${benId}, ${A}, 'Premio de prueba', 2)`;
      codigo = ("T" + sufijo.toUpperCase() + "XXXXX").replace(/[^A-Z0-9]/g, "X").slice(0, 6);
      await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES (${mem}, 5, 'ajuste_manual', ${`ajuste:t-${sufijo}`})`;
      await sql`INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, expira_en) VALUES (${codigo}, ${mem}, ${benId}, ${A}, 2, now() + interval '10 minutes')`;
    });

    it("consultar NO consume el código y muestra de quién es", async () => {
      const r = await L.consultarCanje(A, codigo);
      expect(r).toMatchObject({ ok: true, beneficio: "Premio de prueba", cliente: "Socio a1" });
      expect((await sql`SELECT validado FROM canjes WHERE id = ${codigo}`)[0].validado).toBe(false);
    });

    it("un código de otro local no existe", async () => {
      expect(await L.consultarCanje(B, codigo)).toMatchObject({ ok: false, motivo: "no_existe" });
      expect(await L.validarCanje(B, codigo, "x")).toMatchObject({ ok: false });
    });

    it("dos cajeros que validan el mismo código a la vez: entrega una sola", async () => {
      const antes = await saldo(mem);
      const rs = await Promise.all([L.validarCanje(A, codigo, "uno@local.com"), L.validarCanje(A, codigo, "dos@local.com"), L.validarCanje(A, codigo, "tres@local.com")]);
      expect(rs.filter((r) => r.ok).length).toBe(1);
      expect(await saldo(mem)).toBe(antes - 2); // se descontó una sola vez
      const c = (await sql`SELECT validado, admin_email FROM canjes WHERE id = ${codigo}`)[0];
      expect(c.validado).toBe(true);
      expect(String(c.admin_email)).toMatch(/@local\.com$/); // quedó a nombre de quien lo entregó
      // el premio tiene su propio registro (con quién lo entregó) y no se mezcla con las compras de hoy
      const fila = (await L.getPremiosEntregados(A, 100)).find((f) => f.id === codigo);
      expect(fila).toMatchObject({ cliente: "Socio a1", via: "codigo" });
      expect(fila?.actor).toMatch(/@local\.com$/);
      expect((await L.getMovimientosCaja(A, 200)).filas.some((f) => f.motivo === "canje")).toBe(false);
    });

    it("un código usado se rechaza; uno vencido también", async () => {
      expect(await L.consultarCanje(A, codigo)).toMatchObject({ ok: false, motivo: "usado" });
      const viejo = ("V" + sufijo.toUpperCase() + "YYYYY").replace(/[^A-Z0-9]/g, "Y").slice(0, 6);
      await sql`INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, expira_en) VALUES (${viejo}, ${mem}, ${benId}, ${A}, 2, now() - interval '1 minute')`;
      expect(await L.consultarCanje(A, viejo)).toMatchObject({ ok: false, motivo: "vencido" });
      expect(await L.validarCanje(A, viejo, "x")).toMatchObject({ ok: false });
    });

    it("un código mal formado se rechaza sin tocar la base", async () => {
      for (const x of ["", "ABC", "ABCDEFG1234", "'; DROP", "<script>", "      "]) {
        expect(await L.consultarCanje(A, x)).toMatchObject({ ok: false });
      }
    });
  });
});
