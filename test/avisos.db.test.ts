import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_AVISOS_LOCAL_7D, MAX_AVISOS_SOCIO_30D } from "@/lib/loyalty-avisos";

// Los avisos del club contra un Postgres REAL: la base es la que manda en el consentimiento y en los
// topes (carreras, aislamiento entre locales, borrado del socio). No corre en la verificación común:
// se activa con TEST_DATABASE_URL apuntando a una base de prueba con db/schema.sql y db/seed.sql
// cargados. NUNCA la apuntes a producción: crea y borra datos.

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Avisos del club contra base real", () => {
  const A = "barberia-guemes";
  const B = "resto-nueva-cordoba";
  const sufijo = Math.random().toString(36).slice(2, 8);
  const actor = `test-${sufijo}`;
  let sql: typeof import("@/lib/sql").sql;
  let V: typeof import("@/lib/db/avisos");
  const cfs: string[] = [];
  const venceEn = () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  async function socio(comercio: string, etiqueta: string, marketing: boolean | null): Promise<string> {
    const cf = `cf-av-${sufijo}-${etiqueta}`;
    const m = `mb-av-${sufijo}-${etiqueta}`;
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES (${cf}, ${`35160${Math.floor(10000 + Math.random() * 89999)}`}, ${`Socio ${etiqueta}`})`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES (${m}, ${cf}, ${comercio})`;
    if (marketing !== null) {
      await sql`INSERT INTO consentimientos (cliente_final_id, comercio_id, version, datos, wallet, marketing) VALUES (${cf}, ${comercio}, 1, TRUE, TRUE, ${marketing})`;
    }
    cfs.push(cf);
    return m;
  }
  const enviar = (comercioId: string, ids: string[], texto = "Hoy 2x1 en cafés con leche") =>
    V.registrarAviso({ comercioId, texto, segmento: "todos", creadoPor: actor, membresiaIds: ids, venceEn: venceEn() });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ sql } = await import("@/lib/sql"));
    V = await import("@/lib/db/avisos");
  });
  beforeEach(async () => {
    await sql`DELETE FROM avisos_club WHERE creado_por = ${actor}`;
  });
  afterAll(async () => {
    if (!sql) return;
    await sql`DELETE FROM avisos_club WHERE creado_por = ${actor}`;
    for (const cf of cfs) await sql`DELETE FROM clientes_finales WHERE id = ${cf}`; // cascada a membresías, consentimientos y envíos
    await sql.end({ timeout: 2 });
  });

  it("solo llega a quien aceptó promociones: sin casilla o sin registro de consentimiento, no", async () => {
    const si = await socio(A, "si", true);
    const no = await socio(A, "no", false);
    const sinRegistro = await socio(A, "sr", null);
    const r = await enviar(A, [si, no, sinRegistro]);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.membresiaIds).toEqual([si]);
    const aviso = (await sql`SELECT destinatarios FROM avisos_club WHERE creado_por = ${actor}`)[0];
    expect(Number(aviso.destinatarios)).toBe(1);
  });

  it("vale el ÚLTIMO consentimiento: quien lo retiró después no recibe", async () => {
    const m = await socio(A, "retira", true);
    const cf = `cf-av-${sufijo}-retira`;
    await sql`INSERT INTO consentimientos (cliente_final_id, comercio_id, version, datos, wallet, marketing, creado_en) VALUES (${cf}, ${A}, 1, TRUE, TRUE, FALSE, now() + interval '1 minute')`;
    expect(await V.aceptaPromociones(`cf-av-${sufijo}-retira`, A)).toBe(false);
    const r = await enviar(A, [m]);
    expect(r).toMatchObject({ ok: false });
    expect((await sql`SELECT COUNT(*)::int AS n FROM avisos_club WHERE creado_por = ${actor}`)[0].n).toBe(0);
  });

  it("un local no puede avisarle a un socio de otro local", async () => {
    const deB = await socio(B, "deb", true);
    const r = await enviar(A, [deB]);
    expect(r).toMatchObject({ ok: false });
    expect((await sql`SELECT COUNT(*)::int AS n FROM avisos_envios WHERE membresia_id = ${deB}`)[0].n).toBe(0);
  });

  it("no le llega a quien ya recibió uno hace menos de una semana", async () => {
    const m = await socio(A, "reciente", true);
    expect(await enviar(A, [m])).toMatchObject({ ok: true });
    const otro = await socio(A, "otro", true);
    const r = await enviar(A, [m, otro], "Otra promo distinta para hoy");
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.membresiaIds).toEqual([otro]);
  });

  it(`respeta el máximo de ${MAX_AVISOS_SOCIO_30D} avisos por socio en 30 días`, async () => {
    const m = await socio(A, "tope30", true);
    // Dos avisos viejos (hace 10 y 20 días): ya no hay espera de 7 días, pero sí llegó al tope del mes.
    for (const dias of [20, 10]) {
      const id = `av-${sufijo}-${dias}`;
      await sql`INSERT INTO avisos_club (id, comercio_id, texto, segmento, creado_por, destinatarios, creado_en, vence_en) VALUES (${id}, ${A}, 'Promo vieja', 'todos', ${actor}, 1, now() - (${dias}::text || ' days')::interval, now() - interval '1 day')`;
      await sql`INSERT INTO avisos_envios (aviso_id, membresia_id, creado_en) VALUES (${id}, ${m}, now() - (${dias}::text || ' days')::interval)`;
    }
    const r = await enviar(A, [m]);
    expect(r).toMatchObject({ ok: false });
    expect((await V.getHistorialAvisos(A)).get(m)?.en30d).toBe(MAX_AVISOS_SOCIO_30D);
  });

  it(`el local no pasa de ${MAX_AVISOS_LOCAL_7D} avisos por semana, ni con envíos al mismo tiempo`, async () => {
    const ids = await Promise.all(["w1", "w2", "w3", "w4"].map((e) => socio(B, e, true)));
    const resultados = await Promise.all(ids.map((m, i) => enviar(B, [m], `Promo número ${i} del día`)));
    expect(resultados.filter((r) => r.ok).length).toBe(MAX_AVISOS_LOCAL_7D);
    expect((await V.contarAvisosLocal7d(B))).toBe(MAX_AVISOS_LOCAL_7D);
  });

  it("sin destinatarios no deja un aviso fantasma (no cuenta para el tope del local)", async () => {
    const no = await socio(A, "nadie", false);
    expect(await enviar(A, [no])).toMatchObject({ ok: false });
    expect(await enviar(A, [])).toMatchObject({ ok: false });
    expect(await V.contarAvisosLocal7d(A)).toBe(0);
  });

  it("el pase muestra el aviso vigente y deja de mostrarlo cuando vence", async () => {
    const m = await socio(A, "pase", true);
    expect(await V.getAvisoVigenteDeMembresia(m)).toBeNull();
    const r = await enviar(A, [m], "Hoy 2x1 en cafés con leche");
    expect(r).toMatchObject({ ok: true });
    expect(await V.getAvisoVigenteDeMembresia(m)).toMatchObject({ texto: "Hoy 2x1 en cafés con leche" });
    await sql`UPDATE avisos_club SET vence_en = now() - interval '1 minute' WHERE creado_por = ${actor}`;
    expect(await V.getAvisoVigenteDeMembresia(m)).toBeNull();
  });

  it("borrarse del club borra también los envíos de ese socio", async () => {
    const m = await socio(A, "borra", true);
    expect(await enviar(A, [m])).toMatchObject({ ok: true });
    await sql`DELETE FROM clientes_finales WHERE id = ${`cf-av-${sufijo}-borra`}`;
    expect((await sql`SELECT COUNT(*)::int AS n FROM avisos_envios WHERE membresia_id = ${m}`)[0].n).toBe(0);
  });
});
