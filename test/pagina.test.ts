import { describe, expect, it } from "vitest";
import {
  PRECIO_MAXIMO,
  categoriaDe,
  debeIgnorarse,
  formatearPrecio,
  limpiarTexto,
  normalizarOrigen,
  origenBase,
  precioValido,
  textoSobre,
  urlHttpsValida,
  validarItem,
  validarLink,
} from "@/lib/pagina";

describe("links de la página", () => {
  it("acepta https y rechaza todo lo demás", () => {
    expect(urlHttpsValida("https://wa.me/5493515551234")).toBe("https://wa.me/5493515551234");
    expect(urlHttpsValida("http://ejemplo.com")).toBeNull();
    expect(urlHttpsValida("javascript:alert(1)")).toBeNull();
    expect(urlHttpsValida("data:text/html,<script>")).toBeNull();
    expect(urlHttpsValida("https:\\\\malo.com")).toBeNull();
    expect(urlHttpsValida("//malo.com")).toBeNull();
    expect(urlHttpsValida("")).toBeNull();
    expect(urlHttpsValida("https://" + "a".repeat(600) + ".com")).toBeNull();
  });

  it("valida un link completo y recorta los textos", () => {
    const r = validarLink({ etiqueta: "  Ver la carta  ", url: "https://ejemplo.com/carta.pdf", categoria: "menu", subtitulo: "PDF" });
    expect(r).toEqual({ ok: true, link: { etiqueta: "Ver la carta", subtitulo: "PDF", categoria: "menu", url: "https://ejemplo.com/carta.pdf", activo: true } });
    const largo = validarLink({ etiqueta: "x".repeat(200), url: "https://ejemplo.com" });
    expect(largo.ok && largo.link.etiqueta.length).toBe(60);
  });

  it("explica qué falta", () => {
    expect(validarLink({ etiqueta: "", url: "https://ejemplo.com" })).toEqual({ ok: false, error: "Cada botón necesita un título." });
    const sinHttps = validarLink({ etiqueta: "Reservar", url: "http://ejemplo.com" });
    expect(sinHttps.ok).toBe(false);
    expect(!sinHttps.ok && sinHttps.error).toContain("https://");
  });

  it("una categoría inventada cae en 'otro'", () => {
    const r = validarLink({ etiqueta: "X", url: "https://ejemplo.com", categoria: "<script>" });
    expect(r.ok && r.link.categoria).toBe("otro");
    expect(categoriaDe("nada").id).toBe("otro");
  });

  it("los caracteres de control no pasan", () => {
    expect(limpiarTexto("a\u0000b\u0007c", 10)).toBe("abc");
    expect(limpiarTexto("  mucho   espacio  ", 40)).toBe("mucho espacio");
  });
});

describe("carta", () => {
  it("entiende los precios que escribe una persona", () => {
    expect(precioValido("4500")).toEqual({ ok: true, precio: 4500 });
    expect(precioValido("$ 4.500")).toEqual({ ok: true, precio: 4500 });
    expect(precioValido("12.500,00")).toEqual({ ok: true, precio: 12500 });
    expect(precioValido("")).toEqual({ ok: true, precio: null });
    expect(precioValido("gratis")).toEqual({ ok: false });
    expect(precioValido("-5")).toEqual({ ok: false });
    expect(precioValido(String(PRECIO_MAXIMO + 1))).toEqual({ ok: false });
    expect(precioValido("1e9")).toEqual({ ok: false });
  });

  it("muestra el precio o 'Consultar'", () => {
    expect(formatearPrecio(4500)).toContain("4");
    expect(formatearPrecio(null)).toBe("Consultar");
  });

  it("valida un plato", () => {
    expect(validarItem({ nombre: "Milanesa", precio: "9.800", descripcion: "Con papas" })).toEqual({
      ok: true,
      item: { nombre: "Milanesa", descripcion: "Con papas", precio: 9800, disponible: true },
    });
    expect(validarItem({ nombre: "", precio: "1" }).ok).toBe(false);
    expect(validarItem({ nombre: "Flan", precio: "caro" }).ok).toBe(false);
    const agotado = validarItem({ nombre: "Flan", precio: "", disponible: false });
    expect(agotado.ok && agotado.item.disponible).toBe(false);
  });
});

describe("origen y robots", () => {
  it("solo acepta orígenes conocidos, con etiqueta opcional", () => {
    expect(normalizarOrigen(null)).toBe("directo");
    expect(normalizarOrigen("QR")).toBe("qr");
    expect(normalizarOrigen("nfc_mostrador")).toBe("nfc_mostrador");
    expect(normalizarOrigen("instagram")).toBe("instagram");
    expect(normalizarOrigen("pieza")).toBe("pieza");
    expect(normalizarOrigen("<script>")).toBe("desconocido");
    expect(normalizarOrigen("qr_" + "a".repeat(40))).toBe("desconocido");
    expect(origenBase("qr_mesa")).toBe("qr");
  });

  it("los robots y las previsualizaciones no cuentan", () => {
    expect(debeIgnorarse("Mozilla/5.0 (Linux; Android 14) Chrome/120", null)).toBe(false);
    expect(debeIgnorarse("WhatsApp/2.23", null)).toBe(true);
    expect(debeIgnorarse("Googlebot/2.1", null)).toBe(true);
    expect(debeIgnorarse("curl/8.0", null)).toBe(true);
    expect(debeIgnorarse("", null)).toBe(true);
    expect(debeIgnorarse("Mozilla/5.0 Chrome/120", "prefetch")).toBe(true);
  });
});

describe("color de la página", () => {
  it("el texto se lee sobre cualquier color", () => {
    expect(textoSobre("#FFFFFF")).toBe("#1A1A1A");
    expect(textoSobre("#F4D35E")).toBe("#1A1A1A");
    expect(textoSobre("#1F4E80")).toBe("#FFFFFF");
    expect(textoSobre("#000000")).toBe("#FFFFFF");
    expect(textoSobre("rojo")).toBe("#FFFFFF");
  });
});
