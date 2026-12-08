import { useTheme as useAppTheme } from "@/theme/useTheme";

export function useTheme() {
  const { colors, scheme } = useAppTheme();
  const dark = scheme === "dark";

  return {
    scheme,
    text: colors.ink,
    background: colors.canvas,
    backgroundElement: colors.surface,
    backgroundSelected: colors.surfaceMuted,
    textSecondary: colors.inkSecondary,
    surface: colors.surface,
    sunken: colors.track,
    line: colors.hairline,
    muted: colors.inkTertiary,
    primary: colors.brand,
    onPrimary: colors.onBrand,
    primarySoft: colors.surfaceMuted,
    navy: colors.brand,
    balanceEnd: colors.brand,
    mint: colors.accent,
    teal: colors.accent,
    tealSoft: colors.accentSoft,
    warning: colors.warning,
    warningSoft: colors.accentSoft,
    danger: dark ? "#F87171" : "#B91C1C",
    dangerSoft: dark ? "#3F1D28" : "#FBE9E5",
    accent: colors.accent,
    orange: colors.accent,
    onAccent: colors.ink,
    scrim: colors.scrim,
  };
}
