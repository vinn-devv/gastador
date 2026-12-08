import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SHEET_GAP } from "@/constants/layout";
import { radius, size, space, type as typography } from "@/theme/tokens";
import { ScreenLayout } from "@/components/screen-layout";
import { Group } from "@/components/Group";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Chip } from "@/components/Chip";
import { useAppAlert } from "@/components/app-alert";

import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/hooks/use-theme";
import { createTransaction, getAllTransactions, getCategories, getCycles, getCustomPaymentMethods, getSettings, getIncomeEntries, InsufficientFundsError } from "@/data/repository";
import { findDuplicate } from "@/domain/duplicates";
import { availableToSpendCentavos, cycleForDate } from "@/domain/allowance";
import { validateExpense } from "@/domain/spending-limit";
import { manilaToday, isValidDate } from "@/domain/dates";
import { formatMoneyWithPreferences, parseMoney } from "@/domain/money";
import { DEFAULT_PREFERENCES, PAYMENT_METHODS, type Category, type Cycle, type IncomeEntry, type PaymentMethod, type Transaction, type SettingsPreferences } from "@/domain/types";
import type { RootStackParamList } from "@/types/navigation";

export default function NewExpenseScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const showAlert = useAppAlert();
  const params = useLocalSearchParams<NonNullable<RootStackParamList["new-expense"]>>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [categories, setCategories] = useState<Category[]>([]);
  const [customMethods, setCustomMethods] = useState<import("@/domain/types").CustomPaymentMethod[]>([]);
  const [currency, setCurrency] = useState("PHP");
  const [displayPreferences, setDisplayPreferences] = useState<SettingsPreferences>(DEFAULT_PREFERENCES);
  const [amount, setAmount] = useState(params.amount ?? "");
  const [merchant, setMerchant] = useState(params.merchant ?? "");
  const [description, setDescription] = useState("");
  const [noteFocused, setNoteFocused] = useState(false);
  const [date] = useState(params.date ?? manilaToday());
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [incomeEntries, setIncomeEntries] = useState<IncomeEntry[]>([]);
  const [fundsError, setFundsError] = useState("");
  const invalidHapticSent = useRef(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        try {
          const [items, settings, cycles, transactions, methods, incomeEntries] = await Promise.all([
            getCategories(db), getSettings(db), getCycles(db), getAllTransactions(db), getCustomPaymentMethods(db), getIncomeEntries(db),
          ]);
          if (!active) return;
          setCategories(items.filter((item) => !item.archivedAt));
          setCurrency(settings.currency);
          setDisplayPreferences(settings.preferences);
          setCustomMethods(methods);
          setCycles(cycles);
          setTransactions(transactions);
          setIncomeEntries(incomeEntries);
          setCategoryId((current) => current || (settings.preferences.defaultCategoryId && items.some((item) => item.id === settings.preferences.defaultCategoryId && !item.archivedAt) ? settings.preferences.defaultCategoryId : items.find((item) => !item.archivedAt)?.id) || "");
          setPaymentMethod(settings.preferences.defaultPaymentMethod);

        } catch (loadError) {
          console.error("Could not load expense form:", loadError);
          if (active) setError("Could not load your categories. Please try again.");
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => { active = false; };
    }, [db]),
  );

  const displayMoney = (amount: number) => formatMoneyWithPreferences(amount, currency, displayPreferences);
  const selectedCycle = cycleForDate(cycles, date);
  const selectedCycleRemaining = selectedCycle
    ? availableToSpendCentavos(selectedCycle, transactions, incomeEntries)
    : null;
  const parsedAmount = parseMoney(amount);
  const amountIsInvalid = parsedAmount === null || parsedAmount <= 0;
  const insufficientFunds = Boolean(
    selectedCycle &&
    parsedAmount !== null &&
    parsedAmount > 0 &&
    !validateExpense({
      amountCentavos: parsedAmount,
      remainingCentavos: selectedCycleRemaining ?? 0,
    }).ok,
  );
  const liveFundsMessage = insufficientFunds
    ? selectedCycleRemaining === 0
      ? "You have no allowance left."
      : `Not enough allowance. You only have ${displayMoney(selectedCycleRemaining ?? 0)} left.`
    : fundsError;

  useEffect(() => {
    if (insufficientFunds && !invalidHapticSent.current) {
      invalidHapticSent.current = true;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else if (!insufficientFunds) {
      invalidHapticSent.current = false;
    }
  }, [insufficientFunds]);

  async function save(force = false) {
    const cents = parsedAmount;
    if (cents === null || cents <= 0) { setError("Enter an amount greater than zero."); return; }
    if (selectedCycle && cents !== null && cents > 0 && insufficientFunds) {
      showAlert("Expense not allowed", `This expense exceeds your available allowance of ${displayMoney(selectedCycleRemaining ?? 0)}. Reduce the amount to continue.`, [{ text: "OK" }]);
      return;
    }
    if (!categoryId) { setError("Choose a category."); return; }
    if (!isValidDate(date) || date > manilaToday()) { setError("Invalid expense date."); return; }

    setSaving(true);
    setError("");
    setFundsError("");
    try {
      const duplicate = findDuplicate(transactions, {
        amountCentavos: cents,
        date,
        merchant,
        paymentMethod,
        externalReference: params.externalReference ?? null,
      });
      if (duplicate && !force) {
        showAlert("Possible duplicate", "This looks like one you already added. Do you still want to save it?", [
          { text: "Cancel", style: "cancel" },
          { text: "Save anyway", onPress: () => void save(true) },
        ]);
        return;
      }
      await createTransaction(db, { amountCentavos: cents, date, merchant, categoryId, paymentMethod, description, externalReference: params.externalReference ?? null });
      router.back();
    } catch (saveError) {
      if (saveError instanceof InsufficientFundsError) {
        setFundsError(saveError.remainingCentavos === 0
          ? "You have no allowance left."
          : `Not enough allowance. You only have ${displayMoney(saveError.remainingCentavos)} left.`);
      } else {
        console.error("Could not save expense:", saveError);
        setError("Your expense could not be saved. Please check the details and try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  const fieldStyle = [styles.input, { backgroundColor: theme.surface, borderColor: theme.line, color: theme.text }];

  return (
    <ScreenLayout title="Add expense" subtitle="Record what you spent and keep your allowance up to date." onBack={() => router.back()} stackScreen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + SHEET_GAP + space.xl }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.sheet}>
          <ThemedText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.availableCaption, { color: theme.muted }]}>
            Available to spend · {selectedCycleRemaining === null ? "No allowance for this date" : displayMoney(selectedCycleRemaining)}
          </ThemedText>

          <Group padding="lg">
          <View style={styles.amountArea}>
            <ThemedText style={[styles.amountLabel, { color: theme.text }]}>How much did you spend?</ThemedText>
            <View style={[styles.amountInputWrap, { borderColor: theme.line, backgroundColor: theme.surface }]}>
              <ThemedText style={[styles.currencyPrefix, { color: theme.primary }]}>{currency === "PHP" ? "₱" : currency}</ThemedText>
              <TextInput autoFocus maxFontSizeMultiplier={1.2} value={amount} onChangeText={(value) => { setAmount(value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1")); setError(""); setFundsError(""); }} placeholder="0.00" placeholderTextColor={theme.muted} keyboardType="decimal-pad" accessibilityLabel="Expense amount" style={[styles.amountInput, { color: theme.text }]} />
            </View>
            {!!liveFundsMessage && <ThemedText accessibilityLiveRegion="polite" style={[styles.fundsError, { color: theme.warning }]}>{liveFundsMessage}</ThemedText>}
          </View>

          <Field label="What was it for?" value={merchant} onChangeText={setMerchant} placeholder="e.g. Lunch, Jeepney fare" style={fieldStyle} />

          <View style={styles.field}>
            <View style={styles.fieldHeading}><ThemedText style={[styles.label, { color: theme.text }]}>Category</ThemedText><ThemedText style={[styles.fieldHint, { color: theme.muted }]}>Choose the closest match.</ThemedText></View>
            {loading ? <ThemedText style={[styles.muted, { color: theme.muted }]}>Loading categories…</ThemedText> : (
              <View style={styles.optionGrid}>
                {categories.map((category) => {
                  const selected = categoryId === category.id;
                  return <Chip key={category.id} label={category.name} selected={selected} onPress={() => setCategoryId(category.id)} />;
                })}
              </View>
            )}
          </View>

          <View style={styles.field}>
            <ThemedText style={[styles.label, { color: theme.text }]}>Paid with</ThemedText>
            <View style={styles.optionGrid}>
              {[...PAYMENT_METHODS, ...customMethods.map((method) => ({ value: ("custom:" + method.id) as PaymentMethod, label: method.name }))].map((method) => {
                const selected = paymentMethod === method.value;
                return <Chip key={method.value} label={method.label} selected={selected} onPress={() => setPaymentMethod(method.value)} />;
              })}
            </View>
          </View>

          <Field label="Note (optional)" value={description} onChangeText={setDescription} placeholder="Add a short note" onFocus={() => setNoteFocused(true)} onBlur={() => setNoteFocused(false)} multiline={noteFocused} numberOfLines={noteFocused ? 4 : 1} style={[...fieldStyle, styles.noteInput, noteFocused && styles.noteInputExpanded]} />

          {!!error && <View style={[styles.error, { backgroundColor: theme.dangerSoft }]}><ThemedText style={[styles.errorText, { color: theme.danger }]}>{error}</ThemedText></View>}

          </Group>
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16), backgroundColor: theme.background, borderTopColor: theme.line }]}>
        <Button label="Save expense" onPress={() => void save()} disabled={loading || amountIsInvalid || !categoryId || !isValidDate(date) || date > manilaToday()} loading={saving} />
      </View>
      </KeyboardAvoidingView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  sheet: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.xl },
  availableCaption: { fontFamily: "IBMPlexSans_500Medium", fontSize: typography.caption.fontSize, marginBottom: space.lg },
  amountArea: { paddingVertical: space.xs, marginBottom: space.lg, gap: space.sm },
  amountLabel: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: typography.label.fontSize },
  amountInputWrap: { minHeight: size.heroInput, borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: space.lg, flexDirection: "row", alignItems: "center", gap: space.sm },
  currencyPrefix: { fontFamily: "IBMPlexSans_700Bold", fontSize: typography.heading.fontSize },
  amountInput: { flex: 1, minWidth: 0, fontFamily: "IBMPlexSans_800ExtraBold", fontSize: typography.amountHero.fontSize, paddingVertical: space.sm },
  fundsError: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: typography.bodyStrong.fontSize },
  field: { marginBottom: space.lg, gap: space.sm },
  fieldHeading: { gap: space.xs },
  fieldHint: { fontFamily: "IBMPlexSans_400Regular", fontSize: typography.caption.fontSize },
  label: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: typography.label.fontSize },
  input: { minHeight: size.field, borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: space.lg, fontFamily: "IBMPlexSans_400Regular", fontSize: typography.body.fontSize },
  optionGrid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  muted: { fontSize: typography.caption.fontSize },
  noteInput: { minHeight: size.field, paddingTop: space.md },
  noteInputExpanded: { minHeight: space.xxxl * 2, textAlignVertical: "top" },
  error: { padding: space.md, borderRadius: radius.sm, marginBottom: space.md },
  errorText: { fontFamily: "IBMPlexSans_500Medium", fontSize: typography.caption.fontSize },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
