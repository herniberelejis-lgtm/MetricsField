import { describe, expect, it } from "vitest";
import { construirNav } from "@/app/portal/[codigo]/_lib";

function ids(nav: ReturnType<typeof construirNav>): string[] {
  return nav.flatMap((e) => (e.type === "group" ? [e.id, ...e.items.map((i) => i.id)] : [e.id]));
}

describe("navegación del portal según los servicios", () => {
  it("solo reseñas: el menú de siempre, sin ningún cambio", () => {
    expect(ids(construirNav({ resenasPendientes: 0 }))).toEqual([
      "resumen",
      "conclusiones",
      "resenas",
      "negocio",
      "dispositivos",
      "escaneos",
      "rating",
      "competidores",
      "mes",
      "equipo",
    ]);
  });

  it("reseñas y club: Inicio, el club y las reseñas, sin repetir ningún panel", () => {
    const lista = ids(construirNav({ resenasPendientes: 2, conLoyalty: true, conResenas: true }));
    expect(lista.slice(0, 2)).toEqual(["inicio", "club"]);
    for (const id of ["caja", "clientes", "ofertas", "tarjeta", "seguimiento", "resumen", "resenas", "conclusiones", "rating", "competidores", "mes", "dispositivos", "escaneos", "equipo"]) {
      expect(lista).toContain(id);
    }
    expect(new Set(lista).size).toBe(lista.length);
  });

  it("solo club: no hay ningún panel de reseñas", () => {
    const lista = ids(construirNav({ resenasPendientes: 5, conLoyalty: true, conResenas: false }));
    for (const id of ["inicio", "caja", "clientes", "ofertas", "tarjeta", "seguimiento", "dispositivos", "escaneos", "equipo"]) {
      expect(lista).toContain(id);
    }
    for (const id of ["resumen", "resenas", "conclusiones", "rating", "competidores", "mes"]) {
      expect(lista).not.toContain(id);
    }
  });

  it("sin club, pedir 'sin reseñas' no deja el menú vacío", () => {
    // La página decide esto antes (si el club no está, se muestran las reseñas), pero el menú tampoco se rompe.
    expect(ids(construirNav({ resenasPendientes: 0, conLoyalty: false, conResenas: false }))).toContain("resumen");
  });

  it("con Menú y links: aparece su grupo sin repetir ningún panel", () => {
    const lista = ids(construirNav({ resenasPendientes: 0, conLoyalty: true, conResenas: true, conPagina: true }));
    for (const id of ["menu-links", "pagina", "carta"]) expect(lista).toContain(id);
    expect(new Set(lista).size).toBe(lista.length);
  });

  it("solo Menú y links: Inicio, la página y la carta, y nada de club ni de reseñas", () => {
    const lista = ids(construirNav({ resenasPendientes: 3, conLoyalty: false, conResenas: false, conPagina: true }));
    for (const id of ["inicio", "pagina", "carta"]) expect(lista).toContain(id);
    for (const id of ["caja", "clientes", "resumen", "resenas", "competidores"]) expect(lista).not.toContain(id);
  });

  it("sin Menú y links, el menú es exactamente el de antes", () => {
    expect(ids(construirNav({ resenasPendientes: 0, conPagina: false }))).toEqual(ids(construirNav({ resenasPendientes: 0 })));
    expect(ids(construirNav({ resenasPendientes: 0, conLoyalty: true, conResenas: true }))).not.toContain("menu-links");
  });
});
