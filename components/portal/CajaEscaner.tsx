"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { btnPortal, btnPortalSec } from "@/components/ui";
import { EVENTO_ESCANEAR, TRAZO_ESCANEAR, tomarPedidoDeEscaneo, type ModoEscaneo } from "./escanear";

// Escáner de la tarjeta del socio, con la cámara del celular del empleado. Solo LEE el código:
// no decide nada. Lo que se lee va al servidor (accionEscanearSocioPortal), que comprueba la
// firma y que el socio sea de este local. La cámara se apaga apenas se lee un código válido, al
// cancelar y al salir de la pantalla. Nada de lo que ve la cámara se guarda ni se envía.

const PREFIJO = "MF1:";
const ANCHO_MAXIMO = 640; // se reduce el cuadro antes de decodificar: más rápido en celulares modestos
const CADA_MS = 120;

function mensajeDeError(e: unknown): string {
  const nombre = e instanceof DOMException ? e.name : "";
  if (nombre === "NotAllowedError" || nombre === "SecurityError") {
    return "No tenemos permiso para usar la cámara. Habilitala en los ajustes del navegador o buscá al socio por nombre.";
  }
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") {
    return "Este dispositivo no tiene una cámara disponible. Buscá al socio por nombre.";
  }
  if (nombre === "NotReadableError") {
    return "La cámara está siendo usada por otra aplicación. Cerrala y probá de nuevo.";
  }
  return "No pudimos abrir la cámara. Buscá al socio por nombre.";
}

export default function CajaEscaner({ onLeido, modo = "sellar", deshabilitado = false }: { onLeido: (texto: string) => void; modo?: ModoEscaneo; deshabilitado?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ignorado, setIgnorado] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const alLeer = useRef(onLeido);
  alLeer.current = onLeido;

  const cerrar = useCallback(() => setAbierto(false), []);

  // Un botón de otra parte del portal pidió abrir el escáner: si esta pantalla se abrió por eso,
  // arranca sola; si ya estaba abierta, lo toma al instante.
  useEffect(() => {
    if (tomarPedidoDeEscaneo(modo) && !deshabilitado) setAbierto(true);
    const alPedir = () => {
      if (tomarPedidoDeEscaneo(modo) && !deshabilitado) {
        setError(null);
        setIgnorado(false);
        setAbierto(true);
      }
    };
    window.addEventListener(EVENTO_ESCANEAR, alPedir);
    return () => window.removeEventListener(EVENTO_ESCANEAR, alPedir);
  }, [deshabilitado, modo]);

  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    let cuadro = 0;
    let stream: MediaStream | null = null;
    let ultimo = 0;

    const apagar = () => {
      activo = false;
      if (cuadro) cancelAnimationFrame(cuadro);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (video.current) video.current.srcObject = null;
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("sin cámara", "NotFoundError");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!activo) return apagar();
        const v = video.current;
        if (!v) return apagar();
        v.srcObject = stream;
        await v.play();
        const jsQR = (await import("jsqr")).default;
        const ctx = lienzo.current?.getContext("2d", { willReadFrequently: true });
        if (!ctx || !lienzo.current) throw new Error("sin lienzo");
        const canvas = lienzo.current;

        const mirar = (t: number) => {
          if (!activo) return;
          cuadro = requestAnimationFrame(mirar);
          if (t - ultimo < CADA_MS || v.readyState < 2 || v.videoWidth === 0) return;
          ultimo = t;
          const escala = Math.min(1, ANCHO_MAXIMO / v.videoWidth);
          const w = Math.round(v.videoWidth * escala);
          const h = Math.round(v.videoHeight * escala);
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(v, 0, 0, w, h);
          const leido = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
          if (!leido?.data) return;
          if (!leido.data.startsWith(PREFIJO)) {
            setIgnorado(true); // un QR cualquiera (no de una tarjeta): se sigue buscando
            return;
          }
          const texto = leido.data;
          apagar();
          setAbierto(false);
          setIgnorado(false);
          if (typeof navigator.vibrate === "function") navigator.vibrate(60);
          alLeer.current(texto);
        };
        cuadro = requestAnimationFrame(mirar);
      } catch (e) {
        apagar();
        setError(mensajeDeError(e));
        setAbierto(false);
      }
    })();

    return apagar;
  }, [abierto]);

  return (
    <div>
      {!abierto && (
        <button
          type="button"
          disabled={deshabilitado}
          className={`${btnPortal} w-full min-h-[56px] gap-2 text-base ${modo === "canjear" ? "!bg-[#15803d] hover:!bg-[#126a32]" : ""}`}
          onClick={() => {
            setError(null);
            setIgnorado(false);
            setAbierto(true);
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={TRAZO_ESCANEAR} />
          </svg>
          {modo === "canjear" ? "Escanear para canjear un premio" : "Escanear para sellar"}
        </button>
      )}

      {abierto && (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-2xl bg-slate-900">
            <video ref={video} muted playsInline aria-label="Cámara para escanear la tarjeta del socio" className="aspect-[4/3] w-full object-cover" />
            <div aria-hidden className="pointer-events-none absolute inset-0 m-auto h-3/5 w-3/5 rounded-2xl border-2 border-white/80" />
          </div>
          <canvas ref={lienzo} className="hidden" />
          <p aria-live="polite" className="text-sm text-slate-700">
            {ignorado ? "Ese QR no es de una tarjeta del club. Probá con la tarjeta del socio." : "Apuntá la cámara al código de la tarjeta del socio."}
          </p>
          <button type="button" className={btnPortalSec} onClick={cerrar}>
            Cancelar
          </button>
        </div>
      )}

      {error && <p role="alert" className="mt-3 rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">{error}</p>}
    </div>
  );
}
