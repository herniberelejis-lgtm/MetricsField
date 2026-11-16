import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { api } from "../api";
import { usarDatos } from "../usarDatos";
import { Aviso, Boton, Cargando, Tarjeta, s } from "../ui";
import { color } from "../tema";

export default function Inicio({
  token, local, elegirLocal, salir, alVencer,
}: { token: string; local: string | null; elegirLocal: (id: string) => void; salir: () => void; alVencer: () => void }) {
  const { datos, error, cargando, recargar } = usarDatos(() => api.resumen(token, local), [token, local], alVencer);

  if (!datos && cargando) return <Cargando />;
  const l = datos?.local;
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} />}
    >
      {error ? <Aviso texto={error} /> : null}
      {datos && l ? (
        <>
          <Text style={s.titulo}>{l.nombre}</Text>
          {datos.locales.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {datos.locales.map((x) => (
                <Pressable
                  key={x.id}
                  accessibilityRole="button"
                  onPress={() => elegirLocal(x.id)}
                  style={{
                    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1,
                    borderColor: x.id === l.id ? color.marca : color.borde,
                    backgroundColor: x.id === l.id ? color.marca : "#fff",
                  }}
                >
                  <Text style={{ color: x.id === l.id ? "#fff" : color.texto }}>{x.nombre}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <Tarjeta>
            <Text style={s.etiqueta}>Calificación en Google</Text>
            <Text style={s.valor}>{l.calificacion !== null ? `${l.calificacion.toFixed(1)} ★` : "Sin dato"}</Text>
            <Text style={s.etiqueta}>
              {l.resenasGoogle !== null ? `${l.resenasGoogle} reseñas` : "Todavía no se sincronizó con Google"}
            </Text>
          </Tarjeta>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Tarjeta>
                <Text style={s.etiqueta}>Toques este mes</Text>
                <Text style={s.valor}>{l.toquesMes}</Text>
              </Tarjeta>
            </View>
            <View style={{ flex: 1 }}>
              <Tarjeta>
                <Text style={s.etiqueta}>Sin responder</Text>
                <Text style={s.valor}>{l.resenasSinResponder}</Text>
              </Tarjeta>
            </View>
          </View>
          <Tarjeta>
            <Text style={s.etiqueta}>Carteles</Text>
            <Text style={s.valor}>{l.carteles}</Text>
          </Tarjeta>
        </>
      ) : null}
      <Boton texto="Cerrar sesión" secundario onPress={salir} />
    </ScrollView>
  );
}
