import { describe, expect, it } from "vitest";
import { PLANES, planDe, planValido, serviciosDePlan } from "@/lib/servicios";

describe("servicios por comercio", () => {
  it("cada plan se convierte en los servicios que dice", () => {
    expect(serviciosDePlan("resenas")).toEqual({ resenas: true, club: false });
    expect(serviciosDePlan("resenas_club")).toEqual({ resenas: true, club: true });
    expect(serviciosDePlan("club")).toEqual({ resenas: false, club: true });
  });

  it("planDe devuelve el plan de unos servicios, y siempre hay uno", () => {
    for (const p of PLANES) expect(planDe(serviciosDePlan(p.id))).toBe(p.id);
    // Un dato roto (ningún servicio) se trata como reseñas, que es lo que tenía todo cliente.
    expect(planDe({ resenas: false, club: false })).toBe("resenas");
  });

  it("solo acepta los tres planes que existen", () => {
    expect(planValido("club")).toBe("club");
    expect(planValido("resenas_club")).toBe("resenas_club");
    expect(planValido("todo")).toBeNull();
    expect(planValido("")).toBeNull();
    expect(planValido(null)).toBeNull();
    expect(planValido(undefined)).toBeNull();
    expect(planValido({ toString: () => "club" })).toBeNull();
  });

  it("los tres planes tienen nombre y detalle para mostrar", () => {
    expect(PLANES.map((p) => p.id)).toEqual(["resenas", "resenas_club", "club"]);
    for (const p of PLANES) {
      expect(p.nombre.length).toBeGreaterThan(0);
      expect(p.detalle.length).toBeGreaterThan(0);
    }
  });
});
