import { ActivityIndicator, Pressable } from "react-native";
import { radius, size } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AppText } from "./AppText";

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
};

export function Button({ label, onPress, disabled, loading }: Props) {
  const { colors } = useTheme();
  const inactive = Boolean(disabled || loading);

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      android_ripple={{ color: colors.ripple }}
      style={({ pressed }) => ({
        minHeight: size.button,
        borderRadius: radius.md,
        backgroundColor: colors.brand,
        alignItems: "center",
        justifyContent: "center",
        opacity: inactive ? 0.4 : pressed ? 0.9 : 1,
        overflow: "hidden",
      })}
    >
      {loading ? (
        <ActivityIndicator color={colors.onBrand} />
      ) : (
        <AppText variant="bodyStrong" tone="onBrand">
          {label}
        </AppText>
      )}
    </Pressable>
  );
}
