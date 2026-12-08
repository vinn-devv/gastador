import { ReactNode, useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { motion } from "@/theme/motion";
import { size as dimensions } from "@/theme/tokens";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Props = {
  progress: number;
  trackColor: string;
  color: string;
  pulse?: boolean;
  size?: number;
  stroke?: number;
  children?: ReactNode;
};

export function ProgressRing({
  progress,
  trackColor,
  color,
  pulse = false,
  size = dimensions.ring,
  stroke = dimensions.ringStroke,
  children,
}: Props) {
  const reduced = useReducedMotion();
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(Math.max(progress, 0), 1);
  const center = size / 2;
  const [sweep] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduced) {
      sweep.setValue(clamped);
      return;
    }
    const animation = Animated.timing(sweep, {
      toValue: clamped,
      duration: motion.ring,
      easing: motion.easeOut,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [clamped, reduced, sweep]);

  useEffect(() => {
    if (!pulse || reduced) return;
    const animation = Animated.sequence([
      Animated.timing(scale, {
        toValue: 1.03,
        duration: 300,
        easing: motion.easeOut,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 300,
        easing: motion.easeIn,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [pulse, reduced, scale]);

  const offset = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
        alignSelf: "center",
        transform: [{ scale }],
      }}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={trackColor}
          strokeWidth={stroke}
          fill="none"
        />
        <AnimatedCircle
          cx={center}
          cy={center}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={offset}
          rotation={-90}
          origin={`${center}, ${center}`}
          opacity={clamped > 0 ? 1 : 0}
        />
      </Svg>
      {children}
    </Animated.View>
  );
}
