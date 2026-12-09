import { describe, expect, it } from "vitest";
import nextConfig, { POLITICA_PERMISOS_PORTAL } from "../next.config";

// La cámara solo se habilita para el propio sitio y solo en el portal (la Caja escanea la tarjeta
// del socio). En cualquier otra página tiene que seguir bloqueada: si esto se pone en rojo, alguien
// abrió la cámara de más (o la Caja dejó de poder escanear).

type Regla = { source: string; headers: { key: string; value: string }[] };

describe("Permissions-Policy", () => {
  it("la cámara está bloqueada en general y habilitada solo para el propio sitio en el portal", async () => {
    const reglas = (await nextConfig.headers!()) as Regla[];
    const valor = (source: string) =>
      reglas.filter((r) => r.source === source).flatMap((r) => r.headers).find((h) => h.key === "Permissions-Policy")?.value;

    expect(valor("/(.*)")).toContain("camera=()");
    expect(valor("/portal/:path*")).toBe(POLITICA_PERMISOS_PORTAL);
    expect(POLITICA_PERMISOS_PORTAL).toContain("camera=(self)");
    // Nunca a otros orígenes ni a todos.
    expect(POLITICA_PERMISOS_PORTAL).not.toMatch(/camera=\*|camera=\([^)]*https?:/);
    // Micrófono y ubicación siguen cerrados también en el portal.
    expect(POLITICA_PERMISOS_PORTAL).toContain("microphone=()");
    expect(POLITICA_PERMISOS_PORTAL).toContain("geolocation=()");
  });

  it("la regla del portal viene después de la general (en Next.js gana la última)", async () => {
    const reglas = (await nextConfig.headers!()) as Regla[];
    const iGeneral = reglas.findIndex((r) => r.source === "/(.*)");
    const iPortal = reglas.findIndex((r) => r.source === "/portal/:path*");
    expect(iGeneral).toBeGreaterThanOrEqual(0);
    expect(iPortal).toBeGreaterThan(iGeneral);
  });
});
