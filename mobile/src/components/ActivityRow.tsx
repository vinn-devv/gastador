import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Animated, Pressable, View } from "react-native";
import { size, space } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { AppText } from "./AppText";

type Props = {
  title: string;
  meta: string;
  amount: string;
  icon: ReactNode;
  onPress?: () => void;
  highlighted?: boolean;
};

export function ActivityRow({
  title,
  meta,
  amount,
  icon,
  onPress,
  highlighted = false,
}: Props) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [flash] = useState(() => new Animated.Value(highlighted && !reduced ? 1 : 0));

  useEffect(() => {
    if (!highlighted || reduced) {
      flash.setValue(0);
      return;
    }
    flash.setValue(1);
    const animation = Animated.timing(flash, {
      toValue: 0,
      duration: 1200,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [highlighted, reduced, flash]);

  const backgroundColor = flash.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.surface, colors.accentSoft],
  });

  const content = (
    <Animated.View
      style={{
        minHeight: size.activityRow,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        backgroundColor,
      }}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: size.iconCircle,
          height: size.iconCircle,
          borderRadius: size.iconCircle / 2,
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
      <AppText variant="amount" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flexShrink: 1, maxWidth: "48%", textAlign: "right" }}>
        {amount}
      </AppText>
    </Animated.View>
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
