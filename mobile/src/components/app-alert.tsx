import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Reanimated, { FadeIn, FadeOut, ZoomIn, ZoomOut } from "react-native-reanimated";
import { SymbolView } from "expo-symbols";
import { ThemedText } from "@/components/themed-text";

export type AppAlertButton = {
  text: string;
  onPress?: () => void;
  style?: "default" | "cancel" | "destructive";
};

type AlertState = {
  title: string;
  message?: string;
  buttons: AppAlertButton[];
};

type AlertContextValue = {
  showAlert: (title: string, message?: string, buttons?: AppAlertButton[]) => void;
};

const AlertContext = createContext<AlertContextValue | null>(null);

export function AppAlertProvider({ children }: { children: ReactNode }) {
  const [alert, setAlert] = useState<AlertState | null>(null);
  const showAlert = useCallback((title: string, message?: string, buttons?: AppAlertButton[]) => {
    setAlert({ title, message, buttons: buttons?.length ? buttons : [{ text: "OK" }] });
  }, []);
  const value = useMemo(() => ({ showAlert }), [showAlert]);

  const dismiss = useCallback(() => setAlert(null), []);
  const tone = /saved|success|complete|added|updated/i.test(alert?.title ?? "")
    ? "success"
    : /not allowed|unavailable|could not|failed|error|remove|delete|don't/i.test(alert?.title ?? "")
      ? "warning"
      : "info";

  return (
    <AlertContext.Provider value={value}>
      {children}
      <Modal
        visible={Boolean(alert)}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={dismiss}
      >
        {alert ? (
          <View style={styles.overlay} accessibilityViewIsModal>
            <Reanimated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(160)} style={StyleSheet.absoluteFill}>
              <Pressable style={styles.backdrop} onPress={dismiss} accessibilityRole="button" accessibilityLabel="Dismiss dialog" />
            </Reanimated.View>
            <Reanimated.View entering={ZoomIn.duration(260).springify().damping(19).stiffness(190)} exiting={ZoomOut.duration(160)} style={styles.card} accessibilityRole="alert">
              <View style={[styles.iconWrap, tone === "success" ? styles.successIcon : tone === "warning" ? styles.warningIcon : styles.infoIcon]}>
                <SymbolView
                  name={tone === "success"
                    ? { ios: "checkmark", android: "check", web: "check" }
                    : tone === "warning"
                      ? { ios: "exclamationmark", android: "warning", web: "warning" }
                      : { ios: "info", android: "info", web: "info" }}
                  tintColor={tone === "success" ? "#1D4ED8" : tone === "warning" ? "#A16207" : "#2563EB"}
                  size={21}
                />
              </View>
              <ThemedText style={styles.title}>{alert.title}</ThemedText>
              {alert.message ? <ThemedText style={styles.message}>{alert.message}</ThemedText> : null}
              <View style={[styles.actions, alert.buttons.length > 2 && styles.stackedActions]}>
                {alert.buttons.map((button, index) => {
                  const destructive = button.style === "destructive";
                  const cancel = button.style === "cancel";
                  const single = alert.buttons.length === 1;
                  return (
                    <Pressable
                      key={button.text + index}
                      onPress={() => {
                        dismiss();
                        button.onPress?.();
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.action,
                        alert.buttons.length > 2 && styles.stackedAction,
                        !cancel && !destructive && !single && styles.primaryAction,
                        pressed && styles.pressed,
                      ]}
                    >
                      <ThemedText style={[
                        styles.actionText,
                        destructive && styles.destructiveText,
                        cancel && styles.cancelText,
                        !cancel && !destructive && !single && styles.primaryActionText,
                      ]}>{button.text}</ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </Reanimated.View>
          </View>
        ) : null}
      </Modal>
    </AlertContext.Provider>
  );
}

export function useAppAlert() {
  const context = useContext(AlertContext);
  if (!context) throw new Error("useAppAlert must be used inside AppAlertProvider");
  return context.showAlert;
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 24,
    backgroundColor: "transparent",
  },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(10, 32, 76, 0.62)" },
  card: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 28,
    paddingHorizontal: 23,
    paddingTop: 24,
    paddingBottom: 17,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#DBEAFE",
    shadowColor: "#0B2F75",
    shadowOpacity: 0.24,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 16 },
    elevation: 28,
  },
  iconWrap: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", marginBottom: 15 },
  successIcon: { backgroundColor: "#DBEAFE" },
  warningIcon: { backgroundColor: "#FEF3C7" },
  infoIcon: { backgroundColor: "#DCEBFF" },
  title: { color: "#A16207", fontFamily: "IBMPlexSans_700Bold", fontSize: 22, lineHeight: 29 },
  message: { color: "#475569", fontFamily: "IBMPlexSans_400Regular", fontSize: 15, lineHeight: 23, marginTop: 8 },
  actions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 22 },
  stackedActions: { flexDirection: "column", alignItems: "stretch" },
  action: { minHeight: 46, minWidth: 72, borderRadius: 15, paddingHorizontal: 17, alignItems: "center", justifyContent: "center" },
  stackedAction: { width: "100%" },
  primaryAction: { backgroundColor: "#2563EB" },
  pressed: { opacity: 0.78, transform: [{ scale: 0.975 }] },
  actionText: { color: "#1D4ED8", fontFamily: "IBMPlexSans_700Bold", fontSize: 14 },
  primaryActionText: { color: "#FFFFFF" },
  cancelText: { color: "#64748B" },
  destructiveText: { color: "#DC2626" },
});
