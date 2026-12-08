import type { TextStyle } from "react-native";

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const tracking = { section: 0.8, label: 0.6 } as const;

export const radius = {
  sm: 10,
  md: 16,
  lg: 24,
  sheet: 28,
  full: 999,
} as const;

export const font = {
  regular: "Nunito_400Regular",
  semibold: "Nunito_600SemiBold",
  bold: "Nunito_700Bold",
  extrabold: "Nunito_800ExtraBold",
} as const;

export const type = {
  display: {
    fontFamily: font.extrabold,
    fontSize: 48,
    lineHeight: 54,
    letterSpacing: -0.5,
    fontVariant: ["tabular-nums"],
  },
  title: { fontFamily: font.bold, fontSize: 28, lineHeight: 34 },
  amountHero: { fontFamily: font.extrabold, fontSize: 32, lineHeight: 40, fontVariant: ["tabular-nums"] },
  heading: { fontFamily: font.bold, fontSize: 20, lineHeight: 26 },
  bodyStrong: { fontFamily: font.semibold, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  amount: {
    fontFamily: font.semibold,
    fontSize: 16,
    lineHeight: 24,
    fontVariant: ["tabular-nums"],
  },
  label: { fontFamily: font.semibold, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: font.regular, fontSize: 12, lineHeight: 16 },
} satisfies Record<string, TextStyle>;

export const size = {
  touch: 48,
  field: 56,
  button: 56,
  chip: 44,
  heroInput: 72,
  row: 56,
  activityRow: 72,
  icon: 20,
  iconCircle: 40,
  navIcon: 24,
  ring: 200,
  ringStroke: 14,
} as const;

export const NAV_HEIGHT = 64;
export const TOUCH_TARGET = size.touch;

export const light = {
  brand: "#12306B",
  onBrand: "#FFFFFF",
  onBrandSecondary: "rgba(255,255,255,0.82)",
  canvas: "#F3F5FA",
  surface: "#FFFFFF",
  surfaceMuted: "#EAEEF6",
  hairline: "#E2E7F0",
  hairlineStrong: "#C9D1E0",
  ink: "#0E1B3D",
  inkSecondary: "#4A5878",
  inkTertiary: "#5F6C8A",
  accent: "#F5B71A",
  accentSoft: "#FFF3D1",
  warning: "#B45309",
  track: "#E3E8F2",
  ripple: "rgba(18,48,107,0.10)",
  scrim: "rgba(15,23,42,0.38)",
} as const;

export const dark = {
  brand: "#0F2557",
  onBrand: "#FFFFFF",
  onBrandSecondary: "rgba(255,255,255,0.80)",
  canvas: "#0A1226",
  surface: "#121C36",
  surfaceMuted: "#1A2644",
  hairline: "#233153",
  hairlineStrong: "#34456F",
  ink: "#F2F5FC",
  inkSecondary: "#B6C0D8",
  inkTertiary: "#94A0BD",
  accent: "#F5B71A",
  accentSoft: "#3A2F10",
  warning: "#F2A65A",
  track: "#1F2C4D",
  ripple: "rgba(255,255,255,0.10)",
  scrim: "rgba(0,0,0,0.55)",
} as const;

export type Colors = { [K in keyof typeof light]: string };
