import { Tabs, useRouter } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { ThemedText } from "@/components/themed-text";
import { SHEET_GAP } from "@/constants/layout";
import type { TabParamList } from "@/types/navigation";
import { NAV_HEIGHT, radius, size, space, type as typography } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";

type TabState = { index: number; routes: { key: string; name: string }[] };
type TabBarNavigation = {
  emitter: {
    emit: (event: { type: "tabPress"; target: string; canPreventDefault: true }) => { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
};
type TabDescriptors = Record<string, { options: {
  title?: string;
  tabBarAccessibilityLabel?: string;
  tabBarIcon?: (props: { focused: boolean; color: string; size: number }) => ReactNode;
} }>;

const VISIBLE_TABS: (keyof TabParamList)[] = ["index", "activity", "insights", "settings"];
const DOCK_SIDE_INSET = 8;

function WalletTabItem({ focused, label, icon, onPress, accessibilityLabel }: { focused: boolean; label: string; icon: ReactNode; onPress: () => void; accessibilityLabel: string }) {
  const { colors } = useTheme();
  const color = focused ? colors.brand : colors.inkTertiary;
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={accessibilityLabel} accessibilityState={focused ? { selected: true } : {}} hitSlop={8} onPress={onPress} style={styles.tab}>
      <View style={{ alignItems: "center", justifyContent: "center" }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{icon}</View>
        <ThemedText style={[styles.tabLabel, { color, fontFamily: focused ? "IBMPlexSans_700Bold" : "IBMPlexSans_600SemiBold" }]}>{label}</ThemedText>
      </View>
    </Pressable>
  );
}
function WalletTabBar({ state, descriptors, emitter, navigateToTab }: { state: TabState; descriptors: TabDescriptors } & TabBarNavigation) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => {
      setKeyboardVisible(true);
      setMenuOpen(false);

    });
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const safeBottom = Math.max(insets.bottom, SHEET_GAP);
  const safeExtra = safeBottom - SHEET_GAP;
  const dockHeight = NAV_HEIGHT + safeExtra;

  const openMenu = useCallback(() => {
    if (menuOpen) return;
    setMenuOpen(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [menuOpen]);

  const closeMenu = useCallback((afterClose?: () => void) => {
    setMenuOpen(false);
    afterClose?.();
  }, []);

  const chooseAction = useCallback((route: "/scan" | "/new-expense" | "/new-cycle") => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    closeMenu(() => router.push(route));
  }, [closeMenu, router]);

  const visibleRoutes = state.routes.filter((route) => VISIBLE_TABS.includes(route.name as (typeof VISIBLE_TABS)[number]));
  if (keyboardVisible) return null;

  return (
    <View pointerEvents="box-none" style={[styles.host, { height: NAV_HEIGHT + safeBottom }]}>
      {menuOpen ? (
        <>
          <View pointerEvents="none" style={[styles.dimLayer, { top: -height + dockHeight, bottom: -dockHeight, backgroundColor: colors.scrim }]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Close add expense menu" onPress={() => closeMenu()} style={[styles.dismissLayer, { top: -height + dockHeight, bottom: -dockHeight }]} />
          <View pointerEvents="box-none" style={[styles.menuStack, { bottom: insets.bottom + 104 }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Scan QR" onPress={() => chooseAction("/scan")} style={[styles.menuPill, { backgroundColor: colors.surface }]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SymbolView name={{ ios: "qrcode", android: "qr_code", web: "qr_code" }} size={size.icon} tintColor={colors.brand} /></View>
              <ThemedText style={[styles.menuText, { color: colors.brand }]}>Scan QR</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Add expense" onPress={() => chooseAction("/new-expense")} style={styles.menuPill}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SymbolView name={{ ios: "receipt", android: "receipt_long", web: "receipt_long" }} size={size.icon} tintColor={colors.brand} /></View>
              <ThemedText style={styles.menuText}>Add expense</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Add allowance" onPress={() => chooseAction("/new-cycle")} style={styles.menuPill}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SymbolView name={{ ios: "wallet.bifold", android: "account_balance_wallet", web: "account_balance_wallet" }} size={size.icon} tintColor={colors.brand} /></View>
              <ThemedText style={styles.menuText}>Add allowance</ThemedText>
            </Pressable>
          </View>
        </>
      ) : null}

      <View style={[styles.dock, { bottom: SHEET_GAP, height: dockHeight }]}>
        <View style={[styles.barSurface, { height: dockHeight, backgroundColor: colors.surface, borderTopColor: colors.hairline }]}>
          <View style={[styles.tabsRow, { bottom: safeExtra }]}>
            {visibleRoutes.slice(0, 2).map((route) => {
              const focused = state.routes[state.index]?.key === route.key;
              const options = descriptors[route.key]?.options;
              const label = options?.title ?? route.name;
              return (
                <WalletTabItem
                  key={route.key}
                  focused={focused}
                  label={label}
                  accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
                  icon={options?.tabBarIcon?.({ focused, color: focused ? colors.brand : colors.inkTertiary, size: size.navIcon })}
                  onPress={() => {
                    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                    if (!focused && !event.defaultPrevented) {
                      navigateToTab(route.key);
                    }
                  }}
                />
              );
            })}
            <View style={styles.centerSlot} />
            {visibleRoutes.slice(2).map((route) => {
              const focused = state.routes[state.index]?.key === route.key;
              const options = descriptors[route.key]?.options;
              const label = options?.title ?? route.name;
              return (
                <WalletTabItem
                  key={route.key}
                  focused={focused}
                  label={label}
                  accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
                  icon={options?.tabBarIcon?.({ focused, color: focused ? "#12306B" : "#64748B", size: 24 })}
                  onPress={() => {
                    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                    if (!focused && !event.defaultPrevented) {
                      navigateToTab(route.key);
                    }
                  }}
                />
              );
            })}
          </View>
        </View>
      </View>

      <View pointerEvents="box-none" style={[styles.scanButtonWrap, { bottom: safeBottom + 28 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add expense"
          accessibilityHint="Opens actions for adding an expense or allowance."
          accessibilityState={{ expanded: menuOpen }}
          onPress={() => menuOpen ? closeMenu() : openMenu()}
          android_ripple={{ color: colors.ripple, borderless: true }}
          style={({ pressed }) => [styles.scanButton, { backgroundColor: colors.accent, shadowColor: colors.brand }, pressed && styles.scanButtonPressed]}
        >
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SymbolView name={{ ios: "plus", android: "add", web: "add" }} size={size.navIcon + space.xs} tintColor={colors.ink} /></View>
        </Pressable>
      </View>
    </View>
  );
}

export default function AppTabs() {
  return (
    <Tabs tabBar={(props) => <WalletTabBar {...props} />} screenOptions={{ headerShown: false, animation: "fade" }}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ focused, color, size }) => <SymbolView name={{ ios: "house", android: "home", web: "home" }} size={size} tintColor={color} /> }} />
      <Tabs.Screen name="activity" options={{ title: "Activity", tabBarIcon: ({ focused, color, size }) => <SymbolView name={{ ios: "list.bullet", android: "format_list_bulleted", web: "format_list_bulleted" }} size={size} tintColor={color} /> }} />
      <Tabs.Screen name="insights" options={{ title: "Insights", tabBarIcon: ({ focused, color, size }) => <SymbolView name={{ ios: "chart.pie", android: "pie_chart", web: "pie_chart" }} size={size} tintColor={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: ({ focused, color, size }) => <SymbolView name={{ ios: "gearshape", android: "settings", web: "settings" }} size={size} tintColor={color} /> }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 100, overflow: "visible" },
  dimLayer: { position: "absolute", left: 0, right: 0, zIndex: 0 },
  dismissLayer: { position: "absolute", left: 0, right: 0, zIndex: 1 },
  menuStack: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: space.sm, zIndex: 4 },
  menuPill: { minWidth: 184, minHeight: size.touch, paddingHorizontal: space.lg, borderRadius: radius.full, flexDirection: "row", alignItems: "center", gap: space.md },
  menuText: { fontFamily: "IBMPlexSans_700Bold", fontSize: typography.label.fontSize },
  dock: { position: "absolute", left: DOCK_SIDE_INSET, right: DOCK_SIDE_INSET, height: NAV_HEIGHT, paddingBottom: 0, backgroundColor: "transparent", zIndex: 2 },
  barSurface: { width: "100%", borderTopWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  tabsRow: { position: "absolute", left: 0, right: 0, height: NAV_HEIGHT, paddingHorizontal: space.sm, flexDirection: "row", alignItems: "center", justifyContent: "space-around" },
  tab: { flex: 1, minWidth: 0, minHeight: size.touch, alignItems: "center", justifyContent: "center", paddingTop: space.xs },
  tabLabel: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: typography.caption.fontSize, lineHeight: typography.caption.lineHeight, marginTop: space.xs },
  centerSlot: { flex: 1, minWidth: 0, height: size.touch },
  scanButtonWrap: { position: "absolute", left: 0, right: 0, alignItems: "center", width: "100%", height: size.button, zIndex: 5, elevation: 8 },
  scanButton: { width: size.button, height: size.button, borderRadius: radius.full, alignItems: "center", justifyContent: "center", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6, elevation: 6 },
  scanButtonPressed: { opacity: 0.88 },
});
