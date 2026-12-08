import { useColorScheme } from "react-native";
import { dark, light, type Colors } from "./tokens";

export function useTheme(): { colors: Colors; scheme: "light" | "dark" } {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  return { colors: scheme === "dark" ? dark : light, scheme };
}
