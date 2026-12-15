import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Los toques en forma compacta (lo que se guarda en la caché del portal) tienen que dar EXACTAMENTE lo mismo que la
// consulta de siempre, y un local no puede ver los toques de otro. Contra un Postgres REAL (TEST_DATABASE_URL).

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Toques en forma compacta contra base real", () => {
  let sql: typeof import("@/lib/sql").sql;
  let L: typeof import("@/lib/db/links");
  const a = "zz-tc-a", b = "zz-tc-b";

  // Pausados a propósito: los totales del panel del equipo cuentan solo clientes activos y esta prueba corre en paralelo
  // con las suyas sobre la misma base.
  async function comercio(id: string) {
    await sql`
      INSERT INTO comercios (id, codigo_acceso, nombre, rubro, zona, plan, estado, contacto, google_review_url, busqueda_clave, fee, tono_marca, fecha_alta)
      VALUES (${id}, ${`cod-${id}`}, ${`Local ${id}`}, 'Café', 'Nueva Córdoba', 'Premium', 'pausado', '', '', ${id}, 0, 'cercano', '2026-01-01')
    `;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    sql = (await import("@/lib/sql")).sql;
    L = await import("@/lib/db/links");
    for (const c of [a, b]) await sql`DELETE FROM comercios WHERE id = ${c}`;
    await sql`DELETE FROM links_nfc WHERE id LIKE 'zz-tc-%'`;
    await comercio(a);
    await comercio(b);
    await sql`INSERT INTO links_nfc (id, comercio_id, etiqueta, tipo) VALUES ('zz-tc-1', ${a}, 'Mostrador', 'nfc'), ('zz-tc-2', ${a}, '', 'nfc'), ('zz-tc-3', ${b}, 'Otra', 'nfc')`;
    await sql`UPDATE links_nfc SET nombre_empleado = 'Juan Pérez' WHERE id = 'zz-tc-2'`;
    // Toques con microsegundos (como los guarda la base) en 3 piezas, uno viejo fuera de la ventana y uno sin comercio.
    await sql`
      INSERT INTO taps (link_id, creado_en) VALUES
        ('zz-tc-1', now() - interval '2 days 3 hours' + interval '123456 microseconds'),
        ('zz-tc-2', now() - interval '1 day' + interval '987654 microseconds'),
        ('zz-tc-1', now() - interval '10 minutes'),
        ('zz-tc-1', now() - interval '400 days'),
        ('zz-tc-3', now() - interval '1 hour')
    `;
  });

  afterAll(async () => {
    for (const c of [a, b]) await sql`DELETE FROM comercios WHERE id = ${c}`;
    await sql`DELETE FROM links_nfc WHERE id LIKE 'zz-tc-%'`;
  });

  /** La consulta de antes (una fila por toque, con el texto de la pieza repetido). */
  async function consultaDeAntes(id: string, dias: number) {
    const rows = await sql`
      SELECT t.creado_en, l.id AS link_id, l.etiqueta, l.nombre_empleado
      FROM taps t JOIN links_nfc l ON l.id = t.link_id
      WHERE l.comercio_id = ${id} AND t.creado_en >= now() - (${dias}::text || ' days')::interval
      ORDER BY t.creado_en ASC
    `;
    return rows.map((r) => {
      const empleado = ((r.nombre_empleado as string) ?? "").trim();
      const etiqueta = ((r.etiqueta as string) ?? "").trim();
      return {
        creadoEn: new Date(r.creado_en as string | Date).toISOString(),
        linkId: r.link_id as string,
        pieza: etiqueta || (empleado ? `Tarjeta de ${empleado}` : `Pieza ${r.link_id as string}`),
        empleado,
      };
    });
  }

  it("da exactamente lo mismo que la consulta de antes (fechas, piezas, empleados y orden)", async () => {
    const antes = await consultaDeAntes(a, 180);
    const ahora = await L.getTapsDetalle(a, 180);
    expect(antes.length).toBe(3);
    expect(ahora).toEqual(antes);
    expect(ahora.map((t) => t.pieza)).toEqual(["Mostrador", "Tarjeta de Juan Pérez", "Mostrador"]);
  });

  it("respeta la ventana de días", async () => {
    // En 1 día entran el de hace 10 minutos y el de hace 23 h 59 min; el de hace 2 días y el de hace 400 quedan fuera.
    expect((await L.getTapsDetalle(a, 1)).length).toBe(2);
    expect(await L.getTapsDetalle(a, 1)).toEqual(await consultaDeAntes(a, 1));
    expect((await L.getTapsDetalle(a, 500)).length).toBe(4);
  });

  it("un local no ve los toques de otro", async () => {
    const delA = await L.getTapsCompactos(a, 180);
    const delB = await L.getTapsCompactos(b, 180);
    expect(delA.piezas.map((p) => p.linkId).sort()).toEqual(["zz-tc-1", "zz-tc-2"]);
    expect(delB.piezas.map((p) => p.linkId)).toEqual(["zz-tc-3"]);
    expect(delB.toques.length).toBe(1);
  });

  it("sin piezas devuelve vacío sin leer toques", async () => {
    expect(await L.getTapsCompactos("zz-tc-no-existe", 180)).toEqual({ piezas: [], toques: [] });
    expect(await L.getTapsDetalle("zz-tc-no-existe", 180)).toEqual([]);
  });

  it("cada toque pesa poco al guardarse: 40.000 toques entran con holgura en 2 MB", () => {
    const piezas = [{ linkId: "abc123", pieza: "Mostrador", empleado: "" }];
    const toques: [number, number][] = Array.from({ length: 40_000 }, (_, i) => [1_780_000_000_000 + i * 60_000, 0]);
    expect(JSON.stringify({ piezas, toques }).length).toBeLessThan(1_000_000);
  });
});
