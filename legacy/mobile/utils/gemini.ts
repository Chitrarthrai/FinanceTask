import { GoogleGenerativeAI } from "@google/generative-ai";
import * as FileSystem from "expo-file-system/legacy";

const API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;

if (!API_KEY) {
  console.warn("Missing EXPO_PUBLIC_GEMINI_API_KEY. Set it in mobile/.env");
}

const genAI = new GoogleGenerativeAI(API_KEY || "");

export interface ParsedReceipt {
  merchantName?: string;
  amount?: number;
  date?: string;
  category?: string;
  type?: "income" | "expense";
}

export const parseReceiptImage = async (
  imageUri: string,
): Promise<ParsedReceipt> => {
  if (!API_KEY) {
    throw new Error("Gemini API Key is missing.");
  }

  try {
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
    });

    // Read file as base64
    const base64Data = await FileSystem.readAsStringAsync(imageUri, {
      encoding: "base64",
    });

    const prompt = `
      Analyze this receipt or transaction slip image and extract values in JSON format:
      - merchantName: The name of the store, merchant, bank, or sender.
      - amount: The total amount (number).
      - date: The date (string, ISO format YYYY-MM-DD).
      - category: Best fit from [Food, Shopping, Housing, Transport, Utilities, Entertainment, Salary, Freelance, Income, Others].
      - type: "income" (for deposits, salary, credit) or "expense" (for purchases, payments).
      
      If it is a Deposit Slip, 'type' should be 'income' and 'merchantName' should be the Bank or Sender.
      
      Return ONLY raw JSON. Do not use markdown blocks.
    `;

    const result = await model.generateContent([
      prompt,
      { inlineData: { data: base64Data, mimeType: "image/jpeg" } }, // Assuming jpeg/png, Gemini handles most standard image types
    ]);

    const response = await result.response;
    const text = response.text();

    console.log("Gemini Receipt Response:", text);

    // Clean up potential markdown code blocks if Gemini adds them
    const cleanedText = text
      .replace(/```json/g, "")
      .replace(/```/g, "")
      .trim();

    return JSON.parse(cleanedText) as ParsedReceipt;
  } catch (error) {
    console.error("Error parsing receipt with Gemini:", error);
    throw new Error("Failed to analyze receipt.");
  }
};
