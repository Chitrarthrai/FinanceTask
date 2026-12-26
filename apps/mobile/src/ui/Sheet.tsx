import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { IconButton, T } from "./kit";

/** A form that slides up over the page. */
export const Sheet = ({ title, busy = false, onClose, children }: { title: string; busy?: boolean; onClose: () => void; children: ReactNode }) => (
  <Modal transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 justify-end bg-black/50">
      <View accessibilityViewIsModal className="max-h-[92%] rounded-t-lg border border-border bg-surface1">
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 16 }}>
          <View className="flex-row items-center justify-between gap-s2">
            <T font="semibold" accessibilityRole="header" className="min-w-0 flex-1 text-text">{title}</T>
            <IconButton icon="close" label="Close" disabled={busy} onPress={onClose} />
          </View>
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>
);
