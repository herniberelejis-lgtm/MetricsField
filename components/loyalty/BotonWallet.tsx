// Botones oficiales para guardar la tarjeta en la billetera del celular.
//
// Los dos son artwork de cada marca y NO se tocan: no se recolorean, no se redimensionan por debajo del mínimo
// ni se les agrega texto. Google: SVG en español (Latinoamérica) con 56 px de alto y 8 px de aire. Apple: el
// badge "Agregar a Apple Wallet" de su guía (https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/),
// que se descarga aceptando sus términos y se deja en public/wallet/agregar-a-apple-wallet.svg.

/** Pasar a true cuando exista public/wallet/agregar-a-apple-wallet.svg (el badge oficial de Apple). */
export const BADGE_APPLE_DISPONIBLE = false;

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
      <a href={href} className="mx-auto block w-fit p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de marca, no se optimiza */}
        <img src="/wallet/agregar-a-apple-wallet.svg" alt="Agregar a Apple Wallet" height={48} className="h-12 w-auto" />
      </a>
    );
  }
  // Provisorio hasta tener el badge oficial: botón sin logo ni símbolo de Apple.
  return (
    <a href={href} className="mx-auto flex min-h-12 w-full max-w-xs items-center justify-center rounded-lg bg-black px-5 text-base font-semibold text-white">
      Agregar a Apple Wallet
    </a>
  );
}
