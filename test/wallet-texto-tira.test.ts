import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { ESCALA_TEXTO, avatarPng, componerTira, textoDibujable, textoTiraPng } from "@/lib/wallet/texto-tira";
import { TIRA_ALTO, TIRA_ANCHO, ZONA_BAJO_TEXTO, svgTira, tiraPng } from "@/lib/wallet/tira";

// El premio y cuánto falta se dibujan dentro de la imagen del pase con Montserrat,
// porque Apple no deja elegir la tipografía de los campos.

/** Promedio de luminosidad (0 a 255) de los píxeles que no son transparentes. */
async function luminosidadDelTrazo(png: Buffer): Promise<{ trazo: number; luminosidad: number }> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  let suma = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3] > 200) {
      n++;
      suma += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
  }
  return { trazo: n, luminosidad: n ? suma / n : 0 };
}

describe("textoDibujable", () => {
  it("deja las letras con tilde y la puntuación de siempre", () => {
    expect(textoDibujable("¡Café con leche, ñandú! 50% OFF", 60)).toBe("¡Café con leche, ñandú! 50% OFF");
  });

  it("saca emojis y caracteres que Montserrat no sabe dibujar (saldrían como cuadraditos)", () => {
    expect(textoDibujable("Café ☕ gratis 🎉", 60)).toBe("Café gratis");
    expect(textoDibujable("<script>x</script>", 60)).toBe("<script>x</script>");
  });

  it("junta los espacios y corta con puntos suspensivos", () => {
    expect(textoDibujable("  Café   \n gratis  ", 60)).toBe("Café gratis");
    const largo = textoDibujable("a".repeat(100), 20);
    expect(largo).toHaveLength(20);
    expect(largo.endsWith("…")).toBe(true);
  });

  it("no rompe con valores raros", () => {
    expect(textoDibujable(undefined as unknown as string, 10)).toBe("");
    expect(textoDibujable("", 10)).toBe("");
  });
});

describe("textoTiraPng", () => {
  it("es transparente y del tamaño de la tira a la resolución del iPhone más nuevo", async () => {
    const png = await textoTiraPng({ premio: "Café gratis", frase: "Te faltan 5 sellos", color: "#0f766e" });
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([TIRA_ANCHO * ESCALA_TEXTO, TIRA_ALTO * ESCALA_TEXTO]);
    expect(meta.hasAlpha).toBe(true);
    const { trazo, luminosidad } = await luminosidadDelTrazo(png);
    expect(trazo).toBeGreaterThan(1000); // hay letras dibujadas
    expect(luminosidad).toBeGreaterThan(200); // letras claras sobre fondo oscuro
  });

  it("sobre un fondo claro las letras son oscuras", async () => {
    const png = await textoTiraPng({ premio: "Café gratis", frase: "Te faltan 5 sellos", color: "#f3d9c4" });
    const { trazo, luminosidad } = await luminosidadDelTrazo(png);
    expect(trazo).toBeGreaterThan(1000);
    expect(luminosidad).toBeLessThan(80);
  });

  it("sin premio dibuja solo la frase, y un color inválido no rompe nada", async () => {
    const solo = await luminosidadDelTrazo(await textoTiraPng({ frase: "Sumás puntos en cada visita", color: "#0f766e" }));
    const ambos = await luminosidadDelTrazo(await textoTiraPng({ premio: "Café gratis", frase: "Sumás puntos en cada visita", color: "#0f766e" }));
    expect(solo.trazo).toBeGreaterThan(500);
    expect(ambos.trazo).toBeGreaterThan(solo.trazo);
    const raro = await sharp(await textoTiraPng({ premio: "x", frase: "y", color: '"><script>' })).metadata();
    expect(raro.width).toBe(TIRA_ANCHO * ESCALA_TEXTO);
  });

  it("un premio larguísimo no se sale de los márgenes", async () => {
    const png = await textoTiraPng({ premio: "Un menú completo para dos personas con postre incluido y bebida", frase: "Te falta 1 sello", color: "#1f3a5f" });
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const margen = 20 * ESCALA_TEXTO; // 20 pt de cada lado, como mínimo
    for (let y = 0; y < info.height; y++) {
      for (const x of [0, margen - 1, info.width - margen, info.width - 1]) {
        expect(data[(y * info.width + x) * info.channels + 3]).toBe(0);
      }
    }
  });
});

