import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TarjetaSellos from "@/components/loyalty/TarjetaSellos";
import { calcularSellos, COLOR_PREMIO_LISTO } from "@/lib/loyalty-sellos";

// La tarjeta web: verde al completar, sea cual sea el color del local, y de su color si no.

const pintar = (saldo: number, color: string) =>
  renderToStaticMarkup(
    TarjetaSellos({
      nombreComercio: "La Gran Feria",
      nombreCliente: "Hernán",
      color,
      icono: "estrella",
      logoSrc: null,
      sellos: calcularSellos({ saldo, puntosPorVisita: 1, costoMasBarato: 8 }),
      saldo,
      nombreBeneficio: "50% OFF EN TU COMPRA",
    }),
  );

describe("TarjetaSellos", () => {
  it("incompleta: usa el color del local", () => {
    const html = pintar(3, "#0f766e");
    expect(html).toContain("background:#0f766e");
    expect(html).toContain('data-premio-listo="no"');
    expect(html).not.toContain(COLOR_PREMIO_LISTO);
  });

  it("completa: verde, aunque el local sea de otro color", () => {
    for (const marca of ["#0f766e", "#10131a", "#f3d9c4", "#b91c1c"]) {
      const html = pintar(8, marca);
      expect(html).toContain(`background:${COLOR_PREMIO_LISTO}`);
      expect(html).toContain('data-premio-listo="si"');
      expect(html).not.toContain(`background:${marca}`);
    }
  });

  it("completa: el texto se lee (blanco sobre el verde) y dice que ya puede canjear", () => {
    const html = pintar(8, "#f3d9c4");
    expect(html).toContain("color:#ffffff");
    expect(html).toMatch(/Completaste la tarjeta/);
  });
});
