import { useEffect, useState } from "react";
import { Animated, type TextProps } from "react-native";
import { motion } from "@/theme/motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { AppText } from "./AppText";

type Props = Omit<TextProps, "children"> & {
  value: number;
  format: (value: number) => string;
  variant?: "display" | "title" | "heading";
  tone?: "primary" | "onBrand";
};

export function AnimatedAmount({
  value,
  format,
  variant = "display",
  tone = "onBrand",
  ...rest
}: Props) {
  const reduced = useReducedMotion();
  const [animated] = useState(() => new Animated.Value(value));
  const [shown, setShown] = useState(value);
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    const listener = animated.addListener(({ value: current }) => setShown(current));
    return () => animated.removeListener(listener);
  }, [animated]);

  useEffect(() => {
    if (!hasMounted) {
      setHasMounted(true);
      animated.setValue(value);
      setShown(value);
      return;
    }
    if (reduced) {
      animated.setValue(value);
      setShown(value);
      return;
    }
    const animation = Animated.timing(animated, {
      toValue: value,
      duration: motion.number,
      easing: motion.easeOut,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [value, reduced, animated, hasMounted]);

  return (
    <AppText
      {...rest}
      variant={variant}
      tone={tone}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
    >
      {format(Math.round(shown))}
    </AppText>
  );
}
