import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  ScrollView,
  Alert,
} from "react-native";
import { X, Check, Tag, DollarSign, Building2, AlertCircle, Trash2 } from "lucide-react-native";
import { GlassView } from "./ui/GlassView";
import { ParsedSMSTransaction } from "../services/smsScraper";
import { useColorScheme } from "nativewind";

interface PendingSMSModalProps {
  isOpen: boolean;
  smsItem: ParsedSMSTransaction | null;
  onClose: () => void;
  onApprove: (updatedItem: ParsedSMSTransaction) => void;
  onReject: (itemId: string) => void;
}

const CATEGORIES = ["Food", "Transport", "Shopping", "Housing", "Utilities", "Income", "Others"];

export const PendingSMSModal: React.FC<PendingSMSModalProps> = ({
  isOpen,
  smsItem,
  onClose,
  onApprove,
  onReject,
}) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"expense" | "income">("expense");
  const [category, setCategory] = useState("Others");

  useEffect(() => {
    if (smsItem) {
      setMerchant(smsItem.merchant);
      setAmount(smsItem.amount.toString());
      setType(smsItem.type);
      setCategory(smsItem.category || "Others");
    }
  }, [smsItem, isOpen]);

  if (!smsItem) return null;

  const handleConfirm = () => {
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      Alert.alert("Invalid Amount", "Please enter a valid positive transaction amount.");
      return;
    }

    onApprove({
      ...smsItem,
      merchant: merchant.trim() || smsItem.merchant,
      amount: parsedAmount,
      type,
      category,
    });
    onClose();
  };

  const handleDismiss = () => {
    onReject(smsItem.id);
    onClose();
  };

  return (
    <Modal visible={isOpen} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/60">
        <GlassView intensity={40} className="rounded-t-3xl p-5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
          <View className="flex-row items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-4">
            <View className="flex-row items-center gap-2">
              <Building2 size={22} color="#00f2ff" />
              <Text className="text-xl font-bold text-slate-900 dark:text-white">
                Review SMS Alert
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800">
              <X size={20} color={isDark ? "white" : "black"} />
            </TouchableOpacity>
          </View>

          <ScrollView className="max-h-[500px]" showsVerticalScrollIndicator={false}>
            {/* Raw SMS Box */}
            <View className="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 mb-4">
              <View className="flex-row items-center justify-between mb-1">
                <Text className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider">
                  Bank Sender: {smsItem.bankName || smsItem.sender}
                </Text>
                <Text className="text-[10px] text-cyan-300 font-semibold">
                  Confidence: {Math.round((smsItem.confidence || 0.9) * 100)}%
                </Text>
              </View>
              <Text className="text-xs text-slate-700 dark:text-slate-300 italic">
                "{smsItem.rawText}"
              </Text>
            </View>

            {/* Merchant Title */}
            <View className="mb-4">
              <Text className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                Merchant / Description
              </Text>
              <TextInput
                value={merchant}
                onChangeText={setMerchant}
                className="w-full p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-base border border-slate-200 dark:border-slate-700"
                placeholder="Enter Merchant Name"
                placeholderTextColor="#94a3b8"
              />
            </View>

            {/* Amount & Type */}
            <View className="flex-row gap-3 mb-4">
              <View className="flex-1">
                <Text className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                  Amount ($)
                </Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="numeric"
                  className="w-full p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-base border border-slate-200 dark:border-slate-700"
                  placeholder="0.00"
                  placeholderTextColor="#94a3b8"
                />
              </View>

              <View className="flex-1">
                <Text className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                  Type
                </Text>
                <View className="flex-row bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                  <TouchableOpacity
                    onPress={() => setType("expense")}
                    className={`flex-1 py-2 rounded-lg items-center ${type === "expense" ? "bg-rose-500" : ""}`}>
                    <Text className={`text-xs font-bold ${type === "expense" ? "text-white" : "text-slate-400"}`}>
                      Expense
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setType("income")}
                    className={`flex-1 py-2 rounded-lg items-center ${type === "income" ? "bg-emerald-500" : ""}`}>
                    <Text className={`text-xs font-bold ${type === "income" ? "text-white" : "text-slate-400"}`}>
                      Income
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Category Selector */}
            <View className="mb-6">
              <Text className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2 uppercase">
                Category
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {CATEGORIES.map((cat) => {
                  const selected = category === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setCategory(cat)}
                      className={`px-3 py-2 rounded-xl border ${
                        selected
                          ? "bg-indigo-600 border-indigo-500"
                          : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                      }`}>
                      <Text
                        className={`text-xs font-bold ${
                          selected ? "text-white" : "text-slate-700 dark:text-slate-300"
                        }`}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Actions */}
            <View className="flex-row gap-3 pt-2 pb-4">
              <TouchableOpacity
                onPress={handleDismiss}
                className="flex-1 py-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex-row items-center justify-center gap-2">
                <Trash2 size={18} color="#f43f5e" />
                <Text className="text-rose-500 font-bold text-sm">Reject Alert</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleConfirm}
                className="flex-1 py-3.5 rounded-xl bg-indigo-600 border border-indigo-500 flex-row items-center justify-center gap-2">
                <Check size={18} color="white" />
                <Text className="text-white font-bold text-sm">Approve & Save</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </GlassView>
      </View>
    </Modal>
  );
};
