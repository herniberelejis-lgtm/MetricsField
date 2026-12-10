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
  async function mision(comercio: string, datos: { tipo: "seguir_redes" | "historia" | "resena_google" | "referido"; puntos: number; url?: string; activa?: boolean }) {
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

  describe("tope diario de misiones confirmadas por la Caja", () => {
    it("un socio no puede tener más de 2 misiones confirmadas hoy, aunque haya más para cobrar", async () => {
      const m = await socio(A, "tope1", `35172${Math.floor(10000 + Math.random() * 89999)}`);
      const redes = await mision(A, { tipo: "seguir_redes", puntos: 1, url: "https://instagram.com/tope_uno" });
      const historia = await mision(A, { tipo: "historia", puntos: 1, url: "https://instagram.com/tope_uno" });
      const resena = await mision(A, { tipo: "resena_google", puntos: 1, url: "https://g.page/r/tope-uno/review" });
      expect((await confirmar(A, m, redes)).ok).toBe(true);
      expect((await confirmar(A, m, historia)).ok).toBe(true);
      const tercera = await confirmar(A, m, resena);
      expect(tercera.ok).toBe(false);
      if (!tercera.ok) expect(tercera.error).toMatch(/2 misiones confirmadas hoy/);
      expect(await saldo(m)).toBe(2);
      expect(await movimientos(m, resena)).toBe(0);
    });

    it("repetir una misión ya cobrada no cuenta contra el tope ni da error", async () => {
      const m = await socio(A, "tope2", `35173${Math.floor(10000 + Math.random() * 89999)}`);
      const redes = await mision(A, { tipo: "seguir_redes", puntos: 1, url: "https://instagram.com/tope_dos" });
      const primera = await confirmar(A, m, redes);
      const otra = await confirmar(A, m, redes);
      expect(primera).toMatchObject({ ok: true, repetido: false });
      expect(otra).toMatchObject({ ok: true, repetido: true });
    });

    it("el tope es por socio: otro socio del mismo local sigue pudiendo confirmar", async () => {
      const a = await socio(A, "tope3a", `35174${Math.floor(10000 + Math.random() * 89999)}`);
      const b = await socio(A, "tope3b", `35175${Math.floor(10000 + Math.random() * 89999)}`);
      const m1 = await mision(A, { tipo: "seguir_redes", puntos: 1, url: "https://instagram.com/tope_tres" });
      const m2 = await mision(A, { tipo: "historia", puntos: 1, url: "https://instagram.com/tope_tres" });
      const m3 = await mision(A, { tipo: "resena_google", puntos: 1, url: "https://g.page/r/tope-tres/review" });
      await confirmar(A, a, m1);
      await confirmar(A, a, m2);
      expect((await confirmar(A, a, m3)).ok).toBe(false);
      expect((await confirmar(A, b, m3)).ok).toBe(true);
    });

    it("dos cajeros a la vez no se pasan del tope", async () => {
      const m = await socio(A, "tope4", `35176${Math.floor(10000 + Math.random() * 89999)}`);
      const ids = [
        await mision(A, { tipo: "seguir_redes", puntos: 1, url: "https://instagram.com/tope_cuatro" }),
        await mision(A, { tipo: "historia", puntos: 1, url: "https://instagram.com/tope_cuatro" }),
        await mision(A, { tipo: "resena_google", puntos: 1, url: "https://g.page/r/tope-cuatro/review" }),
      ];
      const rs = await Promise.all(ids.map((id, i) => confirmar(A, m, id, `cajero${i}@local.com`)));
      expect(rs.filter((r) => r.ok)).toHaveLength(2);
      expect(await saldo(m)).toBe(2);
    });
  });

  describe("editar una misión", () => {
    it("cambia los puntos y el link de ESA misión, y devuelve true", async () => {
      const id = await mision(A, { tipo: "seguir_redes", puntos: 4, url: "https://www.instagram.com/vieja" });
      expect(await L.actualizarMision(A, id, { puntos: 12, url: "https://www.instagram.com/nueva" })).toBe(true);
      const m = (await L.getMisiones(A)).find((x) => x.id === id)!;
      expect(m).toMatchObject({ puntos: 12, url: "https://www.instagram.com/nueva" });
    });

    it("sin link nuevo, cambia solo los puntos y deja el link como estaba", async () => {
      const id = await mision(A, { tipo: "seguir_redes", puntos: 4, url: "https://www.instagram.com/queda" });
      expect(await L.actualizarMision(A, id, { puntos: 6 })).toBe(true);
      expect((await L.getMisiones(A)).find((x) => x.id === id)).toMatchObject({ puntos: 6, url: "https://www.instagram.com/queda" });
    });

    it("no se puede editar una misión de OTRO local: devuelve false y no cambia nada", async () => {
      const antes = (await L.getMisiones(B)).find((x) => x.id === deB)!;
      expect(await L.actualizarMision(A, deB, { puntos: 99, url: "https://www.instagram.com/robada" })).toBe(false);
      const despues = (await L.getMisiones(B)).find((x) => x.id === deB)!;
      expect(despues).toMatchObject({ puntos: antes.puntos, url: antes.url });
      expect(await L.actualizarMision(A, "no-existe", { puntos: 5 })).toBe(false);
    });

    it("lo ya acreditado NO cambia (el libro no se edita); lo que se acredite después usa el valor nuevo", async () => {
      const id = await mision(A, { tipo: "seguir_redes", puntos: 5, url: "https://www.instagram.com/valor" });
      const s1 = await socio(A, "ed1", `35175${Math.floor(10000 + Math.random() * 89999)}`);
      const s2 = await socio(A, "ed2", `35176${Math.floor(10000 + Math.random() * 89999)}`);
      expect((await confirmar(A, s1, id)).ok).toBe(true);
      expect(await saldo(s1)).toBe(5);
      await L.actualizarMision(A, id, { puntos: 20 });
      expect(await saldo(s1)).toBe(5); // lo viejo, igual
      expect((await confirmar(A, s2, id)).ok).toBe(true);
      expect(await saldo(s2)).toBe(20); // lo nuevo, con el valor nuevo
      // y el mismo socio no la cobra de nuevo por haberla editado
      expect(await confirmar(A, s1, id)).toMatchObject({ ok: true, repetido: true });
      expect(await saldo(s1)).toBe(5);
    });
  });

  describe("misión de historia: subir una historia y etiquetar al local", () => {
    let historia: string;
    let sh: string;
    beforeAll(async () => {
      historia = await mision(A, { tipo: "historia", puntos: 8, url: "https://www.instagram.com/barberia" });
      sh = await socio(A, "hist", `35177${Math.floor(10000 + Math.random() * 89999)}`);
    });

    it("se crea como autodeclarada: la confirma el cajero, no se acredita sola", async () => {
      const fila = (await sql`SELECT verificacion, activa FROM misiones WHERE id = ${historia}`)[0];
      expect(fila).toMatchObject({ verificacion: "autodeclarada", activa: true });
    });

    it("aparece entre las pendientes del socio, con su etiqueta", async () => {
      const pend = (await L.getMisionesPendientesPorSocio(A, [sh])).get(sh) ?? [];
      expect(pend.some((m) => m.id === historia && m.tipo === "historia")).toBe(true);
    });

    it("el cajero la confirma una sola vez y suma sus puntos a su nombre", async () => {
      const r = await confirmar(A, sh, historia, "caja-historia@local.com");
      expect(r).toMatchObject({ ok: true, repetido: false, puntos: 8 });
      expect(await saldo(sh)).toBe(8);
      expect(await confirmar(A, sh, historia)).toMatchObject({ ok: true, repetido: true });
      expect(await saldo(sh)).toBe(8);
      expect((await sql`SELECT actor FROM movimientos_puntos WHERE mision_id = ${historia} AND membresia_id = ${sh}`)[0].actor).toBe("caja-historia@local.com");
    });

    it("ya cobrada, deja de estar pendiente; y es solo de ese local", async () => {
      expect(((await L.getMisionesPendientesPorSocio(A, [sh])).get(sh) ?? []).some((m) => m.id === historia)).toBe(false);
      expect(await confirmar(B, memB, historia)).toMatchObject({ ok: false });
    });

    it("en el historial del socio se explica como 'Misión: Subir una historia en Instagram'", async () => {
      const { describirMovimiento } = await import("@/lib/loyalty-historial");
      const fila = (await L.getHistorialSocio(A, sh, { conActor: false })).find((f) => f.motivo === "mision")!;
      expect(describirMovimiento(fila, { puntosPorVisita: 1, enSellos: true }).titulo).toBe("Misión: Subir una historia en Instagram");
    });
  });

  it("el libro de puntos sigue sin poder editarse", async () => {
    await expect(sql`UPDATE movimientos_puntos SET delta = 999 WHERE membresia_id = ${memA}`).rejects.toBeTruthy();
  });
});
