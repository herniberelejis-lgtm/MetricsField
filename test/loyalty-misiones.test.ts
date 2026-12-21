import { describe, expect, it } from "vitest";
import {
  MAX_MISIONES,
  MAX_PUNTOS_MISION,
  confirmaElCajero,
  etiquetaMision,
  puntosMisionValidos,
  tipoMisionValido,
  validarUrlRed,
  botonParaCliente,
  descripcionParaCliente,
  lineasDeMisionesParaPase,
  MAX_MISIONES_EN_PASE,
  pedidoDelCajero,
  pideLinkDePerfil,
  usuarioDeRed,
  valorDeMision,
} from "@/lib/loyalty-misiones";

// Las misiones las arma el dueño y las confirma el cajero. Si estas reglas se rompen, un
// link puede mandar al cliente a cualquier sitio o un socio puede juntar puntos sin tope.

describe("validarUrlRed", () => {
  it("acepta perfiles de las redes conocidas, con o sin www y en celular", () => {
    for (const u of [
      "https://www.instagram.com/lagranferia",
      "https://instagram.com/lagranferia/",
      "https://m.facebook.com/lagranferia",
      "https://www.tiktok.com/@lagranferia",
      "https://youtube.com/@lagranferia",
      "https://youtu.be/abc123",
      "  https://www.instagram.com/lagranferia  ",
    ]) {
      expect(validarUrlRed(u).ok, u).toBe(true);
    }
  });

  it("reconoce qué red es", () => {
    const r = validarUrlRed("https://www.instagram.com/lagranferia");
    expect(r.ok && r.red).toBe("instagram");
  });

  it("rechaza http, otros sitios y los que se hacen pasar por una red", () => {
    for (const u of [
      "http://instagram.com/x",
      "https://ejemplo.com/instagram.com",
      "https://instagram.com.ejemplo.com/x",
      "https://eninstagram.com/x",
      "https://evil.com/?u=https://instagram.com/x",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "ftp://instagram.com/x",
    ]) {
      expect(validarUrlRed(u).ok, u).toBe(false);
    }
  });

  it("rechaza credenciales dentro del link y puertos raros", () => {
    expect(validarUrlRed("https://usuario:clave@instagram.com/x").ok).toBe(false);
    expect(validarUrlRed("https://instagram.com:8443/x").ok).toBe(false);
    expect(validarUrlRed("https://instagram.com:443/x").ok).toBe(true);
  });

  it("rechaza vacío, no-texto y links larguísimos", () => {
    for (const u of ["", "   ", null, undefined, 123, {}, "no es un link", "https://instagram.com/" + "a".repeat(250)]) {
      expect(validarUrlRed(u).ok, String(u)).toBe(false);
    }
  });

  it("devuelve un link normalizado, no el texto crudo", () => {
    const r = validarUrlRed("https://INSTAGRAM.com/Local");
    expect(r.ok && r.url).toBe("https://instagram.com/Local");
  });
});

describe("puntosMisionValidos", () => {
  it("acepta enteros de 1 al máximo, también como texto", () => {
    expect(puntosMisionValidos(1)).toBe(1);
    expect(puntosMisionValidos("10")).toBe(10);
    expect(puntosMisionValidos(MAX_PUNTOS_MISION)).toBe(MAX_PUNTOS_MISION);
  });
  it("rechaza 0, negativos, decimales, de más y cualquier cosa rara", () => {
    for (const x of [0, -1, 1.5, MAX_PUNTOS_MISION + 1, "101", "1e2", "abc", "", "  ", null, undefined, NaN, Infinity, {}, [], "5; DROP TABLE misiones"]) {
      expect(puntosMisionValidos(x), String(x)).toBeNull();
    }
  });
});

describe("tipos y quién las confirma", () => {
  it("solo los tres tipos conocidos", () => {
    for (const t of ["seguir_redes", "resena_google", "referido"]) expect(tipoMisionValido(t)).toBe(true);
    for (const t of ["", "compra", "REFERIDO", null, undefined, 3, "__proto__"]) expect(tipoMisionValido(t)).toBe(false);
  });
  it("el cajero confirma reseña y redes; el referido se acredita solo", () => {
    expect(confirmaElCajero("seguir_redes")).toBe(true);
    expect(confirmaElCajero("resena_google")).toBe(true);
    expect(confirmaElCajero("referido")).toBe(false);
  });
  it("hay un máximo de misiones por local", () => {
    expect(MAX_MISIONES).toBeGreaterThan(0);
    expect(MAX_MISIONES).toBeLessThanOrEqual(10);
  });
});