describe("casilleros debajo del texto", () => {
  const circulos = (svg: string) => [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => ({ cx: +m[1], cy: +m[2], r: +m[3] }));

  it("quedan dentro de la franja de abajo, sin pisar el texto, de 1 a 12", () => {
    for (let n = 1; n <= 12; n++) {
      for (const escala of [1, 2, 3]) {
        const cs = circulos(svgTira({ conseguidos: Math.floor(n / 2), meta: n, color: "#0f766e", icono: "estrella" }, escala, ZONA_BAJO_TEXTO));
        expect(cs).toHaveLength(n);
        for (const c of cs) {
          expect(c.cy - c.r).toBeGreaterThanOrEqual(ZONA_BAJO_TEXTO.arriba * escala);
          expect(c.cy + c.r).toBeLessThanOrEqual(TIRA_ALTO * escala);
          expect(c.cx - c.r).toBeGreaterThanOrEqual(16 * escala);
          expect(c.cx + c.r).toBeLessThanOrEqual((TIRA_ANCHO - 16) * escala);
        }
      }
    }
  });

  it("hasta 8 casilleros van en una sola fila", () => {
    const filas = (n: number) => new Set(circulos(svgTira({ conseguidos: 0, meta: n, color: "#0f766e", icono: "estrella" }, 1, ZONA_BAJO_TEXTO)).map((c) => c.cy)).size;
    expect(filas(8)).toBe(1);
    expect(filas(9)).toBe(2);
    expect(filas(12)).toBe(2);
  });

  it("sin zona (tarjeta sin texto) el dibujo de siempre no cambia", () => {
    const igual = svgTira({ conseguidos: 3, meta: 8, color: "#0f766e", icono: "estrella" }, 2);
    expect(svgTira({ conseguidos: 3, meta: 8, color: "#0f766e", icono: "estrella" }, 2, { arriba: 0, alto: TIRA_ALTO })).toBe(igual);
  });
});

describe("componerTira", () => {
  it("pega el texto sobre los casilleros a la escala del archivo y conserva el tamaño", async () => {
    const texto = await textoTiraPng({ premio: "Café gratis", frase: "Te faltan 5 sellos", color: "#0f766e" });
    for (const k of [1, 2, 3]) {
      const base = await tiraPng({ conseguidos: 3, meta: 8, color: "#0f766e", icono: "estrella" }, k, ZONA_BAJO_TEXTO);
      const meta = await sharp(await componerTira(base, texto, k)).metadata();
      expect([meta.width, meta.height]).toEqual([TIRA_ANCHO * k, TIRA_ALTO * k]);
    }
  });
});

describe("avatarPng: forma del logo", () => {
  /** Alfa y color del píxel (x, y). */
  async function pixel(png: Buffer, x: number, y: number) {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * info.channels;
    return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] };
  }
  const logoOscuro = () => sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 40, g: 50, b: 30 } } }).png().toBuffer();

  it("cuadrado: el logo llena todo el cuadrado, sin aro blanco, y solo se redondean las esquinas", async () => {
    const png = await avatarPng({ logo: await logoOscuro(), nombre: "Silvestre", color: "#555B43", px: 100, forma: "cuadrado" });
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([100, 100]);
    // Pegado al borde (a 6 px de la esquina, ya dentro del redondeo) sigue siendo el color del logo, no blanco.
    const cerca = await pixel(png, 6, 6);
    expect(cerca.a).toBe(255);
    expect(cerca.r).toBeLessThan(80);
    const borde = await pixel(png, 50, 1);
    expect(borde.a).toBe(255);
    expect(borde.r).toBeLessThan(80);
    // La esquina exacta queda transparente (esquina redondeada).
    expect((await pixel(png, 0, 0)).a).toBe(0);
  });

  it("círculo (Google): las esquinas quedan transparentes y el logo no toca el borde", async () => {
    const png = await avatarPng({ logo: await logoOscuro(), nombre: "Silvestre", color: "#555B43", px: 100 });
    expect((await pixel(png, 6, 6)).a).toBe(0);
    expect((await pixel(png, 50, 50)).r).toBeLessThan(80);
  });

  it("cuadrado sin logo: dibuja la inicial sobre blanco, también con esquinas redondeadas", async () => {
    const png = await avatarPng({ logo: null, nombre: "Silvestre", color: "#555B43", px: 100, forma: "cuadrado" });
    expect((await pixel(png, 0, 0)).a).toBe(0);
    expect((await pixel(png, 6, 6)).a).toBeGreaterThan(200);
  });

  it("cuadrado con un logo que no es cuadrado: queda centrado y entero, sin estirarse", async () => {
    const ancho = await sharp({ create: { width: 400, height: 100, channels: 3, background: { r: 200, g: 20, b: 20 } } }).png().toBuffer();
    const png = await avatarPng({ logo: ancho, nombre: "X", color: "#555B43", px: 100, forma: "cuadrado" });
    // El rojo ocupa la franja del medio (de alto 25) y arriba/abajo queda blanco.
    expect((await pixel(png, 50, 50)).r).toBeGreaterThan(150);
    expect((await pixel(png, 50, 50)).g).toBeLessThan(60);
    const arriba = await pixel(png, 50, 5);
    expect([arriba.r, arriba.g, arriba.b]).toEqual([255, 255, 255]);
  });
});
