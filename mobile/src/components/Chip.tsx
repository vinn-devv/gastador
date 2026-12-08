import { useEffect, useState } from "react";
import { Animated, Pressable } from "react-native";
import { font, radius, size, space } from "@/theme/tokens";
import { motion } from "@/theme/motion";
import { useTheme } from "@/theme/useTheme";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

export function Chip({ label, selected, onPress }: Props) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(selected ? 1 : 0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: selected ? 1 : 0,
      duration: reduced ? 0 : motion.chip,
      easing: motion.easeOut,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [selected, reduced, progress]);

  const backgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.surface, colors.brand],
  });
  const borderColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.hairlineStrong, colors.brand],
  });
  const color = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.ink, colors.onBrand],
  });

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Animated.View
        style={{
          minHeight: size.chip,
          paddingHorizontal: space.lg,
          borderRadius: radius.full,
          borderWidth: 1.5,
          justifyContent: "center",
          backgroundColor,
          borderColor,
        }}
      >
        <Animated.Text
          style={{
            fontFamily: font.semibold,
            fontSize: 14,
            lineHeight: 20,
            color,
          }}
        >
          {label}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
}
