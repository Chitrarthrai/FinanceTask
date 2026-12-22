/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.tsx", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  presets: [require("nativewind/preset"), require("@financetask/ui-tokens/nativewind")],
};
