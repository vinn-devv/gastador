import { useCallback, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityRow } from "@/components/ActivityRow";
import { AppText } from "@/components/AppText";
import { Group, Section } from "@/components/Group";
import { Row } from "@/components/Row";
import { ScreenLayout } from "@/components/screen-layout";
import { navBarSpace } from "@/constants/layout";
import {
  getAllTransactions,
  getIncomeEntries,
  getCategories,
  getSettings,
} from "@/data/repository";
import { formatDateWithPreference, formatTime } from "@/domain/dates";
import { formatMoneyWithPreferences } from "@/domain/money";
import {
  methodLabel,
  DEFAULT_PREFERENCES,
  type Category,
  type CurrencyCode,
  type Transaction,
  type IncomeEntry,
  type SettingsPreferences,
} from "@/domain/types";
import { useTheme } from "@/theme/useTheme";
import { radius, size, space, type as typography } from "@/theme/tokens";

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

function incomeLabel(source: IncomeEntry["source"]) {
  if (source === "extra_money") return "Extra money";
  if (source === "side_income") return "Side income";
  if (source === "refund") return "Refund";
  if (source === "gift") return "Gift";
  return "Other income";
}

export default function ActivityScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [incomeEntries, setIncomeEntries] = useState<IncomeEntry[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>("PHP");
  const [preferences, setPreferences] = useState<SettingsPreferences>(DEFAULT_PREFERENCES);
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
          setPreferences(settings.preferences);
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
  const filteredIncome = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return incomeEntries;
    return incomeEntries.filter((item) =>
      `${incomeLabel(item.source)} ${item.note ?? ""}`.toLowerCase().includes(needle),
    );
  }, [incomeEntries, query]);

  const total = filtered.reduce((sum, item) => sum + item.amountCentavos, 0);
  const displayMoney = (amount: number) =>
    formatMoneyWithPreferences(amount, currency, preferences);

  return (
    <ScreenLayout
      title="Activity"
      subtitle="Your complete spending history."
      onBack={() => router.back()}
      insetSheet
      headerAccessory={
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search merchant, category, or note"
          placeholderTextColor={colors.inkTertiary}
          returnKeyType="search"
          style={[
            styles.search,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairlineStrong,
              color: colors.ink,
            },
          ]}
          accessibilityLabel="Search expenses"
        />
      }
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: navBarSpace(insets.bottom) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.summary}>
          <View>
            <AppText variant="caption" tone="secondary">
              Showing {filtered.length} {filtered.length === 1 ? "expense" : "expenses"}
            </AppText>
            <AppText variant="title">{displayMoney(total)}</AppText>
          </View>
          <AppText variant="caption" tone="secondary">Total shown</AppText>
        </View>

        {filteredIncome.length > 0 ? (
          <Section title="Money added">
            <Group>
              {filteredIncome.map((item) => (
                <Row
                  key={item.id}
                  label={incomeLabel(item.source)}
                  hint={`${formatDateWithPreference(item.date, preferences.dateFormat)}${item.note ? ` · ${item.note}` : ""}`}
                  value={`+${displayMoney(item.amountCentavos)}`}
                  icon={<SymbolView name={{ ios: "wallet.bifold", android: "account_balance_wallet", web: "account_balance_wallet" }} size={20} tintColor={colors.inkSecondary} />}
                />
              ))}
            </Group>
          </Section>
        ) : null}

        {loadError ? (
          <AppText variant="body" tone="secondary">
            We couldn’t load your expenses. Please try again.
          </AppText>
        ) : loading ? (
          <AppText variant="body" tone="secondary">Loading expenses…</AppText>
        ) : filtered.length === 0 ? (
          <View style={styles.empty}>
            <AppText variant="bodyStrong">
              {transactions.length === 0 ? "No expenses yet" : "No matching expenses"}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {transactions.length === 0
                ? "Expenses you add will be listed here."
                : "Try another search term."}
            </AppText>
            {transactions.length === 0 ? (
              <Pressable
                onPress={() => router.push("/new-expense")}
                accessibilityRole="button"
                style={[styles.addExpense, { backgroundColor: colors.brand }]}
              >
                <AppText variant="label" tone="onBrand">Add your first expense</AppText>
              </Pressable>
            ) : null}
            {query.length > 0 ? (
              <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityRole="button">
                <AppText variant="label" tone="secondary">Clear search</AppText>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Section title="Expenses">
            <Group>
              {filtered.map((item) => {
                const category = categoryNames.get(item.categoryId) ?? "Unknown category";
                return (
                  <ActivityRow
                    key={item.id}
                    title={item.merchant?.trim() || category}
                    meta={`${category} · ${methodLabel(item.paymentMethod)} · ${formatDateWithPreference(item.date, preferences.dateFormat)}, ${formatTime(item.occurredAt)}`}
                    amount={`−${displayMoney(item.amountCentavos)}`}
                    icon={categoryIcon(category, colors.inkSecondary)}
                    onPress={item.source === "receipt"
                      ? () => router.push({ pathname: "/receipt-details", params: { id: item.id } })
                      : undefined}
                  />
                );
              })}
            </Group>
          </Section>
        )}
      </ScrollView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.xl },
  search: {
    minHeight: size.field,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    fontSize: typography.body.fontSize,
    marginBottom: space.xs,
  },
  summary: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: space.sm,
    paddingVertical: space.sm,
  },
  empty: { paddingVertical: space.xxl, alignItems: "center", gap: space.sm },
  addExpense: { minHeight: size.button, paddingHorizontal: space.xl, borderRadius: radius.md, alignItems: "center", justifyContent: "center", marginTop: space.sm },
});
