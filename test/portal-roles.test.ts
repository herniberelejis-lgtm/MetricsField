import { describe, expect, it } from "vitest";
import { PANELES_EMPLEADO, panelesVisibles, puedeConectarGoogle, rolAlcanza, rolPortalValido } from "@/lib/portal-roles";

describe("rolAlcanza", () => {
  it("la dueña o el dueño puede todo", () => {
    expect(rolAlcanza("dueno", "dueno")).toBe(true);
    expect(rolAlcanza("dueno", "empleado")).toBe(true);
  });
  it("el empleado alcanza solo lo del empleado", () => {
    expect(rolAlcanza("empleado", "empleado")).toBe(true);
    expect(rolAlcanza("empleado", "dueno")).toBe(false);
  });
  it("sin rol no alcanza nada", () => {
    expect(rolAlcanza(null, "empleado")).toBe(false);
    expect(rolAlcanza(undefined, "dueno")).toBe(false);
  });
});

describe("panelesVisibles", () => {
  const todos = ["resumen", "resenas", "loyalty", "caja", "seguimiento", "tarjeta", "mes"];
  it("la dueña ve todo", () => {
    expect(panelesVisibles("dueno", todos)).toEqual(todos);
  });
  it("el empleado ve solo la Caja", () => {
    expect(panelesVisibles("empleado", todos)).toEqual(["caja"]);
    expect(PANELES_EMPLEADO).toEqual(["caja"]);
  });
  it("un panel nuevo queda cerrado para el empleado hasta que se lo habilite", () => {
    expect(panelesVisibles("empleado", [...todos, "panel-nuevo"])).not.toContain("panel-nuevo");
  });
});

describe("rolPortalValido", () => {
  it("solo 'empleado' da empleado; cualquier otra cosa es dueño (como las filas anteriores a la migración)", () => {
    expect(rolPortalValido("empleado")).toBe("empleado");
    expect(rolPortalValido("dueno")).toBe("dueno");
    expect(rolPortalValido(undefined)).toBe("dueno");
    expect(rolPortalValido("admin")).toBe("dueno");
  });
});

describe("puedeConectarGoogle", () => {
  it("solo la dueña o el dueño conecta la ficha de Google del local", () => {
    expect(puedeConectarGoogle("dueno")).toBe(true);
    expect(puedeConectarGoogle("empleado")).toBe(false);
    expect(puedeConectarGoogle(null)).toBe(false);
  });
});
