import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateField } from "@/components/date-field";
import { ScreenLayout } from "@/components/screen-layout";
import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/hooks/use-theme";
import { createIncomeEntry, getSettings } from "@/data/repository";
import { manilaToday } from "@/domain/dates";
import { formatMoneyWithPreferences, parseMoney } from "@/domain/money";
import { DEFAULT_PREFERENCES, type IncomeSource, type SettingsPreferences } from "@/domain/types";
import { SHEET_GAP } from "@/constants/layout";

const SOURCES: { value: IncomeSource; label: string }[] = [
  { value: "extra_money", label: "Extra money" },
  { value: "gift", label: "Gift" },
  { value: "refund", label: "Refund" },
  { value: "side_income", label: "Side income" },
  { value: "other", label: "Other" },
];

export default function AddMoneyScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(manilaToday());
  const [source, setSource] = useState<IncomeSource>("extra_money");
  const [note, setNote] = useState("");
  const [currency, setCurrency] = useState("PHP");
  const [preferences, setPreferences] = useState<SettingsPreferences>(DEFAULT_PREFERENCES);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void getSettings(db).then((settings) => {
      if (!active) return;
      setCurrency(settings.currency);
      setPreferences(settings.preferences);
    }).catch((loadError) => console.error("Could not load money preferences:", loadError));
    return () => { active = false; };
  }, [db]);

  const cents = parseMoney(amount);
  const invalidAmount = cents === null || cents <= 0;
  const fieldStyle = [styles.input, { backgroundColor: theme.surface, borderColor: theme.line, color: theme.text }];
  const displayMoney = (value: number) => formatMoneyWithPreferences(value, currency, preferences);

  async function save() {
    if (cents === null || cents <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await createIncomeEntry(db, { amountCentavos: cents, date, source, note });
      router.back();
    } catch (saveError) {
      console.error("Could not add money:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Your money entry could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScreenLayout title="Add money" subtitle="Record extra money received without changing your allowance." onBack={() => router.back()} stackScreen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + SHEET_GAP + 24 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.sheet}>
            <View style={[styles.infoPanel, { backgroundColor: theme.primarySoft }]}>
              <ThemedText style={[styles.infoTitle, { color: theme.primary }]}>Additional money</ThemedText>
              <ThemedText type="small" themeColor="muted">This is tracked separately and added to the available balance for the cycle covering the date you choose. Your original allowance stays unchanged.</ThemedText>
            </View>

            <View style={styles.amountArea}>
              <ThemedText style={[styles.label, { color: theme.text }]}>Amount received</ThemedText>
              <View style={[styles.amountWrap, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                <ThemedText style={[styles.currency, { color: theme.primary }]}>{currency === "PHP" ? "₱" : currency}</ThemedText>
                <TextInput value={amount} onChangeText={(value) => { setAmount(value.replace(/[^0-9.]/g, "").replace(/(\\..*)\\./g, "$1")); setError(""); }} placeholder="0.00" placeholderTextColor={theme.muted} keyboardType="decimal-pad" accessibilityLabel="Amount received" style={[styles.amountInput, { color: theme.text }]} />
              </View>
              {!!amount && !invalidAmount ? <ThemedText type="small" themeColor="muted">Adding {displayMoney(cents ?? 0)} to your funds.</ThemedText> : null}
            </View>

            <View style={styles.field}>
              <ThemedText style={[styles.label, { color: theme.text }]}>Where did it come from?</ThemedText>
              <View style={styles.options}>
                {SOURCES.map((item) => {
                  const selected = source === item.value;
                  return <Pressable key={item.value} onPress={() => setSource(item.value)} accessibilityRole="radio" accessibilityState={{ selected }} style={[styles.option, { backgroundColor: selected ? theme.primarySoft : theme.surface, borderColor: selected ? theme.primary : theme.line }]}>
                    <ThemedText style={[styles.optionText, { color: selected ? theme.primary : theme.text }]}>{item.label}</ThemedText>
                  </Pressable>;
                })}
              </View>
            </View>

            <View style={styles.field}>
              <DateField label="Date received" value={date} onChange={setDate} maximumDate={manilaToday()} />
            </View>

            <View style={styles.field}>
              <ThemedText style={[styles.label, { color: theme.text }]}>Note (optional)</ThemedText>
              <TextInput value={note} onChangeText={setNote} placeholder="Add a short note" placeholderTextColor={theme.muted} accessibilityLabel="Optional note" style={[...fieldStyle, styles.note]} multiline />
            </View>

            {!!error && <View style={[styles.error, { backgroundColor: theme.dangerSoft }]}><ThemedText style={[styles.errorText, { color: theme.danger }]}>{error}</ThemedText></View>}
            <Pressable onPress={() => void save()} disabled={saving || invalidAmount} accessibilityRole="button" style={[styles.saveButton, { backgroundColor: theme.primary, opacity: saving || invalidAmount ? 0.55 : 1 }]}>
              <ThemedText style={styles.saveText}>{saving ? "Saving…" : "Add money"}</ThemedText>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  sheet: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  infoPanel: { padding: 14, borderRadius: 14, gap: 4, marginBottom: 22 },
  infoTitle: { fontFamily: "IBMPlexSans_700Bold", fontSize: 14 },
  amountArea: { gap: 8, marginBottom: 22 },
  label: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13 },
  amountWrap: { minHeight: 62, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  currency: { fontFamily: "IBMPlexSans_700Bold", fontSize: 24 },
  amountInput: { flex: 1, minWidth: 0, fontFamily: "IBMPlexSans_700Bold", fontSize: 26, paddingVertical: 8 },
  field: { marginBottom: 20, gap: 9 },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { minHeight: 42, borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, justifyContent: "center" },
  optionText: { fontFamily: "IBMPlexSans_500Medium", fontSize: 12 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontFamily: "IBMPlexSans_400Regular", fontSize: 14 },
  note: { minHeight: 78, paddingTop: 11, textAlignVertical: "top" },
  error: { padding: 12, borderRadius: 10, marginBottom: 14 },
  errorText: { fontFamily: "IBMPlexSans_500Medium", fontSize: 13 },
  saveButton: { minHeight: 52, borderRadius: 15, marginTop: 4, alignItems: "center", justifyContent: "center" },
  saveText: { color: "#FFFFFF", fontFamily: "IBMPlexSans_700Bold", fontSize: 15 },
});
