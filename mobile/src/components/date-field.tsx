import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { SymbolView } from "expo-symbols";
import { ThemedText } from "@/components/themed-text";
import { formatDateWithPreference, isValidDate, toLocalDateString, type DateDisplayFormat } from "@/domain/dates";
import { useTheme } from "@/hooks/use-theme";
import { size, space } from "@/theme/tokens";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maximumDate?: string;
  minimumDate?: string;
  error?: string;
  accessibilityLabel?: string;
  maxFontSizeMultiplier?: number;
  compact?: boolean;
  row?: boolean;
  dateFormat?: DateDisplayFormat;
};

function dateFromIso(value: string): Date {
  if (!isValidDate(value)) return new Date();
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

function isoFromDate(value: Date): string {
  return toLocalDateString(value);
}

export function DateField({ label, value, onChange, maximumDate, minimumDate, error, accessibilityLabel, maxFontSizeMultiplier, compact = false, row = false, dateFormat = "DMMM" }: Props) {
  const theme = useTheme();
  const [iosVisible, setIosVisible] = useState(false);
  const [draft, setDraft] = useState(dateFromIso(value));
  const selected = dateFromIso(value);
  const min = minimumDate ? dateFromIso(minimumDate) : undefined;
  const max = maximumDate ? dateFromIso(maximumDate) : undefined;

  function openPicker() {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: selected,
        mode: "date",
        display: "calendar",
        minimumDate: min,
        maximumDate: max,
        onValueChange: (_event, chosen) => {
          onChange(isoFromDate(chosen));
        },
        onDismiss: () => setIosVisible(false),
      });
      return;
    }
    setDraft(selected);
    setIosVisible(true);
  }

  return (
    <View style={compact ? styles.compactField : styles.field}>
      {!compact && !row && <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.label, { color: theme.text }]}>{label}</ThemedText>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        onPress={openPicker}
        style={[
          row ? styles.rowValue : styles.value,
          compact && styles.compactValue,
          { borderColor: error ? theme.danger : theme.line, backgroundColor: row ? "transparent" : theme.surface },
        ]}
      >
        {row ? (
          <>
            <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.rowLabel, { color: theme.text }]}>{label}</ThemedText>
            <View style={styles.rowTrailing}>
              <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.valueText, { color: theme.text }]}>{formatDateWithPreference(value, dateFormat)}</ThemedText>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={18} tintColor={theme.muted} /></View>
            </View>
          </>
        ) : (
          <>
            <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.valueText, { color: theme.text }]}>{formatDateWithPreference(value, dateFormat)}</ThemedText>
            <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={{ color: theme.primary, fontFamily: "IBMPlexSans_600SemiBold", fontSize: 13 }}>Change</ThemedText>
          </>
        )}
      </Pressable>
      {!!error && <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.error, { color: theme.danger }]}>{error}</ThemedText>}
      {Platform.OS === "ios" && (
        <Modal visible={iosVisible} transparent animationType="slide" onRequestClose={() => setIosVisible(false)}>
          <Pressable style={[styles.backdrop, { backgroundColor: theme.scrim }]} onPress={() => setIosVisible(false)}>
            <Pressable style={[styles.modal, { backgroundColor: theme.surface }]} onPress={() => undefined}>
              <View style={styles.modalHeader}>
                <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.modalTitle, { color: theme.text }]}>{label}</ThemedText>
                <Pressable accessibilityRole="button" onPress={() => { onChange(isoFromDate(draft)); setIosVisible(false); }}>
                  <ThemedText maxFontSizeMultiplier={maxFontSizeMultiplier} style={{ color: theme.primary, fontFamily: "IBMPlexSans_700Bold" }}>Done</ThemedText>
                </Pressable>
              </View>
              <DateTimePicker
                value={draft}
                mode="date"
                display="spinner"
                minimumDate={min}
                maximumDate={max}
                onValueChange={(_event, chosen) => setDraft(chosen)}
                onDismiss={() => setIosVisible(false)}
                themeVariant={theme.scheme}
                accentColor={theme.primary}
              />
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7 },
  compactField: { gap: 0 },
  label: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 14 },
  value: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 15, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowValue: { minHeight: size.field, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.lg },
  rowLabel: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 16 },
  rowTrailing: { flexDirection: "row", alignItems: "center", gap: 8 },
  compactValue: { minHeight: 36, borderRadius: 10, paddingHorizontal: 10 },
  valueText: { fontFamily: "IBMPlexSans_600SemiBold", fontSize: 15 },
  error: { fontFamily: "IBMPlexSans_400Regular", fontSize: 12 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  modal: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 28 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  modalTitle: { fontFamily: "IBMPlexSans_700Bold", fontSize: 16 },
});
