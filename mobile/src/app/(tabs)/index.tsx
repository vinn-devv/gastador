import { BlurView } from "expo-blur";
import {
  useCallback,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { SymbolView } from "expo-symbols";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Animated as RNAnimated,
  Easing as RNEasing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Reanimated, {
  Easing,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeOutLeft,
  FadeOutRight,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, FeGaussianBlur, Filter, G, LinearGradient, Path, Stop } from "react-native-svg";

import { ThemedText } from "@/components/themed-text";
import { Group } from "@/components/Group";
import { useAppAlert } from "@/components/app-alert";
import {
  consumeCycleReviewNotice,
  getAllTransactions,
  getIncomeEntries,
  getCycles,
  getRecentTransactions,
  getSettings,
  type RecentTransaction,
} from "@/data/repository";
import {
  pickCurrentCycle,
  summarizeCycle,
  type CycleSummary,
} from "@/domain/allowance";
import { formatDateWithPreference, formatTime, manilaToday } from "@/domain/dates";
import { formatMoneyWithPreferences } from "@/domain/money";
import { DEFAULT_PREFERENCES, type AppSettings } from "@/domain/types";
import { SHEET_GAP } from "@/constants/layout";
import { TOUCH_TARGET } from "@/theme/tokens";

type Dashboard = {
  summary: CycleSummary;
  cycleName: string;
  startDate: string;
  endDate: string;
};

type WalletSymbolName = ComponentProps<typeof SymbolView>["name"];

const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

const TH = 56;
const R = 24;
const SR = 40;
const C = 28;
const SVG_PAD = 16;
const RING_SIZE = 220;
const RING_STROKE = 14;
const RING_RADIUS = (RING_SIZE - RING_STROKE - 24) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function buildPath(p: number, W: number, H: number) {
  "worklet";
  const q = Math.min(1, Math.max(0, p));
  const top = SVG_PAD;
  const tabBottom = top + TH;
  const half = W / 2;
  const x = q * half;
  const leftFlare = R * q;
  const rightFlare = R * (1 - q);
  const leftShoulder = SR * q;
  const rightShoulder = SR * (1 - q);
  const bottom = Math.max(tabBottom + 80, H);
  const bottomRadius = 24;
  const tabRadius = C;
  return [
    "M 0 " + (bottom - bottomRadius),
    "L 0 " + (tabBottom + leftShoulder),
    "C 0 " +
      (tabBottom + leftShoulder * 0.42) +
      " " +
      leftShoulder * 0.48 +
      " " +
      tabBottom +
      " " +
      leftShoulder +
      " " +
      tabBottom,
    "L " + (x - leftFlare) + " " + tabBottom,
    "C " +
      (x - leftFlare * 0.34) +
      " " +
      tabBottom +
      " " +
      x +
      " " +
      (tabBottom - leftFlare * 0.34) +
      " " +
      x +
      " " +
      (tabBottom - leftFlare),
    "L " + x + " " + (top + tabRadius),
    "C " +
      x +
      " " +
      (top + tabRadius * 0.42) +
      " " +
      (x + tabRadius * 0.42) +
      " " +
      top +
      " " +
      (x + tabRadius) +
      " " +
      top,
    "L " + (x + half - tabRadius) + " " + top,
    "C " +
      (x + half - tabRadius * 0.42) +
      " " +
      top +
      " " +
      (x + half) +
      " " +
      (top + tabRadius * 0.42) +
      " " +
      (x + half) +
      " " +
      (top + tabRadius),
    "L " + (x + half) + " " + (tabBottom - rightFlare),
    "C " +
      (x + half) +
      " " +
      (tabBottom - rightFlare * 0.34) +
      " " +
      (x + half + rightFlare * 0.34) +
      " " +
      tabBottom +
      " " +
      (x + half + rightFlare) +
      " " +
      tabBottom,
    "L " + (W - rightShoulder) + " " + tabBottom,
    "C " +
      (W - rightShoulder * 0.48) +
      " " +
      tabBottom +
      " " +
      W +
      " " +
      (tabBottom + rightShoulder * 0.42) +
      " " +
      W +
      " " +
      (tabBottom + rightShoulder),
    "L " + W + " " + (bottom - bottomRadius),
    "C " +
      W +
      " " +
      (bottom - bottomRadius * 0.42) +
      " " +
      (W - bottomRadius * 0.42) +
      " " +
      bottom +
      " " +
      (W - bottomRadius) +
      " " +
      bottom,
    "L " + bottomRadius + " " + bottom,
    "C " +
      bottomRadius * 0.42 +
      " " +
      bottom +
      " 0 " +
      (bottom - bottomRadius * 0.42) +
      " 0 " +
      (bottom - bottomRadius),
    "Z",
  ].join(" ");
}
function categorySymbol(category: string): WalletSymbolName {
  const value = category.toLowerCase();
  if (value.includes("food"))
    return { ios: "fork.knife", android: "restaurant", web: "restaurant" };
  if (value.includes("transport"))
    return { ios: "bus", android: "directions_bus", web: "directions_bus" };
  if (value.includes("school"))
    return { ios: "book", android: "school", web: "school" };
  if (value.includes("bill"))
    return { ios: "receipt", android: "receipt_long", web: "receipt_long" };
  if (value.includes("personal"))
    return { ios: "person", android: "person", web: "person" };
  return {
    ios: "wallet.pass",
    android: "account_balance_wallet",
    web: "account_balance_wallet",
  };
}

function StaggeredRow({
  index,
  children,
}: {
  index: number;
  children: ReactNode;
}) {
  return (
    <Reanimated.View entering={FadeInDown.duration(240).delay(index * 50)}>
      {children}
    </Reanimated.View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const showAlert = useAppAlert();
  const routeParams = useLocalSearchParams<{ panel?: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [transactions, setTransactions] = useState<RecentTransaction[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [balanceRevealed, setBalanceRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sheetTab, setSheetTab] = useState<"activity" | "insight">("activity");
  const [contentDirection, setContentDirection] = useState<1 | -1>(1);
  const progress = useSharedValue(0);
  const stageWidth = width;
  const sheetInset = 8;
  const sheetWidth = Math.max(0, stageWidth - sheetInset * 2);
  const sheetBackgroundInset = 8;
  const sheetBackgroundWidth = Math.max(0, sheetWidth - sheetBackgroundInset * 2);
  const [stageHeight, setStageHeight] = useState(0);
  const [insightViewportHeight, setInsightViewportHeight] = useState(0);
  const animatedPathProps = useAnimatedProps(() => ({
    d: buildPath(progress.value, sheetBackgroundWidth, stageHeight - SHEET_GAP - 8),
  }));
  const activityLabelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(
      progress.value,
      [0, 1],
      ["#1E3A8A", "#FFFFFF"],
    ),
  }));
  const insightLabelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(
      progress.value,
      [0, 1],
      ["#FFFFFF", "#1E3A8A"],
    ),
  }));
  const [sheetEntrance] = useState(() => new RNAnimated.Value(0));

  const [balanceProgress] = useState(() => new RNAnimated.Value(0));
  const [balanceLabelOpacity] = useState(() => new RNAnimated.Value(0));
  const [animatedRemaining, setAnimatedRemaining] = useState(0);
  const ringProgress = useSharedValue(0);
  const glowPulse = useSharedValue(0.58);
  const ringAnimatedProps = useAnimatedProps(() => {
    const raw = Math.max(0, Math.min(1, ringProgress.value));
    return { strokeDashoffset: RING_CIRCUMFERENCE * (1 - raw) };
  });
  const glowAnimatedProps = useAnimatedProps(() => {
    const raw = Math.max(0, Math.min(1, ringProgress.value));
    return {
      strokeDashoffset: RING_CIRCUMFERENCE * (1 - raw),
      opacity: glowPulse.value,
    };
  });


  useEffect(() => {
    RNAnimated.spring(sheetEntrance, {
      toValue: 1,
      damping: 19,
      stiffness: 115,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
    return () => {
      sheetEntrance.stopAnimation();
    };
  }, [sheetEntrance]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        setLoading(true);
        setLoadError(false);
        try {
          // Read through the shared SQLite connection sequentially. If the screen
          // loses focus while a read is pending, stop before starting another one.
          const recent = await getRecentTransactions(db);
          if (!active) return;
          const cycles = await getCycles(db);
          if (!active) return;
          const allTransactions = await getAllTransactions(db);
          if (!active) return;
          const appSettings = await getSettings(db);
          if (!active) return;
          const incomeEntries = await getIncomeEntries(db);
          if (!active) return;
          const reviewNotice = await consumeCycleReviewNotice(db);
          if (!active) return;
          if (active && reviewNotice) showAlert(
            "Allowance cycles need review",
            "Some allowance dates overlap after date normalization. Open Allowance management to review the flagged cycles.",
            [{ text: "Open Allowance management", onPress: () => router.navigate("/allowance") }, { text: "Later" }],
          );
          const current = pickCurrentCycle(cycles, manilaToday());
          if (!active) return;
          setTransactions(recent);
          setSettings(appSettings);
          setDashboard(
            current
              ? {
                  summary: summarizeCycle(
                    current.cycle,
                    allTransactions,
                    manilaToday(),
                    incomeEntries,
                  ),
                  cycleName: current.cycle.name,
                  startDate: current.cycle.startDate,
                  endDate: current.cycle.endDate,
                }
              : null,
          );
        } catch (error) {
          // A focus cleanup can dispose the provider connection while a read is
          // in flight. Ignore that stale result; only report errors for this screen.
          if (!active) return;
          console.error("Failed to load Gastador dashboard:", error);
          setLoadError(true);
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [db, router]),
  );

  const currency = settings?.currency ?? "PHP";
  const displayMoney = (amount: number) => formatMoneyWithPreferences(amount, currency, settings?.preferences ?? DEFAULT_PREFERENCES);
  const displayDate = (date: string) => formatDateWithPreference(date, settings?.preferences.dateFormat ?? "DMMM");
  const cyclePeriodLabel = dashboard
    ? `${displayDate(dashboard.startDate)} – ${displayDate(dashboard.endDate)}`
    : "Set up an allowance to start tracking";
  const summary = dashboard?.summary;
  const remaining = summary?.remainingCentavos ?? 0;
  const displayRemaining = Math.max(0, remaining);
  const spendable = summary?.spendableCentavos ?? 0;
  const rawSpentPercent =
    spendable > 0 ? Math.max(0, (summary!.spentCentavos / spendable) * 100) : 0;
  const isOverspent = remaining < 0;
  const spentPercent = isOverspent ? 100 : Math.min(100, rawSpentPercent);
  const formattedBalance = displayMoney(summary ? animatedRemaining : 0);
  const balanceFirstDigit = formattedBalance.search(/\d/);
  const balancePrefix =
    balanceFirstDigit >= 0 ? formattedBalance.slice(0, balanceFirstDigit) : "";
  const balanceDigits =
    balanceFirstDigit >= 0
      ? formattedBalance.slice(balanceFirstDigit)
      : formattedBalance;
  const balanceSign = /^[∁E]/.test(balancePrefix.trim())
    ? balancePrefix.trim().slice(0, 1)
    : "";
  const balanceCurrencySymbol =
    balancePrefix.replace(balanceSign, "").trim() ||
    (balanceFirstDigit >= 0
      ? formattedBalance.slice(balanceFirstDigit).replace(/[\\d.,\\s]/g, "").trim()
      : "");
  const balancePreferences = settings?.preferences ?? DEFAULT_PREFERENCES;
  const compactBalance = displayRemaining >= 10_000_000
    ? (() => {
        const amount = animatedRemaining / 100;
        const divisor = amount >= 1_000_000 ? 1_000_000 : 1_000;
        const suffix = amount >= 1_000_000 ? "M" : "K";
        const compact = (amount / divisor).toFixed(1).replace(/\\.0$/, "");
        return compact + suffix;
      })()
    : null;
  const compactBalanceDisplay = compactBalance === null
    ? null
    : balancePreferences.symbolPlacement === "hidden"
      ? compactBalance
      : balancePreferences.symbolPlacement === "after"
        ? `${compactBalance} ${balanceCurrencySymbol}`
        : `${balanceCurrencySymbol}${compactBalance}`;
  const hasAllowance = Boolean(summary);
  const insightSpent = summary?.spentCentavos ?? 0;
  const insightLeft = Math.max(0, summary?.remainingCentavos ?? 0);
  const insightDailyLimit = summary?.dailySafeLimitCentavos ?? summary?.plannedDailyCentavos ?? 0;
  const insightBudgetValue = insightDailyLimit;
  const insightBudgetLabel = "Safe per day";

  useEffect(() => {
    if (loading) return;
    const listener = balanceProgress.addListener(({ value }) =>
      setAnimatedRemaining(Math.round(value)),
    );
    balanceProgress.setValue(0);
    balanceLabelOpacity.setValue(0);
    RNAnimated.parallel([
      RNAnimated.timing(balanceProgress, {
        toValue: displayRemaining,
        duration: 850,
        easing: RNEasing.out(RNEasing.cubic),
        useNativeDriver: false,
      }),
      RNAnimated.timing(balanceLabelOpacity, {
        toValue: 1,
        duration: 420,
        easing: RNEasing.out(RNEasing.quad),
        useNativeDriver: true,
      }),
    ]).start();
    return () => {
      balanceProgress.removeListener(listener);
      balanceProgress.stopAnimation();
      balanceLabelOpacity.stopAnimation();
    };
  }, [balanceLabelOpacity, balanceProgress, displayRemaining, loading]);

  useEffect(() => {
    glowPulse.set(withRepeat(
      withSequence(
        withTiming(0.72, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.48, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    ));
    return () => {
      glowPulse.set(0.58);
    };
  }, [glowPulse]);

  useEffect(() => {
    ringProgress.set(withTiming(hasAllowance ? spentPercent / 100 : 0, {
      duration: 900,
      easing: Easing.out(Easing.cubic),
    }));
  }, [hasAllowance, ringProgress, spentPercent]);



  const [previousPanel, setPreviousPanel] = useState(routeParams.panel);
  if (routeParams.panel !== previousPanel) {
    setPreviousPanel(routeParams.panel);
    if (routeParams.panel === "insight" && sheetTab !== "insight") {
      setContentDirection(1);
      setSheetTab("insight");
    }
  }

  const switchSheetTab = useCallback(
    (next: "activity" | "insight") => {
      if (next === sheetTab) return;
      const target = next === "insight" ? 1 : 0;
      setContentDirection(next === "insight" ? 1 : -1);
      setSheetTab(next);
      progress.set(withTiming(target, {
        duration: 400,
        easing: Easing.bezier(0.4, 0, 0.2, 1),
      }));
    },
    [progress, sheetTab],
  );

  useEffect(() => {
    if (routeParams.panel === "insight") {
      progress.set(withTiming(1, {
        duration: 400,
        easing: Easing.bezier(0.4, 0, 0.2, 1),
      }));
    }
  }, [routeParams.panel, progress]);

  const displayPercent =
    spentPercent === 0
      ? "0%"
      : spentPercent >= 10
        ? `${Math.round(spentPercent)}%`
        : spentPercent >= 1
          ? `${spentPercent.toFixed(1)}%`
          : `${spentPercent.toFixed(2)}%`;

  return (
    <>
      <StatusBar style="light" />
      <View style={styles.screen}>
        <View style={styles.blueHeader}>
          <View style={[styles.topLine, { paddingTop: insets.top + 8 }]}>
            <ThemedText style={styles.walletTitle}>Wallet</ThemedText>
            <View style={styles.headerActions}>
              <View
                accessibilityLabel="Notifications"
                style={styles.notificationButton}
              >
                <SymbolView
                  name={{
                    ios: "bell.badge",
                    android: "notifications",
                    web: "notifications",
                  }}
                  tintColor="#2563EB"
                  size={19}
                />
              </View>
            </View>
          </View>
          <View style={styles.balanceBlock}>
            <RNAnimated.Text
              style={[styles.balanceLabel, { opacity: balanceLabelOpacity }]}
            >
              Available to spend
            </RNAnimated.Text>
            <View style={styles.balanceAmountRow}>
              <Pressable style={styles.balanceAmountPressable} onPressIn={() => setBalanceRevealed(true)} onPressOut={() => setBalanceRevealed(false)} accessibilityRole="button" accessibilityLabel={settings?.preferences.hideBalance && !balanceRevealed ? "Hidden balance. Hold to reveal." : "Available balance"}>
                <RNAnimated.Text style={styles.balanceAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.52}>
                  {settings?.preferences.hideBalance && !balanceRevealed ? "₱•••••" : <>
                    {compactBalanceDisplay ?? <>
                      {balanceSign ? <Text style={styles.balanceSign}>{balanceSign}</Text> : null}
                      {balanceCurrencySymbol ? <Text style={styles.pesoSign}>{balanceCurrencySymbol}</Text> : null}
                      {balanceDigits}
                    </>}
                  </>}
                </RNAnimated.Text>
              </Pressable>
              <Pressable onPress={() => router.push("/add-money")} accessibilityRole="button" accessibilityLabel="Add money" accessibilityHint="Opens the form to add money to your allowance." hitSlop={8} style={styles.addMoneyButton}>
                <SymbolView name={{ ios: "plus", android: "add", web: "add" }} tintColor="#2563EB" size={22} />
              </Pressable>
            </View>
            <ThemedText style={styles.balancePeriod}>{cyclePeriodLabel}</ThemedText>
          </View>
        </View>

        <View
          style={[styles.sheetStage, { width: stageWidth }]}
          onLayout={(event) => {
            const nextHeight = Math.round(event.nativeEvent.layout.height);
            setStageHeight((current) =>
              current === nextHeight ? current : nextHeight,
            );
          }}
        >
          <Svg
            width={sheetBackgroundWidth}
            height={stageHeight + 40}
            style={[styles.shapeSvg, { left: sheetInset + sheetBackgroundInset }]}
          >
            <AnimatedPath
              animatedProps={animatedPathProps}
              fill="rgba(30,64,175,0.05)"
              transform="translate(0 -8)"
            />
            <AnimatedPath
              animatedProps={animatedPathProps}
              fill="rgba(30,64,175,0.10)"
              transform="translate(0 -3)"
            />
            <AnimatedPath animatedProps={animatedPathProps} fill="#FFFFFF" />
          </Svg>
          <View style={styles.shapeTabLabels}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: sheetTab === "activity" }}
              onPress={() => switchSheetTab("activity")}
              style={styles.sheetTab}
            >
              <Reanimated.Text
                style={[styles.sheetTabText, activityLabelStyle]}
              >
                Activity
              </Reanimated.Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: sheetTab === "insight" }}
              onPress={() => switchSheetTab("insight")}
              style={styles.sheetTab}
            >
              <Reanimated.Text style={[styles.sheetTabText, insightLabelStyle]}>
                Insight
              </Reanimated.Text>
            </Pressable>
          </View>
          <RNAnimated.View
            style={[
              styles.sheetContentHost,
              {
                opacity: sheetEntrance,
                transform: [
                  {
                    translateY: sheetEntrance.interpolate({
                      inputRange: [0, 1],
                      outputRange: [24, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <ScrollView
              style={styles.contentScroll}
              onLayout={(event) => {
                const nextHeight = Math.round(event.nativeEvent.layout.height);
                setInsightViewportHeight((current) =>
                  current === nextHeight ? current : nextHeight,
                );
              }}
              contentContainerStyle={[
                styles.contentScrollInner,
                { paddingBottom: 12 },
              ]}
              scrollEnabled={sheetTab === "insight"}
              showsVerticalScrollIndicator={false}
            >
              <Reanimated.View
                key={sheetTab}
                entering={(contentDirection === 1
                  ? FadeInLeft
                  : FadeInRight
                ).duration(400)}
                exiting={(contentDirection === 1
                  ? FadeOutRight
                  : FadeOutLeft
                ).duration(400)}
              >
                {sheetTab === "activity" ? (
                  <>
                    <View style={styles.sectionHeader}>
                      <View>
                        <ThemedText style={styles.sectionTitle}>
                          Recent activity
                        </ThemedText>
                        <ThemedText style={styles.sectionSubtitle}>
                          Your latest expenses
                        </ThemedText>
                      </View>
                      <Pressable onPress={() => router.push("/expenses")} accessibilityRole="link" accessibilityLabel="See all expenses" hitSlop={8} style={styles.seeAllLink}>
                        <ThemedText style={styles.seeAllText}>See all expenses</ThemedText>
                      </Pressable>
                    </View>

                    {loadError ? (
                      <ThemedText style={styles.emptyText}>
                        We couldn&apos;t load your expenses. Please try again.
                      </ThemedText>
                    ) : loading ? (
                      <ThemedText style={styles.emptyText}>
                        Loading expenses…
                      </ThemedText>
                    ) : transactions.length === 0 ? (
                      <View style={styles.emptyState}>
                        <ThemedText style={styles.emptyTitle}>
                          No expenses yet
                        </ThemedText>
                        <ThemedText style={styles.emptyText}>
                          Add an expense or scan a payment QR to see it here.
                        </ThemedText>
                        <Pressable
                          onPress={() => router.push("/new-expense")}
                          accessibilityRole="button"
                          accessibilityLabel="Add your first expense"
                          style={styles.emptyButton}
                        >
                          <ThemedText style={styles.emptyButtonText}>
                            Add your first expense
                          </ThemedText>
                        </Pressable>
                      </View>
                    ) : (
                      <Group>
                        <View style={styles.transactionList}>
                        {transactions.map((item, index) => (
                          <StaggeredRow key={item.id} index={index}>
                            <Pressable
                              onPress={item.source === "receipt" ? () => router.push({ pathname: "/receipt-details", params: { id: item.id } }) : undefined}
                              accessibilityRole={item.source === "receipt" ? "button" : undefined}
                              style={[
                                styles.transactionRow,
                                index < transactions.length - 1 &&
                                  styles.rowDivider,
                              ]}
                            >
                              <View style={styles.categoryIcon}>
                                <SymbolView
                                  name={categorySymbol(item.categoryName)}
                                  tintColor="#2563EB"
                                  size={19}
                                />
                              </View>
                              <View style={styles.transactionInfo}>
                                <ThemedText
                                  style={styles.transactionName}
                                  numberOfLines={1}
                                >
                                  {item.merchant || "Expense"}
                                </ThemedText>
                                <ThemedText
                                  style={styles.transactionMeta}
                                  numberOfLines={1}
                                >
                                  {item.categoryName} ·{" "}
                                  {displayDate(item.date)},{" "}
                                  {formatTime(item.occurredAt)}
                                </ThemedText>
                              </View>
                              <ThemedText style={styles.transactionAmount}>
                                −{displayMoney(item.amountCentavos)}
                              </ThemedText>
                            </Pressable>
                          </StaggeredRow>
                        ))}
                        </View>
                      </Group>
                    )}
                  </>
                ) : (
                  <View style={styles.insightContent}>
                    <View style={styles.insightGraphCard}>
                    <BlurView intensity={32} tint="light" style={styles.insightGlassBlur} />
                    <StaggeredRow index={0}>
                      <View style={styles.ringWrap}>
                        <Svg
                          width={RING_SIZE}
                          height={RING_SIZE}
                          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                        >
                          <Defs>
                            <LinearGradient
                              id="insightRingGradient"
                              x1="0%"
                              y1="100%"
                              x2="100%"
                              y2="0%"
                            >
                              <Stop offset="0%" stopColor="#FCD93B" />
                              <Stop offset="100%" stopColor="#F59E0B" />
                            </LinearGradient>
                            <Filter
                              id="insightRingGlow"
                              x="-50%"
                              y="-50%"
                              width="200%"
                              height="200%"
                            >
                              <FeGaussianBlur stdDeviation="9" />
                            </Filter>
                          </Defs>
                          <G
                            rotation={-90}
                            origin={`${RING_SIZE / 2}, ${RING_SIZE / 2}`}
                          >
                            <Circle
                              cx={RING_SIZE / 2}
                              cy={RING_SIZE / 2}
                              r={RING_RADIUS}
                              stroke="#E2E8F0"
                              strokeWidth={RING_STROKE}
                              opacity={0.7}
                              fill="none"
                            />
                            {hasAllowance && rawSpentPercent > 0 ? (
                              <>
                                <AnimatedCircle
                                  cx={RING_SIZE / 2}
                                  cy={RING_SIZE / 2}
                                  r={RING_RADIUS}
                                  stroke="url(#insightRingGradient)"
                                  strokeWidth={20}
                                  strokeLinecap="round"
                                  fill="none"
                                  filter="url(#insightRingGlow)"
                                  strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                                  animatedProps={glowAnimatedProps}
                                />
                                <AnimatedCircle
                                  cx={RING_SIZE / 2}
                                  cy={RING_SIZE / 2}
                                  r={RING_RADIUS}
                                  stroke="url(#insightRingGradient)"
                                  strokeWidth={20}
                                  strokeLinecap="round"
                                  fill="none"
                                  strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                                  animatedProps={ringAnimatedProps}
                                />
                              </>
                            ) : null}
                          </G>
                        </Svg>
                        <View pointerEvents="none" style={styles.ringCenter}>
                          {hasAllowance ? (
                            <>
                              <ThemedText
                                style={[
                                  styles.ringPercent,
                                  { color: "#1E3A8A" },
                                ]}
                              >
                                {displayPercent}
                              </ThemedText>
                              <ThemedText maxFontSizeMultiplier={1.3} style={styles.ringLabel}>
                                of allowance spent
                              </ThemedText>
                            </>
                          ) : (
                            <ThemedText style={styles.noAllowanceText}>
                              No allowance tracked.
                            </ThemedText>
                          )}
                        </View>
                      </View>
                    </StaggeredRow>
                    </View>
                    {hasAllowance ? (
                      <View style={styles.insightInfoCard}>
                        <BlurView intensity={32} tint="light" style={styles.insightGlassBlur} />
                        <View style={styles.insightStatsRow}>
                          <Reanimated.View
                            style={styles.insightStatSlot}
                            entering={FadeInDown.duration(240).delay(50)}
                          >
                            <View style={styles.insightStatChip}>
                              <ThemedText maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={styles.insightStatValue}>
                                {displayMoney(insightSpent)}
                              </ThemedText>
                              <ThemedText maxFontSizeMultiplier={1.3} style={styles.insightStatLabel}>
                                Spent so far
                              </ThemedText>
                            </View>
                          </Reanimated.View>
                          <Reanimated.View
                            style={styles.insightStatSlot}
                            entering={FadeInDown.duration(240).delay(100)}
                          >
                            <View style={styles.insightStatChip}>
                              <ThemedText maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={styles.insightStatValue}>
                                {displayMoney(insightLeft)}
                              </ThemedText>
                              <ThemedText numberOfLines={1} style={styles.insightStatLabel}>
                                Money left
                              </ThemedText>
                            </View>
                          </Reanimated.View>
                          <Reanimated.View
                            style={styles.insightStatSlot}
                            entering={FadeInDown.duration(240).delay(150)}
                          >
                            <View style={styles.insightStatChip}>
                              <ThemedText maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={styles.insightStatValue}>
                                {displayMoney(insightBudgetValue)}
                              </ThemedText>
                              <ThemedText numberOfLines={1} style={styles.insightStatLabel}>
                                {insightBudgetLabel === "Safe per day" ? "Daily guide" : insightBudgetLabel}
                              </ThemedText>
                            </View>
                          </Reanimated.View>
                        </View>
                        <ThemedText style={styles.insightHelper}>
                          A suggested amount to help your allowance last until the end of this period.
                        </ThemedText>
                      </View>
                    ) : null}

                  </View>
                )}
              </Reanimated.View>
            </ScrollView>
          </RNAnimated.View>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#2563EB" },
  blueHeader: { paddingHorizontal: 24, paddingTop: 0, paddingBottom: 16 },
  topLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  notificationButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: 19,
    backgroundColor: "#EAF3FF",
    alignItems: "center",
    justifyContent: "center",
  },
  walletTitle: {
    color: "#FFFFFF",
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 22,
    lineHeight: 29,
  },
  balanceBlock: {
    minHeight: 152,
    paddingTop: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  balanceLabel: {
    color: "#FFFFFF",
    textAlign: "center",
    fontFamily: "IBMPlexSans_600SemiBold",
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 0,
  },
  balanceAmountRow: { width: "100%", paddingHorizontal: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  balanceAmountPressable: { flexShrink: 1, minWidth: 0, maxWidth: "86%", alignItems: "center", backgroundColor: "transparent" },
  balancePeriod: {
    color: "rgba(255,255,255,0.82)",
    fontFamily: "IBMPlexSans_400Regular",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 2,
  },
  addMoneyButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, flexShrink: 0, borderRadius: 21, backgroundColor: "#EAF3FF", alignItems: "center", justifyContent: "center", marginTop: 0, marginRight: 0 },
  balanceAmount: {
    color: "#FFFFFF",
    textAlign: "center",
    fontFamily: "IBMPlexSans_800ExtraBold",
    fontSize: 64,
    lineHeight: 84,
    letterSpacing: -1.5,
    includeFontPadding: false,
    flexShrink: 1,
  },
  balanceSign: {
    color: "#FFFFFF",
    fontFamily: "IBMPlexSans_800ExtraBold",
    fontSize: 35,
    lineHeight: 84,
    includeFontPadding: false,
    verticalAlign: "top",
  },
  pesoSign: {
    color: "#FFFFFF",
    fontFamily: "IBMPlexSans_800ExtraBold",
    fontWeight: "800",
    fontSize: 35,
    lineHeight: 84,
    includeFontPadding: false,
    verticalAlign: "top",
  },
  sheetStage: {
    flex: 1,
    minHeight: 320,
    alignSelf: "stretch",
    width: "100%",
    marginBottom: 0,
    backgroundColor: "#2563EB",
    borderRadius: 0,
    overflow: "hidden",
  },
  shapeSvg: { position: "absolute", top: 0, left: 0, zIndex: 0 },
  shapeTabLabels: {
    position: "absolute",
    top: SVG_PAD,
    left: SHEET_GAP,
    right: SHEET_GAP,
    height: TH,
    flexDirection: "row",
    zIndex: 2,
  },
  sheetContentHost: {
    position: "absolute",
    top: SVG_PAD + TH + 24,
    left: SHEET_GAP,
    right: SHEET_GAP,
    bottom: 0,
    zIndex: 1,
  },
  contentScroll: { flex: 1, backgroundColor: "transparent" },
  contentScrollInner: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 0 },
  sheetTab: {
    flex: 1,
    height: TH,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetTabText: {
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 17,
    lineHeight: 23,
  },
  insightContent: {
    flexGrow: 1,
    width: "100%",
    alignSelf: "center",
    marginTop: 0,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 24,
    paddingBottom: 112,
    gap: 18,
  },
  insightGlassBlur: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
  },
  insightGraphCard: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 22,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: "#F1F6FF",
    borderWidth: 1,
    borderColor: "#A9C5E8",
    shadowColor: "#1E3A8A",
    shadowOpacity: 0.10,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  insightInfoCard: {
    width: "100%",
    alignItems: "center",
    gap: 14,
    padding: 14,
    borderRadius: 20,
    backgroundColor: "#F1F6FF",
    borderWidth: 1,
    borderColor: "#A9C5E8",
    shadowColor: "#1E3A8A",
    shadowOpacity: 0.10,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  noAllowanceText: {
    color: "#6B7280",
    fontFamily: "IBMPlexSans_600SemiBold",
    fontSize: 18,
    lineHeight: 25,
    textAlign: "center",
    maxWidth: 150,
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    backgroundColor: "#EAF3FF",
    borderWidth: 1,
    borderColor: "#A9C5E8",
    alignItems: "center",
    justifyContent: "center",
  },
  ringCenter: {
    position: "absolute",
    width: RING_SIZE - 52,
    minHeight: 92,
    alignItems: "center",
    justifyContent: "center",
  },
  ringPercent: {
    color: "#FFFFFF",
    fontFamily: "IBMPlexSans_800ExtraBold",
    fontSize: 56,
    lineHeight: 66,
    textAlign: "center",
  },
  ringLabel: {
    color: "#64748B",
    fontFamily: "IBMPlexSans_600SemiBold",
    fontSize: 16,
    lineHeight: 20,
    textAlign: "center",
  },
  insightStatsRow: {
    width: "100%",
    alignSelf: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },
  insightHelper: {
    width: "100%",
    color: "#1E3A8A",
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: -2,
    backgroundColor: "#EAF3FF",
    borderWidth: 1,
    borderColor: "#A9C5E8",
    borderRadius: 16,
    overflow: "hidden",
  },
  insightStatSlot: { flex: 1, minWidth: 0 },
  insightStatChip: {
    flex: 1,
    minWidth: 0,
    height: 108,
    minHeight: 108,
    borderRadius: 20,
    backgroundColor: "#EAF3FF",
    borderWidth: 1,
    borderColor: "#A9C5E8",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingHorizontal: 7,
    paddingTop: 19,
    paddingBottom: 10,
    gap: 7,
  },
  insightStatValue: {
    color: "#1E3A8A",
    fontFamily: "IBMPlexSans_800ExtraBold",
    fontSize: 21,
    lineHeight: 27,
    textAlign: "center",
    width: "100%",
    includeFontPadding: false,
  },
  insightStatLabel: {
    color: "#334155",
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    width: "100%",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 17,
  },
  seeAllLink: { minHeight: TOUCH_TARGET, justifyContent: "center", minHeight: 36, justifyContent: "center", paddingHorizontal: 4 },
  seeAllText: { color: "#2563EB", fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13 },
  sectionTitle: {
    color: "#202A35",
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 22,
    lineHeight: 30,
  },
  sectionSubtitle: {
    color: "#6B7280",
    fontFamily: "IBMPlexSans_400Regular",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 4,
  },
  transactionList: { marginTop: 2 },
  transactionRow: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#D9DEE2",
  },
  categoryIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#EAF3FF",
    alignItems: "center",
    justifyContent: "center",
  },
  transactionInfo: { flex: 1, gap: 3 },
  transactionName: {
    color: "#202A35",
    fontFamily: "IBMPlexSans_600SemiBold",
    fontSize: 15,
    lineHeight: 21,
  },
  transactionMeta: {
    color: "#6B7280",
    fontFamily: "IBMPlexSans_400Regular",
    fontSize: 13,
    lineHeight: 18,
  },
  transactionAmount: {
    color: "#202A35",
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 16,
    lineHeight: 22,
  },
  emptyState: {
    flexGrow: 1,
    minHeight: 240,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 22,
    gap: 7,
  },
  emptyTitle: {
    color: "#202A35",
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 20,
    lineHeight: 27,
  },
  emptyText: {
    color: "#6B7280",
    fontFamily: "IBMPlexSans_400Regular",
    fontSize: 15,
    lineHeight: 21,
    textAlign: "center",
  },
  emptyButton: {
    minHeight: 48,
    paddingHorizontal: 28,
    borderRadius: 999,
    backgroundColor: "#2563EB",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  emptyButtonText: {
    color: "#FFFFFF",
    fontFamily: "IBMPlexSans_600SemiBold",
    fontSize: 15,
    lineHeight: 21,
  },
});
