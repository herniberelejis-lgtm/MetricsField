import { useState } from "react";
import { FlatList, RefreshControl, Text, TextInput } from "react-native";
import { api, type Cartel } from "../api";
import { cancelarGrabado, grabarChip, nfcDisponible } from "../nfc";
import { usarDatos } from "../usarDatos";
import { Aviso, Boton, Cargando, Tarjeta, Vacio, s } from "../ui";
import { color } from "../tema";

function Fila({ c, token, local, alCambiar }: { c: Cartel; token: string; local: string; alCambiar: () => void }) {
  const [nombre, setNombre] = useState(c.nombre);
  const [destino, setDestino] = useState(c.urlDestino ?? "");
  const [guardando, setGuardando] = useState(false);
  const [grabando, setGrabando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "ok" | "error" } | null>(null);
  const cambio = nombre.trim() !== c.nombre || destino.trim() !== (c.urlDestino ?? "");

  async function guardar() {
    setGuardando(true);
    setAviso(null);
    try {
      await api.guardarCartel(token, local, c.id, nombre.trim(), destino.trim());
      setAviso({ texto: "Guardado.", tipo: "ok" });
      alCambiar();
    } catch (e) {
      setAviso({ texto: (e as Error).message, tipo: "error" });
    } finally {
      setGuardando(false);
    }
  }

  async function grabar() {
    setAviso(null);
    const estado = await nfcDisponible();
    if (estado === "no_soportado") return setAviso({ texto: "Este teléfono no puede grabar chips NFC.", tipo: "error" });
    if (estado === "apagado") return setAviso({ texto: "Prendé el NFC en los ajustes del teléfono y probá de nuevo.", tipo: "error" });
    setGrabando(true);
    try {
      await grabarChip(c.urlChip);
      setAviso({ texto: "Chip grabado. Ya podés probarlo acercando otro teléfono.", tipo: "ok" });
    } catch (e) {
      setAviso({ texto: (e as Error).message, tipo: "error" });
    } finally {
      setGrabando(false);
    }
  }

  return (
    <Tarjeta>
      <Text style={s.etiqueta}>{c.toques} toques · {c.tipo === "qr" ? "QR" : c.tipo === "nfc" ? "NFC" : "NFC y QR"}{c.activo ? "" : " · pausado"}</Text>
      <TextInput style={s.campo} value={nombre} onChangeText={setNombre} maxLength={60} accessibilityLabel="Nombre del cartel" />
      <TextInput
        style={s.campo}
        value={destino}
        onChangeText={setDestino}
        placeholder="Manda a tus reseñas de Google"
        placeholderTextColor={color.textoSuave}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel="A dónde manda el cartel"
      />
      {cambio ? <Boton texto="Guardar cambios" onPress={guardar} cargando={guardando} deshabilitado={!nombre.trim()} /> : null}
      {c.tipo !== "qr" ? (
        grabando ? (
          <>
            <Text style={s.texto}>Acercá el teléfono al cartel y dejalo quieto…</Text>
            <Boton texto="Cancelar" secundario onPress={cancelarGrabado} />
          </>
        ) : (
          <Boton texto="Grabar chip NFC" secundario onPress={grabar} />
        )
      ) : null}
      {aviso ? <Aviso texto={aviso.texto} tipo={aviso.tipo} /> : null}
    </Tarjeta>
  );
}

export default function Carteles({ token, local, alVencer }: { token: string; local: string; alVencer: () => void }) {
  const { datos, error, cargando, recargar } = usarDatos(() => api.carteles(token, local), [token, local], alVencer);
  if (!datos && cargando) return <Cargando />;
  return (
    <FlatList
      data={datos?.carteles ?? []}
      keyExtractor={(c) => c.id}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} />}
      ListHeaderComponent={error ? <Aviso texto={error} /> : undefined}
      ListEmptyComponent={!error ? <Vacio texto="Este local todavía no tiene carteles." /> : undefined}
      renderItem={({ item }) => <Fila c={item} token={token} local={local} alCambiar={recargar} />}
      keyboardShouldPersistTaps="handled"
    />
  );
}