describe("etiquetaMision", () => {
  it("dice qué hay que hacer", () => {
    expect(etiquetaMision({ tipo: "resena_google", url: "" })).toBe("Opinar en Google");
    expect(etiquetaMision({ tipo: "referido", url: "" })).toBe("Traer a un amigo");
    expect(etiquetaMision({ tipo: "seguir_redes", url: "https://www.instagram.com/x" })).toBe("Seguir en Instagram");
    expect(etiquetaMision({ tipo: "seguir_redes", url: "https://www.tiktok.com/@x" })).toBe("Seguir en TikTok");
  });
  it("con un link que ya no es válido no rompe", () => {
    expect(etiquetaMision({ tipo: "seguir_redes", url: "basura" })).toBe("Seguir en redes");
  });
});

describe("misión de historia: subir una historia y etiquetar al local", () => {
  it("es un tipo válido, lo confirma el cajero y pide el link del perfil", () => {
    expect(tipoMisionValido("historia")).toBe(true);
    expect(confirmaElCajero("historia")).toBe(true);
    expect(pideLinkDePerfil("historia")).toBe(true);
    expect(pideLinkDePerfil("seguir_redes")).toBe(true);
    expect(pideLinkDePerfil("referido")).toBe(false);
    expect(pideLinkDePerfil("resena_google")).toBe(false);
  });

  it("acepta los perfiles de Instagram, Facebook y TikTok, que tienen historias", () => {
    for (const u of ["https://www.instagram.com/lagranferia", "https://facebook.com/lagranferia", "https://www.tiktok.com/@lagranferia"]) {
      expect(validarUrlRed(u, { conHistorias: true }).ok).toBe(true);
    }
  });

  it("rechaza YouTube (no tiene historias) y los links de cualquier otro sitio", () => {
    const yt = validarUrlRed("https://www.youtube.com/@lagranferia", { conHistorias: true });
    expect(yt.ok).toBe(false);
    if (!yt.ok) expect(yt.error).toMatch(/Instagram, Facebook o TikTok/);
    expect(validarUrlRed("https://sitio-malo.example/instagram.com", { conHistorias: true }).ok).toBe(false);
    expect(validarUrlRed("http://instagram.com/x", { conHistorias: true }).ok).toBe(false);
    // para seguir en redes, YouTube sigue valiendo
    expect(validarUrlRed("https://www.youtube.com/@lagranferia").ok).toBe(true);
  });

  it("se llama 'Subir una historia en Instagram' y al cajero le dice qué pedir", () => {
    expect(etiquetaMision({ tipo: "historia", url: "https://www.instagram.com/lagranferia" })).toBe("Subir una historia en Instagram");
    expect(etiquetaMision({ tipo: "historia", url: "" })).toBe("Subir una historia");
    expect(pedidoDelCajero("historia")).toMatch(/historia publicada/);
    expect(pedidoDelCajero("seguir_redes")).toMatch(/sigue al local/);
    expect(pedidoDelCajero("resena_google")).toMatch(/Google/);
    expect(pedidoDelCajero("referido")).toBe("");
  });
});

describe("usuarioDeRed: a quién etiquetar", () => {
  it("lee el @usuario del perfil", () => {
    expect(usuarioDeRed("https://www.instagram.com/lagranferia/")).toBe("@lagranferia");
    expect(usuarioDeRed("https://www.instagram.com/la.gran_feria?igsh=abc")).toBe("@la.gran_feria");
    expect(usuarioDeRed("https://www.tiktok.com/@lagranferia")).toBe("@lagranferia");
    expect(usuarioDeRed("https://facebook.com/lagranferia")).toBe("@lagranferia");
  });
  it("devuelve null si no se puede leer con seguridad (publicaciones, links raros, otros sitios)", () => {
    for (const u of ["https://www.instagram.com/", "https://www.instagram.com/p/Cxyz123/", "https://www.instagram.com/reel/abc", "https://sitio-malo.example/lagranferia", "javascript:alert(1)", "", null, undefined, 42]) {
      expect(usuarioDeRed(u)).toBeNull();
    }
  });
  it("no deja pasar caracteres raros en el usuario", () => {
    expect(usuarioDeRed("https://www.instagram.com/<script>")).toBeNull();
    expect(usuarioDeRed("https://www.instagram.com/" + "a".repeat(80))).toBeNull();
  });
});

