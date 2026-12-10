/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        canvas: "#F4F7FA",
        surface: "#FFFFFF",
        "surface-border": "#DCE4EE",
        navy: "#102A56",
        royal: "#102A56",
        ink: "#172B4D",
        mint: "#E9F8F6",
        primary: {
          DEFAULT: "#16C6B1",
          cyan: "#16C6B1",
          soft: "#E9F8F6",
          border: "#9EECE2",
          dark: "#0B7E71",
        },
        accent: {
          DEFAULT: "#102A56",
          soft: "#E9F8F6",
          border: "#B7EFE8",
        },
        "soft-orange": {
          DEFAULT: "#FFB86B",
          bg: "#FFF5EB",
          text: "#8F4700",
          border: "#FFB86B",
        },
        benefit: {
          bg: "#E9F8F6",
          text: "#0B6B5F",
          border: "#9EECE2",
        },
        warning: {
          bg: "#FFF5EB",
          text: "#8F4700",
          border: "#FFB86B",
        },
        allergy: {
          bg: "#FEF2F2",
          text: "#991B1B",
          border: "#FECACA",
        },
      },
    },
  },
  plugins: [],
};
