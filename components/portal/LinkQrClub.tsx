"use client";

import { useRef, useState } from "react";

// El link y el QR que llevan a la tarjeta del club: quien los abre se registra y guarda la tarjeta en
// Apple Wallet o Google Wallet. Sirve sin ningún cartel armado (se manda por WhatsApp, se pega en
// Instagram o se imprime el QR). No suma sellos: esos los carga el local en la Caja.

export default function LinkQrClub({ link, qr, nombreLocal, linkCartel }: { link: string; qr: string | null; nombreLocal: string; linkCartel?: string }) {
  const [aviso, setAviso] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setAviso("Link copiado");
    } catch {
      // Sin permiso de portapapeles (navegador viejo o iframe): se deja el link seleccionado para copiarlo a mano.
      campo.current?.select();
      setAviso("Seleccioné el link: copialo con Ctrl+C");
    }
    window.setTimeout(() => setAviso(null), 3500);
  }

  const archivo = `qr-club-${nombreLocal.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "local"}.png`;

  return (
    <section className="rounded-2xl border border-[#E4E6EA] bg-white p-6" aria-label="Link y QR del club">
      <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">Tu link y QR del club</h2>
      <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-slate-600">
        Es la puerta de entrada: quien lo abre se registra y guarda su tarjeta en Apple Wallet (iPhone) o Google Wallet (Android). No hace falta ningún cartel: mandalo por WhatsApp, pegalo en Instagram o imprimí el QR.
      </p>

      <div className="mt-5 grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`Código QR del club de ${nombreLocal}`} width={176} height={176} className="h-44 w-44 rounded-xl border border-[#E4E6EA] bg-white p-2" />
        ) : (
          <div className="grid h-44 w-44 place-items-center rounded-xl border border-dashed border-[#D6D9DE] text-xs text-slate-500">QR no disponible</div>
        )}

        <div className="min-w-0 space-y-3">
          <label className="block text-xs font-medium text-slate-600" htmlFor="link-club">Link del club</label>
          <input
            id="link-club"
            ref={campo}
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-xl border border-[#D6D9DE] bg-[#F7F9FC] px-3 py-2.5 font-mono text-[13px] text-slate-800 outline-none focus:border-[#4F7AA8] focus:ring-2 focus:ring-[#A9C5E6]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={copiar} className="inline-flex min-h-[44px] items-center rounded-full bg-[#1F4E80] px-5 text-sm font-semibold text-white transition hover:bg-[#183F68]">
              Copiar link
            </button>
            <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center rounded-full border border-[#D6D9DE] bg-white px-5 text-sm font-semibold text-slate-800 transition hover:bg-[#F7F9FC]">
              Abrir
            </a>
            {qr && (
              <a href={qr} download={archivo} className="inline-flex min-h-[44px] items-center rounded-full border border-[#D6D9DE] bg-white px-5 text-sm font-semibold text-slate-800 transition hover:bg-[#F7F9FC]">
                Descargar QR
              </a>
            )}
            {linkCartel && (
              <a href={linkCartel} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-full border border-[#D6D9DE] bg-white px-5 text-sm font-semibold text-slate-800 transition hover:bg-[#F7F9FC]">
                Cartel para imprimir
              </a>
            )}
            <span role="status" aria-live="polite" className="text-xs font-medium text-[#0B5E40]">{aviso}</span>
          </div>
          <p className="text-xs text-slate-500">Para probar el botón de Apple, abrí este link en Safari desde un iPhone y registrate como si fueras un cliente.</p>
        </div>
      </div>
    </section>
  );
}
