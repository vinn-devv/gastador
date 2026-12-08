import { Text, type TextProps } from "react-native";
import { type } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";

type Variant = keyof typeof type;
type Tone = "primary" | "secondary" | "tertiary" | "onBrand" | "onBrandSecondary";

type Props = TextProps & {
  variant?: Variant;
  tone?: Tone;
};

export function AppText({ variant = "body", tone = "primary", style, ...rest }: Props) {
  const { colors } = useTheme();
  const color = {
    primary: colors.ink,
    secondary: colors.inkSecondary,
    tertiary: colors.inkTertiary,
    onBrand: colors.onBrand,
    onBrandSecondary: colors.onBrandSecondary,
  }[tone];

  return <Text {...rest} style={[type[variant], { color }, style]} />;
}
