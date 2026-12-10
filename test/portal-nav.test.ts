import { describe, expect, it } from "vitest";
import { construirNav } from "@/app/portal/[codigo]/_lib";
import type { PortalNavLeaf } from "@/components/portal/PortalShell";

function ids(nav: ReturnType<typeof construirNav>): string[] {
  return nav.flatMap((e) => (e.type === "group" ? [e.id, ...e.items.map((i) => i.id)] : [e.id]));
}
const hojas = (nav: ReturnType<typeof construirNav>) => nav.filter((e): e is PortalNavLeaf => e.type === "leaf");
/** Todos los paneles a los que se llega desde el menú: la entrada y sus pestañas. */
const alcanzables = (nav: ReturnType<typeof construirNav>) => hojas(nav).flatMap((h) => [h.id, ...(h.tabs?.map((t) => t.id) ?? [])]);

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

  it("reseñas, club y Connect: ocho entradas como mucho, todas de primer nivel (sin submenús)", () => {
    const nav = construirNav({ resenasPendientes: 2, conLoyalty: true, conResenas: true, conPagina: true });
    expect(nav.every((e) => e.type === "leaf")).toBe(true);
    expect(nav.map((e) => e.id)).toEqual(["inicio", "caja", "clientes", "resenas", "pagina", "tarjeta", "dispositivos", "equipo"]);
    expect(nav.length).toBeLessThanOrEqual(8);
  });

  it("las pestañas de cada sección son las pantallas que antes eran entradas sueltas", () => {
    const nav = hojas(construirNav({ resenasPendientes: 0, conLoyalty: true, conResenas: true, conPagina: true }));
    const tabs = (id: string) => nav.find((h) => h.id === id)?.tabs?.map((t) => t.id);
    expect(tabs("clientes")).toEqual(["clientes", "seguimiento", "avisos"]);
    expect(tabs("resenas")).toEqual(["resenas", "rating", "competidores", "informe"]);
    expect(tabs("pagina")).toEqual(["pagina", "carta"]);
    expect(tabs("tarjeta")).toEqual(["tarjeta", "ofertas", "misiones"]);
    expect(tabs("dispositivos")).toEqual(["dispositivos", "escaneos"]);
  });

  it("nada queda sin alcanzar: todo panel de antes se llega por una entrada, una pestaña o un alias", () => {
    const nav = hojas(construirNav({ resenasPendientes: 0, conLoyalty: true, conResenas: true, conPagina: true }));
    const llegan = new Set([...alcanzables(nav), ...nav.flatMap((h) => Object.keys(h.alias ?? {}))]);
    for (const id of ["inicio", "caja", "clientes", "seguimiento", "avisos", "ofertas", "misiones", "tarjeta", "pagina", "carta", "resumen", "resenas", "conclusiones", "rating", "competidores", "mes", "dispositivos", "escaneos", "equipo"]) {
      expect(llegan.has(id), id).toBe(true);
    }
  });

  it("los ids fusionados (resumen, conclusiones, mes) responden por alias al panel Informe", () => {
    const resenas = hojas(construirNav({ resenasPendientes: 0, conLoyalty: true, conResenas: true })).find((h) => h.id === "resenas");
    expect(resenas?.alias).toEqual({ resumen: "informe", conclusiones: "informe", mes: "informe" });
  });

  it("ningún id aparece dos veces entre entradas y pestañas", () => {
    // La entrada y su primera pestaña comparten id a propósito; entre secciones no puede haber repetidos.
    const lista = hojas(construirNav({ resenasPendientes: 5, conLoyalty: true, conResenas: true, conPagina: true })).flatMap((h) => h.tabs?.map((t) => t.id) ?? [h.id]);
    expect(new Set(lista).size).toBe(lista.length);
  });

  it("solo club: no hay ninguna entrada de reseñas", () => {
    const nav = construirNav({ resenasPendientes: 5, conLoyalty: true, conResenas: false });
    expect(nav.map((e) => e.id)).toEqual(["inicio", "caja", "clientes", "tarjeta", "dispositivos", "equipo"]);
    const lista = alcanzables(nav);
    for (const id of ["resumen", "resenas", "conclusiones", "rating", "competidores", "mes", "informe"]) expect(lista).not.toContain(id);
  });

  it("solo Connect: Inicio, la página y la carta, y nada de club ni de reseñas", () => {
    const nav = construirNav({ resenasPendientes: 3, conLoyalty: false, conResenas: false, conPagina: true });
    expect(nav.map((e) => e.id)).toEqual(["inicio", "pagina", "dispositivos", "equipo"]);
    const lista = alcanzables(nav);
    for (const id of ["caja", "clientes", "resenas", "competidores", "tarjeta"]) expect(lista).not.toContain(id);
  });

  it("el aviso de reseñas sin responder va en la entrada Reseñas", () => {
    const con = hojas(construirNav({ resenasPendientes: 4, conLoyalty: true, conResenas: true })).find((h) => h.id === "resenas");
    const sin = hojas(construirNav({ resenasPendientes: 0, conLoyalty: true, conResenas: true })).find((h) => h.id === "resenas");
    expect(con?.badge).toBeTruthy();
    expect(sin?.badge).toBeUndefined();
  });

  it("sin club ni Connect, el menú es exactamente el de antes", () => {
    expect(ids(construirNav({ resenasPendientes: 0, conPagina: false }))).toEqual(ids(construirNav({ resenasPendientes: 0 })));
  });

  it("sin club, pedir 'sin reseñas' no deja el menú vacío", () => {
    expect(ids(construirNav({ resenasPendientes: 0, conLoyalty: false, conResenas: false }))).toContain("resumen");
  });
});
