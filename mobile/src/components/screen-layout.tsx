import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { Screen } from "@/components/Screen";
import { useTheme } from "@/hooks/use-theme";
import { SHEET_GAP } from "@/constants/layout";
import { radius, space } from "@/theme/tokens";

type ScreenLayoutProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
  onBack?: () => void;
  stackScreen?: boolean;
  insetSheet?: boolean;
  headerAccessory?: ReactNode;
};

export function ScreenLayout({
  title,
  subtitle,
  children,
  onBack,
  insetSheet = false,
  headerAccessory,
}: ScreenLayoutProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  return (
    <View style={[styles.screen, { backgroundColor: theme.primary }]}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + space.md }]}>
        <View style={styles.headerText}>
          {onBack ? (
            <View style={styles.titleRow}>
              <Pressable
                onPress={onBack}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                hitSlop={10}
                style={styles.backButton}
              >
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SymbolView name={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }} size={20} tintColor={theme.onPrimary} /></View>
              </Pressable>
              <ScreenTitle>{title}</ScreenTitle>
            </View>
          ) : (
            <ScreenTitle>{title}</ScreenTitle>
          )}
          <ScreenSubtitle>{subtitle}</ScreenSubtitle>
        </View>
      </View>
      {headerAccessory ? (
        <View style={styles.headerAccessory}>{headerAccessory}</View>
      ) : null}
      <View
        style={[
          styles.sheet,
          { backgroundColor: theme.background },
          insetSheet && styles.insetSheet,
        ]}
      >
        <Screen
          scroll={false}
          withNav={false}
          contentContainerStyle={{
            paddingHorizontal: 0,
            paddingTop: 0,
            paddingBottom: 0,
            gap: 0,
          }}
        >
          {children}
        </Screen>
      </View>
    </View>
  );
}

function ScreenTitle({ children }: { children: string }) {
  return <AppText variant="title" tone="onBrand">{children}</AppText>;
}

function ScreenSubtitle({ children }: { children: string }) {
  return <AppText variant="body" tone="onBrandSecondary">{children}</AppText>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden" },
  header: { paddingHorizontal: space.xl, paddingBottom: space.lg },
  headerText: { gap: space.xs },
  titleRow: { minHeight: space.xxxl, flexDirection: "row", alignItems: "center", gap: space.sm },
  backButton: { width: space.xxxl, height: space.xxxl, alignItems: "center", justifyContent: "center", marginLeft: -space.sm },
  headerAccessory: { paddingHorizontal: space.xl, paddingBottom: space.md },
  insetSheet: { marginHorizontal: space.lg, marginBottom: SHEET_GAP, borderRadius: radius.sheet },
  sheet: {
    flex: 1,
    minHeight: 0,
    marginHorizontal: 0,
    marginBottom: 0,
    paddingTop: space.lg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderBottomLeftRadius: radius.sheet,
    borderBottomRightRadius: radius.sheet,
    overflow: "hidden",
  },
});
