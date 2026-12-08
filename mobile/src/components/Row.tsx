import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { size, space } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AppText } from "./AppText";

type Props = {
  label: string;
  hint?: string;
  value?: string;
  icon?: ReactNode;
  right?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
};

export function Row({ label, hint, value, icon, right, chevron, onPress }: Props) {
  const { colors } = useTheme();

  const content = (
    <View
      style={{
        minHeight: space.xxxl + space.sm,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      }}
    >
      {icon ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{icon}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="bodyStrong">{label}</AppText>
        {hint ? <AppText variant="caption" tone="tertiary">{hint}</AppText> : null}
      </View>
      {value ? (
        <AppText
          variant="amount"
          tone="secondary"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          style={{ flexShrink: 1, maxWidth: "55%", textAlign: "right" }}
        >
          {value}
        </AppText>
      ) : null}
      {right}
      {chevron ? <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={18} tintColor={colors.inkTertiary} /> : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      android_ripple={{ color: colors.ripple }}
    >
      {content}
    </Pressable>
  );
}
