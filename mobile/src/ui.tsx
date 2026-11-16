import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { color } from "./tema";

export function Tarjeta({ children }: { children: ReactNode }) {
  return <View style={s.tarjeta}>{children}</View>;
}

export function Boton({
  texto, onPress, secundario, cargando, deshabilitado,
}: { texto: string; onPress: () => void; secundario?: boolean; cargando?: boolean; deshabilitado?: boolean }) {
  const inactivo = Boolean(cargando || deshabilitado);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={inactivo}
      style={({ pressed }) => [s.boton, secundario && s.botonSecundario, (pressed || inactivo) && { opacity: 0.6 }]}
    >
      {cargando ? (
        <ActivityIndicator color={secundario ? color.marca : "#fff"} />
      ) : (
        <Text style={[s.botonTexto, secundario && { color: color.marca }]}>{texto}</Text>
      )}
    </Pressable>
  );
}

export function Aviso({ texto, tipo = "error" }: { texto: string; tipo?: "error" | "ok" }) {
  return <Text style={[s.aviso, { color: tipo === "ok" ? color.ok : color.alerta }]}>{texto}</Text>;
}

export function Cargando() {
  return (
    <View style={s.centro}>
      <ActivityIndicator color={color.marca} />
    </View>
  );
}

export function Vacio({ texto }: { texto: string }) {
  return (
    <View style={s.centro}>
      <Text style={{ color: color.textoSuave, textAlign: "center" }}>{texto}</Text>
    </View>
  );
}

export const s = StyleSheet.create({
  tarjeta: { backgroundColor: color.tarjeta, borderRadius: 14, borderWidth: 1, borderColor: color.borde, padding: 16, gap: 8 },
  boton: { backgroundColor: color.marca, borderRadius: 12, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  botonSecundario: { backgroundColor: "transparent", borderWidth: 1, borderColor: color.marca },
  botonTexto: { color: "#fff", fontWeight: "600", fontSize: 16 },
  aviso: { fontSize: 14 },
  centro: { padding: 32, alignItems: "center", justifyContent: "center" },
  titulo: { fontSize: 22, fontWeight: "700", color: color.texto },
  etiqueta: { fontSize: 13, color: color.textoSuave },
  valor: { fontSize: 28, fontWeight: "700", color: color.texto },
  texto: { fontSize: 15, color: color.texto },
  campo: { borderWidth: 1, borderColor: color.borde, borderRadius: 12, padding: 12, fontSize: 16, color: color.texto, backgroundColor: "#fff" },
});
