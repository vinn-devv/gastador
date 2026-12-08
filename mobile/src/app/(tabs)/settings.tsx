import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSQLiteContext } from "expo-sqlite";
import { createCustomPaymentMethod, deleteCustomPaymentMethod, getCategories, getCustomPaymentMethods, renameCustomPaymentMethod } from "@/data/repository";
import Constants from "expo-constants";
import { ScreenLayout } from "@/components/screen-layout";
import { Group, Section } from "@/components/Group";
import { AppText } from "@/components/AppText";
import { useAppAlert } from "@/components/app-alert";
import { ThemedText } from "@/components/themed-text";
import { navBarSpace } from "@/constants/layout";
import { useSettings } from "@/hooks/use-settings";
import type { CustomPaymentMethod, SettingsPreferences, CurrencyCode } from "@/domain/types";
import { NAV_HEIGHT, TOUCH_TARGET, radius, space, tracking, type as typography } from "@/theme/tokens";
import { useTheme } from "@/hooks/use-theme";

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


function SettingIcon({ title }: { title: string }) {
  const theme = useTheme();
  const value = title.toLowerCase();
  const name = value.includes("currency")
    ? "dollarsign.circle"
    : value.includes("number")
      ? "number"
      : value.includes("date") || value.includes("day")
        ? "calendar"
        : value.includes("text")
          ? "textformat.size"
          : value.includes("payment") || value.includes("cash")
            ? "creditcard"
            : value.includes("category")
              ? "tag"
              : value.includes("backup")
                ? "externaldrive"
                : value.includes("privacy")
                  ? "lock"
                  : value.includes("about") || value.includes("version")
                    ? "info.circle"
                    : value.includes("appearance")
                      ? "moon"
                      : value.includes("help")
                        ? "questionmark.circle"
                        : "slider.horizontal.3";
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SymbolView name={{ ios: name, android: "settings", web: "settings" }} size={20} tintColor={theme.muted} /></View>;
}

