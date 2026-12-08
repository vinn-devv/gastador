import { useCallback, useRef, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Pressable, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { StatusBar } from "expo-status-bar";
import { Screen } from "@/components/Screen";
import { Group } from "@/components/Group";
import { AppText } from "@/components/AppText";
import { AnimatedAmount } from "@/components/AnimatedAmount";
import { ActivityRow } from "@/components/ActivityRow";
import { EnterItem } from "@/components/EnterItem";
import {
  consumeCycleReviewNotice,
  getAllTransactions,
  getIncomeEntries,
  getCycles,
  getRecentTransactions,
  getSettings,
  type RecentTransaction,
} from "@/data/repository";
import { pickCurrentCycle, summarizeCycle, type CycleSummary } from "@/domain/allowance";
import { formatDateWithPreference, formatTime, manilaToday } from "@/domain/dates";
import { formatMoneyWithPreferences } from "@/domain/money";
import { formatPercent } from "@/domain/format-percent";
import { DEFAULT_PREFERENCES, type AppSettings } from "@/domain/types";
import { useTheme } from "@/theme/useTheme";
import { radius, size, space } from "@/theme/tokens";
import { useAppAlert } from "@/components/app-alert";

type Dashboard = {
  summary: CycleSummary;
  startDate: string;
  endDate: string;
};

function categoryIcon(category: string, color: string) {
  const value = category.toLowerCase();
  const name = value.includes("food")
    ? { ios: "fork.knife", android: "restaurant", web: "restaurant" }
    : value.includes("transport")
      ? { ios: "bus", android: "directions_bus", web: "directions_bus" }
      : value.includes("school")
        ? { ios: "book.closed", android: "menu_book", web: "menu_book" }
        : value.includes("bill")
          ? { ios: "receipt", android: "receipt_long", web: "receipt_long" }
          : value.includes("personal")
            ? { ios: "person.crop.circle", android: "person", web: "person" }
            : { ios: "ellipsis", android: "more_horiz", web: "more_horiz" };
  return <SymbolView name={name} size={20} tintColor={color} />;
}

function paymentLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function HomeScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const showAlert = useAppAlert();
  const [transactions, setTransactions] = useState<RecentTransaction[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [balanceRevealed, setBalanceRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [highlightedTransactionId, setHighlightedTransactionId] = useState<string | null>(null);
  const knownTransactionIds = useRef<Set<string>>(new Set());

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        setLoading(true);
        setLoadError(false);
        try {
          const recent = await getRecentTransactions(db);
          if (!active) return;
          const newlyAdded = recent.find((item) => !knownTransactionIds.current.has(item.id));
          if (knownTransactionIds.current.size > 0 && newlyAdded) {
            setHighlightedTransactionId(newlyAdded.id);
          }
          knownTransactionIds.current = new Set(recent.map((item) => item.id));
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
          if (reviewNotice) {
            showAlert(
              "Allowance cycles need review",
              "Some allowance dates overlap after date normalization. Open Allowance management to review the flagged cycles.",
              [
                { text: "Open Allowance management", onPress: () => router.navigate("/allowance") },
                { text: "Later" },
              ],
            );
          }
          const current = pickCurrentCycle(cycles, manilaToday());
          setTransactions(recent);
          setSettings(appSettings);
          setDashboard(
            current
              ? {
                  summary: summarizeCycle(current.cycle, allTransactions, manilaToday(), incomeEntries),
                  startDate: current.cycle.startDate,
                  endDate: current.cycle.endDate,
                }
              : null,
          );
        } catch (error) {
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
    }, [db, router, showAlert]),
  );

  const currency = settings?.currency ?? "PHP";
  const preferences = settings?.preferences ?? DEFAULT_PREFERENCES;
  const displayMoney = (amount: number) =>
    formatMoneyWithPreferences(amount, currency, preferences);
  const displayHeroMoney = (amount: number) =>
    formatMoneyWithPreferences(amount, currency, { ...preferences, showDecimals: false });
  const summary = dashboard?.summary;
  const remaining = summary?.availableCentavos ?? 0;
  const spent = summary?.spentCentavos ?? 0;
  const spendable = summary?.spendableCentavos ?? 0;
  const spentRatio = spendable > 0 ? Math.min(1, Math.max(0, spent / spendable)) : 0;
  const periodLabel = dashboard
    ? `${formatDateWithPreference(dashboard.startDate, preferences.dateFormat)} – ${formatDateWithPreference(dashboard.endDate, preferences.dateFormat)}`
    : "Set up an allowance to start tracking";
  const dailyGuide = summary?.dailySafeLimitCentavos == null
    ? "—"
    : displayMoney(summary.dailySafeLimitCentavos);
  const hideBalance = Boolean(preferences.hideBalance && !balanceRevealed);

  return (
    <>
      <StatusBar style="light" />
      <Screen withNav contentContainerStyle={styles.content}>
        <View style={[styles.hero, { backgroundColor: colors.brand }]}>
          <View style={styles.header}>
            <AppText variant="heading" tone="onBrand">Gastador</AppText>
            <AppText variant="caption" tone="onBrandSecondary">Your allowance, in control.</AppText>
          </View>
          <AppText variant="label" tone="onBrandSecondary">Available to spend</AppText>
          <Pressable
            onPressIn={() => setBalanceRevealed(true)}
            onPressOut={() => setBalanceRevealed(false)}
            accessibilityRole="button"
            accessibilityLabel={hideBalance ? "Hidden balance. Hold to reveal." : "Available to spend"}
          >
            {hideBalance ? (
              <AppText variant="display" tone="onBrand" numberOfLines={1}>₱•••••</AppText>
            ) : summary ? (
              <AnimatedAmount
                value={remaining}
                format={displayHeroMoney}
                variant="display"
                tone="onBrand"
              />
            ) : (
              <AppText variant="display" tone="onBrand" numberOfLines={1}>
                {displayHeroMoney(0)}
              </AppText>
            )}
          </Pressable>
          <AppText variant="caption" tone="onBrandSecondary">{periodLabel}</AppText>
          <View style={styles.heroActions}>
            <Pressable
              onPress={() => router.push("/new-cycle")}
              accessibilityRole="button"
              accessibilityLabel="Start a new allowance cycle"
              style={[styles.heroAction, { backgroundColor: colors.ripple }]}
            >
              <SymbolView name={{ ios: "plus", android: "add", web: "add" }} tintColor={colors.onBrand} size={18} />
              <AppText variant="label" tone="onBrand">New cycle</AppText>
            </Pressable>
            <Pressable
              onPress={() => router.push("/add-money")}
              accessibilityRole="button"
              accessibilityLabel="Add money"
              style={styles.heroAction}
            >
              <SymbolView name={{ ios: "wallet.bifold", android: "account_balance_wallet", web: "account_balance_wallet" }} tintColor={colors.onBrand} size={18} />
              <AppText variant="label" tone="onBrand">Add money</AppText>
            </Pressable>
          </View>
        </View>

        <View style={styles.progressSection}>
          <View style={styles.progressHeading}>
            <AppText variant="bodyStrong">Spent so far</AppText>
            <AppText variant="amount" adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1}>{displayMoney(spent)}</AppText>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: colors.track }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${spentRatio * 100}%`, backgroundColor: colors.accent },
              ]}
            />
          </View>
          <View style={styles.progressFooter}>
            <AppText variant="caption" tone="secondary">{formatPercent(spent, spendable)} of available allowance</AppText>
            <View style={styles.dailyGuide}>
              <AppText variant="caption" tone="secondary">Daily guide</AppText>
              <AppText variant="label">{dailyGuide}</AppText>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <AppText variant="heading">Recent activity</AppText>
              <AppText variant="caption" tone="secondary">Your latest expenses</AppText>
            </View>
            <Pressable
              onPress={() => router.push("/expenses")}
              accessibilityRole="link"
              accessibilityLabel="See all expenses"
              style={styles.seeAll}
            >
              <AppText variant="label" tone="secondary">See all</AppText>
            </Pressable>
          </View>
          {loadError ? (
            <AppText variant="body" tone="secondary">We couldn’t load your expenses. Please try again.</AppText>
          ) : loading ? (
            <AppText variant="body" tone="secondary">Loading expenses…</AppText>
          ) : transactions.length === 0 ? (
            <View style={styles.emptyState}>
              <AppText variant="body" tone="secondary">No expenses yet.</AppText>
              <Pressable onPress={() => router.push("/new-expense")} accessibilityRole="button">
                <AppText variant="label" tone="secondary">Add your first expense</AppText>
              </Pressable>
            </View>
          ) : (
            <Group>
              {transactions.slice(0, 8).map((item, index) => (
                <EnterItem key={item.id} index={index}>
                  <ActivityRow
                    title={item.merchant?.trim() || item.categoryName || "Expense"}
                    meta={`${item.categoryName} · ${paymentLabel(item.paymentMethod)} · ${formatDateWithPreference(item.date, preferences.dateFormat)}, ${formatTime(item.occurredAt)}`}
                    amount={`−${displayMoney(item.amountCentavos)}`}
                    icon={categoryIcon(item.categoryName, colors.inkSecondary)}
                    onPress={item.source === "receipt" ? () => router.push({ pathname: "/receipt-details", params: { id: item.id } }) : undefined}
                  />
                </EnterItem>
              ))}
            </Group>
          )}
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.xl, paddingTop: space.lg },
  hero: { borderRadius: radius.lg, padding: space.xl, gap: space.sm },
  header: { gap: space.xs, marginBottom: space.md },
  heroActions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
  heroAction: { minHeight: size.touch, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm, borderRadius: radius.md },
  progressSection: { gap: space.sm },
  progressHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  progressTrack: { height: space.sm, borderRadius: radius.full, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: radius.full },
  progressFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  dailyGuide: { alignItems: "flex-end", gap: space.xs },
  section: { gap: space.sm },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  seeAll: { minHeight: size.touch, justifyContent: "center", paddingHorizontal: space.sm },
  emptyState: { justifyContent: "center", gap: space.sm },
});
