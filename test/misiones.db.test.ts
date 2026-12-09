import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Las misiones que confirma el cajero, contra un Postgres REAL: una sola vez por socio aunque
// dos cajeros toquen a la vez, aislamiento entre locales y registro de quién las confirmó.
// Se activa con TEST_DATABASE_URL (ver test/caja.db.test.ts). NUNCA la apuntes a producción.

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Misiones contra base real", () => {
  const A = "barberia-guemes";
  const B = "resto-nueva-cordoba";
  const sufijo = Math.random().toString(36).slice(2, 8);
  let sql: typeof import("@/lib/sql").sql;
  let L: typeof import("@/lib/db/loyalty");
  let memA: string;
  let memA2: string;
  let memB: string;
  const clientes: string[] = [];
  const misiones: string[] = [];

  async function socio(comercio: string, etiqueta: string, tel: string) {
    const cf = `cf-ms-${sufijo}-${etiqueta}`;
    const m = `mb-ms-${sufijo}-${etiqueta}`;
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES (${cf}, ${tel}, ${`Socio ${etiqueta}`})`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES (${m}, ${cf}, ${comercio})`;
    clientes.push(cf);
    return m;
  }
  async function mision(comercio: string, datos: { tipo: "seguir_redes" | "resena_google" | "referido"; puntos: number; url?: string; activa?: boolean }) {
    const antes = new Set((await L.getMisiones(comercio)).map((m) => m.id));
    await L.crearMision(comercio, { tipo: datos.tipo, puntos: datos.puntos, url: datos.url ?? "", activa: datos.activa });
    const nueva = (await L.getMisiones(comercio)).find((m) => !antes.has(m.id))!;
    misiones.push(nueva.id);
    return nueva.id;
  }
  const saldo = async (m: string) => Number((await sql`SELECT COALESCE(SUM(delta),0) AS s FROM movimientos_puntos WHERE membresia_id = ${m}`)[0].s);
  const movimientos = async (m: string, mis: string) => (await sql`SELECT * FROM movimientos_puntos WHERE membresia_id = ${m} AND mision_id = ${mis}`).length;
  const confirmar = (comercioId: string, membresiaId: string, misionId: string, actor = "cajero@local.com") => L.acreditarMisionCaja({ comercioId, membresiaId, misionId, actor });

  let insta: string;
  let resenaPausada: string;
  let referido: string;
  let deB: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ sql } = await import("@/lib/sql"));
    L = await import("@/lib/db/loyalty");
    memA = await socio(A, "a1", `35170${Math.floor(10000 + Math.random() * 89999)}`);
    memA2 = await socio(A, "a2", `35171${Math.floor(10000 + Math.random() * 89999)}`);
    memB = await socio(B, "b1", `35172${Math.floor(10000 + Math.random() * 89999)}`);
    insta = await mision(A, { tipo: "seguir_redes", puntos: 5, url: "https://www.instagram.com/barberia" });
    resenaPausada = await mision(A, { tipo: "resena_google", puntos: 7, activa: false });
    referido = await mision(A, { tipo: "referido", puntos: 9 });
    deB = await mision(B, { tipo: "seguir_redes", puntos: 3, url: "https://www.instagram.com/resto" });
  });

  afterAll(async () => {
    if (!sql) return;
    for (const c of clientes) await sql`DELETE FROM clientes_finales WHERE id = ${c}`;
    for (const m of misiones) await sql`DELETE FROM misiones WHERE id = ${m}`;
    await sql.end({ timeout: 2 });
  });

  it("crear una misión pausada la deja pausada, y se cuentan por local", async () => {
    const todas = await L.getMisiones(A);
    expect(todas.find((m) => m.id === resenaPausada)?.activa).toBe(false);
    expect(todas.find((m) => m.id === insta)?.activa).toBe(true);
    expect((await L.getMisiones(A, true)).some((m) => m.id === resenaPausada)).toBe(false);
    expect(await L.contarMisiones(A)).toBeGreaterThanOrEqual(3);
  });

  it("el cajero confirma: suma los puntos a su nombre y deja el registro", async () => {
    const antes = await saldo(memA);
    const r = await confirmar(A, memA, insta, "ana@local.com");
    expect(r).toMatchObject({ ok: true, repetido: false, puntos: 5 });
    expect(await saldo(memA)).toBe(antes + 5);
    const mov = (await sql`SELECT motivo, actor, delta FROM movimientos_puntos WHERE membresia_id = ${memA} AND mision_id = ${insta}`)[0];
    expect(mov).toMatchObject({ motivo: "mision", actor: "ana@local.com", delta: 5 });
    const ev = await sql`SELECT detalle FROM eventos_loyalty WHERE comercio_id = ${A} AND tipo = 'mision_completada' AND detalle = ${`caja:seguir_redes:${insta}`}`;
    expect(ev.length).toBe(1);
  });

  it("una misión se cobra una sola vez por socio: repetir no suma", async () => {
    const antes = await saldo(memA);
    const r = await confirmar(A, memA, insta, "otro@local.com");
    expect(r).toMatchObject({ ok: true, repetido: true });
    expect(await saldo(memA)).toBe(antes);
    expect(await movimientos(memA, insta)).toBe(1);
  });

  it("dos cajeros a la vez no la cobran dos veces", async () => {
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => confirmar(A, memA2, insta, `caja${i}@local.com`)));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(rs.filter((r) => r.ok && !r.repetido)).toHaveLength(1);
    expect(await movimientos(memA2, insta)).toBe(1);
    expect(await saldo(memA2)).toBe(5);
  });

  it("no se puede confirmar una misión de OTRO local ni a un socio de otro local", async () => {
    const antes = [await saldo(memA2), await saldo(memB)];
    expect(await confirmar(A, memA2, deB)).toMatchObject({ ok: false });
    expect(await confirmar(B, memB, insta)).toMatchObject({ ok: false });
    expect(await confirmar(A, memB, insta)).toMatchObject({ ok: false });
    expect(await confirmar(B, memA2, deB)).toMatchObject({ ok: false });
    expect([await saldo(memA2), await saldo(memB)]).toEqual(antes);
    expect(await movimientos(memB, insta)).toBe(0);
    expect(await movimientos(memA2, deB)).toBe(0);
  });

  it("rechaza una misión pausada, la de referidos y un id que no existe", async () => {
    expect(await confirmar(A, memA2, resenaPausada)).toMatchObject({ ok: false, error: expect.stringMatching(/pausada/) });
    expect(await confirmar(A, memA2, referido)).toMatchObject({ ok: false, error: expect.stringMatching(/sola/) });
    expect(await confirmar(A, memA2, "no-existe")).toMatchObject({ ok: false });
    expect(await confirmar(A, "no-existe", insta)).toMatchObject({ ok: false });
    expect(await movimientos(memA2, resenaPausada)).toBe(0);
    expect(await movimientos(memA2, referido)).toBe(0);
  });

  it("al activar la pausada, el cajero ya puede confirmarla", async () => {
    await L.setMisionActiva(A, resenaPausada, true);
    const r = await confirmar(A, memA2, resenaPausada);
    expect(r).toMatchObject({ ok: true, repetido: false, puntos: 7 });
    await L.setMisionActiva(A, resenaPausada, false);
  });

  it("las pendientes de cada socio: solo activas, solo las que confirma el cajero, sin las ya cobradas", async () => {
    await L.setMisionActiva(A, resenaPausada, true);
    const nueva = await socio(A, "a3", `35173${Math.floor(10000 + Math.random() * 89999)}`);
    const mapa = await L.getMisionesPendientesPorSocio(A, [memA, memA2, nueva, memB]);
    expect((mapa.get(nueva) ?? []).map((m) => m.id).sort()).toEqual([insta, resenaPausada].sort());
    expect((mapa.get(memA) ?? []).map((m) => m.id)).toEqual([resenaPausada]); // ya cobró la de redes
    expect((mapa.get(memA2) ?? []).map((m) => m.id)).toEqual([]); // cobró las dos
    // El referido nunca se ofrece al cajero, y el socio de otro local no ve misiones de A.
    for (const lista of mapa.values()) expect(lista.some((m) => m.id === referido)).toBe(false);
    // Un socio de otro local ni aparece en el resultado, aunque se lo pasen.
    expect(mapa.has(memB)).toBe(false);
    await L.setMisionActiva(A, resenaPausada, false);
  });

  it("sin socios o sin misiones, devuelve vacío", async () => {
    expect((await L.getMisionesPendientesPorSocio(A, [])).size).toBe(0);
  });

  it("cuenta cuántos socios cumplieron cada misión, solo de ese local", async () => {
    const cuentas = await L.contarCumplimientosPorMision(A);
    expect(cuentas.get(insta)).toBe(2);
    expect(cuentas.get(resenaPausada)).toBe(1);
    expect(cuentas.has(deB)).toBe(false);
  });

  it("el libro de puntos sigue sin poder editarse", async () => {
    await expect(sql`UPDATE movimientos_puntos SET delta = 999 WHERE membresia_id = ${memA}`).rejects.toBeTruthy();
  });
});
