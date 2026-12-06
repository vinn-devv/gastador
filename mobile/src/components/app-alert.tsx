import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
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
      {alert ? (
        <View style={styles.overlay} accessibilityViewIsModal>
          <Reanimated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={StyleSheet.absoluteFill}>
            <Pressable style={styles.backdrop} onPress={dismiss} accessibilityRole="button" accessibilityLabel="Dismiss dialog" />
          </Reanimated.View>
          <Reanimated.View entering={ZoomIn.duration(220).springify().damping(20).stiffness(220)} exiting={ZoomOut.duration(140)} style={styles.card} accessibilityRole="alert">
            <View style={[styles.iconWrap, tone === "success" ? styles.successIcon : tone === "warning" ? styles.warningIcon : styles.infoIcon]}>
              <SymbolView
                name={tone === "success"
                  ? { ios: "checkmark", android: "check", web: "check" }
                  : tone === "warning"
                    ? { ios: "exclamationmark", android: "warning", web: "warning" }
                    : { ios: "info", android: "info", web: "info" }}
                tintColor={tone === "success" ? "#15803D" : tone === "warning" ? "#B45309" : "#2563EB"}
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
    ...StyleSheet.absoluteFillObject,
    zIndex: 10000,
    elevation: 10000,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    backgroundColor: "transparent",
  },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(15, 23, 42, 0.48)" },
  card: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 14,
    backgroundColor: "#FFFFFF",
    shadowColor: "#0F172A",
    shadowOpacity: 0.18,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 18,
  },
  iconWrap: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  successIcon: { backgroundColor: "#DCFCE7" },
  warningIcon: { backgroundColor: "#FEF3C7" },
  infoIcon: { backgroundColor: "#EAF3FF" },
  title: { color: "#172033", fontFamily: "IBMPlexSans_700Bold", fontSize: 21, lineHeight: 28 },
  message: { color: "#64748B", fontFamily: "IBMPlexSans_400Regular", fontSize: 15, lineHeight: 22, marginTop: 7 },
  actions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 20 },
  stackedActions: { flexDirection: "column-reverse", alignItems: "stretch" },
  action: { minHeight: 44, minWidth: 64, borderRadius: 14, paddingHorizontal: 15, alignItems: "center", justifyContent: "center" },
  stackedAction: { width: "100%" },
  primaryAction: { backgroundColor: "#2563EB" },
  pressed: { opacity: 0.72, transform: [{ scale: 0.985 }] },
  actionText: { color: "#2563EB", fontFamily: "IBMPlexSans_700Bold", fontSize: 14 },
  primaryActionText: { color: "#FFFFFF" },
  cancelText: { color: "#64748B" },
  destructiveText: { color: "#DC2626" },
});
