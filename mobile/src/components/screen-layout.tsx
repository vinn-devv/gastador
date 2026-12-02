import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/hooks/use-theme";
import { SHEET_GAP } from "@/constants/layout";

type ScreenLayoutProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
  onBack?: () => void;
  stackScreen?: boolean;
  insetSheet?: boolean;
  headerAccessory?: ReactNode;
};

export function ScreenLayout({ title, subtitle, children, onBack, insetSheet = false, headerAccessory }: ScreenLayoutProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  return (
    <View style={[styles.screen, { backgroundColor: theme.primary }]}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerText}>
          {onBack ? (
            <View style={styles.titleRow}>
              <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={10} style={styles.backButton}>
                <SymbolView name={{ ios: "chevron.left", android: "arrow_back", web: "arrow_back" }} tintColor={theme.onPrimary} size={20} />
              </Pressable>
              <ScreenTitle>{title}</ScreenTitle>
            </View>
          ) : <ScreenTitle>{title}</ScreenTitle>}
          <ScreenSubtitle>{subtitle}</ScreenSubtitle>
        </View>
      </View>
      {headerAccessory ? <View style={styles.headerAccessory}>{headerAccessory}</View> : null}
      <View style={[styles.sheet, insetSheet && styles.insetSheet]}>{children}</View>
    </View>
  );
}

function ScreenTitle({ children }: { children: string }) {
  return <TextBase kind="title">{children}</TextBase>;
}

function ScreenSubtitle({ children }: { children: string }) {
  return <TextBase kind="subtitle">{children}</TextBase>;
}

function TextBase({ children, kind }: { children: string; kind: "title" | "subtitle" }) {
  return <Text style={kind === "title" ? styles.title : styles.subtitle}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden" },
  header: { paddingHorizontal: 24, paddingBottom: 18 },
  headerText: { gap: 4 },
  titleRow: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 10 },
  backButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", marginLeft: -8 },
  title: { color: "#FFFFFF", fontFamily: "IBMPlexSans_800ExtraBold", fontSize: 30, lineHeight: 38 },
  subtitle: { color: "#FFFFFF", fontFamily: "IBMPlexSans_600SemiBold", fontSize: 14, lineHeight: 20 },
  headerAccessory: { paddingHorizontal: 22, paddingBottom: 12 },
  insetSheet: { marginHorizontal: 16, marginBottom: SHEET_GAP, borderRadius: 28 },
  sheet: {
    flex: 1,
    minHeight: 0,
    marginHorizontal: 0,
    marginBottom: 0,
    paddingTop: 16,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: "hidden",
  },
});
