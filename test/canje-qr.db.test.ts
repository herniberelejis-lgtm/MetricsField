import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_CANJES_SOCIO_DIA } from "@/lib/loyalty-caja";
import { evaluarCanje } from "@/lib/loyalty-canje";
import { describirMovimiento } from "@/lib/loyalty-historial";

// El canje del premio con el QR del socio, contra un Postgres REAL: que se entregue una sola vez,
// que el saldo vuelva a donde corresponde, que nadie de otro local lo toque y que quede registrado
// aparte de las compras del día. Se activa con TEST_DATABASE_URL (base de prueba con db/schema.sql y
// db/seed.sql). NUNCA la apuntes a producción: crea y borra datos.
//   TEST_DATABASE_URL=postgres://usuario:clave@localhost:5432/prueba npx vitest run test/canje-qr.db.test.ts

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Canje con QR contra base real", () => {
  const A = "barberia-guemes";
  const B = "resto-nueva-cordoba";
  const sufijo = Math.random().toString(36).slice(2, 8);
  const ACTOR = "cajero@local.com";
  let sql: typeof import("@/lib/sql").sql;
  let L: typeof import("@/lib/db/loyalty");
  let premioA: string; // cuesta 5 puntos
  let premioB: string;
  let premioPausado: string;
  const creados = { cf: [] as string[], ben: [] as string[], mis: [] as string[] };
  let n = 0;

  async function socio(comercio: string, etiqueta: string, puntos: number, antiguedadHoras = 24 * 30) {
    const cf = `cf-q-${sufijo}-${etiqueta}`;
    const m = `mb-q-${sufijo}-${etiqueta}`;
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES (${cf}, ${`35160${Math.floor(10000 + Math.random() * 89999)}`}, ${`Socio ${etiqueta}`})`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id, creado_en) VALUES (${m}, ${cf}, ${comercio}, now() - ${`${antiguedadHoras} hours`}::interval)`;
    if (puntos > 0) await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, actor) VALUES (${m}, ${puntos}, 'compra', ${`compra:${m}:ini`}, ${ACTOR})`;
    creados.cf.push(cf);
    return m;
  }
  const saldo = async (m: string) => Number((await sql`SELECT COALESCE(SUM(delta),0) AS s FROM movimientos_puntos WHERE membresia_id = ${m}`)[0].s);
  const clave = () => `op-q-${sufijo}-${String(++n).padStart(4, "0")}`;
  const entregar = (m: string, opciones: { comercioId?: string; beneficioId?: string; clave?: string; actor?: string } = {}) =>
    L.canjearPremioCaja({ comercioId: opciones.comercioId ?? A, membresiaId: m, beneficioId: opciones.beneficioId ?? premioA, clave: opciones.clave ?? clave(), actor: opciones.actor ?? ACTOR });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ sql } = await import("@/lib/sql"));
    L = await import("@/lib/db/loyalty");
    premioA = `ben-q-${sufijo}-a`;
    premioB = `ben-q-${sufijo}-b`;
    premioPausado = `ben-q-${sufijo}-p`;
    await sql`INSERT INTO beneficios (id, comercio_id, nombre, costo_puntos, activo) VALUES (${premioA}, ${A}, 'Café gratis', 5, true), (${premioB}, ${B}, 'Postre gratis', 5, true), (${premioPausado}, ${A}, 'Premio pausado', 5, false)`;
    creados.ben.push(premioA, premioB, premioPausado);
  });

  afterAll(async () => {
    if (!sql) return;
    for (const b of creados.ben) await sql`DELETE FROM canjes WHERE beneficio_id = ${b}`;
    for (const cf of creados.cf) await sql`DELETE FROM clientes_finales WHERE id = ${cf}`; // cascada a membresías y movimientos
    for (const b of creados.ben) await sql`DELETE FROM beneficios WHERE id = ${b}`;
    for (const mi of creados.mis) await sql`DELETE FROM misiones WHERE id = ${mi}`;
    await sql.end({ timeout: 2 });
  });

  describe("entregar un premio", () => {
    it("lo descuenta, lo deja a nombre del cajero y queda registrado como canje", async () => {
      const m = await socio(A, "ok", 8);
      const c = clave();
      const r = await entregar(m, { clave: c });
      expect(r).toMatchObject({ ok: true, repetido: false, saldo: 3, beneficio: "Café gratis", costoPuntos: 5, membresiaId: m });
      expect(await saldo(m)).toBe(3);
      const mov = (await sql`SELECT delta, motivo, actor FROM movimientos_puntos WHERE idem_clave = ${`canje:qr-${c}`}`)[0];
      expect(mov).toMatchObject({ delta: -5, motivo: "canje", actor: ACTOR });
      const canje = (await sql`SELECT validado, admin_email, costo_puntos, comercio_id FROM canjes WHERE id = ${`qr-${c}`}`)[0];
      expect(canje).toMatchObject({ validado: true, admin_email: ACTOR, costo_puntos: 5, comercio_id: A });
    });

    it("se entrega UNA sola vez: reenviar la misma operación (doble toque, reintento) no descuenta de nuevo", async () => {
      const m = await socio(A, "doble", 12);
      const c = clave();
      expect(await entregar(m, { clave: c })).toMatchObject({ ok: true, repetido: false, saldo: 7 });
      expect(await entregar(m, { clave: c })).toMatchObject({ ok: true, repetido: true, saldo: 7, beneficio: "Café gratis" });
      expect(await saldo(m)).toBe(7);
      expect((await sql`SELECT COUNT(*)::int AS n FROM canjes WHERE membresia_id = ${m}`)[0].n).toBe(1);
    });

    it("cinco reintentos a la vez de la misma operación descuentan una sola vez", async () => {
      const m = await socio(A, "reintentos", 12);
      const c = clave();
      const rs = await Promise.all(Array.from({ length: 5 }, () => entregar(m, { clave: c })));
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(rs.filter((r) => r.ok && !r.repetido).length).toBe(1);
      expect(await saldo(m)).toBe(7);
    });

    it("al gastar justo lo que tiene, la tarjeta vuelve a 0 y ya no se puede cobrar otro premio con el mismo QR", async () => {
      const m = await socio(A, "justo", 5);
      expect(await entregar(m)).toMatchObject({ ok: true, saldo: 0 });
      expect(await saldo(m)).toBe(0);
      const otra = await entregar(m);
      expect(otra).toMatchObject({ ok: false });
      if (!otra.ok) expect(otra.error).toMatch(/no le alcanzan/);
      expect(await saldo(m)).toBe(0);
    });

    it("si no le alcanza, no se entrega y el saldo queda igual", async () => {
      const m = await socio(A, "corto", 4);
      const r = await entregar(m);
      expect(r).toMatchObject({ ok: false });
      if (!r.ok) expect(r.error).toMatch(/tiene 4, el premio cuesta 5/);
      expect(await saldo(m)).toBe(4);
      expect((await sql`SELECT COUNT(*)::int AS n FROM canjes WHERE membresia_id = ${m}`)[0].n).toBe(0);
    });

    it("diez cajeros a la vez con saldo para UN premio: entrega exactamente uno", async () => {
      const m = await socio(A, "carrera", 5);
      const rs = await Promise.all(Array.from({ length: 10 }, () => entregar(m)));
      expect(rs.filter((r) => r.ok).length).toBe(1);
      expect(await saldo(m)).toBe(0);
      expect((await sql`SELECT COUNT(*)::int AS n FROM canjes WHERE membresia_id = ${m} AND validado`)[0].n).toBe(1);
    });

    it("tope diario por socio: no se entregan más premios que el máximo, aunque tenga puntos de sobra", async () => {
      const m = await socio(A, "tope", 100);
      for (let i = 0; i < MAX_CANJES_SOCIO_DIA; i++) expect((await entregar(m)).ok).toBe(true);
      const r = await entregar(m);
      expect(r).toMatchObject({ ok: false });
      if (!r.ok) expect(r.error).toMatch(/máximo por día/);
      expect(await saldo(m)).toBe(100 - 5 * MAX_CANJES_SOCIO_DIA);
    });
  });

  describe("no se puede hacer trampa entre locales ni con premios ajenos", () => {
    it("otro local no puede entregarle un premio a un socio ajeno", async () => {
      const m = await socio(A, "ajeno", 10);
      const r = await entregar(m, { comercioId: B, beneficioId: premioB });
      expect(r).toMatchObject({ ok: false, error: "Ese socio no es de este local." });
      expect(await saldo(m)).toBe(10);
    });

    it("no se puede usar un premio de otro local, ni uno pausado, ni uno que no existe", async () => {
      const m = await socio(A, "premios", 10);
      expect(await entregar(m, { beneficioId: premioB })).toMatchObject({ ok: false, error: "Ese premio no existe o está pausado." });
      expect(await entregar(m, { beneficioId: premioPausado })).toMatchObject({ ok: false, error: "Ese premio no existe o está pausado." });
      expect(await entregar(m, { beneficioId: "no-existe" })).toMatchObject({ ok: false, error: "Ese premio no existe o está pausado." });
      expect(await saldo(m)).toBe(10);
    });

    it("la misma operación no sirve para otro socio", async () => {
      const m1 = await socio(A, "op1", 10);
      const m2 = await socio(A, "op2", 10);
      const c = clave();
      expect((await entregar(m1, { clave: c })).ok).toBe(true);
      expect(await entregar(m2, { clave: c })).toMatchObject({ ok: false });
      expect(await saldo(m2)).toBe(10);
    });
  });

  describe("convive con el canje por código de 6 letras", () => {
    it("entregar con el QR anula el código que el cliente tenía pendiente: no se cobra dos veces", async () => {
      const m = await socio(A, "codigo", 10);
      const codigo = ("Q" + sufijo.toUpperCase() + "ZZZZZ").replace(/[^A-Z0-9]/g, "Z").slice(0, 6);
      await sql`INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, expira_en) VALUES (${codigo}, ${m}, ${premioA}, ${A}, 5, now() + interval '10 minutes')`;
      expect((await entregar(m)).ok).toBe(true);
      expect(await L.validarCanje(A, codigo, "otro@local.com")).toMatchObject({ ok: false });
      expect(await saldo(m)).toBe(5);
    });

    it("un código ya canjeado no se vuelve a canjear", async () => {
      const m = await socio(A, "codigo2", 20);
      const codigo = ("R" + sufijo.toUpperCase() + "ZZZZZ").replace(/[^A-Z0-9]/g, "Z").slice(0, 6);
      await sql`INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, expira_en) VALUES (${codigo}, ${m}, ${premioA}, ${A}, 5, now() + interval '10 minutes')`;
      expect(await L.validarCanje(A, codigo, "uno@local.com")).toMatchObject({ ok: true, saldo: 15 });
      expect(await L.validarCanje(A, codigo, "dos@local.com")).toMatchObject({ ok: false, error: "Ese código ya se usó." });
      expect(await saldo(m)).toBe(15);
    });
  });

  describe("registro aparte de los premios entregados", () => {
    it("el premio aparece en 'premios entregados' (qué, a quién, cuándo, quién, cómo) y NO en las compras de hoy", async () => {
      const m = await socio(A, "registro", 10);
      const c = clave();
      await entregar(m, { clave: c, actor: "dueña@local.com" });
      const premios = await L.getPremiosEntregados(A, 100);
      const fila = premios.find((p) => p.id === `qr-${c}`);
      expect(fila).toMatchObject({ beneficio: "Café gratis", cliente: "Socio registro", costoPuntos: 5, actor: "dueña@local.com", via: "qr" });
      expect(Number.isFinite(new Date(fila!.entregadoEn).getTime())).toBe(true);
      const hoy = await L.getMovimientosCaja(A, 200);
      expect(hoy.filas.some((f) => f.motivo === "canje")).toBe(false);
    });

    it("lo que entregó un local no lo ve otro", async () => {
      const mB = await socio(B, "regB", 10);
      await entregar(mB, { comercioId: B, beneficioId: premioB });
      const deA = await L.getPremiosEntregados(A, 200);
      expect(deA.some((p) => p.cliente === "Socio regB")).toBe(false);
      const deB = await L.getPremiosEntregados(B, 200);
      expect(deB.some((p) => p.cliente === "Socio regB" && p.beneficio === "Postre gratis")).toBe(true);
    });
  });

  describe("lo que le avisa la Caja al cajero", () => {
    it("el primer premio, y después 'ya canjeó otros' con atención por el mismo día", async () => {
      const m = await socio(A, "aviso", 20, 24 * 30);
      const antes = (await L.getResumenCanjesSocios(A, [m])).get(m)!;
      expect(antes).toMatchObject({ total: 0, hoy: 0, ultimoEn: null });
      expect(evaluarCanje(antes, Date.now()).avisos[0].texto).toBe("Es el primer premio de este socio.");
      await entregar(m);
      const despues = (await L.getResumenCanjesSocios(A, [m])).get(m)!;
      expect(despues).toMatchObject({ total: 1, hoy: 1, ultimoPremio: "Café gratis" });
      const e = evaluarCanje(despues, Date.now());
      expect(e.avisos[0].texto).toMatch(/^Ya canjeó 1 premio\./);
      expect(e.pideConfirmacionExtra).toBe(true);
    });

    it("una cuenta recién creada pide confirmación extra", async () => {
      const m = await socio(A, "nueva", 10, 2);
      const r = (await L.getResumenCanjesSocios(A, [m])).get(m)!;
      expect(evaluarCanje(r, Date.now()).pideConfirmacionExtra).toBe(true);
    });

    it("el resumen es solo de socios de ESTE local", async () => {
      const mB = await socio(B, "resB", 10);
      expect((await L.getResumenCanjesSocios(A, [mB])).has(mB)).toBe(false);
    });
  });

  describe("historial: a qué se debe cada sello", () => {
    it("explica compra, misión y premio, y el cliente no ve quién lo cargó", async () => {
      const m = await socio(A, "hist", 0);
      const mision = `mis-q-${sufijo}`;
      await sql`INSERT INTO misiones (id, comercio_id, tipo, puntos, url, activa) VALUES (${mision}, ${A}, 'seguir_redes', 2, 'https://www.instagram.com/barberia', true)`;
      creados.mis.push(mision);
      await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, actor) VALUES (${m}, 8, 'compra', ${`compra:${m}:h1`}, ${ACTOR})`;
      await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, mision_id, idem_clave, actor) VALUES (${m}, 2, 'mision', ${mision}, ${`mision:${m}:${mision}`}, 'caja@local.com')`;
      await entregar(m);

      const op = { puntosPorVisita: 1, enSellos: true };
      const personal = (await L.getHistorialSocio(A, m, { conActor: true })).map((f) => describirMovimiento(f, op));
      const titulos = personal.map((f) => f.titulo);
      expect(titulos).toContain("Compra en el local");
      expect(titulos).toContain("Misión: Seguir en Instagram");
      expect(titulos).toContain("Premio entregado: Café gratis");
      expect(personal.find((f) => f.tipo === "canje")).toMatchObject({ actor: ACTOR, cantidad: "−5 sellos" });
      expect(personal.find((f) => f.tipo === "mision")?.actor).toBe("caja@local.com");

      const cliente = (await L.getHistorialSocio(A, m, { conActor: false })).map((f) => describirMovimiento(f, op));
      expect(cliente).toHaveLength(personal.length);
      expect(cliente.every((f) => f.actor === "")).toBe(true);
      // más nuevo primero
      expect(cliente[0].tipo).toBe("canje");
    });

    it("el historial de un socio no se puede pedir desde otro local", async () => {
      const m = await socio(A, "histaj", 3);
      expect(await L.getHistorialSocio(B, m, { conActor: true })).toEqual([]);
    });

    it("el límite se acota y no acepta valores raros", async () => {
      const m = await socio(A, "limite", 3);
      expect((await L.getHistorialSocio(A, m, { limite: 0 })).length).toBeLessThanOrEqual(1);
      expect((await L.getHistorialSocio(A, m, { limite: 100000 })).length).toBeLessThanOrEqual(100);
    });
  });

  describe("deshacer un premio entregado por error", () => {
    const deshacer = (canje: string, opciones: { comercioId?: string; actor?: string } = {}) =>
      L.deshacerPremioEntregado({ comercioId: opciones.comercioId ?? A, canjeId: canje, actor: opciones.actor ?? "dueña@local.com" });

    it("devuelve los sellos con un movimiento compensatorio a nombre de quien lo deshizo, y marca el premio como deshecho", async () => {
      const m = await socio(A, "des1", 8);
      const c = clave();
      await entregar(m, { clave: c });
      expect(await saldo(m)).toBe(3);
      const r = await deshacer(`qr-${c}`);
      expect(r).toMatchObject({ ok: true, repetido: false, saldo: 8, membresiaId: m, beneficio: "Café gratis", cliente: "Socio des1" });
      expect(await saldo(m)).toBe(8);
      const mov = (await sql`SELECT delta, motivo, actor FROM movimientos_puntos WHERE idem_clave = ${`deshacer-premio:qr-${c}`}`)[0];
      expect(mov).toMatchObject({ delta: 5, motivo: "ajuste_manual", actor: "dueña@local.com" });
      const fila = (await L.getPremiosEntregados(A, 100)).find((p) => p.id === `qr-${c}`);
      expect(fila?.deshecho).toBe(true);
    });

    it("una sola vez: tocar dos veces (o dos personas a la vez) no devuelve sellos de más", async () => {
      const m = await socio(A, "des2", 8);
      const c = clave();
      await entregar(m, { clave: c });
      const rs = await Promise.all([deshacer(`qr-${c}`), deshacer(`qr-${c}`), deshacer(`qr-${c}`)]);
      expect(rs.every((x) => x.ok)).toBe(true);
      expect(rs.filter((x) => x.ok && !x.repetido)).toHaveLength(1);
      expect(await saldo(m)).toBe(8);
    });

    it("no se puede deshacer un premio de otro local, ni uno inexistente, ni un código de canje pendiente", async () => {
      const mB = await socio(B, "des3", 8);
      const cB = clave();
      await entregar(mB, { comercioId: B, beneficioId: premioB, clave: cB });
      const ajeno = await deshacer(`qr-${cB}`); // el local A intenta deshacer un premio del B
      expect(ajeno.ok).toBe(false);
      expect(await saldo(mB)).toBe(3);
      expect((await deshacer("qr-no-existe-123")).ok).toBe(false);
    });

    it("no se puede deshacer un premio de ayer: la corrección es solo del mismo día", async () => {
      const m = await socio(A, "des4", 8);
      const c = clave();
      await entregar(m, { clave: c });
      await sql`UPDATE canjes SET validado_en = now() - interval '2 days' WHERE id = ${`qr-${c}`}`;
      const r = await deshacer(`qr-${c}`);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/entregados hoy/);
      expect(await saldo(m)).toBe(3);
    });

    it("un premio deshecho no cuenta para el tope diario: se puede entregar bien después", async () => {
      const m = await socio(A, "des5", 40);
      const c1 = clave();
      await entregar(m, { clave: c1 });
      await entregar(m, { clave: clave() });
      const tope = await entregar(m, { clave: clave() });
      expect(tope.ok).toBe(false); // ya llegó a MAX_CANJES_SOCIO_DIA (2)
      await deshacer(`qr-${c1}`);
      const otra = await entregar(m, { clave: clave() });
      expect(otra.ok).toBe(true);
      expect(MAX_CANJES_SOCIO_DIA).toBe(2);
    });

    it("aparece en el historial del socio como 'premio corregido' y no en las compras del día", async () => {
      const m = await socio(A, "des6", 8);
      const c = clave();
      await entregar(m, { clave: c });
      await deshacer(`qr-${c}`);
      const hist = await L.getHistorialSocio(A, m, { limite: 20 });
      const fila = hist.find((h) => h.idemClave === `deshacer-premio:qr-${c}`);
      expect(fila).toBeTruthy();
      expect(describirMovimiento(fila!, { puntosPorVisita: 1, enSellos: true }).titulo).toBe("Premio corregido");
      const hoy = await L.getMovimientosCaja(A, 300);
      expect(hoy.filas.some((f) => f.motivo === "ajuste_manual" && f.socio === "Socio des6")).toBe(false);
    });

    it("el aviso del cajero ('ya canjeó otros') ignora los premios que se deshicieron", async () => {
      const m = await socio(A, "des7", 20);
      const c = clave();
      await entregar(m, { clave: c });
      await deshacer(`qr-${c}`);
      const resumen = (await L.getResumenCanjesSocios(A, [m])).get(m);
      expect(resumen?.total ?? 0).toBe(0);
      expect(resumen?.hoy ?? 0).toBe(0);
    });
  });

  it("el libro de puntos sigue sin editarse: un canje no se puede modificar", async () => {
    const m = await socio(A, "inmutable", 10);
    const c = clave();
    await entregar(m, { clave: c });
    await expect(sql`UPDATE movimientos_puntos SET delta = 0 WHERE idem_clave = ${`canje:qr-${c}`}`).rejects.toThrow(/no se edita/);
    expect(await saldo(m)).toBe(5);
  });
});
