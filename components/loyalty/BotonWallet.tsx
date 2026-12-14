// Botones oficiales para guardar la tarjeta en la billetera del celular.
//
// Los dos son artwork de cada marca y NO se tocan: no se recolorean, no se redimensionan por debajo del mínimo
// ni se les agrega texto. Google: SVG en español (Latinoamérica) con 56 px de alto y 8 px de aire. Apple: el
// badge "Agregar a Apple Wallet" de su guía (https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/),
// que se descarga aceptando sus términos y vive en public/wallet/agregar-a-apple-wallet.svg. Apple pide la línea
// de marcas registradas donde hay información legal: va debajo del botón.

/** El badge oficial de Apple (español de Latinoamérica, carpeta ESMX de su descarga) está en public/wallet/agregar-a-apple-wallet.svg. */
export const BADGE_APPLE_DISPONIBLE = true;

export function BotonGoogleWallet({ href }: { href: string }) {
  return (
    <a href={href} className="mx-auto block w-fit p-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de marca, no se optimiza */}
      <img src="/wallet/agregar-a-google-wallet.svg" alt="Agregar a Google Wallet" width={239} height={55} className="h-14 w-auto" />
    </a>
  );
}

export function BotonAppleWallet({ href }: { href: string }) {
  if (BADGE_APPLE_DISPONIBLE) {
    return (
      <>
        <a href={href} className="mx-auto block w-fit p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de marca, no se optimiza */}
          <img src="/wallet/agregar-a-apple-wallet.svg" alt="Agregar a Apple Wallet" width={110} height={35} className="h-12 w-auto" />
        </a>
        <p className="mx-auto max-w-xs text-center text-[11px] leading-snug text-slate-500">
          Apple, Apple Watch, iPhone y iPod touch son marcas de Apple Inc., registradas en EE. UU. y otros países y regiones. Apple Wallet es una marca de Apple Inc.
        </p>
      </>
    );
  }
  // Provisorio hasta tener el badge oficial: botón sin logo ni símbolo de Apple.
  return (
    <a href={href} className="mx-auto flex min-h-12 w-full max-w-xs items-center justify-center rounded-lg bg-black px-5 text-base font-semibold text-white">
      Agregar a Apple Wallet
    </a>
  );
}
