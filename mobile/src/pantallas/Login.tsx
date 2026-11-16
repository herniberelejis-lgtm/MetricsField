import { useState } from "react";
import { KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { api, ErrorApi } from "../api";
import { guardarSesion, type Sesion } from "../sesion";
import { Aviso, Boton, s } from "../ui";
import { color } from "../tema";

export default function Login({ alEntrar }: { alEntrar: (sesion: Sesion) => void }) {
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function entrar() {
    setCargando(true);
    setError(null);
    try {
      const sesion = await api.entrar(codigo.trim());
      await guardarSesion(sesion);
      alEntrar(sesion);
    } catch (e) {
      setError(
        e instanceof ErrorApi && e.codigo === "requiere_google"
          ? "Tu comercio pide entrar con Google. Esa opción llega en la próxima versión de la app; por ahora usá el portal web."
          : (e as Error).message,
      );
    } finally {
      setCargando(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: color.fondo }}>
      <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 14 }}>
        <Text style={s.titulo}>MetricsField</Text>
        <Text style={s.texto}>Pegá el link de tu portal para entrar. Es el que te mandamos por WhatsApp.</Text>
        <TextInput
          style={s.campo}
          value={codigo}
          onChangeText={setCodigo}
          placeholder="https://app.metricsfield.com/portal/…"
          placeholderTextColor={color.textoSuave}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Link de tu portal"
        />
        <Boton texto="Pegar del portapapeles" secundario onPress={async () => setCodigo(await Clipboard.getStringAsync())} />
        <Boton texto="Entrar" onPress={entrar} cargando={cargando} deshabilitado={!codigo.trim()} />
        {error ? <Aviso texto={error} /> : null}
      </View>
    </KeyboardAvoidingView>
  );
}
