import { describe, expect, it } from "vitest";
import { cambioDeCalificacion, cambioDeConteo } from "@/lib/comparar-periodos";

describe("cambio contra el período anterior", () => {
  it("sube, baja o queda igual", () => {
    expect(cambioDeConteo(12, 8, "los 30 días anteriores")).toEqual({ dir: "up", texto: "4 más que los 30 días anteriores", bueno: true });
    expect(cambioDeConteo(5, 9, "ayer")).toEqual({ dir: "down", texto: "4 menos que ayer", bueno: false });
    expect(cambioDeConteo(7, 7, "ayer")).toEqual({ dir: "flat", texto: "igual que ayer", bueno: true });
  });

  it("sin período anterior no inventa un cambio", () => {
    expect(cambioDeConteo(10, 0, "ayer")).toBeNull();
    expect(cambioDeConteo(0, 0, "ayer")).toBeNull();
    expect(cambioDeConteo(3, Number.NaN, "ayer")).toBeNull();
  });

  it("la calificación se compara con un decimal y coma", () => {
    expect(cambioDeCalificacion(4.8, 4.5, "el mes pasado")).toEqual({ dir: "up", texto: "0,3 más que el mes pasado", bueno: true });
    expect(cambioDeCalificacion(4.4, 4.6, "el mes pasado")).toEqual({ dir: "down", texto: "0,2 menos que el mes pasado", bueno: false });
    // Una diferencia menor al decimal que Google muestra no es un cambio.
    expect(cambioDeCalificacion(4.52, 4.5, "el mes pasado")?.dir).toBe("flat");
    expect(cambioDeCalificacion(null, 4.5, "el mes pasado")).toBeNull();
    expect(cambioDeCalificacion(4.5, null, "el mes pasado")).toBeNull();
  });
});
