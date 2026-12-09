import { afterAll, beforeAll, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { construirPassJson, generarPkpass } from "@/lib/wallet/apple";
import { tiraPng } from "@/lib/wallet/tira";
import { usarAppleDePrueba } from "./helpers/apple-pruebas";

// El pase que se actualiza solo: lleva la dirección del servicio y el token,
// la tira de sellos y los textos acomodados debajo de ella.

let restaurar: () => void;
beforeAll(() => {
  restaurar = usarAppleDePrueba();
});
afterAll(() => restaurar());

const datos = {
  serialNumber: "5a412d40-d5ef-49df-b0d2-b961e95dc8cf",
  nombreComercio: "La Gran Feria",
  nombreCliente: "Hernán",
  saldo: 3,
  colorMarca: "#0f766e",
  sellos: { modo: "sellos" as const, conseguidos: 3, meta: 8, progreso: { etiqueta: "TE FALTAN", valor: "5 sellos" }, premio: "Café gratis" },
};
const servicio = { urlServicio: "https://app.metricsfield.com/api/apple", tokenAutenticacion: "t".repeat(43) };

describe("construirPassJson", () => {
  it("con servicio y token, el pase queda enlazado para actualizarse", () => {
    const j = construirPassJson({ ...datos, ...servicio, tira: true });
    expect(j.webServiceURL).toBe(servicio.urlServicio);
    expect(j.authenticationToken).toBe(servicio.tokenAutenticacion);
  });

  it("sin servicio o sin token, queda estático y no promete actualizarse", () => {
    for (const parcial of [{}, { urlServicio: servicio.urlServicio }, { tokenAutenticacion: servicio.tokenAutenticacion }]) {
      const j = construirPassJson({ ...datos, ...parcial });
      expect(j.webServiceURL).toBeUndefined();
      expect(j.authenticationToken).toBeUndefined();
      expect(JSON.stringify(j)).toContain("momento en que la guardaste");
    }
  });

  it("con tira, el nombre y el progreso pasan debajo y el campo principal avisa el cambio", () => {
    const j = construirPassJson({ ...datos, ...servicio, tira: true }) as { storeCard: Record<string, any[]> };
    expect(j.storeCard.primaryFields).toBeUndefined();
    // Una sola fila de tres campos cortos: nombre a la izquierda, progreso al centro, premio a la derecha.
    expect(j.storeCard.secondaryFields.map((f) => f.key)).toEqual(["cliente", "faltan"]);
    expect(j.storeCard.secondaryFields[1]).toMatchObject({ label: "TE FALTAN", value: "5 sellos", textAlignment: "PKTextAlignmentCenter" });
    expect(j.storeCard.auxiliaryFields).toHaveLength(1);
    expect(j.storeCard.auxiliaryFields[0]).toMatchObject({ key: "premio", value: "Café gratis", textAlignment: "PKTextAlignmentRight" });
    const principal = j.storeCard.headerFields[0];
    expect(principal).toMatchObject({ key: "puntos", label: "SELLOS", value: "3 / 8" });
    expect(principal.changeMessage).toContain("%@");
  });

  it("sin tira conserva el formato anterior (nombre como campo principal)", () => {
    const j = construirPassJson({ ...datos, ...servicio, tira: false }) as { storeCard: Record<string, any[]> };
    expect(j.storeCard.primaryFields[0]).toMatchObject({ key: "cliente", value: "Hernán" });
    expect(j.storeCard.secondaryFields).toBeUndefined();
  });

  it("con logo propio no repite el nombre al lado; sin logo lo escribe", () => {
    expect(construirPassJson({ ...datos, sinTextoLogo: true }).logoText).toBeUndefined();
    expect(construirPassJson({ ...datos, sinTextoLogo: false }).logoText).toBe("La Gran Feria");
    expect(construirPassJson(datos).logoText).toBe("La Gran Feria");
  });

  it("modo puntos muestra el saldo", () => {
    const j = construirPassJson({ ...datos, sellos: { modo: "puntos", conseguidos: 0, meta: 0, progreso: { etiqueta: "PUNTOS", valor: "Sumás en cada visita" } } }) as { storeCard: Record<string, any[]> };
    expect(j.storeCard.headerFields[0]).toMatchObject({ label: "PUNTOS", value: "3" });
  });

  it("sin premio, la fila no tiene un campo de premio vacío", () => {
    const { premio: _quitado, ...sinPremio } = datos.sellos;
    const j = construirPassJson({ ...datos, sellos: sinPremio, tira: true }) as { storeCard: Record<string, unknown> };
    expect(j.storeCard.auxiliaryFields).toBeUndefined();
  });

  it("sin datos de sellos (llamada vieja) sigue andando", () => {
    const { sellos: _quitado, ...viejo } = datos;
    const j = construirPassJson(viejo) as { storeCard: Record<string, any[]> };
    expect(j.storeCard.headerFields[0]).toMatchObject({ label: "PUNTOS", value: "3" });
  });
});

describe("generarPkpass con tira", () => {
  it("incluye la tira en el paquete y en el manifest firmado", async () => {
    const png = await tiraPng({ conseguidos: 3, meta: 8, color: "#0f766e", icono: "taza" }, 1);
    const icono = await tiraPng({ conseguidos: 0, meta: 1, color: "#0f766e", icono: "taza" }, 1);
    const buf = await generarPkpass({ ...datos, ...servicio, tira: true }, { "icon.png": icono, "strip.png": png, "strip@2x.png": png, "strip@3x.png": png });
    const zip = await JSZip.loadAsync(buf);
    expect(Object.keys(zip.files).sort()).toEqual(["icon.png", "manifest.json", "pass.json", "signature", "strip.png", "strip@2x.png", "strip@3x.png"]);
    const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
    expect(Object.keys(manifest).sort()).toEqual(["icon.png", "pass.json", "strip.png", "strip@2x.png", "strip@3x.png"]);
    const pass = JSON.parse(await zip.file("pass.json")!.async("string"));
    expect(pass.webServiceURL).toBe(servicio.urlServicio);
  });
});
