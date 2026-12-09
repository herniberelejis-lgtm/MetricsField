import QRCode from "qrcode";

// El QR de la tarjeta del socio: es lo que el local escanea para sumar el sello. Se dibuja en el
// servidor como <svg> con JSX (sin dangerouslySetInnerHTML) a partir del código firmado, que no
// lleva ningún dato personal. Fondo blanco y 4 módulos de margen: así lo lee cualquier cámara.

const MARGEN = 4;

export default function QrSocio({ codigo, tamano = 208 }: { codigo: string; tamano?: number }) {
  const qr = QRCode.create(codigo, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const datos = qr.modules.data;
  let trazo = "";
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!datos[y * n + x]) {
        x++;
        continue;
      }
      // Una sola barra por tramo de módulos oscuros seguidos: el dibujo pesa mucho menos.
      let ancho = 1;
      while (x + ancho < n && datos[y * n + x + ancho]) ancho++;
      trazo += `M${x + MARGEN} ${y + MARGEN}h${ancho}v1h-${ancho}z`;
      x += ancho;
    }
  }
  const lado = n + MARGEN * 2;
  return (
    <svg
      viewBox={`0 0 ${lado} ${lado}`}
      width={tamano}
      height={tamano}
      role="img"
      aria-label="Código de tu tarjeta para mostrar en la caja"
      shapeRendering="crispEdges"
      data-qr-socio
    >
      <rect width={lado} height={lado} fill="#ffffff" />
      <path d={trazo} fill="#000000" />
    </svg>
  );
}
