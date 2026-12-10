import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { construirPassJson } from "@/lib/wallet/apple";
import { usarAppleDePrueba } from "./helpers/apple-pruebas";

// El aviso del local en el pase de Apple: con aviso vigente el campo tiene changeMessage (el iPhone lo
// muestra en la pantalla bloqueada); sin aviso no lo tiene, así que cuando vence no avisa nada.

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
};

type Campo = { key: string; label: string; value: string; changeMessage?: string };
const dorso = (j: Record<string, unknown>) => (j.storeCard as { backFields: Campo[] }).backFields;

describe("pase de Apple con aviso", () => {
  it("con aviso vigente, el campo de novedades muestra el texto y avisa en la pantalla bloqueada", () => {
    const j = construirPassJson({ ...datos, aviso: { texto: "Hoy 2x1 en cafés con leche" } });
    const campo = dorso(j).find((c) => c.key === "novedades");
    expect(campo).toMatchObject({ value: "Hoy 2x1 en cafés con leche", changeMessage: "%@" });
  });

  it("sin aviso, el campo vuelve a su texto de siempre y NO tiene changeMessage", () => {
    const j = construirPassJson(datos);
    const campo = dorso(j).find((c) => c.key === "novedades");
    expect(campo?.value).toBe("Sin novedades por ahora.");
    expect(campo?.changeMessage).toBeUndefined();
  });

  it("el aviso no pisa el contador de sellos ni el resto del dorso (y va al final)", () => {
    const j = construirPassJson({ ...datos, tira: true, sellos: { modo: "sellos", conseguidos: 3, meta: 8, progreso: { etiqueta: "TE FALTAN", valor: "5 sellos" } }, aviso: { texto: "Hoy 2x1 en cafés con leche" }, linkTarjeta: "https://app.metricsfield.com/l/x?t=1" });
    expect(dorso(j).map((c) => c.key)).toEqual(["progreso", "tarjeta", "info", "novedades"]);
    expect(dorso(j).find((c) => c.key === "progreso")?.changeMessage).toBe("Tu tarjeta ahora tiene %@");
  });

  it("sin tira, el contador sigue en el encabezado y las novedades al dorso", () => {
    const j = construirPassJson({ ...datos, aviso: { texto: "Hoy 2x1 en cafés con leche" } });
    expect((j.storeCard as { headerFields: Campo[] }).headerFields[0].changeMessage).toBe("Tu tarjeta ahora tiene %@");
    expect(dorso(j).some((c) => c.key === "novedades" && c.changeMessage === "%@")).toBe(true);
  });
});
