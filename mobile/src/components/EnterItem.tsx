import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Animated, View } from "react-native";
import { motion } from "@/theme/motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = { index: number; children: ReactNode };

export function EnterItem({ index, children }: Props) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: motion.enter,
      delay: Math.min(index, 7) * motion.stagger,
      easing: motion.easeOut,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, index, progress]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [{
          translateY: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [reduced ? 0 : 8, 0],
          }),
        }],
      }}
    >
      {children}
    </Animated.View>
  );
}
