import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Reanimated, { FadeIn, FadeInDown, FadeOut, FadeOutUp } from "react-native-reanimated";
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
    setAlert({
      title,
      message,
      buttons: buttons?.length
        ? buttons.map((button) => ({
            ...button,
            text: button.text.trim().toLowerCase() === "ok" ? "Confirm" : button.text,
          }))
        : [{ text: "Confirm" }],
    });
  }, []);
  const value = useMemo(() => ({ showAlert }), [showAlert]);

  const dismiss = useCallback(() => setAlert(null), []);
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
          <Reanimated.View
            entering={FadeIn.duration(150)}
            exiting={FadeOut.duration(110)}
            style={styles.overlay}
            accessibilityViewIsModal
          >
            <Pressable
              style={styles.backdrop}
              onPress={dismiss}
              accessibilityRole="button"
              accessibilityLabel="Dismiss dialog"
            />
            <Reanimated.View
              entering={FadeInDown.duration(180)}
              exiting={FadeOutUp.duration(130)}
              style={styles.card}
              accessibilityRole="alert"
            >
              <ScrollView
                style={styles.cardScroll}
                contentContainerStyle={styles.cardContent}
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                <ThemedText style={styles.title}>{alert.title}</ThemedText>
                {alert.message ? <ThemedText style={styles.message}>{alert.message}</ThemedText> : null}
                <View style={[styles.actions, alert.buttons.length > 2 && styles.stackedActions]}>
                  {alert.buttons.map((button, index) => {
                    const destructive = button.style === "destructive";
                    const cancel = button.style === "cancel";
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
                          !cancel && !destructive && styles.primaryAction,
                          cancel && styles.cancelAction,
                          destructive && styles.destructiveAction,
                          pressed && styles.pressed,
                        ]}
                      >
                        <ThemedText
                          style={[
                            styles.actionText,
                            destructive && styles.destructiveText,
                            cancel && styles.cancelText,
                            !cancel && !destructive && styles.primaryActionText,
                          ]}
                        >
                          {button.text}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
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
    paddingVertical: 32,
    backgroundColor: "rgba(2, 10, 32, 0.88)",
  },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  card: {
    width: "100%",
    maxWidth: 390,
    maxHeight: "85%",
    flexShrink: 1,
    borderRadius: 30,
    overflow: "hidden",
    backgroundColor: "#1D4ED8",
    shadowColor: "#020817",
    shadowOpacity: 0.58,
    shadowRadius: 42,
    shadowOffset: { width: 0, height: 24 },
    elevation: 36,
  },
  cardScroll: { flexShrink: 1 },
  cardContent: { paddingHorizontal: 25, paddingTop: 28, paddingBottom: 24 },
  title: { color: "#FFEA00", fontFamily: "IBMPlexSans_700Bold", fontSize: 23, lineHeight: 30, textAlign: "center" },
  message: { color: "#FFFFFF", fontFamily: "IBMPlexSans_400Regular", fontSize: 15, lineHeight: 23, marginTop: 9, textAlign: "center" },
  actions: { flexDirection: "column", justifyContent: "center", alignItems: "stretch", gap: 10, marginTop: 25 },
  stackedActions: { flexDirection: "column", alignItems: "stretch" },
  action: { width: "100%", minHeight: 54, borderRadius: 16, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", borderWidth: 2 },
  stackedAction: { width: "100%" },
  primaryAction: { backgroundColor: "#FFD600", borderColor: "#FFF176", shadowColor: "#FACC15", shadowOpacity: 0.38, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 5 },
  cancelAction: { backgroundColor: "#1E40AF", borderColor: "#93C5FD" },
  destructiveAction: { backgroundColor: "#B91C1C", borderColor: "#FCA5A5" },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  actionText: { color: "#FFEA00", fontFamily: "IBMPlexSans_700Bold", fontSize: 15 },
  primaryActionText: { color: "#172554" },
  cancelText: { color: "#FFFFFF" },
  destructiveText: { color: "#FFFFFF" },
});
