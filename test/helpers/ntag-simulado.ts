// Un NTAG213/215/216 simulado, armado con lo que dice la hoja de datos de NXP (mapa de memoria, páginas de
// configuración, READ/WRITE/GET_VERSION/PWD_AUTH, AUTHLIM). Sirve para probar el protocolo de blindaje sin
// un chip físico. NO reemplaza probar con chips reales: es nuestra lectura de la hoja de datos.

import type { TipoChip } from "@/lib/chip-protocolo";

const PAGINAS: Record<TipoChip, number> = { ntag213: 45, ntag215: 135, ntag216: 231 };
const CONFIG: Record<TipoChip, number> = { ntag213: 0x29, ntag215: 0x83, ntag216: 0xe3 };
const TAMANO: Record<TipoChip, number> = { ntag213: 0x0f, ntag215: 0x11, ntag216: 0x13 };

export class NtagSimulado {
  readonly paginas: Uint8Array[];
  readonly base: number;
  readonly total: number;
  autenticado = false;
  fallidos = 0;
  escrituras: { pagina: number; datos: string; autenticado: boolean }[] = [];
  autenticaciones = 0;
  /** Si se pone, la escritura en esa página responde NAK (para simular una falla a mitad de camino). */
  fallaEn: number | null = null;

  constructor(readonly tipo: TipoChip, opciones: { auth0?: number; acceso?: number[]; pwd?: string } = {}) {
    this.total = PAGINAS[tipo];
    this.base = CONFIG[tipo];
    this.paginas = Array.from({ length: this.total }, () => new Uint8Array(4));
    // Valores de fábrica: CFG0 = MIRROR(0x04 en 215/216: modulación fuerte) 00 00 FF; ACCESS = 00 05 00 00; PWD = FFFFFFFF.
    this.paginas[this.base].set([tipo === "ntag213" ? 0x00 : 0x04, 0x00, 0x00, opciones.auth0 ?? 0xff]);
    this.paginas[this.base + 1].set(opciones.acceso ?? [0x00, 0x05, 0x00, 0x00]);
    this.paginas[this.base + 2].set(opciones.pwd ? Buffer.from(opciones.pwd, "hex") : [0xff, 0xff, 0xff, 0xff]);
    this.paginas[this.base + 3].set([0, 0, 0, 0]);
    // Datos de usuario reconocibles (para comprobar que nadie los pisa).
    for (let p = 4; p < this.base; p++) this.paginas[p].set([0xd0 + (p % 16), p, 0xaa, 0x55]);
  }

  /** Corte de campo: se pierde la sesión de contraseña. */
  reiniciar() {
    this.autenticado = false;
  }

  get auth0() { return this.paginas[this.base][3]; }
  get acceso() { return this.paginas[this.base + 1][0]; }
  get authlim() { return this.acceso & 0x07; }
  get prot() { return (this.acceso & 0x80) !== 0; }
  get cfglck() { return (this.acceso & 0x40) !== 0; }
  get pwd() { return Buffer.from(this.paginas[this.base + 2]).toString("hex"); }
  get pack() { return Buffer.from(this.paginas[this.base + 3].slice(0, 2)).toString("hex"); }
  hex(pagina: number) { return Buffer.from(this.paginas[pagina]).toString("hex"); }

  private protegida(pagina: number): boolean {
    return pagina >= this.auth0 && !this.autenticado;
  }

  /** La función de radio que recibe el ejecutor. Lanza ante un NAK, como la de la app. */
  transceive = async (cmd: Uint8Array): Promise<Uint8Array> => {
    const [op, a, ...resto] = Array.from(cmd);
    if (op === 0x60) return Uint8Array.of(0x00, 0x04, 0x04, 0x02, 0x01, 0x00, TAMANO[this.tipo], 0x03);

    if (op === 0x30) {
      // READ: 4 páginas seguidas (16 bytes), que dan la vuelta al llegar al final. PWD y PACK se leen como ceros.
      if (a >= this.total) throw new Error("NAK");
      if (this.prot && this.protegida(a)) throw new Error("NAK");
      const salida: number[] = [];
      for (let i = 0; i < 4; i++) {
        const p = (a + i) % this.total;
        const secreta = p === this.base + 2 || p === this.base + 3;
        salida.push(...(secreta ? [0, 0, 0, 0] : Array.from(this.paginas[p])));
      }
      return Uint8Array.from(salida);
    }

    if (op === 0xa2) {
      if (a >= this.total || resto.length !== 4) throw new Error("NAK");
      this.escrituras.push({ pagina: a, datos: Buffer.from(resto).toString("hex"), autenticado: this.autenticado });
      if (this.fallaEn === a) throw new Error("NAK");
      if (a < 2) throw new Error("NAK"); // UID y bytes internos: no se escriben
      if (this.protegida(a)) throw new Error("NAK");
      const esConfig = a >= this.base;
      if (esConfig && this.cfglck) throw new Error("NAK");
      this.paginas[a].set(resto);
      return Uint8Array.of(0x0a);
    }

    if (op === 0x1b) {
      this.autenticaciones++;
      if (resto.length !== 3) throw new Error("NAK");
      const pwd = Uint8Array.of(a, ...resto);
      if (this.authlim !== 0 && this.fallidos >= this.authlim) throw new Error("NAK"); // bloqueado para siempre
      if (Buffer.from(pwd).toString("hex") === this.pwd) {
        this.fallidos = 0;
        this.autenticado = true;
        return Uint8Array.from(this.paginas[this.base + 3].slice(0, 2));
      }
      this.fallidos++;
      throw new Error("NAK");
    }
    throw new Error("NAK");
  };
}
