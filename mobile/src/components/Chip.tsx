import { Pressable } from "react-native";
import { radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AppText } from "./AppText";

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

export function Chip({ label, selected, onPress }: Props) {
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        minHeight: 44,
        paddingHorizontal: space.lg,
        borderRadius: radius.full,
        borderWidth: 1.5,
        justifyContent: "center",
        backgroundColor: selected ? colors.brand : colors.surface,
        borderColor: selected ? colors.brand : colors.hairlineStrong,
      }}
    >
      <AppText variant="label" tone={selected ? "onBrand" : "primary"}>
        {label}
      </AppText>
    </Pressable>
  );
}
