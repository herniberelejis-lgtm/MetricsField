import { describe, expect, it } from "vitest";
import { MAX_EQUIPO, emailMiembroValido, motivoDeRechazo, nombreMiembroLimpio, type MiembroEquipo } from "@/lib/portal-equipo";

const duena: MiembroEquipo = { email: "duena@x.com", nombre: "Marta", rol: "dueno" };
const otraDuena: MiembroEquipo = { email: "socia@x.com", nombre: "Lola", rol: "dueno" };
const pedro: MiembroEquipo = { email: "pedro@x.com", nombre: "Pedro", rol: "empleado" };

describe("emailMiembroValido", () => {
  it("normaliza a minúsculas y acepta un mail normal", () => {
    expect(emailMiembroValido("  Pedro.Perez+caja@Gmail.com ")).toBe("pedro.perez+caja@gmail.com");
  });
  it("rechaza lo que no es un mail o trae caracteres raros (se muestra en pantallas)", () => {
    for (const malo of ["", "sin-arroba", "a@b", "<script>@x.com", "a b@x.com", "a@x.com\\n", 'a"@x.com', null, undefined, 42]) {
      expect(emailMiembroValido(malo)).toBeNull();
    }
    expect(emailMiembroValido(`${"a".repeat(70)}@x.com`)).toBeNull();
  });
});

describe("nombreMiembroLimpio", () => {
  it("saca caracteres de control y corta el largo", () => {
    expect(nombreMiembroLimpio("  Pe\u0000dro\n ")).toBe("Pedro");
    expect(nombreMiembroLimpio("x".repeat(200))).toHaveLength(60);
    expect(nombreMiembroLimpio(undefined)).toBe("");
  });
});

describe("motivoDeRechazo", () => {
  it("agregar: una cuenta nueva sí; una que ya está, no", () => {
    expect(motivoDeRechazo([duena], { tipo: "agregar", email: "nuevo@x.com" }, duena.email)).toBeNull();
    expect(motivoDeRechazo([duena, pedro], { tipo: "agregar", email: pedro.email }, duena.email)).toMatch(/ya está/);
  });

  it("agregar: respeta el tope del equipo", () => {
    const lleno: MiembroEquipo[] = Array.from({ length: MAX_EQUIPO }, (_, i) => ({ email: `u${i}@x.com`, nombre: "", rol: i === 0 ? "dueno" : "empleado" }));
    expect(motivoDeRechazo(lleno, { tipo: "agregar", email: "otro@x.com" }, "u0@x.com")).toMatch(/hasta 15/);
  });

  it("quitar: a un empleado sí; a una cuenta que no está, no", () => {
    expect(motivoDeRechazo([duena, pedro], { tipo: "quitar", email: pedro.email }, duena.email)).toBeNull();
    expect(motivoDeRechazo([duena], { tipo: "quitar", email: "nadie@x.com" }, duena.email)).toMatch(/no está/);
  });

  it("nadie se quita a sí mismo ni se cambia el rol", () => {
    expect(motivoDeRechazo([duena, otraDuena], { tipo: "quitar", email: duena.email }, duena.email)).toMatch(/a vos mismo/);
    expect(motivoDeRechazo([duena, otraDuena], { tipo: "cambiar_rol", email: duena.email, rol: "empleado" }, duena.email)).toMatch(/tu propio rol/);
  });

  it("el actor se compara sin importar mayúsculas", () => {
    expect(motivoDeRechazo([duena, otraDuena], { tipo: "quitar", email: duena.email }, "  DUENA@x.com ")).toMatch(/a vos mismo/);
  });

  it("siempre queda al menos una dueña o un dueño", () => {
    expect(motivoDeRechazo([duena, pedro], { tipo: "quitar", email: duena.email }, "otra@x.com")).toMatch(/al menos una dueña/);
    expect(motivoDeRechazo([duena, pedro], { tipo: "cambiar_rol", email: duena.email, rol: "empleado" }, "otra@x.com")).toMatch(/al menos una dueña/);
    // Con dos dueños, uno sí se puede quitar o pasar a empleado.
    expect(motivoDeRechazo([duena, otraDuena], { tipo: "quitar", email: otraDuena.email }, duena.email)).toBeNull();
    expect(motivoDeRechazo([duena, otraDuena], { tipo: "cambiar_rol", email: otraDuena.email, rol: "empleado" }, duena.email)).toBeNull();
  });

  it("cambiar rol: de empleado a dueño sí; al mismo rol, no", () => {
    expect(motivoDeRechazo([duena, pedro], { tipo: "cambiar_rol", email: pedro.email, rol: "dueno" }, duena.email)).toBeNull();
    expect(motivoDeRechazo([duena, pedro], { tipo: "cambiar_rol", email: pedro.email, rol: "empleado" }, duena.email)).toMatch(/ya tiene ese rol/);
  });
});
