import { beforeAll, describe, expect, it } from "vitest";

// El panel de estado de Wallet y avisos contra una base real: dice qué migraciones están aplicadas y qué
// variables están cargadas, y NUNCA muestra el valor de una variable. Se activa con TEST_DATABASE_URL
// (una base de prueba con db/schema.sql y las migraciones; no la de producción).

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Estado de Wallet y avisos", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = URL;
  });

  it("lista las migraciones y las variables sin mostrar valores", async () => {
    const SECRETO = "valor-secreto-que-no-debe-aparecer-123";
    process.env.APPLE_PASS_KEY = SECRETO;
    process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY = SECRETO;
    process.env.CRON_SECRET = SECRETO;
    const { estadoWalletYAvisos } = await import("@/lib/db/estado-wallet");
    const r = await estadoWalletYAvisos();
    const claves = r.map((c) => c.clave);
    expect(claves).toEqual(expect.arrayContaining(["tabla-avisos_club", "tabla-club_ajustes", "tabla-apple_registros", "col-intermedio", "env-avisos", "env-apple", "env-google"]));
    expect(JSON.stringify(r)).not.toContain(SECRETO);
    // En la base de prueba con todas las migraciones, ninguna tabla debe figurar como faltante.
    expect(r.filter((c) => c.clave.startsWith("tabla-") && !c.ok)).toEqual([]);
  });

  it("marca como falta lo que no está aplicado", async () => {
    const { estadoWalletYAvisos } = await import("@/lib/db/estado-wallet");
    delete process.env.LOYALTY_AVISOS_HABILITADOS;
    const r = await estadoWalletYAvisos();
    const avisos = r.find((c) => c.clave === "env-avisos")!;
    expect(avisos.ok).toBe(false);
    expect(avisos.accion).toContain("revisión legal");
  });
});
