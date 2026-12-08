import { Text, type TextProps } from "react-native";
import * as tokens from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";

const textStyles = tokens.type;

type Variant = keyof typeof textStyles;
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

  return <Text {...rest} style={[textStyles[variant], { color }, style]} />;
}
