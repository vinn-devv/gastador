import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AppText } from "./AppText";

type Props = {
  title: string;
  meta: string;
  amount: string;
  icon: ReactNode;
  onPress?: () => void;
};

export function ActivityRow({ title, meta, amount, icon, onPress }: Props) {
  const { colors } = useTheme();
  const content = (
    <View
      style={{
        minHeight: 72,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      }}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: colors.surfaceMuted,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>{title}</AppText>
        <AppText variant="caption" tone="tertiary" numberOfLines={1}>{meta}</AppText>
      </View>
      <AppText variant="amount" numberOfLines={1} style={{ flexShrink: 1, maxWidth: "48%", textAlign: "right" }}>
        {amount}
      </AppText>
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${meta}, ${amount}`}
      android_ripple={{ color: colors.ripple }}
    >
      {content}
    </Pressable>
  );
}
