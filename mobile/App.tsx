import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { borrarSesion, leerSesion, type Sesion } from "./src/sesion";
import Login from "./src/pantallas/Login";
import Inicio from "./src/pantallas/Inicio";
import Resenas from "./src/pantallas/Resenas";
import Carteles from "./src/pantallas/Carteles";
import { Cargando } from "./src/ui";
import { color } from "./src/tema";

type Pestana = "inicio" | "resenas" | "carteles";
const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: "inicio", texto: "Inicio" },
  { id: "resenas", texto: "Reseñas" },
  { id: "carteles", texto: "Carteles" },
];

export default function App() {
  const [sesion, setSesion] = useState<Sesion | null | undefined>(undefined);
  const [pestana, setPestana] = useState<Pestana>("inicio");
  // null = el local principal de la cuenta.
  const [local, setLocal] = useState<string | null>(null);

  useEffect(() => {
    void leerSesion().then(setSesion);
  }, []);

  async function salir() {
    await borrarSesion();
    setLocal(null);
    setPestana("inicio");
    setSesion(null);
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: color.fondo }}>
        {sesion === undefined ? (
          <Cargando />
        ) : sesion === null ? (
          <Login alEntrar={setSesion} />
        ) : (
          <>
            <View style={{ flex: 1 }}>
              {pestana === "inicio" ? (
                <Inicio token={sesion.token} local={local} elegirLocal={setLocal} salir={salir} alVencer={salir} />
              ) : pestana === "resenas" ? (
                <Resenas token={sesion.token} local={local ?? sesion.cuenta.id} alVencer={salir} />
              ) : (
                <Carteles token={sesion.token} local={local ?? sesion.cuenta.id} alVencer={salir} />
              )}
            </View>
            <View style={{ flexDirection: "row", borderTopWidth: 1, borderColor: color.borde, backgroundColor: "#fff" }}>
              {PESTANAS.map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: pestana === p.id }}
                  onPress={() => setPestana(p.id)}
                  style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center" }}
                >
                  <Text style={{ fontWeight: pestana === p.id ? "700" : "400", color: pestana === p.id ? color.marca : color.textoSuave }}>
                    {p.texto}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
