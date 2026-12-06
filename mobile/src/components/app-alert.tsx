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
          <Reanimated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={styles.overlay} accessibilityViewIsModal>
            <Pressable style={styles.backdrop} onPress={dismiss} accessibilityRole="button" accessibilityLabel="Dismiss dialog" />
            <Reanimated.View entering={ZoomIn.duration(280).springify().damping(18).stiffness(180)} exiting={ZoomOut.duration(160)} style={styles.card} accessibilityRole="alert">
              <View style={[styles.iconWrap, tone === "success" ? styles.successIcon : tone === "warning" ? styles.warningIcon : styles.infoIcon]}>
                <SymbolView
                  name={tone === "success"
                    ? { ios: "checkmark", android: "check", web: "check" }
                    : tone === "warning"
                      ? { ios: "exclamationmark", android: "warning", web: "warning" }
                      : { ios: "info", android: "info", web: "info" }}
                  tintColor={tone === "warning" ? "#A16207" : "#1D4ED8"}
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
          </Reanimated.View>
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
    backgroundColor: "rgba(3, 15, 42, 0.82)",
  },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  card: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 28,
    paddingHorizontal: 23,
    paddingTop: 24,
    paddingBottom: 17,
    backgroundColor: "#2563EB",
    borderWidth: 1,
    borderColor: "#60A5FA",
    shadowColor: "#071A3C",
    shadowOpacity: 0.24,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 16 },
    elevation: 28,
  },
  iconWrap: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", marginBottom: 15 },
  successIcon: { backgroundColor: "#DBEAFE" },
  warningIcon: { backgroundColor: "#FEF3C7" },
  infoIcon: { backgroundColor: "#DBEAFE" },
  title: { color: "#FDE68A", fontFamily: "IBMPlexSans_700Bold", fontSize: 22, lineHeight: 29 },
  message: { color: "#EFF6FF", fontFamily: "IBMPlexSans_400Regular", fontSize: 15, lineHeight: 23, marginTop: 8 },
  actions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 22 },
  stackedActions: { flexDirection: "column", alignItems: "stretch" },
  action: { minHeight: 46, minWidth: 72, borderRadius: 15, paddingHorizontal: 17, alignItems: "center", justifyContent: "center" },
  stackedAction: { width: "100%" },
  primaryAction: { backgroundColor: "#FDE68A" },
  pressed: { opacity: 0.78, transform: [{ scale: 0.975 }] },
  actionText: { color: "#FDE68A", fontFamily: "IBMPlexSans_700Bold", fontSize: 14 },
  primaryActionText: { color: "#1E40AF" },
  cancelText: { color: "#DBEAFE" },
  destructiveText: { color: "#DC2626" },
});
