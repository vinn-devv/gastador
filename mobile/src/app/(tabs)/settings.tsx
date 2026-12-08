import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "expo-router";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";
import { CalendarDays, ChevronRight, CircleHelp, CreditCard, DollarSign, HardDrive, Hash, Info, Lock, Moon, SlidersHorizontal, Tag, Trash2, Type } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSQLiteContext } from "expo-sqlite";
import { createCustomPaymentMethod, deleteCustomPaymentMethod, getCategories, getCustomPaymentMethods, renameCustomPaymentMethod } from "@/data/repository";
import Constants from "expo-constants";
import { ScreenLayout } from "@/components/screen-layout";
import { Group } from "@/components/Group";
import { useAppAlert } from "@/components/app-alert";
import { ThemedText } from "@/components/themed-text";
import { navBarSpace } from "@/constants/layout";
import { useSettings } from "@/hooks/use-settings";
import type { CustomPaymentMethod, SettingsPreferences, CurrencyCode } from "@/domain/types";
import { TOUCH_TARGET } from "@/theme/tokens";

type PrefKey = keyof SettingsPreferences;

const labels: Partial<Record<PrefKey, Record<string, string>>> = {
  numberFormat: { comma: "1,234.56", dot: "1.234,56" },
  symbolPlacement: { before: "Before amount", after: "After amount", hidden: "Hidden" },
  dateFormat: { DMY: "DD/MM/YYYY", MDY: "MM/DD/YYYY", YMD: "YYYY-MM-DD", DMMM: "D MMM YYYY" },
  firstDayOfWeek: { sunday: "Sunday", monday: "Monday" },
  textSize: { default: "Default", large: "Large" },
  defaultPaymentMethod: { cash: "Cash", gcash: "GCash", maya: "Maya", bank_transfer: "Bank", other: "Other" },
};
const currencyOptions: { code: CurrencyCode; label: string }[] = [
  { code: "PHP", label: "PHP · ₱" }, { code: "USD", label: "USD · $" },
  { code: "EUR", label: "EUR · €" }, { code: "SGD", label: "SGD · $" },
];

function Section({ title, children }: { title: string; children: ReactNode; delay?: number }) {
  return <View style={styles.section}>
    <ThemedText style={styles.sectionHeading}>{title.toUpperCase()}</ThemedText>
    <Group>{children}</Group>
  </View>;
}

function SettingIcon({ title }: { title: string }) {
  const value = title.toLowerCase();
  const Icon = value.includes("currency")
    ? DollarSign
    : value.includes("number")
      ? Hash
      : value.includes("date") || value.includes("day")
        ? CalendarDays
        : value.includes("text")
          ? Type
          : value.includes("payment") || value.includes("cash")
            ? CreditCard
            : value.includes("category")
              ? Tag
              : value.includes("backup")
                ? HardDrive
                : value.includes("privacy")
                  ? Lock
                  : value.includes("about") || value.includes("version")
                    ? Info
                    : value.includes("appearance")
                      ? Moon
                      : value.includes("help")
                        ? CircleHelp
                        : SlidersHorizontal;
  return <Icon size={20} color="#64748B" strokeWidth={1.75} />;
}

