import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { barraPng, svgBarra, svgTira, tiraPng, TIRA_ALTO, TIRA_ANCHO } from "@/lib/wallet/tira";
import { contraste, paletaTarjeta } from "@/lib/loyalty-color";
import { COLOR_MARCA_DEFAULT } from "@/lib/loyalty-sellos";

// La tira de sellos va dentro del pase de Apple. Se dibuja desde datos que ya
// vienen validados, pero igual se prueba que nada raro llegue al SVG.

const base = { conseguidos: 3, meta: 8, color: "#0f766e", icono: "taza" };
const circulos = (svg: string) => (svg.match(/<circle /g) ?? []).length;
// Cada casillero marca su estado: así el test no depende de qué tono exacto tenga la tinta.
const llenos = (svg: string) => (svg.match(/data-sello="(?:lleno|premio-logrado)"/g) ?? []).length;

describe("svgTira", () => {
  it("dibuja un casillero por sello de la meta y llena los conseguidos", () => {
    const svg = svgTira(base);
    expect(circulos(svg)).toBe(8);
    expect(llenos(svg)).toBe(3);
  });

  it("tarjeta vacía y tarjeta completa", () => {
    expect(llenos(svgTira({ ...base, conseguidos: 0 }))).toBe(0);
    expect(llenos(svgTira({ ...base, conseguidos: 8 }))).toBe(8);
  });

  it("no se pasa de la meta ni baja de cero", () => {
    expect(llenos(svgTira({ ...base, conseguidos: 99 }))).toBe(8);
    expect(llenos(svgTira({ ...base, conseguidos: -4 }))).toBe(0);
  });

  it("limita a 12 casilleros y a 1 como mínimo", () => {
    expect(circulos(svgTira({ ...base, meta: 40, conseguidos: 0 }))).toBe(12);
    expect(circulos(svgTira({ ...base, meta: 0, conseguidos: 0 }))).toBe(1);
  });

  it("los sellos llenos contrastan con el fondo (4,5:1), sea claro u oscuro, y no son blanco ni negro puros", () => {
    for (const color of ["#10131a", "#fde68a", "#f1e7d3", "#1f4e80"]) {
      const m = svgTira({ ...base, color }).match(/fill="(#[0-9a-f]{6})" data-sello="lleno"/);
      expect(m, color).not.toBeNull();
      expect(contraste(m![1], color), color).toBeGreaterThanOrEqual(4.5);
      expect(["#ffffff", "#000000"]).not.toContain(m![1]);
    }
  });

  it("el último casillero es el regalo: se ve a dónde se llega", () => {
    expect((svgTira({ ...base, conseguidos: 3 }).match(/data-sello="premio"/g) ?? []).length).toBe(1);
    expect((svgTira({ ...base, conseguidos: 8 }).match(/data-sello="premio-logrado"/g) ?? []).length).toBe(1);
    // con meta 1, el único casillero es el premio
    expect(svgTira({ ...base, meta: 1, conseguidos: 0 })).toContain('data-sello="premio"');
  });

  it("los que faltan son un hueco con borde punteado", () => {
    const svg = svgTira({ ...base, conseguidos: 3 });
    expect((svg.match(/stroke-dasharray="[^"]*" data-sello="vacio"/g) ?? []).length).toBe(4);
  });

  it("un color inválido cae al de la marca y no entra al dibujo", () => {
    const svg = svgTira({ ...base, color: '"><script>alert(1)</script>' });
    expect(svg).not.toContain("script");
    expect(svg).toContain("#10131a");
  });

  it("un ícono desconocido cae al de siempre y no entra texto libre", () => {
    const svg = svgTira({ ...base, icono: '"/><script>x</script>' });
    expect(svg).not.toContain("script");
    expect(svg.startsWith("<svg")).toBe(true);
  });

  it("la escala duplica el tamaño", () => {
    expect(svgTira(base, 1)).toContain(`width="${TIRA_ANCHO}"`);
    expect(svgTira(base, 2)).toContain(`width="${TIRA_ANCHO * 2}"`);
  });

  it("todos los casilleros caen dentro de la imagen, con una o dos filas", () => {
    for (const meta of [1, 5, 6, 7, 9, 12]) {
      const svg = svgTira({ ...base, meta, conseguidos: 0 });
      for (const m of svg.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)) {
        const [cx, cy, r] = [Number(m[1]), Number(m[2]), Number(m[3])];
        expect(cx - r).toBeGreaterThanOrEqual(0);
        expect(cx + r).toBeLessThanOrEqual(TIRA_ANCHO);
        expect(cy - r).toBeGreaterThanOrEqual(0);
        expect(cy + r).toBeLessThanOrEqual(TIRA_ALTO);
      }
    }
  });
});

describe("proporción de Apple", () => {
  it("la tira es de 375 x 144 puntos (así la muestra el iPhone, sin ampliarla ni recortarla)", () => {
    expect([TIRA_ANCHO, TIRA_ALTO]).toEqual([375, 144]);
  });

  it("deja aire a los costados: ningún casillero toca el borde, ni con 4 columnas ni con 6", () => {
    for (const meta of [4, 8, 12]) {
      const svg = svgTira({ ...base, meta, conseguidos: 0 });
      for (const m of svg.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)) {
        const [cx, r] = [Number(m[1]), Number(m[3])];
        expect(cx - r).toBeGreaterThanOrEqual(16);
        expect(TIRA_ANCHO - (cx + r)).toBeGreaterThanOrEqual(16);
      }
    }
  });

  it("con pocos sellos los casilleros no se ponen enormes", () => {
    const radios = [...svgTira({ ...base, meta: 3, conseguidos: 0 }).matchAll(/ r="([\d.]+)"/g)].map((m) => Number(m[1]));
    for (const r of radios) expect(r * 2).toBeLessThanOrEqual(64);
  });

  it("se pide también triple resolución (iPhone nuevos)", async () => {
    const tres = await sharp(await tiraPng(base, 3)).metadata();
    expect([tres.width, tres.height]).toEqual([1125, 432]);
  });
});

