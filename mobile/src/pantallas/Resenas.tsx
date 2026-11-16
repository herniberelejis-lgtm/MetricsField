import { useState } from "react";
import { FlatList, RefreshControl, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { api, type Resena } from "../api";
import { usarDatos } from "../usarDatos";
import { Aviso, Boton, Cargando, Tarjeta, Vacio, s } from "../ui";
import { color } from "../tema";

function Fila({ r, token, local, alCambiar }: { r: Resena; token: string; local: string; alCambiar: () => void }) {
  const [respuesta, setRespuesta] = useState(r.respuestaSugerida ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "ok" | "error" } | null>(null);

  async function aprobar() {
    setOcupado(true);
    setAviso(null);
    try {
      const res = await api.responderResena(token, local, r.id, "aprobar", respuesta);
      if (res.publicada) {
        setAviso({ texto: "Publicada en Google.", tipo: "ok" });
      } else {
        await Clipboard.setStringAsync(respuesta);
        setAviso({ texto: "Guardada y copiada: pegala en Google para publicarla.", tipo: "ok" });
      }
      alCambiar();
    } catch (e) {
      setAviso({ texto: (e as Error).message, tipo: "error" });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Tarjeta>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={[s.texto, { fontWeight: "600", flex: 1 }]} numberOfLines={1}>{r.autor || "Anónimo"}</Text>
        <Text style={{ color: color.estrella }} accessibilityLabel={`${r.estrellas} estrellas`}>
          {"★".repeat(r.estrellas)}
          <Text style={{ color: color.borde }}>{"★".repeat(5 - r.estrellas)}</Text>
        </Text>
      </View>
      {r.texto ? <Text style={s.texto}>{r.texto}</Text> : <Text style={s.etiqueta}>Sin comentario</Text>}
      {r.estado === "nueva" ? (
        <>
          <TextInput
            style={[s.campo, { minHeight: 90, textAlignVertical: "top" }]}
            multiline
            value={respuesta}
            onChangeText={setRespuesta}
            placeholder="Escribí tu respuesta"
            placeholderTextColor={color.textoSuave}
            accessibilityLabel="Respuesta a la reseña"
          />
          <Boton texto="Aprobar respuesta" onPress={aprobar} cargando={ocupado} deshabilitado={!respuesta.trim()} />
        </>
      ) : (
        <Text style={s.etiqueta}>
          {r.estado === "respondida" ? (r.respuestaPublicada ? "Respondida en Google" : "Respuesta aprobada") : "Derivada al equipo"}
        </Text>
      )}
      {aviso ? <Aviso texto={aviso.texto} tipo={aviso.tipo} /> : null}
    </Tarjeta>
  );
}

export default function Resenas({ token, local, alVencer }: { token: string; local: string; alVencer: () => void }) {
  const { datos, error, cargando, recargar } = usarDatos(() => api.resenas(token, local), [token, local], alVencer);
  if (!datos && cargando) return <Cargando />;
  return (
    <FlatList
      data={datos?.resenas ?? []}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} />}
      ListHeaderComponent={error ? <Aviso texto={error} /> : undefined}
      ListEmptyComponent={!error ? <Vacio texto="Todavía no hay reseñas para mostrar." /> : undefined}
      renderItem={({ item }) => <Fila r={item} token={token} local={local} alCambiar={recargar} />}
      keyboardShouldPersistTaps="handled"
    />
  );
}
