import { useCallback, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/hooks/use-theme";
import {
  getAllTransactions,
  getIncomeEntries,
  getCategories,
  getSettings,
} from "@/data/repository";
import { formatDate, formatTime } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import {
  methodLabel,
  type Category,
  type CurrencyCode,
  type Transaction,
  type IncomeEntry,
} from "@/domain/types";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, { FadeInDown } from "react-native-reanimated";
import { SHEET_GAP } from "@/constants/layout";
import { ScreenLayout } from "@/components/screen-layout";

export default function ActivityScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [incomeEntries, setIncomeEntries] = useState<IncomeEntry[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>("PHP");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        setLoading(true);
        setLoadError(false);
        try {
          const [all, categoryList, settings, income] = await Promise.all([
            getAllTransactions(db),
            getCategories(db),
            getSettings(db),
            getIncomeEntries(db),
          ]);
          if (!active) return;
          setTransactions(all);
          setIncomeEntries(income);
          setCategories(categoryList);
          setCurrency(settings.currency);
        } catch (error) {
          console.error("Failed to load activity:", error);
          if (active) setLoadError(true);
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

  const categoryNames = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return transactions;
    return transactions.filter((item) => {
      const category = categoryNames.get(item.categoryId) ?? "";
      return `${item.merchant} ${item.description ?? ""} ${category} ${item.paymentMethod}`
        .toLowerCase()
        .includes(needle);
    });
  }, [transactions, categoryNames, query]);

  const total = filtered.reduce((sum, item) => sum + item.amountCentavos, 0);

  return (
    <ScreenLayout title="Activity" subtitle="Your complete spending history." onBack={() => router.back()} insetSheet headerAccessory={<TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search merchant, category, or note"
        placeholderTextColor={theme.muted}
        returnKeyType="search"
        style={[
          styles.search,
          {
            backgroundColor: theme.surface,
            borderColor: theme.line,
            color: theme.text,
          },
        ]}
        accessibilityLabel="Search expenses"
      />}>
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + SHEET_GAP + 24, 132) }]}
      showsVerticalScrollIndicator={false}
    >




      <Reanimated.View entering={FadeInDown.duration(320).delay(40)}>
      <View
        style={[
          styles.summary,
          { backgroundColor: theme.surface, borderColor: theme.line },
        ]}
      >
        <View>
          <ThemedText type="small" themeColor="muted">
            Showing {filtered.length}{" "}
            {filtered.length === 1 ? "expense" : "expenses"}
          </ThemedText>
          <ThemedText style={[styles.total, { color: theme.text }]}>
            {formatMoney(total, currency)}
          </ThemedText>
        </View>
        <ThemedText type="small" themeColor="muted">
          Total shown
        </ThemedText>
      </View>
      </Reanimated.View>

      {incomeEntries.length > 0 && (
        <View style={styles.incomeSection}>
          <ThemedText style={styles.sectionTitle}>Money added</ThemedText>
          {incomeEntries.filter((item) => !query.trim() || `${item.source} ${item.note ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())).map((item, index, visible) => (
            <View key={item.id} style={[styles.incomeRow, index < visible.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line }]}>
              <View style={[styles.incomeDot, { backgroundColor: "#16A34A" }]} />
              <View style={styles.info}>
                <ThemedText style={styles.merchant}>{item.source === "extra_money" ? "Extra money" : item.source === "side_income" ? "Side income" : item.source === "refund" ? "Refund" : item.source === "gift" ? "Gift" : "Other income"}</ThemedText>
                <ThemedText type="small" themeColor="muted">{formatDate(item.date, false)}{item.note ? ` · ${item.note}` : ""}</ThemedText>
              </View>
              <ThemedText style={[styles.amount, { color: "#16A34A" }]}>+{formatMoney(item.amountCentavos, currency)}</ThemedText>
            </View>
          ))}
        </View>
      )}

      {loadError ? (
        <ThemedText type="small" themeColor="muted">
          We couldn&apos;t load your expenses. Please try again.
        </ThemedText>
      ) : loading ? (
        <ThemedText type="small" themeColor="muted">
          Loading expenses…
        </ThemedText>
      ) : filtered.length === 0 ? (
        <View style={styles.empty}>
          <ThemedText style={styles.emptyTitle}>
            {transactions.length === 0
              ? "No expenses yet"
              : "No matching expenses"}
          </ThemedText>
          <ThemedText type="small" themeColor="muted">
            {transactions.length === 0
              ? "Expenses you add will be listed here."
              : "Try another search term."}
          </ThemedText>
          {transactions.length === 0 && (
            <Pressable onPress={() => router.push("/new-expense")} accessibilityRole="button" style={[styles.addExpense, { backgroundColor: theme.primary }]}>
              <ThemedText style={styles.addExpenseText}>Add expense</ThemedText>
            </Pressable>
          )}
          {query.length > 0 && (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <ThemedText style={[styles.clear, { color: theme.primary }]}>
                Clear search
              </ThemedText>
            </Pressable>
          )}
        </View>
      ) : (
        <View>
          {filtered.map((item, index) => (
            <Reanimated.View key={item.id} entering={FadeInDown.duration(260).delay(Math.min(index * 35, 280))}>
            <Pressable
              onPress={item.source === "receipt" ? () => router.push({ pathname: "/receipt-details", params: { id: item.id } }) : undefined}
              accessibilityRole={item.source === "receipt" ? "button" : undefined}
              style={[
                styles.transaction,
                index < filtered.length - 1 && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.line,
                },
              ]}
            >
              <View style={[styles.rowRule, { backgroundColor: theme.primary }]} />
              <View style={styles.info}>
                <ThemedText style={styles.merchant} numberOfLines={1}>
                  {item.merchant?.trim() || categoryNames.get(item.categoryId) || "Unknown category"}
                </ThemedText>
                <ThemedText type="small" themeColor="muted" numberOfLines={1}>
                  {categoryNames.get(item.categoryId) ?? "Unknown category"} ·{" "}
                  {formatDate(item.date, false)}, {formatTime(item.occurredAt)}
                </ThemedText>
                <ThemedText type="small" themeColor="muted">
                  {methodLabel(item.paymentMethod)}
                </ThemedText>
              </View>
              <ThemedText style={styles.amount}>
                −{formatMoney(item.amountCentavos, currency)}
              </ThemedText>
            </Pressable>
            </Reanimated.View>
          ))}
        </View>
      )}
    </ScrollView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  rowRule: { width: 3, height: 34, borderRadius: 2 },
  incomeSection: { marginBottom: 18, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 14, backgroundColor: "#F0FDF4" },
  sectionTitle: { fontFamily: "IBMPlexSans_700Bold", fontSize: 14, marginBottom: 8, color: "#166534" },
  incomeRow: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 },
  incomeDot: { width: 9, height: 9, borderRadius: 5 },
  screen: { flex: 1 },
  content: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 24 },
  header: { gap: 3, marginBottom: 20 },
  title: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 30, lineHeight: 36 },
  search: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 14,
    fontFamily: "IBMPlexSans_400Regular",
    fontSize: 14,
    marginBottom: 16,
  },
  summary: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginBottom: 12,
  },
  total: {
    fontFamily: "IBMPlexSans_700Bold",
    fontSize: 25,
    marginTop: 2,
  },
  empty: { paddingVertical: 34, alignItems: "center", gap: 6 },
  emptyTitle: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 16 },
  clear: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13, marginTop: 8 },
  addExpense: { minHeight: 48, paddingHorizontal: 22, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 12 },
  addExpenseText: { color: "#FFFFFF", fontFamily: "IBMPlexSans_700Bold", fontSize: 14 },
  transaction: {
    minHeight: 78,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 11,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 15 },
  info: { flex: 1, gap: 2 },
  merchant: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 14 },
  amount: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13 },
});
