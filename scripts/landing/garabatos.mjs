// Dibujos "de cuaderno" de la home: el sticker con ojos, Marta (la dueña del café),
// la libreta y la tarjeta de cartón. Son SVG en línea (sin pedidos de red, sin
// scripts): el trazo tiembla apenas gracias al filtro #garabato, que se define
// una sola vez por página con `defsGarabato()`.
//
// Los mismos personajes salen en los videos de la marca, así el sitio y los
// videos se reconocen como del mismo lugar.

const TINTA = "#111111";

/** El filtro que hace que el trazo parezca hecho a mano. Se pone una sola vez. */
export function defsGarabato() {
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><filter id="garabato" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="r"/><feDisplacementMap in="SourceGraphic" in2="r" scale="2.4" xChannelSelector="R" yChannelSelector="G"/></filter></defs></svg>`;
}

const trazo = `stroke="${TINTA}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`;

/** El sticker NFC con ojos: el que acompaña y comenta. */
export function sticker({ clase = "", titulo = "El sticker de MetricsField" } = {}) {
  return `<svg class="garabato ${clase}" viewBox="0 0 180 200" role="img" aria-label="${titulo}"><g filter="url(#garabato)">
  <rect x="14" y="30" width="152" height="150" rx="22" fill="#fff" ${trazo}/>
  <path d="M14 78V52a22 22 0 0 1 22-22h108a22 22 0 0 1 22 22v26c-34 16-58-12-152 0z" fill="#2B5BD7" ${trazo}/>
  <circle cx="68" cy="58" r="13" fill="#fff" ${trazo}/><circle cx="116" cy="58" r="13" fill="#fff" ${trazo}/>
  <circle cx="71" cy="60" r="5" fill="${TINTA}"/><circle cx="113" cy="60" r="5" fill="${TINTA}"/>
  <path d="M82 84q10 8 20 0" fill="none" ${trazo}/>
  <path d="M42 118q10 14 0 30M54 112q16 20 0 42M66 106q22 26 0 54" fill="none" ${trazo}/>
  <g fill="${TINTA}"><rect x="96" y="108" width="22" height="22" rx="3"/><rect x="126" y="108" width="22" height="22" rx="3"/><rect x="96" y="138" width="22" height="22" rx="3"/><rect x="130" y="144" width="9" height="9" rx="2"/></g>
  <g fill="#fff"><rect x="102" y="114" width="10" height="10" rx="1.5"/><rect x="132" y="114" width="10" height="10" rx="1.5"/><rect x="102" y="144" width="10" height="10" rx="1.5"/></g>
  </g></svg>`;
}

/** Marta, la dueña del café, con la libreta. */
export function marta({ clase = "", titulo = "Marta, dueña de un café, con su libreta" } = {}) {
  return `<svg class="garabato ${clase}" viewBox="0 0 260 360" role="img" aria-label="${titulo}"><g filter="url(#garabato)">
  <ellipse cx="130" cy="346" rx="86" ry="8" fill="#00000012"/>
  <rect x="96" y="250" width="26" height="86" rx="8" fill="${TINTA}" ${trazo}/><rect x="138" y="250" width="26" height="86" rx="8" fill="${TINTA}" ${trazo}/>
  <path d="M82 138h96v122a10 10 0 0 1-10 10H92a10 10 0 0 1-10-10z" fill="#FFD84D" ${trazo}/>
  <path d="M100 176h60v94H100z" fill="${TINTA}" ${trazo}/>
  <path d="M82 150l-34 66" fill="none" ${trazo}/><path d="M178 150l30 52" fill="none" ${trazo}/>
  <circle cx="130" cy="92" r="46" fill="#F3C9A5" ${trazo}/>
  <path d="M86 84q4-48 52-44 40 2 44 44-22-26-46-24-26 0-50 24z" fill="#6B3E26" ${trazo}/>
  <circle cx="113" cy="98" r="4.4" fill="${TINTA}"/><circle cx="148" cy="98" r="4.4" fill="${TINTA}"/>
  <circle cx="100" cy="112" r="7" fill="#F0A28E" opacity=".7"/><circle cx="162" cy="112" r="7" fill="#F0A28E" opacity=".7"/>
  <path d="M116 118q14 12 30 0" fill="none" ${trazo}/>
  <g transform="rotate(-8 56 232)"><rect x="22" y="196" width="68" height="84" rx="6" fill="#fff" ${trazo}/>
    <path d="M34 214h42M34 228h42M34 242h30" stroke="${TINTA}" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <path d="M30 258l8 8 12-14 10 12" stroke="#B3402A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <circle cx="64" cy="262" r="9" fill="none" stroke="#8B5E3C" stroke-width="2.4" opacity=".75"/></g>
  </g></svg>`;
}

/** La tarjeta de cartón arrugada del fondo de la billetera. */
export function cartulina({ clase = "", titulo = "Tarjeta de cartón con sellos de goma" } = {}) {
  return `<svg class="garabato ${clase}" viewBox="0 0 200 130" role="img" aria-label="${titulo}"><g filter="url(#garabato)">
  <path d="M12 22l176-8 4 98-176 8z" fill="#E6D3A8" ${trazo}/>
  <path d="M12 22l176-8M16 120l176-8" fill="none" ${trazo}/>
  <path d="M148 17l36-2 4 36z" fill="#D3BD8A" ${trazo}/>
  <g fill="none" stroke="${TINTA}" stroke-width="2.4">
    <circle cx="44" cy="62" r="11"/><circle cx="76" cy="60" r="11"/><circle cx="108" cy="58" r="11"/><circle cx="140" cy="56" r="11"/>
    <circle cx="46" cy="94" r="11"/><circle cx="78" cy="92" r="11"/><circle cx="110" cy="90" r="11"/><circle cx="142" cy="88" r="11"/></g>
  <g fill="#B3402A"><circle cx="44" cy="62" r="7"/><circle cx="76" cy="60" r="7"/><circle cx="108" cy="58" r="7"/></g>
  </g></svg>`;
}

/** Un celular de cuaderno con un signo de pregunta, para "después te la dejo". */
export function celularPregunta({ clase = "", titulo = "Un celular con un mensaje que dice después" } = {}) {
  return `<svg class="garabato ${clase}" viewBox="0 0 150 230" role="img" aria-label="${titulo}"><g filter="url(#garabato)">
  <rect x="22" y="14" width="106" height="202" rx="20" fill="#fff" ${trazo}/>
  <rect x="62" y="24" width="26" height="6" rx="3" fill="${TINTA}"/>
  <rect x="36" y="56" width="78" height="30" rx="10" fill="#DCE8F6" ${trazo}/>
  <path d="M44 70h44" stroke="${TINTA}" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="36" y="98" width="78" height="30" rx="10" fill="#fff" ${trazo}/>
  <path d="M44 112h28" stroke="${TINTA}" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M96 150q0-14 14-14t14 12q0 8-10 12-4 3-4 8" fill="none" ${trazo} transform="translate(-38 22)"/>
  <circle cx="72" cy="196" r="3" fill="${TINTA}"/>
  </g></svg>`;
}

/** El lápiz de marcador que subraya: no es un dibujo, es la clase .marca de la home. */
