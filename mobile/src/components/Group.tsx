import { Children, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AppText } from "./AppText";

export function Group({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const items = Children.toArray(children);

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.md, overflow: "hidden" }}>
      {items.map((child, index) => (
        <View key={index}>
          {index > 0 ? <View style={[styles.divider, { backgroundColor: colors.hairline }]} /> : null}
          {child}
        </View>
      ))}
    </View>
  );
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <AppText
          variant="caption"
          tone="tertiary"
          style={{ textTransform: "uppercase", letterSpacing: 0.8, paddingHorizontal: space.xs }}
          accessibilityRole="header"
        >
          {title}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: space.lg,
  },
});
