import { useEffect, useRef, useState } from "react";
import { useIsFocused, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenLayout } from "@/components/screen-layout";
import { SHEET_GAP } from "@/constants/layout";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { recognizeText } from "expo-ocr-kit";
import { parseReceiptText, type ReceiptExtraction, type ReceiptItem } from "@/domain/receipt-ocr";
import { parseQrExpense } from "@/domain/qr-expense";
import { findDuplicate } from "@/domain/duplicates";
import { createTransaction, getAllTransactions, getCategories, getSettings, type NewTransactionInput } from "@/data/repository";
import { findStandardMatch, suggestCategoryKey } from "@/domain/categories";
import { parseMoney } from "@/domain/money";
import { manilaToday, isValidDate } from "@/domain/dates";
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/hooks/use-theme";
import type { Category, PaymentMethod } from "@/domain/types";

function hasReceiptArithmeticMismatch(review: ReviewState): boolean {
  const total = parseMoney(review.amount);
  const subtotal = parseMoney(review.subtotal);
  const tax = review.tax ? parseMoney(review.tax) : 0;
  const tip = review.tip ? parseMoney(review.tip) : 0;
  const discount = review.discount ? parseMoney(review.discount) : 0;
  if (subtotal !== null && total !== null && tax !== null && tip !== null && discount !== null &&
    Math.abs(total - (subtotal + tax + tip - discount)) > 2) return true;
  if (subtotal !== null && review.items.length) {
    const itemValues = review.items.map((item) => parseMoney(item.lineTotal));
    if (itemValues.every((value) => value !== null)) {
      const itemTotal = (itemValues as number[]).reduce((sum, value) => sum + value, 0);
      if (Math.abs(itemTotal - subtotal) > 2) return true;
    }
  }
  return false;
}

type ReviewState = {
  amount: string;
  merchant: string;
  date: string;
  categoryId: string;
  description: string;
  paymentMethod: PaymentMethod;
  confidence: ReceiptExtraction["confidence"];
  reasons: string[];
  candidates: ReceiptExtraction["candidates"];
  rawText: string;
  subtotal: string;
  tax: string;
  tip: string;
  discount: string;
  items: ReceiptItem[];
  address: string;
  source: "receipt" | "screenshot";
  externalReference: string | null;
};

