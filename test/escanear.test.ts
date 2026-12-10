import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EVENTO_ESCANEAR, pedirEscaneo, tomarPedidoDeEscaneo } from "@/components/portal/escanear";

// "Sellar" y "Canjear un premio" son dos pantallas con dos escáneres: un pedido de escaneo es para
// UNO de los dos, y el otro no lo toma. Si se cruzaran, alguien podría entregar un premio queriendo
// sellar (o al revés) con un solo toque.

// El módulo mira `window`: en vitest (Node) se lo inventamos con un EventTarget.
const g = globalThis as unknown as { window?: EventTarget };

beforeEach(() => {
  g.window = new EventTarget();
});
afterEach(() => {
  delete g.window;
});

describe("pedido de escaneo por modo", () => {
  it("un pedido de sellar lo toma el escáner de sellar, una sola vez", () => {
    pedirEscaneo("sellar");
    expect(tomarPedidoDeEscaneo("sellar")).toBe(true);
    expect(tomarPedidoDeEscaneo("sellar")).toBe(false);
  });

  it("un pedido de canjear lo toma el escáner de canjear, una sola vez", () => {
    pedirEscaneo("canjear");
    expect(tomarPedidoDeEscaneo("canjear")).toBe(true);
    expect(tomarPedidoDeEscaneo("canjear")).toBe(false);
  });

  it("el escáner del otro modo NO lo toma y el pedido sigue vigente para el que corresponde", () => {
    pedirEscaneo("canjear");
    expect(tomarPedidoDeEscaneo("sellar")).toBe(false);
    expect(tomarPedidoDeEscaneo("canjear")).toBe(true);
    pedirEscaneo("sellar");
    expect(tomarPedidoDeEscaneo("canjear")).toBe(false);
    expect(tomarPedidoDeEscaneo("sellar")).toBe(true);
  });

  it("sin pedido no hay nada que tomar", () => {
    expect(tomarPedidoDeEscaneo("sellar")).toBe(false);
    expect(tomarPedidoDeEscaneo("canjear")).toBe(false);
  });

  it("si no se dice el modo, se sella (lo más frecuente)", () => {
    pedirEscaneo();
    expect(tomarPedidoDeEscaneo("canjear")).toBe(false);
    expect(tomarPedidoDeEscaneo("sellar")).toBe(true);
  });

  it("avisa por evento, con el modo adentro, a los escáneres que ya están abiertos", () => {
    const vistos: unknown[] = [];
    g.window!.addEventListener(EVENTO_ESCANEAR, (e) => vistos.push((e as CustomEvent).detail));
    pedirEscaneo("canjear");
    pedirEscaneo("sellar");
    expect(vistos).toEqual(["canjear", "sellar"]);
  });

  it("fuera del navegador no hace nada ni rompe", () => {
    delete g.window;
    expect(() => pedirEscaneo("sellar")).not.toThrow();
    expect(tomarPedidoDeEscaneo("sellar")).toBe(false);
  });
});
