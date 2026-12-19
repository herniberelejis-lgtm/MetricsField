import { afterEach, describe, expect, it } from "vitest";
import { calcularSellos } from "@/lib/loyalty-sellos";
import { avisoPremioListo, camposTarjetaGoogle, fraseDelPase, textoDeCercania, ubicacionValida, type VistaGoogle } from "@/lib/wallet/vista-tarjeta";
import { tarjetaGoogleRicaActiva } from "@/lib/wallet/google";

const sellos = (saldo: number, costo: number | null = 8) => calcularSellos({ saldo, puntosPorVisita: 1, costoMasBarato: costo });

describe("fraseDelPase", () => {
  it("dice cuánto falta, en singular y plural", () => {
    expect(fraseDelPase(sellos(1), 1, 8)).toBe("Te faltan 7 sellos");
    expect(fraseDelPase(sellos(7), 7, 8)).toBe("Te falta 1 sello");
  });
  it("completa", () => {
    expect(fraseDelPase(sellos(8), 8, 8)).toBe("¡Tarjeta completa! Canjeala en caja");
  });
  it("por puntos (premio caro) y sin premio", () => {
    expect(fraseDelPase(sellos(8, 500), 8, 500)).toBe("Te faltan 492 puntos");
    expect(fraseDelPase(sellos(500, 500), 500, 500)).toBe("¡Ya podés canjear tu premio!");
    expect(fraseDelPase(sellos(9, null), 9, null)).toBe("Sumás puntos en cada visita");
  });
});

describe("ubicacionValida: una coordenada mala rompe el pase entero, así que se descarta todo lo dudoso", () => {
  it("acepta un local real (Córdoba) y números que llegan como texto de la base", () => {
    expect(ubicacionValida(-31.4201, -64.1888)).toEqual({ lat: -31.4201, lng: -64.1888 });
    expect(ubicacionValida("-31.4201", "-64.1888")).toEqual({ lat: -31.4201, lng: -64.1888 });
  });
  it("descarta lo que no son números", () => {
    for (const malo of [null, undefined, "", "   ", "abc", NaN, Infinity, {}, [], true]) {
      expect(ubicacionValida(malo, -64.1)).toBeNull();
      expect(ubicacionValida(-31.4, malo)).toBeNull();
    }
  });
  it("descarta lo que está fuera del mapa", () => {
    expect(ubicacionValida(91, 0.5)).toBeNull();
    expect(ubicacionValida(-91, 10)).toBeNull();
    expect(ubicacionValida(10, 181)).toBeNull();
    expect(ubicacionValida(10, -181)).toBeNull();
  });
  it("descarta (0, 0): es lo que queda cuando una geocodificación falla", () => {
    expect(ubicacionValida(0, 0)).toBeNull();
    expect(ubicacionValida("0", "0")).toBeNull();
    expect(ubicacionValida(0, 10)).toEqual({ lat: 0, lng: 10 });
  });
});

describe("textoDeCercania: lo que se ve en la pantalla bloqueada", () => {
  it("avisa cuánto falta", () => {
    expect(textoDeCercania("La Gran Feria", sellos(1), "Te faltan 7 sellos")).toBe("Estás cerca de La Gran Feria. Te faltan 7 sellos.");
  });
  it("si ya ganó, lo dice", () => {
    expect(textoDeCercania("La Gran Feria", sellos(8), "¡Tarjeta completa! Canjeala en caja")).toBe("¡Tu premio te espera en La Gran Feria! Mostrá tu QR en la caja.");
  });
  it("no pasa de 100 caracteres ni arrastra espacios o saltos de línea del nombre", () => {
    const t = textoDeCercania("  Nombre\n  larguísimo ".repeat(10), sellos(1), "Te faltan 7 sellos".repeat(10));
    expect(t.length).toBeLessThanOrEqual(100);
    expect(t).not.toMatch(/\n/);
  });
});