export default function ScanScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<"receipt" | "qr">("receipt");
  const [review, setReview] = useState<ReviewState | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [saving, setSaving] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const qrLocked = useRef(false);

  useEffect(() => {
    if (focused && permission && !permission.granted && permission.canAskAgain) void requestPermission();
  }, [focused, permission, requestPermission]);

  async function readReceipt(uri: string) {
    setBusy(true);
    setError("");
    setReview(null);
    try {
      const result = await recognizeText(uri);
      const rawText = result.text ?? "";
      console.log("[Gastador OCR] Raw recognized text:", rawText);
      const parsed = parseReceiptText(rawText, result.blocks ?? []);
      const [items, settings] = await Promise.all([getCategories(db), getSettings(db)]);
      const activeCategories = items.filter((item) => !item.archivedAt);
      setCategories(activeCategories);
      const categoryKey = suggestCategoryKey([parsed.merchant ?? "", parsed.description ?? "", parsed.rawText].join(" ")) ?? "others";
      const category = findStandardMatch(activeCategories, categoryKey) ?? findStandardMatch(activeCategories, "others") ?? activeCategories[0];
      if (!category) {
        setError("Gastador couldn't find an active expense category. Please add or restore a category in Settings.");
        return;
      }
      const amount = parsed.amount ?? "";
      const cents = amount ? parseMoney(amount) : null;
      if (!rawText.trim() || cents === null || cents <= 0) {
        const diagnosticText = rawText.trim().slice(0, 1400);
        setError("Gastador couldn't identify a receipt total. No expense was saved.\n\nOCR text detected:\n" +
          (diagnosticText || "(No text detected)") + (rawText.length > 1400 ? "\n…(text shortened)" : ""));
      }
      setReview({
        amount,
        merchant: parsed.merchant ?? "",
        date: parsed.date ?? manilaToday(),
        categoryId: category.id,
        description: parsed.description ?? "",
        paymentMethod: settings.preferences.defaultPaymentMethod,
        confidence: parsed.confidence,
        reasons: parsed.reasons,
        candidates: parsed.candidates,
        rawText,
        subtotal: parsed.subtotal ?? "",
        tax: parsed.tax ?? "",
        tip: parsed.tip ?? "",
        discount: parsed.discount ?? "",
        items: parsed.items,
        address: parsed.address ?? "",
        source: "receipt",
        externalReference: review.externalReference,
      });
    } catch (ocrError) {
      console.error("Receipt OCR failed:", ocrError);
      const message = ocrError instanceof Error ? ocrError.message : String(ocrError);
      if (message.includes("Native module 'ExpoOcrKit' is not available")) {
        setError("Receipt scanning needs the installed Gastador Android build. Expo Go does not include the OCR module. Rebuild and launch Gastador with `npx expo run:android`, then try again.");
      } else setError("Gastador couldn't read this photo. Try retaking it or use manual entry.");
    } finally {
      setBusy(false);
    }
  }

  async function captureReceipt() {
    if (!cameraRef.current || busy) return;
    setBusy(true);
    setError("");
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 1 });
      if (photo?.uri) {
        setReceiptUri(photo.uri);
        await readReceipt(photo.uri);
      } else setError("The receipt photo could not be captured. Please try again.");
    } catch {
      setError("The camera couldn't capture your receipt. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseReceiptPhoto() {
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      if (!result.canceled && result.assets[0]?.uri) {
        setReceiptUri(result.assets[0].uri);
        await readReceipt(result.assets[0].uri);
      }
    } catch {
      setError("The receipt photo couldn't be opened. Please try another image.");
    }
  }

  async function onQrScanned(result: BarcodeScanningResult) {
    if (cameraMode !== "qr" || qrLocked.current || busy) return;
    const parsed = parseQrExpense(result.data);
    if (!parsed) return;
    qrLocked.current = true;
    setBusy(true);
    try {
      const [allCategories, settings] = await Promise.all([getCategories(db), getSettings(db)]);
      const activeCategories = allCategories.filter((item) => !item.archivedAt);
      setCategories(activeCategories);
      const selected = findStandardMatch(activeCategories, "others") ?? activeCategories[0];
      if (!selected) {
        setError("Add an active category before reviewing this QR expense.");
        qrLocked.current = false;
        return;
      }
      setReceiptUri(null);
      setReview({
        amount: parsed.amount ?? "",
        merchant: parsed.merchant ?? "",
        date: manilaToday(),
        categoryId: selected.id,
        description: "QR payment",
        paymentMethod: settings.preferences.defaultPaymentMethod,
        confidence: "high",
        reasons: ["QR payload passed validation. Review the merchant and amount before saving."],
        candidates: [],
        rawText: result.data,
        subtotal: "",
        tax: "",
        tip: "",
        discount: "",
        items: [],
        address: parsed.city ?? "",
        source: "screenshot",
        externalReference: parsed.externalReference,
      });
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : "Could not prepare QR expense review.");
      qrLocked.current = false;
    } finally {
      setBusy(false);
    }
  }

  async function saveReceipt(force = false) {
    if (!review || saving) return;
    const amountCentavos = parseMoney(review.amount);
    if (amountCentavos === null || amountCentavos <= 0) {
      setError("Check the receipt amount and enter a value greater than zero.");
      return;
    }
    if (!isValidDate(review.date) || review.date > manilaToday()) {
      setError("Choose a valid expense date.");
      return;
    }
    const category = categories.find((item) => item.id === review.categoryId);
    if (!category) {
      setError("Choose an active category before saving.");
      return;
    }
    const input: NewTransactionInput = {
      amountCentavos,
      date: review.date,
      merchant: review.merchant,
      categoryId: review.categoryId,
      paymentMethod: review.paymentMethod,
      description: review.description,
      source: review.source,
      ocrStatus: review.source === "receipt" ? (review.confidence === "high" ? "succeeded" : "corrected") : "not_applicable",
      externalReference: review.externalReference,
      receiptItems: review.items,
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
        amountCentavos,
        date: review.date,
        merchant: review.merchant.trim() || "Expense",
        paymentMethod: review.paymentMethod,
        externalReference: null,
      });
      if (duplicate && !force) {
        Alert.alert(
          "Possible duplicate",
          "This looks like one you already added. Do you still want to save it?",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Save anyway", onPress: () => void saveReceipt(true) },
          ],
        );
        return;
      }
      if (receiptUri && review.source === "receipt") {
        if (!FileSystem.documentDirectory) throw new Error("Persistent receipt storage is unavailable on this device.");
        const directory = FileSystem.documentDirectory + "receipts/";
        const directoryInfo = await FileSystem.getInfoAsync(directory);
        if (!directoryInfo.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
        const persistentUri = directory + "receipt-" + Date.now().toString(36) + ".jpg";
        await FileSystem.copyAsync({ from: receiptUri, to: persistentUri });
        input.receiptImageUri = persistentUri;
      }
      await createTransaction(db, input);
      Alert.alert("Expense saved", `${review.merchant} was added to your expenses.`, [
        { text: "Done", onPress: () => router.back() },
      ]);
      setReview(null);
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : String(saveError);
      setError(message || "The expense could not be saved. Please check the details and try again.");
    } finally {
      setSaving(false);
    }
  }

  function continueManualEntry() {
    router.push("/new-expense");
  }

  const fieldStyle = [styles.input, { backgroundColor: theme.surface, borderColor: theme.line, color: theme.text }];

  return (
    <ScreenLayout title="Scan Receipt" subtitle="Read receipts or scan a payment QR code on this device." onBack={() => router.back()} stackScreen>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + SHEET_GAP + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.actions}>
          <Pressable onPress={continueManualEntry} style={[styles.action, { backgroundColor: theme.primarySoft, borderColor: theme.primary }]}>
            <SymbolView name={{ ios: "square.and.pencil", android: "edit", web: "edit" }} tintColor={theme.primary} size={18} />
            <ThemedText style={[styles.actionText, { color: theme.primary }]}>Manual entry</ThemedText>
          </Pressable>
          <Pressable onPress={() => void chooseReceiptPhoto()} style={[styles.action, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <SymbolView name={{ ios: "photo", android: "photo_library", web: "photo_library" }} tintColor={theme.text} size={18} />
            <ThemedText style={styles.actionText}>Choose photo</ThemedText>
          </Pressable>
        </View>

        {!receiptUri && !review && permission?.granted && focused && (
          <>
            <View style={styles.modeSwitch}>
              <Pressable onPress={() => { setCameraMode("receipt"); qrLocked.current = false; }} style={[styles.modeButton, { backgroundColor: cameraMode === "receipt" ? theme.primary : theme.surface, borderColor: theme.line }]}>
                <ThemedText style={{ color: cameraMode === "receipt" ? "#FFFFFF" : theme.text }}>Receipt</ThemedText>
              </Pressable>
              <Pressable onPress={() => { setCameraMode("qr"); qrLocked.current = false; }} style={[styles.modeButton, { backgroundColor: cameraMode === "qr" ? theme.primary : theme.surface, borderColor: theme.line }]}>
                <ThemedText style={{ color: cameraMode === "qr" ? "#FFFFFF" : theme.text }}>Payment QR</ThemedText>
              </Pressable>
            </View>
            <View style={styles.cameraShell}>
              <CameraView
                ref={cameraRef}
                style={styles.camera}
                facing="back"
                active={focused}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={cameraMode === "qr" ? onQrScanned : undefined}
                onMountError={() => setError("The camera couldn't start. Check camera access in your phone settings and try again.")}
              />
              <View pointerEvents="none" style={styles.frame}>
                <View style={[styles.corner, styles.topLeft]} />
                <View style={[styles.corner, styles.topRight]} />
                <View style={[styles.corner, styles.bottomLeft]} />
                <View style={[styles.corner, styles.bottomRight]} />
              </View>
              {cameraMode === "receipt" ? (
                <View style={styles.cameraControls}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Take receipt photo" onPress={() => void captureReceipt()} disabled={busy} style={[styles.captureButton, { opacity: busy ? 0.6 : 1 }]}>
                    <View style={styles.captureButtonInner} />
                  </Pressable>
                </View>
              ) : (
                <View style={styles.qrHint}><ThemedText style={styles.qrHintText}>Align a Philippine QR Ph, GCash, or Maya QR code inside the frame</ThemedText></View>
              )}
            </View>
          </>
        )}

        {!permission?.granted && (
          <View style={[styles.permissionPanel, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <SymbolView name={{ ios: "camera.fill", android: "photo_camera", web: "photo_camera" }} tintColor={theme.primary} size={30} />
            <ThemedText style={styles.permissionTitle}>{permission?.canAskAgain === false ? "Camera access is off" : "Allow camera access"}</ThemedText>
            <ThemedText type="small" themeColor="muted">{permission?.canAskAgain === false ? "Enable camera permission in your phone settings to scan receipts and QR codes." : "Gastador uses the camera only when you open Scan. Photos stay on this device."}</ThemedText>
            {permission?.canAskAgain === false ? (
              <Pressable onPress={() => void Linking.openSettings()} style={[styles.primaryButton, { backgroundColor: theme.primary }]}><ThemedText style={styles.primaryText}>Open settings</ThemedText></Pressable>
            ) : (
              <Pressable onPress={() => void requestPermission()} style={[styles.primaryButton, { backgroundColor: theme.primary }]}><ThemedText style={styles.primaryText}>Enable camera</ThemedText></Pressable>
            )}
          </View>
        )}

        {!!receiptUri && (
          <View style={styles.previewShell}>
            <Image source={{ uri: receiptUri }} style={styles.receiptPreview} resizeMode="contain" />
            <Pressable onPress={() => { setReceiptUri(null); setReview(null); setError(""); }} style={[styles.action, { backgroundColor: theme.surface, borderColor: theme.line }]}>
              <ThemedText style={styles.actionText}>Retake</ThemedText>
            </Pressable>
          </View>
        )}

        {!!review && (
          <View style={[styles.reviewCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <ThemedText style={styles.reviewTitle}>{review.source === "receipt" ? "Review receipt" : "Review QR expense"}</ThemedText>
            {hasReceiptArithmeticMismatch(review) ? (
              <View style={[styles.error, { backgroundColor: theme.dangerSoft }]}>
                <ThemedText style={{ color: theme.danger }}>Receipt arithmetic does not add up. Check the subtotal, tax, tip, discount, and total before confirming.</ThemedText>
              </View>
            ) : null}
            <View style={[styles.confidence, { backgroundColor: review.confidence === "high" ? theme.primarySoft : theme.dangerSoft }]}>
              <ThemedText style={{ color: review.confidence === "high" ? theme.primary : theme.danger }}>
                {review.confidence.toUpperCase()} OCR CONFIDENCE
              </ThemedText>
              {review.reasons.map((reason, index) => <ThemedText key={index} type="small" themeColor="muted">{reason}</ThemedText>)}
            </View>
            <ThemedText style={styles.fieldLabel}>Amount (₱)</ThemedText>
            <TextInput value={review.amount} onChangeText={(value) => setReview({ ...review, amount: value.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" style={[styles.input, { backgroundColor: theme.surface, borderColor: review.confidence === "high" ? theme.line : theme.danger, color: theme.text }]} placeholder="0.00" />
            {review.candidates.length > 1 && (
              <View style={styles.candidateWrap}>
                <ThemedText type="small" themeColor="muted">Other detected totals</ThemedText>
                <View style={styles.chips}>
                  {review.candidates.slice(1).map((candidate, index) => (
                    <Pressable key={`${candidate.amount}-${index}`} onPress={() => setReview({ ...review, amount: candidate.amount })} style={[styles.chip, { borderColor: theme.primary }]}>
                      <ThemedText style={{ color: theme.primary }}>₱{candidate.amount}</ThemedText>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            <ThemedText style={styles.fieldLabel}>Subtotal (₱)</ThemedText>
            <TextInput value={review.subtotal} onChangeText={(subtotal) => setReview({ ...review, subtotal })} keyboardType="decimal-pad" style={fieldStyle} placeholder="0.00" />
            <ThemedText style={styles.fieldLabel}>Tax (₱)</ThemedText>
            <TextInput value={review.tax} onChangeText={(tax) => setReview({ ...review, tax })} keyboardType="decimal-pad" style={fieldStyle} placeholder="0.00" />
            <ThemedText style={styles.fieldLabel}>Tip (₱)</ThemedText>
            <TextInput value={review.tip} onChangeText={(tip) => setReview({ ...review, tip })} keyboardType="decimal-pad" style={fieldStyle} placeholder="0.00" />
            <ThemedText style={styles.fieldLabel}>Discount (₱)</ThemedText>
            <TextInput value={review.discount} onChangeText={(discount) => setReview({ ...review, discount })} keyboardType="decimal-pad" style={fieldStyle} placeholder="0.00" />
            <ThemedText style={styles.fieldLabel}>Merchant address</ThemedText>
            <TextInput value={review.address} onChangeText={(address) => setReview({ ...review, address })} style={fieldStyle} placeholder="Address" />
            <ThemedText style={styles.fieldLabel}>Items</ThemedText>
            {review.items.map((item, index) => (
              <View key={index} style={styles.itemEditor}>
                <TextInput value={String(item.quantity)} onChangeText={(value) => setReview({ ...review, items: review.items.map((entry, i) => i === index ? { ...entry, quantity: Math.max(1, Number(value) || 1) } : entry) })} keyboardType="number-pad" style={[styles.itemInput, { color: theme.text, borderColor: theme.line }]} accessibilityLabel="Item quantity" />
                <TextInput value={item.name} onChangeText={(value) => setReview({ ...review, items: review.items.map((entry, i) => i === index ? { ...entry, name: value } : entry) })} style={[styles.itemNameInput, { color: theme.text, borderColor: theme.line }]} accessibilityLabel="Item name" />
                <TextInput value={item.unitPrice} onChangeText={(value) => setReview({ ...review, items: review.items.map((entry, i) => i === index ? { ...entry, unitPrice: value } : entry) })} keyboardType="decimal-pad" style={[styles.itemInput, { color: theme.text, borderColor: theme.line }]} accessibilityLabel="Item unit price" />
                <TextInput value={item.lineTotal} onChangeText={(value) => setReview({ ...review, items: review.items.map((entry, i) => i === index ? { ...entry, lineTotal: value } : entry) })} keyboardType="decimal-pad" style={[styles.itemInput, { color: theme.text, borderColor: theme.line }]} accessibilityLabel="Item line total" />
              </View>
            ))}
            <ThemedText style={styles.fieldLabel}>Merchant</ThemedText>
            <TextInput value={review.merchant} onChangeText={(merchant) => setReview({ ...review, merchant })} style={fieldStyle} placeholder="Merchant or expense name" />
            <ThemedText style={styles.fieldLabel}>Date (YYYY-MM-DD)</ThemedText>
            <TextInput value={review.date} onChangeText={(date) => setReview({ ...review, date })} style={fieldStyle} />
            <ThemedText style={styles.fieldLabel}>Category</ThemedText>
            <View style={styles.chips}>
              {categories.map((category) => (
                <Pressable key={category.id} onPress={() => setReview({ ...review, categoryId: category.id })} style={[styles.chip, { borderColor: review.categoryId === category.id ? theme.primary : theme.line, backgroundColor: review.categoryId === category.id ? theme.primarySoft : "transparent" }]}>
                  <ThemedText style={{ color: review.categoryId === category.id ? theme.primary : theme.text }}>{category.name}</ThemedText>
                </Pressable>
              ))}
            </View>
            <ThemedText style={styles.fieldLabel}>Description</ThemedText>
            <TextInput value={review.description} onChangeText={(description) => setReview({ ...review, description })} style={[...fieldStyle, styles.descriptionInput]} multiline placeholder="Optional note" />
            <Pressable onPress={() => void saveReceipt()} disabled={saving} style={[styles.saveButton, { backgroundColor: theme.primary, opacity: saving ? 0.6 : 1 }]}>
              <ThemedText style={styles.primaryText}>{saving ? "Saving…" : "Confirm and save expense"}</ThemedText>
            </Pressable>
            <Pressable onPress={() => { setReview(null); setReceiptUri(null); qrLocked.current = false; setError(""); }} style={styles.cancelButton}>
              <ThemedText style={{ color: theme.muted }}>Cancel</ThemedText>
            </Pressable>
            {review.source === "receipt" && !!review.rawText && <ThemedText type="small" themeColor="muted">Raw OCR text is stored with this receipt for diagnostics.</ThemedText>}
          </View>
        )}

        {!!error && (
          <View style={[styles.error, { backgroundColor: theme.dangerSoft }]}>
            <ThemedText style={{ color: theme.danger }}>{error}</ThemedText>
          </View>
        )}
        <ThemedText type="small" themeColor="muted" style={styles.privacy}>Receipt photos and QR data are processed on this device. No payment is sent.</ThemedText>
      </ScrollView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24, gap: 16 },
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 8 },
  actionText: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 12 },
  modeSwitch: { flexDirection: "row", gap: 8 },
  modeButton: { flex: 1, minHeight: 42, borderWidth: 1, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  cameraShell: { height: 430, borderRadius: 16, overflow: "hidden", backgroundColor: "#233E59", justifyContent: "center" },
  camera: { ...StyleSheet.absoluteFill },
  frame: { ...StyleSheet.absoluteFill, margin: 28 },
  corner: { position: "absolute", width: 30, height: 30, borderColor: "#FFFFFF", borderWidth: 3 },
  topLeft: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 10 },
  topRight: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 10 },
  bottomLeft: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 10 },
  bottomRight: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 10 },
  cameraControls: { position: "absolute", left: 0, right: 0, bottom: 18, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  captureButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.32)", borderWidth: 3, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  captureButtonInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#FFFFFF" },
  qrHint: { position: "absolute", left: 18, right: 18, bottom: 18, backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 10, padding: 12 },
  qrHintText: { color: "#FFFFFF", textAlign: "center", fontSize: 12 },
  previewShell: { borderRadius: 16, overflow: "hidden", backgroundColor: "#111827", padding: 12, gap: 12 },
  receiptPreview: { width: "100%", height: 300, backgroundColor: "#111827" },
  reviewCard: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 10 },
  reviewTitle: { fontFamily: "IBMPlexSans_700Bold", fontSize: 18 },
  confidence: { padding: 11, borderRadius: 9, gap: 4 },
  itemEditor: { flexDirection: "row", gap: 5, marginBottom: 7 },
  itemInput: { width: 64, minHeight: 42, borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, fontSize: 12 },
  itemNameInput: { flex: 1, minHeight: 42, borderWidth: 1, borderRadius: 8, paddingHorizontal: 7, fontSize: 12 },
  fieldLabel: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 12, marginTop: 3 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, fontFamily: "IBMPlexSans_400Regular", fontSize: 14 },
  candidateWrap: { gap: 7 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8 },
  descriptionInput: { minHeight: 70, textAlignVertical: "top", paddingTop: 10 },
  saveButton: { minHeight: 50, borderRadius: 11, alignItems: "center", justifyContent: "center", marginTop: 8 },
  cancelButton: { alignItems: "center", padding: 9 },
  primaryButton: { minHeight: 48, paddingHorizontal: 16, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#FFFFFF", fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13 },
  permissionPanel: { borderWidth: 1, borderRadius: 8, padding: 24, alignItems: "center", gap: 12 },
  permissionTitle: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 17 },
  error: { borderRadius: 8, padding: 13 },
  privacy: { textAlign: "center", marginTop: 2 },
});
