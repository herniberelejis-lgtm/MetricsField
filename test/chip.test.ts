import { describe, it, expect, beforeEach } from "vitest";
import { credencialesDeChip, normalizarUid, planProteccion, tipoChipValido } from "@/lib/chip";

// La contraseña de escritura del chip es lo único que impide que un tercero
// con NFC Tools redirija un cartel ya instalado. Si esto se rompe (clave
// repetida, derivada mal, o filtrada), el cartel queda reescribible.

const A = "04a1b2c3d4e5f6";
const B = "04a1b2c3d4e5f7";

beforeEach(() => {
  process.env.CHIP_SECRET = "11".repeat(32);
});

describe("normalizarUid", () => {
  it("acepta 7 bytes con o sin separadores y pasa a minúscula", () => {
    expect(normalizarUid("04:A1:B2:C3:D4:E5:F6")).toBe(A);
    expect(normalizarUid(A.toUpperCase())).toBe(A);
  });
  it("rechaza lo que no sea un UID de 7 bytes", () => {
    for (const x of ["", "04a1", A + "00", "zz".repeat(7), "04a1b2c3d4e5f!"]) expect(normalizarUid(x)).toBeNull();
  });
});

describe("credencialesDeChip", () => {
  it("es determinista y distinta por chip", () => {
    expect(credencialesDeChip(A)).toEqual(credencialesDeChip("04:A1:B2:C3:D4:E5:F6"));
    expect(credencialesDeChip(A).pwd).not.toBe(credencialesDeChip(B).pwd);
  });
  it("cambia con el secreto del servidor", () => {
    const antes = credencialesDeChip(A);
    process.env.CHIP_SECRET = "22".repeat(32);
    expect(credencialesDeChip(A).pwd).not.toBe(antes.pwd);
  });
  it("sin CHIP_SECRET (o corto) falla en vez de usar una clave débil", () => {
    delete process.env.CHIP_SECRET;
    expect(() => credencialesDeChip(A)).toThrow(/CHIP_SECRET/);
    process.env.CHIP_SECRET = "abcd";
    expect(() => credencialesDeChip(A)).toThrow(/CHIP_SECRET/);
  });
  it("nunca devuelve la clave de fábrica (ffffffff)", () => {
    for (let i = 0; i < 200; i++) {
      expect(credencialesDeChip(i.toString(16).padStart(14, "0")).pwd).not.toBe("ffffffff");
    }
  });
});

describe("planProteccion", () => {
  it("escribe PWD, PACK y ACCESS antes de activar AUTH0", () => {
    const plan = planProteccion("ntag215", A);
    expect(plan.map((p) => p.pagina)).toEqual([0x85, 0x86, 0x84, 0x83]);
    expect(plan[3].datos).toBe("00000004"); // AUTH0 va último: activa la protección
  });
  it("la escritura queda protegida pero la lectura sigue libre (PROT=0)", () => {
    const access = planProteccion("ntag213", A).find((p) => p.pagina === 0x2a)!;
    const byte0 = parseInt(access.datos.slice(0, 2), 16);
    expect(byte0 & 0x80).toBe(0); // PROT = 0
    expect(byte0 & 0x07).toBe(7); // AUTHLIM = 7
  });
  it("usa la página de configuración correcta de cada chip", () => {
    expect(planProteccion("ntag213", A)[3].pagina).toBe(0x29);
    expect(planProteccion("ntag215", A)[3].pagina).toBe(0x83);
    expect(planProteccion("ntag216", A)[3].pagina).toBe(0xe3);
  });
  it("tipoChipValido solo deja pasar los tres modelos", () => {
    expect(tipoChipValido("ntag215")).toBe(true);
    expect(tipoChipValido("mifare")).toBe(false);
  });
});
