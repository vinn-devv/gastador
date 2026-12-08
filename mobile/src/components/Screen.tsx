import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NAV_HEIGHT, space } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";

type Props = {
  children: ReactNode;
  footer?: ReactNode;
  withNav?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  scrollStyle?: StyleProp<ViewStyle>;
  keyboardAvoiding?: boolean;
  keyboardShouldPersistTaps?: ScrollViewProps["keyboardShouldPersistTaps"];
  scrollEnabled?: boolean;
  scroll?: boolean;
};

export function Screen({
  children,
  footer,
  withNav = true,
  contentContainerStyle,
  scrollStyle,
  keyboardAvoiding = false,
  keyboardShouldPersistTaps = "handled",
  scrollEnabled = true,
  scroll = true,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const bottomPadding = footer
    ? space.lg
    : withNav
      ? NAV_HEIGHT + insets.bottom + space.xxxl
      : insets.bottom + space.xl;

  const scrollContentStyle = [
    {
      paddingHorizontal: space.xl,
      paddingTop: space.xl,
      paddingBottom: bottomPadding,
      gap: space.xl,
    },
    contentContainerStyle,
  ];

  const body = scroll ? (
    <ScrollView
      style={[styles.scroll, scrollStyle]}
      contentContainerStyle={scrollContentStyle}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      scrollEnabled={scrollEnabled}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.scroll, scrollStyle, scrollContentStyle]}>
      {children}
    </View>
  );

  const content = (
    <View style={[styles.root, { backgroundColor: colors.canvas }]}>
      {body}
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              paddingHorizontal: space.xl,
              paddingTop: space.md,
              paddingBottom: Math.max(insets.bottom, space.lg),
              backgroundColor: colors.canvas,
              borderTopColor: colors.hairline,
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );

  if (!keyboardAvoiding) return content;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {content}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  scroll: { flex: 1 },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