describe("lo que ve el cliente en su tarjeta", () => {
  it("dice la red y el @usuario cuando se conocen", () => {
    expect(descripcionParaCliente({ tipo: "seguir_redes", url: "https://www.instagram.com/lagranferia" })).toBe("Seguinos en Instagram: @lagranferia.");
    expect(descripcionParaCliente({ tipo: "historia", url: "https://www.instagram.com/lagranferia" })).toBe("Subí una historia en Instagram y etiquetá a @lagranferia.");
    expect(descripcionParaCliente({ tipo: "historia", url: "" })).toBe("Subí una historia en redes y etiquetanos.");
    expect(descripcionParaCliente({ tipo: "seguir_redes", url: "" })).toBe("Seguinos en redes.");
  });
  it("la reseña es por opinar, la que sea (nunca por la nota)", () => {
    expect(descripcionParaCliente({ tipo: "resena_google", url: "" })).toBe("Dejá tu opinión en Google, la que sea.");
  });
  it("el referido explica cuándo suma", () => {
    expect(descripcionParaCliente({ tipo: "referido", url: "" })).toMatch(/cuando se registra/);
  });
  it("botones cortos", () => {
    expect(botonParaCliente("seguir_redes")).toBe("Seguir");
    expect(botonParaCliente("historia")).toBe("Abrir");
    expect(botonParaCliente("resena_google")).toBe("Opinar en Google");
    expect(botonParaCliente("referido")).toBe("Invitar");
  });
});

describe("valorDeMision: sellos o puntos, según la tarjeta", () => {
  it("en sellos cuando son sellos enteros", () => {
    expect(valorDeMision(10, 10, true)).toBe("1 sello");
    expect(valorDeMision(20, 10, true)).toBe("2 sellos");
    expect(valorDeMision(1, 1, true)).toBe("1 sello");
  });
  it("en puntos si la tarjeta es por puntos o no da justo", () => {
    expect(valorDeMision(20, 10, false)).toBe("20 puntos");
    expect(valorDeMision(15, 10, true)).toBe("15 puntos");
    expect(valorDeMision(1, 10, false)).toBe("1 punto");
  });
  it("no se rompe con un valor por visita raro", () => {
    expect(valorDeMision(3, 0, true)).toBe("3 sellos");
  });
});


describe("lineasDeMisionesParaPase: las misiones dentro del pase de la Wallet", () => {
  const m = (o: Partial<{ tipo: "resena_google" | "seguir_redes" | "historia" | "referido"; url: string; puntos: number; activa: boolean }> = {}) => ({
    tipo: "historia" as const,
    url: "https://www.instagram.com/metricsfield/",
    puntos: 1,
    activa: true,
    ...o,
  });

  it("redacta cada misión activa con lo que suma, igual que en la tarjeta web", () => {
    expect(lineasDeMisionesParaPase([m()], 1, true)).toEqual(["Subí una historia en Instagram y etiquetá a @metricsfield. (+1 sello)"]);
    expect(lineasDeMisionesParaPase([m({ tipo: "referido", url: "", puntos: 2 })], 1, true)).toEqual(["Invitá a un amigo: sumás cuando se registra. (+2 sellos)"]);
  });
  it("las pausadas no aparecen: no se le ofrece al cliente algo que el local no acepta", () => {
    expect(lineasDeMisionesParaPase([m({ activa: false })], 1, true)).toEqual([]);
  });
  it("una misión de redes sin link válido no aparece (el cliente no tendría adónde ir)", () => {
    expect(lineasDeMisionesParaPase([m({ url: "" }), m({ tipo: "seguir_redes", url: "https://sitio-raro.com/x" })], 1, true)).toEqual([]);
  });
  it("entran pocas: es un texto corto dentro del pase", () => {
    const muchas = Array.from({ length: 6 }, (_, i) => m({ url: `https://www.instagram.com/local${i}/` }));
    expect(lineasDeMisionesParaPase(muchas, 1, true)).toHaveLength(MAX_MISIONES_EN_PASE);
  });
  it("sin misiones, no devuelve nada (el pase queda como estaba)", () => {
    expect(lineasDeMisionesParaPase([], 1, true)).toEqual([]);
  });
  it("en tarjetas por puntos habla de puntos", () => {
    expect(lineasDeMisionesParaPase([m({ puntos: 10 })], 10, false)[0]).toMatch(/\(\+10 puntos\)$/);
  });
});
