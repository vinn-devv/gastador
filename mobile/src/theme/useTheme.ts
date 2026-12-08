import { useColorScheme } from "react-native";
import { dark, light, type Colors } from "./tokens";

/**
 * Returns the color palette that matches the device's current appearance.
 * The app defaults to the light palette when the system preference is unknown.
 */
export function useTheme(): Colors {
  const colorScheme = useColorScheme();
  return colorScheme === "dark" ? dark : light;
}
