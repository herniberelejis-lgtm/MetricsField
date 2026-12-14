import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Cuántas consultas a Google hace el cron de sincronización, contra un Postgres REAL y con Google simulado:
// solo clientes ACTIVOS, un pedido por lugar aunque lo hayan cargado varios clientes, y nada para los que se
// actualizaron hace poco. Se activa con TEST_DATABASE_URL (base de prueba; nunca la de producción).

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Sincronización con Google contra base real", () => {
  let C: typeof import("@/lib/db/competencia");
  let G: typeof import("@/lib/db/google-sync");
  let sql: typeof import("@/lib/sql").sql;
  const ids = { a: "zz-test-sync-a", b: "zz-test-sync-b", c: "zz-test-sync-c" };
  const pedidos: string[] = [];

  async function comercio(id: string, estado: string, placeId: string) {
    await sql`
      INSERT INTO comercios (id, codigo_acceso, nombre, rubro, zona, plan, estado, contacto, google_review_url, busqueda_clave, fee, tono_marca, fecha_alta, google_place_id)
      VALUES (${id}, ${`cod-${id}`}, ${id}, 'Restaurante / Bar', 'Nueva Córdoba', 'Premium', ${estado}, '', '', ${id}, 0, 'cercano', '2026-01-01', ${placeId})
    `;
  }
  async function competidor(comercioId: string, placeId: string, haceDias: number) {
    await sql`
      INSERT INTO competidores (comercio_id, nombre, google_place_id, actualizado_en)
      VALUES (${comercioId}, ${placeId}, ${placeId}, now() - (${haceDias}::text || ' days')::interval)
    `;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    process.env.GOOGLE_PLACES_API_KEY = "clave-de-prueba";
    process.env.PLACES_TOPE_DIARIO = "100000";
    process.env.PLACES_TOPE_MENSUAL = "100000";
    vi.stubGlobal("fetch", async (url: string) => {
      const m = /places\/([^/?]+)/.exec(String(url));
      if (m) pedidos.push(decodeURIComponent(m[1]));
      return new Response(JSON.stringify({ rating: 4.4, userRatingCount: 120, location: { latitude: -31.4, longitude: -64.2 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    C = await import("@/lib/db/competencia");
    G = await import("@/lib/db/google-sync");
    sql = (await import("@/lib/sql")).sql;
    await sql`DELETE FROM comercios WHERE id IN (${ids.a}, ${ids.b}, ${ids.c})`;
    await comercio(ids.a, "activo", "TEST_PROPIO_A");
    await comercio(ids.b, "activo", "TEST_PROPIO_B");
    await comercio(ids.c, "pausado", "TEST_PROPIO_C");
    // El mismo rival cargado por dos clientes activos, uno propio de cada uno, uno de un cliente pausado y uno fresco.
    await competidor(ids.a, "TEST_RIVAL_COMPARTIDO", 10);
    await competidor(ids.b, "TEST_RIVAL_COMPARTIDO", 10);
    await competidor(ids.a, "TEST_RIVAL_A", 10);
    await competidor(ids.b, "TEST_RIVAL_B_FRESCO", 1);
    await competidor(ids.c, "TEST_RIVAL_DEL_PAUSADO", 10);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await sql`DELETE FROM comercios WHERE id IN (${ids.a}, ${ids.b}, ${ids.c})`;
  });

  const nuestros = () => pedidos.filter((p) => p.startsWith("TEST_"));

  it("competidores: un pedido por lugar, solo de clientes activos y solo los vencidos", async () => {
    pedidos.length = 0;
    const r = await C.sincronizarCompetidoresTodos();
    expect(nuestros().sort()).toEqual(["TEST_RIVAL_A", "TEST_RIVAL_COMPARTIDO"]);
    expect(r.total).toBeGreaterThanOrEqual(2);
  });

  it("el pedido del rival compartido actualiza a todos los clientes que lo cargaron", async () => {
    const filas = await sql`SELECT comercio_id, rating::float AS rating FROM competidores WHERE google_place_id = 'TEST_RIVAL_COMPARTIDO' ORDER BY comercio_id`;
    expect(filas.map((f) => f.comercio_id)).toEqual([ids.a, ids.b]);
    expect(filas.every((f) => f.rating === 4.4)).toBe(true);
  });

  it("un cliente pausado y uno fresco no se tocan", async () => {
    const [pausado] = await sql`SELECT rating FROM competidores WHERE google_place_id = 'TEST_RIVAL_DEL_PAUSADO'`;
    const [fresco] = await sql`SELECT rating FROM competidores WHERE google_place_id = 'TEST_RIVAL_B_FRESCO'`;
    expect(pausado.rating).toBeNull();
    expect(fresco.rating).toBeNull();
  });

  it("una segunda corrida inmediata no consulta nada (ya están al día)", async () => {
    pedidos.length = 0;
    await C.sincronizarCompetidoresTodos();
    expect(nuestros()).toEqual([]);
  });

  it("comercios propios: solo los activos", async () => {
    pedidos.length = 0;
    await G.sincronizarGoogleTodos();
    expect(nuestros().sort()).toEqual(["TEST_PROPIO_A", "TEST_PROPIO_B"]);
  });
});
