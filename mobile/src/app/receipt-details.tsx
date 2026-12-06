import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { ScreenLayout } from "@/components/screen-layout";
import { useAppAlert } from "@/components/app-alert";
import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/hooks/use-theme";
import { getAllTransactions, getCategories, getSettings, updateTransaction } from "@/data/repository";
import { formatDate } from "@/domain/dates";
import { parseMoney } from "@/domain/money";
import { methodLabel, type Category, type ReceiptItem, type Transaction } from "@/domain/types";

export default function ReceiptDetailsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const showAlert = useAppAlert();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currency, setCurrency] = useState("PHP");
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [address, setAddress] = useState("");
  const [date, setDate] = useState("");
  const [subtotal, setSubtotal] = useState("");
  const [tax, setTax] = useState("");
  const [tip, setTip] = useState("");
  const [discount, setDiscount] = useState("");
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [all, categoryList, settings] = await Promise.all([getAllTransactions(db), getCategories(db), getSettings(db)]);
        if (!active) return;
        const found = all.find((item) => item.id === id && item.source === "receipt");
        if (!found) {
          setError("Receipt expense not found.");
          return;
        }
        setTransaction(found);
        setCategories(categoryList);
        setCurrency(settings.currency);
        setAmount((found.amountCentavos / 100).toFixed(2));
        setMerchant(found.merchant);
        setAddress(found.merchantAddress ?? "");
        setDate(found.date);
        setSubtotal(found.subtotalCentavos == null ? "" : (found.subtotalCentavos / 100).toFixed(2));
        setTax(found.taxCentavos == null ? "" : (found.taxCentavos / 100).toFixed(2));
        setTip(found.tipCentavos == null ? "" : (found.tipCentavos / 100).toFixed(2));
        setDiscount(found.discountCentavos == null ? "" : (found.discountCentavos / 100).toFixed(2));
        setItems(found.receiptItems ?? []);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Could not load receipt details.");
      }
    }
    void load();
    return () => { active = false; };
  }, [db, id]);

  async function save() {
    if (!transaction || saving) return;
    const amountCentavos = parseMoney(amount);
    if (amountCentavos === null || amountCentavos <= 0) {
      setError("Enter a valid total greater than zero.");
      return;
    }
    const receiptItems = items;
    if (receiptItems.some((item) =>
      !Number.isInteger(item.quantity) || item.quantity < 1 || !item.name.trim() ||
      parseMoney(item.unitPrice) === null || parseMoney(item.lineTotal) === null
    )) {
      setError("Check each item quantity, name, unit price, and line total.");
      return;
    }
    const categoryId = transaction.categoryId;
    if (!categories.some((item) => item.id === categoryId && !item.archivedAt)) {
      setError("Choose an active category before saving.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await updateTransaction(db, transaction.id, {
        amountCentavos,
        date,
        merchant,
        categoryId,
        paymentMethod: transaction.paymentMethod,
        description: transaction.description,
        source: "receipt",
        ocrStatus: transaction.ocrStatus,
        externalReference: transaction.externalReference,
        receiptImageUri: transaction.receiptImageUri,
        receiptItems,
        subtotalCentavos: subtotal ? parseMoney(subtotal) : null,
        taxCentavos: tax ? parseMoney(tax) : null,
        tipCentavos: tip ? parseMoney(tip) : null,
        discountCentavos: discount ? parseMoney(discount) : null,
        merchantAddress: address || null,
        ocrRawText: transaction.ocrRawText,
        ocrConfidence: transaction.ocrConfidence,
      });
      showAlert("Receipt updated", "Your receipt expense has been updated.", [{ text: "Done", onPress: () => router.back() }]);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update receipt expense.");
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = [styles.input, { backgroundColor: theme.surface, borderColor: theme.line, color: theme.text }];
  const field = (label: string, value: string, onChange: (value: string) => void, keyboardType: "default" | "decimal-pad" = "default") => (
    <View style={styles.field}>
      <ThemedText style={styles.label}>{label}</ThemedText>
      <TextInput value={value} onChangeText={onChange} keyboardType={keyboardType} style={inputStyle} />
    </View>
  );

  return (
    <ScreenLayout title="Receipt details" subtitle="Review and edit the saved receipt." onBack={() => router.back()} stackScreen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!transaction ? <ThemedText>{error || "Loading receipt…"}</ThemedText> : <>
          {transaction.receiptImageUri ? <Image source={{ uri: transaction.receiptImageUri }} style={styles.photo} resizeMode="contain" /> : null}
          {field("Merchant", merchant, setMerchant)}
          {field("Address", address, setAddress)}
          {field("Date (YYYY-MM-DD)", date, setDate)}
          {field("Total (" + currency + ")", amount, setAmount, "decimal-pad")}
          {field("Subtotal", subtotal, setSubtotal, "decimal-pad")}
          {field("Tax", tax, setTax, "decimal-pad")}
          {field("Tip", tip, setTip, "decimal-pad")}
          {field("Discount", discount, setDiscount, "decimal-pad")}
          <ThemedText style={styles.sectionTitle}>Items</ThemedText>
          {items.map((item, index) => (
            <View key={index} style={styles.itemRow}>
              <TextInput value={String(item.quantity)} onChangeText={(value) => setItems(items.map((entry, i) => i === index ? { ...entry, quantity: Math.max(1, Number(value) || 1) } : entry))} keyboardType="number-pad" style={[styles.itemQuantity, inputStyle]} accessibilityLabel="Item quantity" />
              <TextInput value={item.name} onChangeText={(value) => setItems(items.map((entry, i) => i === index ? { ...entry, name: value } : entry))} style={[styles.itemName, inputStyle]} accessibilityLabel="Item name" />
              <TextInput value={item.unitPrice} onChangeText={(value) => setItems(items.map((entry, i) => i === index ? { ...entry, unitPrice: value } : entry))} keyboardType="decimal-pad" style={[styles.itemPrice, inputStyle]} accessibilityLabel="Unit price" />
              <TextInput value={item.lineTotal} onChangeText={(value) => setItems(items.map((entry, i) => i === index ? { ...entry, lineTotal: value } : entry))} keyboardType="decimal-pad" style={[styles.itemPrice, inputStyle]} accessibilityLabel="Line total" />
            </View>
          ))}
          <Pressable onPress={() => setItems([...items, { quantity: 1, name: "", unitPrice: "0.00", lineTotal: "0.00" }])} style={styles.addItem}>
            <ThemedText style={styles.addItemText}>Add item</ThemedText>
          </Pressable>
          <View style={styles.metadata}>
            <ThemedText>Payment method: {methodLabel(transaction.paymentMethod)}</ThemedText>
            <ThemedText>Category: {categories.find((item) => item.id === transaction.categoryId)?.name ?? "Unknown"}</ThemedText>
            <ThemedText>OCR confidence: {(transaction.ocrConfidence ?? "unknown").toUpperCase()}</ThemedText>
            <ThemedText>Saved date: {formatDate(transaction.date, false)}</ThemedText>
          </View>
          {!!error && <ThemedText style={{ color: theme.danger }}>{error}</ThemedText>}
          <Pressable onPress={() => void save()} disabled={saving} style={[styles.save, { backgroundColor: theme.primary, opacity: saving ? 0.6 : 1 }]}>
            <ThemedText style={styles.saveText}>{saving ? "Saving…" : "Save changes"}</ThemedText>
          </Pressable>
        </>}
      </ScrollView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 13, paddingBottom: 40 },
  photo: { width: "100%", height: 260, borderRadius: 14, backgroundColor: "#F1F5F9" },
  field: { gap: 6 },
  label: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 14 },
  sectionTitle: { fontFamily: "IBMPlexSans_700Bold", fontSize: 18, marginTop: 8 },
  itemRow: { flexDirection: "row", gap: 5 },
  itemQuantity: { width: 48, paddingHorizontal: 5 },
  itemName: { flex: 1, minWidth: 72, paddingHorizontal: 6 },
  itemPrice: { width: 72, paddingHorizontal: 5 },
  addItem: { minHeight: 40, justifyContent: "center" },
  addItemText: { color: "#2563EB", fontFamily: "IBMPlexSans_700Bold" },
  metadata: { gap: 7, padding: 14, borderRadius: 12, backgroundColor: "#EFF6FF" },
  save: { minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 8 },
  saveText: { color: "#FFFFFF", fontFamily: "IBMPlexSans_700Bold", fontSize: 15 },
});
