import "@/global.css";
import { Platform } from "react-native";
import { light as lightTokens, dark as darkTokens, type Colors as TokenColors } from "@/theme/tokens";

function mapColors(tokens: TokenColors, darkMode: boolean) {
  return {
    text: tokens.ink,
    background: tokens.canvas,
    backgroundElement: tokens.surface,
    backgroundSelected: tokens.surfaceMuted,
    textSecondary: tokens.inkSecondary,
    surface: tokens.surface,
    sunken: tokens.track,
    line: tokens.hairline,
    muted: tokens.inkTertiary,
    primary: tokens.brand,
    onPrimary: tokens.onBrand,
    primarySoft: tokens.surfaceMuted,
    navy: tokens.brand,
    balanceEnd: tokens.brand,
    mint: tokens.accent,
    teal: tokens.accent,
    tealSoft: tokens.accentSoft,
    warning: tokens.warning,
    warningSoft: tokens.accentSoft,
    danger: darkMode ? "#F87171" : "#B91C1C",
    dangerSoft: darkMode ? "#3F1D28" : "#FBE9E5",
    accent: tokens.accent,
    orange: tokens.accent,
    onAccent: tokens.ink,
    scrim: tokens.scrim,
  };
}

export const Colors = {
  light: mapColors(lightTokens, false),
  dark: mapColors(darkTokens, true),
} as const;

export type ThemeColor = keyof typeof Colors.light;

export const Fonts = Platform.select({
  ios: { sans: "system-ui", serif: "ui-serif", rounded: "ui-rounded", mono: "ui-monospace" },
  default: { sans: "normal", serif: "serif", rounded: "normal", mono: "monospace" },
  web: { sans: "var(--font-display)", serif: "var(--font-serif)", rounded: "normal", mono: "var(--font-mono)" },
});

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
