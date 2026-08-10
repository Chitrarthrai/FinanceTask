import React from "react";
import { View, Text, Modal, Image, TouchableOpacity, Dimensions } from "react-native";
import { X, Receipt, Download, Share2 } from "lucide-react-native";
import { GlassView } from "./ui/GlassView";

interface ReceiptViewerModalProps {
  isOpen: boolean;
  receiptUrl: string | null;
  transactionTitle?: string;
  onClose: () => void;
}

const { width: screenWidth, height: screenHeight } = Dimensions.get("window");

export const ReceiptViewerModal: React.FC<ReceiptViewerModalProps> = ({
  isOpen,
  receiptUrl,
  transactionTitle = "Transaction Receipt",
  onClose,
}) => {
  if (!receiptUrl) return null;

  return (
    <Modal visible={isOpen} animationType="fade" transparent onRequestClose={onClose}>
      <View className="flex-1 bg-black/90 justify-center items-center px-4">
        <GlassView intensity={30} className="w-full h-[80%] rounded-3xl overflow-hidden border border-white/10 bg-slate-900/80 flex-col">
          {/* Header */}
          <View className="flex-row items-center justify-between p-4 border-b border-white/10 bg-black/40">
            <View className="flex-row items-center gap-2 flex-1 mr-2">
              <Receipt size={20} color="#00f2ff" />
              <Text className="text-white font-bold text-base" numberOfLines={1}>
                {transactionTitle}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} className="p-2 rounded-full bg-white/10">
              <X size={20} color="white" />
            </TouchableOpacity>
          </View>

          {/* Image Container */}
          <View className="flex-1 justify-center items-center p-2 bg-black/50">
            <Image
              source={{ uri: receiptUrl }}
              style={{ width: screenWidth * 0.85, height: screenHeight * 0.6 }}
              resizeMode="contain"
            />
          </View>

          {/* Footer controls */}
          <View className="p-4 border-t border-white/10 flex-row justify-between items-center bg-black/40">
            <Text className="text-xs text-slate-400 font-medium">
              Receipt Document Image
            </Text>
            <TouchableOpacity onPress={onClose} className="px-4 py-2 bg-indigo-600 rounded-xl">
              <Text className="text-white font-bold text-xs">Close</Text>
            </TouchableOpacity>
          </View>
        </GlassView>
      </View>
    </Modal>
  );
};
