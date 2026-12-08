import { useState } from "react";
import { TextInput, type TextInputProps, View } from "react-native";
import { radius, size, space, type as textType } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AppText } from "./AppText";

type Props = TextInputProps & { label: string; error?: string };

export function Field({ label, error, style, onFocus, onBlur, ...rest }: Props) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        {...rest}
        accessibilityLabel={label}
        placeholderTextColor={colors.inkTertiary}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          textType.body,
          {
            minHeight: size.field,
            paddingHorizontal: space.lg,
            borderRadius: radius.md,
            backgroundColor: colors.surface,
            color: colors.ink,
            borderWidth: focused ? 2 : 1.5,
            borderColor: error
              ? colors.warning
              : focused
                ? colors.brand
                : colors.hairlineStrong,
          },
          style,
        ]}
      />
      {error ? (
        <AppText variant="caption" style={{ color: colors.warning }}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
