import { useCallback, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenLayout } from "@/components/screen-layout";
import { Group } from "@/components/Group";
import { ProgressRing } from "@/components/ProgressRing";
import { AppText } from "@/components/AppText";
import { navBarSpace } from "@/constants/layout";
import { ThemedText } from "@/components/themed-text";
import { useTheme as useAppTheme } from "@/theme/useTheme";
import {
  getAllTransactions,
  getIncomeEntries,
  getCategories,
  getCycles,
  getSettings,
} from "@/data/repository";
import { pickCurrentCycle, summarizeCycle } from "@/domain/allowance";
import { formatMoney } from "@/domain/money";
import { formatPercent } from "@/domain/format-percent";
import { manilaToday } from "@/domain/dates";
import type { Category, CurrencyCode, Transaction } from "@/domain/types";

export default function InsightsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { colors: theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>("PHP");
  const [cycleSummary, setCycleSummary] = useState<ReturnType<typeof summarizeCycle> | null>(null);
  const [loading, setLoading] = useState(true);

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
          setCycleSummary(
            current ? summarizeCycle(current.cycle, all, manilaToday(), incomeEntries) : null,
          );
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
    const scopedTransactions = cycleSummary
      ? transactions
      : transactions;
    const totals = new Map<string, number>();
    scopedTransactions.forEach((item) => {
      totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.amountCentavos);
    });
    return [...totals.entries()]
      .map(([id, amount]) => ({ id, name: names.get(id) ?? "Unknown", amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [transactions, categories, cycleSummary]);

  const totalSpent = breakdown.reduce((sum, item) => sum + item.amount, 0);
  const largest = breakdown[0];
  const spendable = cycleSummary?.spendableCentavos ?? 0;
  const progress = spendable > 0
    ? Math.min(1, Math.max(0, (cycleSummary?.spentCentavos ?? 0) / spendable))
    : 0;
  const finding = largest
    ? `${largest.name} took most of your recorded spending.`
    : "Your spending insights will appear after you record an expense.";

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
                  color={theme.accent ?? theme.brand}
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
                  style={[styles.action, { backgroundColor: theme.primary }]}
                  accessibilityRole="button"
                  accessibilityLabel="Set up allowance"
                >
                  <ThemedText style={styles.actionText}>Set up allowance</ThemedText>
                </Pressable>
              </View>
            )}

            {cycleSummary ? (
              <View style={styles.section}>
                <AppText variant="caption" tone="tertiary" style={styles.sectionTitle}>THIS CYCLE</AppText>
                <Group>
                  <View style={styles.statRow}>
                    <AppText variant="body">Spent so far</AppText>
                    <AppText variant="amount">{formatMoney(cycleSummary.spentCentavos, currency)}</AppText>
                  </View>
                  <View style={styles.statRow}>
                    <AppText variant="body">Money left</AppText>
                    <AppText variant="amount">{formatMoney(Math.max(0, cycleSummary.remainingCentavos), currency)}</AppText>
                  </View>
                  <View style={styles.statRow}>
                    <AppText variant="body">Daily guide</AppText>
                    <AppText variant="amount">{cycleSummary.dailySafeLimitCentavos === null ? "—" : formatMoney(cycleSummary.dailySafeLimitCentavos, currency)}</AppText>
                  </View>
                  <View style={styles.statRow}>
                    <AppText variant="body">Transactions</AppText>
                    <AppText variant="amount">{String(transactions.length)}</AppText>
                  </View>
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
                    style={[styles.action, { backgroundColor: theme.primary }]}
                    accessibilityRole="button"
                    accessibilityLabel="Add an expense"
                  >
                    <ThemedText style={styles.actionText}>Add an expense</ThemedText>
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
                          <AppText variant="amount" style={styles.categoryAmount}>{formatMoney(item.amount, currency)}</AppText>
                        </View>
                        <View style={[styles.track, { backgroundColor: theme.sunken }]}>
                          <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, percent * 100))}%`, backgroundColor: theme.primary }]} />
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
  content: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 24, gap: 24 },
  finding: { paddingVertical: 4 },
  ringSection: { alignItems: "center", paddingVertical: 8 },
  ringCenter: { alignItems: "center", justifyContent: "center", gap: 4 },
  section: { gap: 10 },
  sectionTitle: { letterSpacing: 0.8, paddingHorizontal: 4 },
  statRow: { minHeight: 52, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  category: { paddingVertical: 14, gap: 8 },
  categoryTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  categoryName: { flex: 1 },
  categoryAmount: { flexShrink: 1, textAlign: "right" },
  track: { height: 8, borderRadius: 8, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 8 },
  emptyCycle: { gap: 12, paddingVertical: 8 },
  action: { minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  actionText: { color: "#FFFFFF", fontFamily: "IBMPlexSans_700Bold", fontSize: 14 },
});
