import { useEffect, useRef, useState } from "react";
import { useIsFocused, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenLayout } from "@/components/screen-layout";
import { SHEET_GAP } from "@/constants/layout";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { recognizeText } from "expo-ocr-kit";
import { parseReceiptText, type ReceiptExtraction, type ReceiptItem } from "@/domain/receipt-ocr";
import { getCategories, getSettings } from "@/data/repository";
import { findStandardMatch, suggestCategoryKey } from "@/domain/categories";
import { manilaToday } from "@/domain/dates";
import { parseMoney } from "@/domain/money";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/hooks/use-theme";
import type { PaymentMethod } from "@/domain/types";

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
  extractionStatus: ReceiptExtraction["status"];
  extractionIssues: string[];
  retakeTip: string | null;
  needsReview: boolean;
  ambiguousDate: boolean;
  adjustments: NonNullable<ReceiptExtraction["adjustments"]>;
  warnings: string[];
  suspiciousRows: string[];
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
  const cameraRef = useRef<CameraView>(null);

  useEffect(() => {
    if (focused && permission && !permission.granted && permission.canAskAgain) void requestPermission();
  }, [focused, permission, requestPermission]);

  async function readReceipt(uri: string) {
    setBusy(true);
    setError("");
    try {
      const result = await recognizeText(uri);
      const rawText = result.text ?? "";
      console.log("[Gastador OCR] Raw recognized text:", rawText);
      const parsed = parseReceiptText(rawText, result.blocks ?? []);
      const [items, settings] = await Promise.all([getCategories(db), getSettings(db)]);
      const activeCategories = items.filter((item) => !item.archivedAt);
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
        setError("Gastador couldn't identify a reliable receipt total. No expense was saved.\n\nOCR text detected:\n" +
          (diagnosticText || "(No text detected)") + (rawText.length > 1400 ? "\n…(text shortened)" : ""));
        return;
      }
      const nextReview: ReviewState = {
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
        externalReference: null,
        extractionStatus: parsed.status,
        extractionIssues: parsed.issues,
        retakeTip: parsed.retakeTip,
        needsReview: parsed.needsReview,
        ambiguousDate: parsed.ambiguousDate ?? false,
        adjustments: parsed.adjustments ?? [],
        warnings: parsed.warnings ?? parsed.issues,
        suspiciousRows: parsed.suspiciousRows ?? [],
      };
      router.push({ pathname: "/receipt-review", params: { review: JSON.stringify(nextReview), receiptUri: uri } });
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
        await readReceipt(result.assets[0].uri);
      }
    } catch {
      setError("The receipt photo couldn't be opened. Please try another image.");
    }
  }

  function continueManualEntry() {
    router.push("/new-expense");
  }


  return (
    <ScreenLayout title="Scan Receipt" subtitle="Capture a receipt to review its items and total." onBack={() => router.back()} stackScreen>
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

        {permission?.granted && focused && (
          <>
            <ThemedText style={styles.receiptLabel}>RECEIPT</ThemedText>
            <View style={styles.cameraShell}>
              <CameraView
                ref={cameraRef}
                style={styles.camera}
                facing="back"
                active={focused}
                onMountError={() => setError("The camera couldn't start. Check camera access in your phone settings and try again.")}
              />
              <View pointerEvents="none" style={styles.frame}>
                <View style={[styles.corner, styles.topLeft]} />
                <View style={[styles.corner, styles.topRight]} />
                <View style={[styles.corner, styles.bottomLeft]} />
                <View style={[styles.corner, styles.bottomRight]} />
              </View>
              <View style={styles.cameraControls}>
                <Pressable accessibilityRole="button" accessibilityLabel="Take receipt photo" onPress={() => void captureReceipt()} disabled={busy} style={[styles.captureButton, { opacity: busy ? 0.6 : 1 }]}>
                  <View style={styles.captureButtonInner} />
                </Pressable>
              </View>
            </View>
          </>
        )}

        {!permission?.granted && (
          <View style={[styles.permissionPanel, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <SymbolView name={{ ios: "camera.fill", android: "photo_camera", web: "photo_camera" }} tintColor={theme.primary} size={30} />
            <ThemedText style={styles.permissionTitle}>{permission?.canAskAgain === false ? "Camera access is off" : "Allow camera access"}</ThemedText>
            <ThemedText type="small" themeColor="muted">{permission?.canAskAgain === false ? "Enable camera permission in your phone settings to scan receipts." : "Gastador uses the camera only when you open Scan. Receipt photos stay on this device."}</ThemedText>
            {permission?.canAskAgain === false ? (
              <Pressable onPress={() => void Linking.openSettings()} style={[styles.primaryButton, { backgroundColor: theme.primary }]}><ThemedText style={styles.primaryText}>Open settings</ThemedText></Pressable>
            ) : (
              <Pressable onPress={() => void requestPermission()} style={[styles.primaryButton, { backgroundColor: theme.primary }]}><ThemedText style={styles.primaryText}>Enable camera</ThemedText></Pressable>
            )}
          </View>
        )}

        {!!error && (
          <View style={[styles.error, { backgroundColor: theme.dangerSoft }]}>
            <ThemedText style={{ color: theme.danger }}>{error}</ThemedText>
          </View>
        )}
        <ThemedText type="small" themeColor="muted" style={styles.privacy}>Receipt photos are processed on this device.</ThemedText>
      </ScrollView>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24, gap: 16 },
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 8 },
  actionText: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 12 },
  receiptLabel: { textAlign: "center", color: "#64748B", fontSize: 11, letterSpacing: 2, fontFamily: "IBMPlexSans_700Bold" },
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
  primaryButton: { minHeight: 48, paddingHorizontal: 16, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#FFFFFF", fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13 },
  permissionPanel: { borderWidth: 1, borderRadius: 8, padding: 24, alignItems: "center", gap: 12 },
  permissionTitle: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 17 },
  error: { borderRadius: 8, padding: 13 },
  privacy: { textAlign: "center", marginTop: 2 },
});