function SettingRow({ title, subtitle, value, onPress, toggle, danger = false, disabled = false }: {
  title: string; subtitle?: string; value?: string; onPress?: () => void;
  toggle?: { value: boolean; onChange: (value: boolean) => void }; danger?: boolean; disabled?: boolean;
}) {
  const current = toggle ? (toggle.value ? "On" : "Off") : value ?? subtitle ?? "Unavailable";
  const content = <>
    <View style={styles.rowText}>
      <View style={styles.rowTitleLine}>
        <SettingIcon title={title} />
        <ThemedText style={[styles.rowTitle, danger && styles.dangerText]}>{title}</ThemedText>
      </View>
      {subtitle ? <ThemedText style={styles.rowSubtitle}>{subtitle}</ThemedText> : null}
    </View>
    {toggle ? <Switch value={toggle.value} onValueChange={toggle.onChange} trackColor={{ false: "#CBD5E1", true: "#93BDFB" }} thumbColor={toggle.value ? "#2563EB" : "#FFFFFF"} /> :
      <View style={styles.trailing}>
        {value ? <ThemedText style={styles.rowValue}>{value}</ThemedText> : null}
        {onPress ? <ChevronRight size={18} color="#94A3B8" strokeWidth={1.75} /> : null}
      </View>}
  </>;
  const common = {
    accessibilityRole: (toggle ? "switch" : onPress ? "button" : "text") as "switch" | "button" | "text",
    accessibilityLabel: title + ", " + current,
    accessibilityState: toggle ? { checked: toggle.value, disabled } : { disabled: disabled || !onPress },
  };
  if (toggle) return <View style={[styles.row, disabled && styles.disabled]} {...common}>{content}</View>;
  return <Pressable disabled={!onPress || disabled} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]} {...common}>{content}</Pressable>;
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const showAlert = useAppAlert();
  const db = useSQLiteContext();
  const { settings, loading, update } = useSettings();
  const [methodsOpen, setMethodsOpen] = useState(false);
  const [methods, setMethods] = useState<CustomPaymentMethod[]>([]);
  const [methodName, setMethodName] = useState("");
  const [editingMethod, setEditingMethod] = useState<string | null>(null);
  const version = Constants.expoConfig?.version ?? "1.0.0";
  useEffect(() => { void getCustomPaymentMethods(db).then(setMethods).catch((error) => console.error("Could not load payment methods:", error)); }, [db]);

  const choose = (key: PrefKey, title: string, values: string[]) => {
    if (!settings) return;
    const current = String(settings.preferences[key]);
    showAlert(title, "Choose your preferred setting.", [
      ...values.map((value) => ({
        text: (labels[key]?.[value] ?? value) + (value === current ? "  ✓" : ""),
        onPress: () => void update({ preferences: { ...settings.preferences, [key]: value } }),
      })),
      { text: "Cancel", style: "cancel" },
    ]);
  };
  const openMethods = async () => {
    try { setMethods(await getCustomPaymentMethods(db)); setMethodName(""); setEditingMethod(null); setMethodsOpen(true); }
    catch (error) { console.error("Could not load payment methods:", error); showAlert("Payment methods unavailable", "Please try again."); }
  };
  const saveMethod = async () => {
    try {
      if (editingMethod) await renameCustomPaymentMethod(db, editingMethod, methodName);
      else await createCustomPaymentMethod(db, methodName);
      setMethods(await getCustomPaymentMethods(db)); setMethodName(""); setEditingMethod(null);
    } catch (error) { showAlert("Could not save payment method", error instanceof Error ? error.message : "Please try again."); }
  };
  const chooseDefaultMethod = () => {
    const options = [
      { value: "cash", label: "Cash" }, { value: "gcash", label: "GCash" },
      { value: "maya", label: "Maya" }, { value: "bank_transfer", label: "Bank" }, { value: "other", label: "Other" },
      ...methods.map((item) => ({ value: "custom:" + item.id, label: item.name })),
    ];
    showAlert("Default payment method", "Choose the method preselected for new expenses.", [
      ...options.map((item) => ({ text: item.label + (settings?.preferences.defaultPaymentMethod === item.value ? "  ✓" : ""), onPress: () => settings && void update({ preferences: { ...settings.preferences, defaultPaymentMethod: item.value as SettingsPreferences["defaultPaymentMethod"] } }) })),
      { text: "Cancel", style: "cancel" },
    ]);
  };
  const chooseCategory = async () => {
    if (!settings) return;
    try {
      const categories = (await getCategories(db)).filter((item) => !item.archivedAt);
      showAlert("Default category", "Choose the category preselected for new expenses.", [
        ...categories.map((item) => ({ text: item.name + (settings.preferences.defaultCategoryId === item.id ? "  ✓" : ""), onPress: () => void update({ preferences: { ...settings.preferences, defaultCategoryId: item.id } }) })),
        { text: "Cancel", style: "cancel" },
      ]);
    } catch (error) {
      console.error("Could not load categories:", error);
      showAlert("Categories unavailable", "Please try again.");
    }
  };
  const chooseCurrency = () => showAlert("Currency", "Choose the currency used to display amounts.", [
    ...currencyOptions.map((item) => ({ text: item.label + (settings?.currency === item.code ? "  ✓" : ""), onPress: () => void update({ currency: item.code }) })),
    { text: "Cancel", style: "cancel" },
  ]);
  const toggle = (key: PrefKey, value: boolean) => {
    if (settings) void update({ preferences: { ...settings.preferences, [key]: value } });
  };
  const value = (key: PrefKey) => labels[key]?.[String(settings?.preferences[key])] ?? String(settings?.preferences[key] ?? "");

  return <ScreenLayout title="Settings" subtitle="" insetSheet>
    <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.content, { paddingBottom: navBarSpace(insets.bottom) + 48 }]}>
      {loading || !settings ? <ThemedText style={styles.loading}>Loading settings…</ThemedText> : <>
        <Section title="Preferences" delay={0}>
          <SettingRow title="Currency" value={currencyOptions.find((item) => item.code === settings.currency)?.label ?? settings.currency} onPress={chooseCurrency} />
          <SettingRow title="Number format" value={value("numberFormat")} onPress={() => choose("numberFormat", "Number format", ["comma", "dot"])} />
          <SettingRow title="Currency symbol" value={value("symbolPlacement")} onPress={() => choose("symbolPlacement", "Currency symbol", ["before", "after", "hidden"])} />
          <SettingRow title="Show decimals" toggle={{ value: settings.preferences.showDecimals, onChange: (v) => toggle("showDecimals", v) }} />
          <SettingRow title="Date format" value={value("dateFormat")} onPress={() => choose("dateFormat", "Date format", ["DMY", "MDY", "YMD", "DMMM"])} />
          <SettingRow title="Week starts on" value={value("firstDayOfWeek")} onPress={() => choose("firstDayOfWeek", "Week starts on", ["sunday", "monday"])} />
        </Section>
        <Section title="Expenses" delay={80}>
          <SettingRow title="Payment methods" subtitle="Manage custom payment methods" onPress={() => void openMethods()} />
          <SettingRow title="Default category" value={settings.preferences.defaultCategoryId || "First available"} onPress={() => void chooseCategory()} />
          <SettingRow title="Default payment" value={methods.find((item) => settings.preferences.defaultPaymentMethod === "custom:" + item.id)?.name ?? value("defaultPaymentMethod")} onPress={chooseDefaultMethod} />
        </Section>
        <Section title="About" delay={160}>
          <SettingRow title="How Gastador works" onPress={() => router.push("/how-it-works")} />
          <SettingRow title="Open-source licenses" onPress={() => showAlert("Open-source licenses", "License details are available from the third-party packages used by Gastador.")} />
          <View style={styles.versionRow}>
            <ThemedText style={styles.rowTitle}>Version</ThemedText><ThemedText style={styles.rowValue}>{version}</ThemedText>
          </View>
        </Section>
      </>}
    </ScrollView>

    <Modal visible={methodsOpen} animationType="slide" transparent onRequestClose={() => setMethodsOpen(false)}>
      <View style={styles.modalBackdrop}><View style={styles.modalCard}>
        <View style={styles.modalHeader}><ThemedText style={styles.modalTitle}>Payment methods</ThemedText><Pressable accessibilityRole="button" accessibilityLabel="Close payment methods" onPress={() => setMethodsOpen(false)}><ThemedText style={styles.modalClose}>Done</ThemedText></Pressable></View>
        <ThemedText style={styles.note}>Built-in methods: Cash, GCash, Maya, Bank and Other. Add your own below.</ThemedText>
        {methods.map((item) => <View key={item.id} style={styles.categoryItem}>
          <Pressable style={styles.categoryNameArea} accessibilityRole="button" accessibilityLabel={"Rename " + item.name} onPress={() => { setEditingMethod(item.id); setMethodName(item.name); }}><ThemedText style={styles.rowTitle}>{item.name}</ThemedText></Pressable>
          <Pressable style={styles.smallAction} accessibilityRole="button" accessibilityLabel={"Delete " + item.name} onPress={() => showAlert("Remove payment method?", "Past expenses will keep this method in their history.", [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: async () => { await deleteCustomPaymentMethod(db, item.id); setMethods(await getCustomPaymentMethods(db)); const currentSettings = settings; if (currentSettings && currentSettings.preferences.defaultPaymentMethod === "custom:" + item.id) void update({ preferences: { ...currentSettings.preferences, defaultPaymentMethod: "cash" } }); } }])}><Trash2 size={17} color="#DC2626" strokeWidth={1.75} /></Pressable>
        </View>)}
        <ThemedText style={styles.editorHeading}>{editingMethod ? "RENAME METHOD" : "NEW METHOD"}</ThemedText>
        <TextInput value={methodName} onChangeText={setMethodName} placeholder="e.g. Credit card" placeholderTextColor="#94A3B8" style={styles.categoryInput} maxLength={32} accessibilityLabel="Payment method name" />
        <View style={styles.modalActions}><Pressable style={styles.secondaryButton} onPress={() => { setEditingMethod(null); setMethodName(""); }}><ThemedText style={styles.secondaryButtonText}>New</ThemedText></Pressable><Pressable style={styles.primaryButton} onPress={() => void saveMethod()}><ThemedText style={styles.primaryButtonText}>{editingMethod ? "Save changes" : "Add method"}</ThemedText></Pressable></View>
      </View></View>
    </Modal>
  </ScreenLayout>;
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: 22, paddingTop: 18, gap: 18 },
  section: { gap: 8 },
  sectionHeading: { color: "#475569", fontFamily: "IBMPlexSans_700Bold", fontSize: 13, letterSpacing: 0.65, paddingHorizontal: 4 },
  row: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.55 },
  dangerText: { color: "#DC2626" },
  rowText: { flex: 1, gap: 2 },
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowTitle: { color: "#0F172A", fontFamily: "IBMPlexSans_600SemiBold", fontSize: 16 },
  rowSubtitle: { color: "#64748B", fontFamily: "IBMPlexSans_500Medium", fontSize: 13 },
  rowValue: { color: "#475569", fontFamily: "IBMPlexSans_600SemiBold", fontSize: 14 },
  trailing: { flexDirection: "row", alignItems: "center", gap: 6 },
  note: { color: "#475569", fontFamily: "IBMPlexSans_400Regular", fontSize: 13, paddingVertical: 8 },
  versionRow: { minHeight: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  loading: { padding: 20, color: "#475569" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15,23,42,0.38)" },
  modalCard: { maxHeight: "88%", backgroundColor: "#FFFFFF", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, gap: 12 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalTitle: { color: "#0F172A", fontFamily: "IBMPlexSans_700Bold", fontSize: 22 },
  modalClose: { color: "#2563EB", fontFamily: "IBMPlexSans_700Bold", fontSize: 15 },
  categoryList: { maxHeight: 300 },
  categoryItem: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E2E8F0" },
  categorySwatch: { width: 13, height: 13, borderRadius: 7 },
  categoryNameArea: { flex: 1, justifyContent: "center", minHeight: 48 },
  smallAction: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: "center", justifyContent: "center" },
  editorHeading: { color: "#475569", fontFamily: "IBMPlexSans_700Bold", fontSize: 12, letterSpacing: 0.6 },
  categoryInput: { minHeight: 48, borderRadius: 14, backgroundColor: "#F1F5F9", paddingHorizontal: 14, color: "#0F172A", fontFamily: "IBMPlexSans_600SemiBold", fontSize: 16 },
  palette: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  paletteDot: { width: 27, height: 27, borderRadius: 14 },
  paletteSelected: { borderWidth: 3, borderColor: "#0F172A" },
  modalActions: { flexDirection: "row", gap: 10 },
  secondaryButton: { minHeight: 48, minWidth: 72, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#EAF1FF" },
  secondaryButtonText: { color: "#1D4ED8", fontFamily: "IBMPlexSans_700Bold", fontSize: 15 },
  primaryButton: { flex: 1, minHeight: 48, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#2563EB" },
  primaryButtonText: { color: "#FFFFFF", fontFamily: "IBMPlexSans_700Bold", fontSize: 15 },
});