function SettingRow({ title, subtitle, value, onPress, toggle, danger = false, disabled = false }: {
  title: string; subtitle?: string; value?: string; onPress?: () => void;
  toggle?: { value: boolean; onChange: (value: boolean) => void }; danger?: boolean; disabled?: boolean;
}) {
  const theme = useTheme();
  const current = toggle ? (toggle.value ? "On" : "Off") : value ?? subtitle ?? "Unavailable";
  const content = <>
    <View style={styles.rowText}>
      <View style={styles.rowTitleLine}>
        <SettingIcon title={title} />
        <AppText variant="bodyStrong" style={danger ? { color: theme.danger } : undefined}>{title}</AppText>
      </View>
      {subtitle ? <AppText variant="caption" tone="secondary">{subtitle}</AppText> : null}
    </View>
    {toggle ? <Switch value={toggle.value} onValueChange={toggle.onChange} trackColor={{ false: theme.line, true: theme.accentSoft }} thumbColor={toggle.value ? theme.primary : theme.surface} /> :
      <View style={styles.trailing}>
        {value ? <AppText variant="amount" tone="secondary">{value}</AppText> : null}
        {onPress ? <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={18} tintColor={theme.muted} /> : null}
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
  const theme = useTheme();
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
      {loading || !settings ? <ThemedText style={[styles.loading, { color: theme.textSecondary }]}>Loading settings…</ThemedText> : <>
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
            <AppText variant="bodyStrong">Version</AppText><AppText variant="amount" tone="secondary">{version}</AppText>
          </View>
        </Section>
      </>}
    </ScrollView>

    <Modal visible={methodsOpen} animationType="slide" transparent onRequestClose={() => setMethodsOpen(false)}>
      <View style={[styles.modalBackdrop, { backgroundColor: theme.scrim }]}><View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
        <View style={styles.modalHeader}><ThemedText style={[styles.modalTitle, { color: theme.text }]}>Payment methods</ThemedText><Pressable accessibilityRole="button" accessibilityLabel="Close payment methods" onPress={() => setMethodsOpen(false)}><ThemedText style={[styles.modalClose, { color: theme.primary }]}>Done</ThemedText></Pressable></View>
        <ThemedText style={[styles.note, { color: theme.textSecondary }]}>Built-in methods: Cash, GCash, Maya, Bank and Other. Add your own below.</ThemedText>
        {methods.map((item) => <View key={item.id} style={styles.categoryItem}>
          <Pressable style={styles.categoryNameArea} accessibilityRole="button" accessibilityLabel={"Rename " + item.name} onPress={() => { setEditingMethod(item.id); setMethodName(item.name); }}><AppText variant="bodyStrong">{item.name}</AppText></Pressable>
          <Pressable style={styles.smallAction} accessibilityRole="button" accessibilityLabel={"Delete " + item.name} onPress={() => showAlert("Remove payment method?", "Past expenses will keep this method in their history.", [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: async () => { await deleteCustomPaymentMethod(db, item.id); setMethods(await getCustomPaymentMethods(db)); const currentSettings = settings; if (currentSettings && currentSettings.preferences.defaultPaymentMethod === "custom:" + item.id) void update({ preferences: { ...currentSettings.preferences, defaultPaymentMethod: "cash" } }); } }])}><SymbolView name={{ ios: "trash", android: "delete", web: "delete" }} size={17} tintColor={theme.danger} /></Pressable>
        </View>)}
        <ThemedText style={[styles.editorHeading, { color: theme.textSecondary }]}>{editingMethod ? "RENAME METHOD" : "NEW METHOD"}</ThemedText>
        <TextInput value={methodName} onChangeText={setMethodName} placeholder="e.g. Credit card" placeholderTextColor={theme.muted} style={[styles.categoryInput, { backgroundColor: theme.surfaceMuted, color: theme.text }]} maxLength={32} accessibilityLabel="Payment method name" />
        <View style={styles.modalActions}><Pressable style={styles.secondaryButton} onPress={() => { setEditingMethod(null); setMethodName(""); }}><ThemedText style={[styles.secondaryButtonText, { color: theme.primary }]}>New</ThemedText></Pressable><Pressable style={styles.primaryButton} onPress={() => void saveMethod()}><ThemedText style={[styles.primaryButtonText, { color: theme.onPrimary }]}>{editingMethod ? "Save changes" : "Add method"}</ThemedText></Pressable></View>
      </View></View>
    </Modal>
  </ScreenLayout>;
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.xl },
  section: { gap: space.sm },
  row: { minHeight: TOUCH_TARGET + space.sm, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.55 },
  rowText: { flex: 1, gap: space.xs },
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: space.md },
  trailing: { flexDirection: "row", alignItems: "center", gap: space.sm },
  note: { fontFamily: "IBMPlexSans_400Regular", fontSize: typography.caption.fontSize, paddingVertical: space.sm },
  versionRow: { minHeight: NAV_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.xs },
  loading: { padding: space.xl },
  modalBackdrop: { flex: 1, justifyContent: "flex-end" },
  modalCard: { maxHeight: "88%", borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.xl, gap: space.sm },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalTitle: { fontFamily: "IBMPlexSans_700Bold", fontSize: typography.heading.fontSize },
  modalClose: { fontFamily: "IBMPlexSans_700Bold", fontSize: typography.label.fontSize },
  categoryList: { maxHeight: 300 },
  categoryItem: { minHeight: TOUCH_TARGET + space.xs, flexDirection: "row", alignItems: "center", gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  categorySwatch: { width: space.md, height: space.md, borderRadius: radius.full },
  categoryNameArea: { flex: 1, justifyContent: "center", minHeight: TOUCH_TARGET },
  smallAction: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: "center", justifyContent: "center" },
  editorHeading: { fontFamily: "IBMPlexSans_700Bold", fontSize: typography.caption.fontSize, letterSpacing: tracking.label },
  categoryInput: { minHeight: TOUCH_TARGET, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: "IBMPlexSans_600SemiBold", fontSize: typography.body.fontSize },
  palette: { flexDirection: "row", justifyContent: "space-between", paddingVertical: space.xs },
  paletteDot: { width: space.xxl - space.xs, height: space.xxl - space.xs, borderRadius: radius.full },
  modalActions: { flexDirection: "row", gap: space.sm },
  secondaryButton: { minHeight: TOUCH_TARGET, minWidth: 72, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  secondaryButtonText: { fontFamily: "IBMPlexSans_700Bold", fontSize: typography.label.fontSize },
  primaryButton: { flex: 1, minHeight: TOUCH_TARGET, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  primaryButtonText: { fontFamily: "IBMPlexSans_700Bold", fontSize: typography.label.fontSize },
});
