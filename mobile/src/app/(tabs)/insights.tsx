import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenLayout } from "@/components/screen-layout";
import { Group } from "@/components/Group";
import { ProgressRing } from "@/components/ProgressRing";
import { AppText } from "@/components/AppText";
import { Row } from "@/components/Row";
import { navBarSpace } from "@/constants/layout";
import { ThemedText } from "@/components/themed-text";
import { useTheme as useAppTheme } from "@/theme/useTheme";
import { radius, size, space, tracking } from "@/theme/tokens";
import {
  getAllTransactions,
  getIncomeEntries,
  getCategories,
  getCycles,
  getSettings,
} from "@/data/repository";
import { pickCurrentCycle, summarizeCycle } from "@/domain/allowance";
import { formatMoneyWithPreferences } from "@/domain/money";
import { formatPercent } from "@/domain/format-percent";
import { manilaToday } from "@/domain/dates";
import { DEFAULT_PREFERENCES, type Category, type CurrencyCode, type SettingsPreferences, type Transaction } from "@/domain/types";

export default function InsightsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { colors: theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>("PHP");
  const [preferences, setPreferences] = useState<SettingsPreferences>(DEFAULT_PREFERENCES);
  const [cycleSummary, setCycleSummary] = useState<ReturnType<typeof summarizeCycle> | null>(null);
  const [cycleRange, setCycleRange] = useState<{ startDate: string; endDate: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [ringPulse, setRingPulse] = useState(false);
  const hasCrossedThreshold = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        setLoading(true);
        try {
          const [all, categoryList, cycles, settings, incomeEntries] = await Promise.all([
            getAllTransactions(db),
            getCategories(db),
            getCycles(db),
            getSettings(db),
            getIncomeEntries(db),
          ]);
          if (!active) return;
          const current = pickCurrentCycle(cycles, manilaToday());
          setTransactions(all);
          setCategories(categoryList);
          setCurrency(settings.currency);
          setPreferences(settings.preferences);
          setCycleSummary(
            current ? summarizeCycle(current.cycle, all, manilaToday(), incomeEntries) : null,
          );
          setCycleRange(current ? { startDate: current.cycle.startDate, endDate: current.cycle.endDate } : null);
        } catch (error) {
          console.error("Failed to load insights:", error);
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [db]),
  );

  const breakdown = useMemo(() => {
    const names = new Map(categories.map((category) => [category.id, category.name]));
    const scopedTransactions = cycleRange
      ? transactions.filter((item) => item.date >= cycleRange.startDate && item.date <= cycleRange.endDate)
      : transactions;
    const totals = new Map<string, number>();
    scopedTransactions.forEach((item) => {
      totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.amountCentavos);
    });
    return [...totals.entries()]
      .map(([id, amount]) => ({ id, name: names.get(id) ?? "Unknown", amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [transactions, categories, cycleRange]);

  const displayMoney = (amount: number) => formatMoneyWithPreferences(amount, currency, preferences);
  const totalSpent = breakdown.reduce((sum, item) => sum + item.amount, 0);
  const largest = breakdown[0];
  const spendable = cycleSummary?.spendableCentavos ?? 0;
  const progress = spendable > 0
    ? Math.min(1, Math.max(0, (cycleSummary?.spentCentavos ?? 0) / spendable))
    : 0;
  const finding = largest
    ? `${largest.name} took most of your recorded spending.`
    : "Your spending insights will appear after you record an expense.";

  useEffect(() => {
    if (progress >= 0.85 && !hasCrossedThreshold.current) {
      hasCrossedThreshold.current = true;
      setRingPulse(true);
    }
  }, [progress]);

  return (
    <ScreenLayout title="Insights" subtitle="Understand where your allowance goes." insetSheet>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: navBarSpace(insets.bottom) }]}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <ThemedText type="small" themeColor="muted">Calculating your spending…</ThemedText>
        ) : (
          <>
            <View style={styles.finding}>
              <AppText variant="heading">{finding}</AppText>
            </View>

            {cycleSummary ? (
              <View style={styles.ringSection}>
                <ProgressRing
                  progress={progress}
                  trackColor={theme.track}
                  color={progress >= 0.85 ? theme.warning : theme.accent}
                  pulse={ringPulse}
                >
                  <View style={styles.ringCenter}>
                    <AppText variant="title">{formatPercent(cycleSummary.spentCentavos, spendable)}</AppText>
                    <AppText variant="caption" tone="secondary">of allowance spent</AppText>
                  </View>
                </ProgressRing>
              </View>
            ) : (
              <View style={styles.emptyCycle}>
                <AppText variant="body">Set up an allowance cycle to see your progress.</AppText>
                <Pressable
                  onPress={() => router.push("/new-cycle")}
                  style={[styles.action, { backgroundColor: theme.brand }]}
                  accessibilityRole="button"
                  accessibilityLabel="Set up allowance"
                >
                  <AppText variant="label" tone="onBrand">Set up allowance</AppText>
                </Pressable>
              </View>
            )}

            {cycleSummary ? (
              <View style={styles.section}>
                <AppText variant="caption" tone="tertiary" style={styles.sectionTitle}>THIS CYCLE</AppText>
                <Group>
                  <Row label="Spent so far" value={displayMoney(cycleSummary.spentCentavos)} />
                  <Row label="Money left" value={displayMoney(cycleSummary.availableCentavos)} />
                  <Row label="Daily guide" value={cycleSummary.dailySafeLimitCentavos === null ? "—" : displayMoney(cycleSummary.dailySafeLimitCentavos)} />
                  <Row label="Transactions" value={String(cycleRange ? transactions.filter((item) => item.date >= cycleRange.startDate && item.date <= cycleRange.endDate).length : transactions.length)} />
                </Group>
              </View>
            ) : null}

            <View style={styles.section}>
              <AppText variant="caption" tone="tertiary" style={styles.sectionTitle}>SPENDING BY CATEGORY</AppText>
              {breakdown.length === 0 ? (
                <View style={styles.emptyCycle}>
                  <AppText variant="body" tone="secondary">Your category breakdown will appear after you record an expense.</AppText>
                  <Pressable
                    onPress={() => router.push("/new-expense")}
                    style={[styles.action, { backgroundColor: theme.brand }]}
                    accessibilityRole="button"
                    accessibilityLabel="Add an expense"
                  >
                    <AppText variant="label" tone="onBrand">Add an expense</AppText>
                  </Pressable>
                </View>
              ) : (
                <Group padding="lg">
                  {breakdown.map((item) => {
                    const percent = totalSpent > 0 ? item.amount / totalSpent : 0;
                    return (
                      <View key={item.id} style={styles.category}>
                        <View style={styles.categoryTop}>
                          <AppText variant="bodyStrong" style={styles.categoryName}>{item.name}</AppText>
                          <AppText variant="amount" adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1} style={styles.categoryAmount}>{displayMoney(item.amount)}</AppText>
                        </View>
                        <View style={[styles.track, { backgroundColor: theme.track }]}>
                          <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, percent * 100))}%`, backgroundColor: theme.brand }]} />
                        </View>
                        <AppText variant="caption" tone="secondary">{formatPercent(item.amount, totalSpent)} of recorded spending</AppText>
                      </View>
                    );
                  })}
                </Group>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.xl, gap: space.xl },
  finding: { paddingVertical: space.xs },
  ringSection: { alignItems: "center", paddingVertical: space.sm },
  ringCenter: { alignItems: "center", justifyContent: "center", gap: space.xs },
  section: { gap: space.sm },
  sectionTitle: { letterSpacing: tracking.section, paddingHorizontal: space.xs },
  category: { paddingVertical: space.md, gap: space.sm },
  categoryTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  categoryName: { flex: 1 },
  categoryAmount: { flexShrink: 1, textAlign: "right" },
  track: { height: space.sm, borderRadius: radius.full, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.full },
  emptyCycle: { gap: space.sm, paddingVertical: space.sm },
  action: { minHeight: size.button, borderRadius: radius.md, alignItems: "center", justifyContent: "center", paddingHorizontal: space.lg },
});
