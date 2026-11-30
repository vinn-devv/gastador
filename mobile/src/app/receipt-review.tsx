import { useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Alert, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenLayout } from "@/components/screen-layout";
import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/hooks/use-theme";
import { createTransaction, getAllTransactions, type NewTransactionInput } from "@/data/repository";
import { findDuplicate } from "@/domain/duplicates";
import { parseMoney } from "@/domain/money";
import { isValidDate, manilaToday } from "@/domain/dates";
import type { PaymentMethod, ReceiptItem } from "@/domain/types";

type ReviewState = {
  amount: string; merchant: string; date: string; categoryId: string; description: string;
  paymentMethod: PaymentMethod; confidence: "high" | "medium" | "low"; reasons: string[];
  candidates: { amount: string }[]; rawText: string; subtotal: string; tax: string; tip: string;
  discount: string; items: ReceiptItem[]; address: string; source: "receipt" | "screenshot";
  externalReference: string | null; extractionStatus?: "ok" | "partial" | "unreadable";
  extractionIssues?: string[]; retakeTip?: string | null; needsReview?: boolean;
};

export default function ReceiptReviewScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ review?: string; receiptUri?: string }>();
  const parsed = useMemo(() => {
    try { return params.review ? JSON.parse(params.review) as ReviewState : null; }
    catch { return null; }
  }, [params.review]);
  const [review, setReview] = useState<ReviewState | null>(parsed);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const receiptUri = typeof params.receiptUri === "string" && params.receiptUri ? params.receiptUri : null;

  function updateItem(index: number, patch: Partial<ReceiptItem>) {
    if (!review) return;
    setReview({ ...review, items: review.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item) });
  }

  async function addToAllowance(force = false) {
    if (!review || saving) return;
    const amountCentavos = parseMoney(review.amount);
    if (amountCentavos === null || amountCentavos <= 0) {
      setError("Check the receipt total. Enter an amount greater than zero.");
      return;
    }
    if (!isValidDate(review.date) || review.date > manilaToday()) {
      setError("The receipt date is invalid. Scan the receipt again.");
      return;
    }
    const input: NewTransactionInput = {
      amountCentavos, date: review.date, merchant: review.merchant.trim() || "Expense",
      categoryId: review.categoryId, paymentMethod: review.paymentMethod,
      description: review.description, source: review.source,
      ocrStatus: review.source === "receipt" ? (review.confidence === "high" ? "succeeded" : "corrected") : "not_applicable",
      externalReference: review.externalReference, receiptItems: review.items,
      subtotalCentavos: review.subtotal ? parseMoney(review.subtotal) : null,
      taxCentavos: review.tax ? parseMoney(review.tax) : null,
      tipCentavos: review.tip ? parseMoney(review.tip) : null,
      discountCentavos: review.discount ? parseMoney(review.discount) : null,
      merchantAddress: review.address || null,
      ocrRawText: review.source === "receipt" ? review.rawText : null,
      ocrConfidence: review.source === "receipt" ? review.confidence : null,
    };
    setSaving(true);
    setError("");
    try {
      const transactions = await getAllTransactions(db);
      const duplicate = findDuplicate(transactions, {
        amountCentavos, date: review.date, merchant: review.merchant.trim() || "Expense",
        paymentMethod: review.paymentMethod, externalReference: null,
      });
      if (duplicate && !force) {
        Alert.alert("Possible duplicate", "This looks like one you already added. Do you still want to save it?", [
          { text: "Cancel", style: "cancel" },
          { text: "Save anyway", onPress: () => void addToAllowance(true) },
        ]);
        return;
      }
      if (receiptUri && review.source === "receipt") {
        const FileSystem = await import("expo-file-system/legacy");
        if (!FileSystem.documentDirectory) throw new Error("Persistent receipt storage is unavailable on this device.");
        const directory = FileSystem.documentDirectory + "receipts/";
        const info = await FileSystem.getInfoAsync(directory);
        if (!info.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
        const persistentUri = directory + "receipt-" + Date.now().toString(36) + ".jpg";
        await FileSystem.copyAsync({ from: receiptUri, to: persistentUri });
        input.receiptImageUri = persistentUri;
      }
      await createTransaction(db, input);
      Alert.alert("Expense saved", (review.merchant || "Your receipt") + " was deducted from your allowance.", [
        { text: "Done", onPress: () => router.dismissAll() },
      ]);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The expense could not be saved. Check your allowance and try again.");
    } finally {
      setSaving(false);
    }
  }

  function skipDeduction() {
    Alert.alert("Don't deduct from allowance?", "This receipt will not be saved as an expense, so your allowance will stay the same.", [
      { text: "Keep reviewing", style: "cancel" },
      { text: "Don't deduct", style: "destructive", onPress: () => router.dismissAll() },
    ]);
  }

  if (!review) {
    return <ScreenLayout title="Review receipt" subtitle="Receipt details could not be opened." onBack={() => router.back()} stackScreen>
      <View style={styles.invalid}><ThemedText>Try scanning the receipt again.</ThemedText></View>
    </ScreenLayout>;
  }

  return (
    <ScreenLayout title="Review receipt" subtitle="Check the details before deciding whether to deduct it." onBack={() => router.back()} stackScreen>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.paper}>
          {receiptUri ? <Image source={{ uri: receiptUri }} style={styles.photo} resizeMode="contain" /> : null}
          <ThemedText style={styles.paperKicker}>RECEIPT</ThemedText>
          <TextInput value={review.merchant} onChangeText={(merchant) => setReview({ ...review, merchant })} placeholder="Merchant name" placeholderTextColor="#888888" style={styles.merchant} />
          <View style={styles.dash} />
          <View style={styles.columnHead}><ThemedText style={styles.columnText}>ITEM</ThemedText><ThemedText style={styles.columnText}>AMOUNT</ThemedText></View>
          {review.items.length ? review.items.map((item, index) => (
            <View key={index} style={styles.itemLine}>
              <View style={styles.itemDescription}>
                <TextInput value={item.name} onChangeText={(name) => updateItem(index, { name })} placeholder="Item name" placeholderTextColor="#888888" style={styles.itemName} />
                <ThemedText style={styles.quantity}>Qty {item.quantity}</ThemedText>
              </View>
              <TextInput value={item.lineTotal} onChangeText={(lineTotal) => updateItem(index, { lineTotal })} keyboardType="decimal-pad" style={styles.itemAmount} />
            </View>
          )) : <ThemedText style={styles.noItems}>No individual items detected</ThemedText>}
          <View style={styles.dash} />
          <View style={styles.totalRow}>
            <ThemedText style={styles.totalLabel}>TOTAL</ThemedText>
            <View style={styles.totalInputWrap}><ThemedText style={styles.currency}>₱</ThemedText><TextInput value={review.amount} onChangeText={(amount) => setReview({ ...review, amount: amount.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" style={styles.totalInput} /></View>
          </View>
          <ThemedText style={styles.paperFoot}>PLEASE KEEP THIS RECEIPT</ThemedText>
        </View>
        {review.needsReview && (
          <View style={[styles.error, { backgroundColor: theme.dangerSoft }]}>
            <ThemedText style={{ color: theme.danger, fontFamily: "IBMPlexSans_700Bold" }}>
              {review.extractionStatus === "unreadable" ? "Receipt could not be fully read" : "Please check this receipt"}
            </ThemedText>
            {(review.extractionIssues ?? []).map((issue, index) => (
              <ThemedText key={index} style={{ color: theme.danger }}>{issue}</ThemedText>
            ))}
            {!!review.retakeTip && <ThemedText style={{ color: theme.danger, fontFamily: "IBMPlexSans_600SemiBold" }}>{review.retakeTip}</ThemedText>}
          </View>
        )}
        {!!error && <View style={[styles.error, { backgroundColor: theme.dangerSoft }]}><ThemedText style={{ color: theme.danger }}>{error}</ThemedText></View>}
        <View style={styles.decision}>
          <ThemedText style={styles.decisionTitle}>Should this be deducted from your allowance?</ThemedText>
          <Pressable onPress={() => void addToAllowance()} disabled={saving} style={[styles.deductButton, { backgroundColor: theme.primary, opacity: saving ? 0.65 : 1 }]}>
            <ThemedText style={styles.deductText}>{saving ? "Saving expense…" : "Yes, deduct from allowance"}</ThemedText>
          </Pressable>
          <Pressable onPress={skipDeduction} disabled={saving} style={styles.skipButton}>
            <ThemedText style={styles.skipText}>No, don&apos;t deduct</ThemedText>
          </Pressable>
          <ThemedText style={styles.helper}>Only choosing the blue button records this as an expense and reduces your available allowance.</ThemedText>
        </View>
      </ScrollView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 18 },
  paper: { backgroundColor: "#FFFFFF", paddingHorizontal: 22, paddingVertical: 24, borderRadius: 3, elevation: 3, shadowColor: "#000000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  photo: { width: "100%", height: 150, marginBottom: 14, backgroundColor: "#F7F7F7" },
  paperKicker: { color: "#555555", fontSize: 12, letterSpacing: 3, textAlign: "center", fontFamily: "IBMPlexSans_700Bold" },
  merchant: { color: "#171717", fontSize: 22, fontFamily: "IBMPlexSans_700Bold", textAlign: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#EEEEEE" },
  dash: { borderTopWidth: 1, borderStyle: "dashed", borderColor: "#A8A8A8", marginVertical: 13 },
  columnHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  columnText: { color: "#666666", fontSize: 10, letterSpacing: 1, fontFamily: "IBMPlexSans_700Bold" },
  itemLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, paddingVertical: 6 },
  itemDescription: { flex: 1 },
  itemName: { color: "#222222", fontSize: 14, paddingVertical: 2, minWidth: 80 },
  quantity: { color: "#777777", fontSize: 10 },
  itemAmount: { width: 92, textAlign: "right", color: "#222222", fontSize: 14, borderBottomWidth: 1, borderBottomColor: "#EEEEEE", paddingVertical: 4 },
  noItems: { color: "#777777", fontSize: 12, textAlign: "center", paddingVertical: 12 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 },
  totalLabel: { color: "#111111", fontSize: 18, fontFamily: "IBMPlexSans_800ExtraBold" },
  totalInputWrap: { flexDirection: "row", alignItems: "center" },
  currency: { color: "#111111", fontSize: 19, fontFamily: "IBMPlexSans_700Bold" },
  totalInput: { minWidth: 90, textAlign: "right", color: "#111111", fontSize: 22, fontFamily: "IBMPlexSans_700Bold", paddingVertical: 2 },
  paperFoot: { color: "#888888", fontSize: 9, textAlign: "center", letterSpacing: 2, marginTop: 18 },
  decision: { gap: 10 },
  decisionTitle: { fontSize: 16, fontFamily: "IBMPlexSans_700Bold", textAlign: "center" },
  deductButton: { minHeight: 54, borderRadius: 13, justifyContent: "center", alignItems: "center", paddingHorizontal: 16 },
  deductText: { color: "#FFFFFF", fontSize: 15, fontFamily: "IBMPlexSans_700Bold" },
  skipButton: { minHeight: 48, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, justifyContent: "center", alignItems: "center" },
  skipText: { color: "#334155", fontSize: 14, fontFamily: "IBMPlexSans_700Bold" },
  helper: { color: "#64748B", fontSize: 11, textAlign: "center", lineHeight: 16 },
  error: { padding: 12, borderRadius: 8 },
  invalid: { padding: 24 },
});
