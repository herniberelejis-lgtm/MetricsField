import { useCallback, useEffect, useState } from "react";
import { ErrorApi } from "./api";

/** Carga datos de la API con estado de cargando/error y un "recargar".
 * Si el servidor dice que la sesión ya no vale, avisa para volver al login. */
export function usarDatos<T>(cargar: () => Promise<T>, deps: unknown[], alVencer: () => void) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      setDatos(await cargar());
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 401) alVencer();
      else setError((e as Error).message);
    } finally {
      setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  return { datos, error, cargando, recargar };
}