describe("camposTarjetaGoogle: lo que se le suma a la tarjeta de Google", () => {
  const vista = (o: Partial<VistaGoogle> = {}): VistaGoogle => ({
    estado: sellos(3),
    saldo: 3,
    premio: "50% OFF EN TU COMPRA",
    frase: "Te faltan 5 sellos",
    ubicacion: { lat: -31.42, lng: -64.18 },
    ...o,
  });

  it("muestra los sellos (no los puntos) y siempre como entero: Google no deja mezclar int y string", () => {
    const c = camposTarjetaGoogle(vista());
    expect(c.loyaltyPoints).toEqual({ label: "Sellos", balance: { int: 3 } });
    expect(JSON.stringify(c.loyaltyPoints)).not.toContain("string");
  });
  it("las misiones van como un módulo más, junto al premio y el progreso (Google reemplaza la lista entera)", () => {
    const c = camposTarjetaGoogle(vista({ misiones: ["Seguinos en Instagram. (+1 sello)", "Invitá a un amigo. (+2 sellos)"] }));
    const ids = (c.textModulesData as { id: string }[]).map((x) => x.id);
    expect(ids).toEqual(["premio", "progreso", "misiones"]);
    expect((c.textModulesData as { id: string; body: string }[])[2].body).toBe("• Seguinos en Instagram. (+1 sello)\n• Invitá a un amigo. (+2 sellos)");
  });
  it("sin premio pero con misiones, igual las muestra; sin ninguna de las dos no manda módulos", () => {
    expect((camposTarjetaGoogle(vista({ premio: null, misiones: ["Invitá a un amigo. (+2 sellos)"] })).textModulesData as { id: string }[]).map((x) => x.id)).toEqual(["misiones"]);
    expect(camposTarjetaGoogle(vista({ premio: null })).textModulesData).toBeUndefined();
  });
  it("en tarjetas por puntos sigue mostrando el saldo", () => {
    const c = camposTarjetaGoogle(vista({ estado: sellos(8, 500), saldo: 8 }));
    expect(c.loyaltyPoints).toEqual({ label: "Puntos", balance: { int: 8 } });
  });
  it("lleva el premio y cuánto falta, y cuando ganó dice '¡LISTO!'", () => {
    expect(camposTarjetaGoogle(vista()).textModulesData).toEqual([
      { id: "premio", header: "PREMIO", body: "50% OFF EN TU COMPRA" },
      { id: "progreso", header: "PROGRESO", body: "Te faltan 5 sellos" },
    ]);
    const lleno = camposTarjetaGoogle(vista({ estado: sellos(8), saldo: 8, frase: "¡Tarjeta completa! Canjeala en caja" }));
    expect((lleno.textModulesData as { header: string }[])[1].header).toBe("¡LISTO!");
  });
  it("sin premio cargado no inventa módulos de texto", () => {
    expect(camposTarjetaGoogle(vista({ premio: null })).textModulesData).toBeUndefined();
  });
  it("la ubicación del local va solo si existe", () => {
    expect(camposTarjetaGoogle(vista()).merchantLocations).toEqual([{ latitude: -31.42, longitude: -64.18 }]);
    expect(camposTarjetaGoogle(vista({ ubicacion: null })).merchantLocations).toBeUndefined();
  });
  it("un premio larguísimo se corta y no pasa de 60 caracteres", () => {
    const m = camposTarjetaGoogle(vista({ premio: "x".repeat(200) })).textModulesData as { body: string }[];
    expect(m[0].body.length).toBe(60);
  });
  it("son campos sueltos: no pisan el id, la clase, el estado ni el código QR de la tarjeta", () => {
    const c = camposTarjetaGoogle(vista());
    for (const k of ["id", "classId", "state", "barcode", "linksModuleData", "accountName"]) expect(c).not.toHaveProperty(k);
  });
});

describe("avisoPremioListo", () => {
  it("dice qué premio es y dónde cobrarlo", () => {
    const a = avisoPremioListo("La Gran Feria", "50% OFF EN TU COMPRA");
    expect(a.header).toBe("¡Completaste la tarjeta!");
    expect(a.body).toBe("Tu premio (50% OFF EN TU COMPRA) te espera en La Gran Feria. Mostrá tu QR en la caja.");
  });
  it("sin nombre de premio sigue teniendo sentido", () => {
    expect(avisoPremioListo("La Gran Feria", null).body).toBe("Tu premio te espera en La Gran Feria. Mostrá tu QR en la caja.");
  });
});

describe("la tarjeta de Google con sellos está apagada salvo que se prenda a propósito", () => {
  const original = process.env.GOOGLE_WALLET_TARJETA_SELLOS;
  afterEach(() => {
    if (original === undefined) delete process.env.GOOGLE_WALLET_TARJETA_SELLOS;
    else process.env.GOOGLE_WALLET_TARJETA_SELLOS = original;
  });
  it("sin la variable (o con cualquier otro valor) no se activa", () => {
    delete process.env.GOOGLE_WALLET_TARJETA_SELLOS;
    expect(tarjetaGoogleRicaActiva()).toBe(false);
    for (const v of ["", "0", "true", "si", "yes"]) {
      process.env.GOOGLE_WALLET_TARJETA_SELLOS = v;
      expect(tarjetaGoogleRicaActiva()).toBe(false);
    }
  });
  it("con 1 se activa", () => {
    process.env.GOOGLE_WALLET_TARJETA_SELLOS = "1";
    expect(tarjetaGoogleRicaActiva()).toBe(true);
  });
});