describe("tiraPng", () => {
  it("devuelve un PNG con transparencia del tamaño que pide Apple, a 1x y 2x", async () => {
    const uno = await sharp(await tiraPng(base, 1)).metadata();
    expect([uno.format, uno.width, uno.height, uno.hasAlpha]).toEqual(["png", TIRA_ANCHO, TIRA_ALTO, true]);
    const dos = await sharp(await tiraPng(base, 2)).metadata();
    expect([dos.width, dos.height]).toEqual([TIRA_ANCHO * 2, TIRA_ALTO * 2]);
  });
});

describe("barra de progreso (tarjetas por puntos)", () => {
  const anchos = (svg: string) => [...svg.matchAll(/<rect [^>]*width="([\d.]+)"/g)].map((m) => Number(m[1]));

  it("dibuja la pista y la parte llena en proporción al avance", () => {
    const [pista, lleno] = anchos(svgBarra(0.5, "#0f766e"));
    expect(lleno / pista).toBeCloseTo(0.5, 1);
  });

  it("sin avance solo hay pista; con avance mínimo se ve igual un trozo", () => {
    expect(anchos(svgBarra(0, "#0f766e"))).toHaveLength(1);
    expect(anchos(svgBarra(0.001, "#0f766e"))).toHaveLength(2);
  });

  it("no se pasa de 100% ni acepta valores raros", () => {
    const [pista, lleno] = anchos(svgBarra(7, "#0f766e"));
    expect(lleno).toBeCloseTo(pista, 1);
    expect(anchos(svgBarra(NaN, "#0f766e"))).toHaveLength(1);
    expect(anchos(svgBarra(-3, "#0f766e"))).toHaveLength(1);
  });

  it("un color inválido no entra al dibujo", () => {
    const svg = svgBarra(0.4, '"><script>x</script>');
    expect(svg).not.toContain("script");
    expect(svg).toContain(paletaTarjeta(COLOR_MARCA_DEFAULT).tinta);
  });

  it("el PNG tiene el tamaño de la tira, a 1x y 2x", async () => {
    const uno = await sharp(await barraPng(0.4, "#0f766e", 1)).metadata();
    expect([uno.width, uno.height]).toEqual([TIRA_ANCHO, TIRA_ALTO]);
    const dos = await sharp(await barraPng(0.4, "#0f766e", 2)).metadata();
    expect([dos.width, dos.height]).toEqual([TIRA_ANCHO * 2, TIRA_ALTO * 2]);
  });
});
