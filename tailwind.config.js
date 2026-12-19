// tailwind.config.js
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Creato Display", // font body brand
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        display: [
          "Rockdale FREE", // font heading brand
          "Playfair Display",
          "serif",
        ],
      },

      fontSize: {
        "2xs": ["0.7rem", "1rem"],
        sm: ["0.85rem", "1.25rem"],
      },

      colors: {
        // Neutral and status scales tuned to the brand palette, so existing
        // classes (text-slate-600, bg-red-50, ...) stay in one temperature.
        // The *-600/700 steps match --success/--warning/... in brand.css.
        slate: {
          50: "#FAF8F1", 100: "#F3F0E6", 200: "#E6E1D3", 300: "#D5D0C0",
          400: "#6C6B5F", 500: "#66665A", 600: "#5C5C4A", 700: "#45463C",
          800: "#33352E", 900: "#272925",
        },
        green: {
          50: "#F0F4F0", 100: "#E2EBE2", 200: "#CBDCCB", 300: "#A9C4AB",
          500: "#4A7850", 600: "#3F6B45", 700: "#35593A",
        },
        red: {
          50: "#FBF1EF", 100: "#F5E0DC", 200: "#E9C3BC", 300: "#E9B3A9",
          500: "#B04535", 600: "#A13A2C", 700: "#85301F",
        },
        yellow: {
          50: "#FBF5E8", 100: "#F4E7C8", 400: "#DDB765", 500: "#CFA54A",
          700: "#74521A", 900: "#45300E",
        },
        amber: { 500: "#B98A34", 600: "#7A5517", 700: "#74521A", 900: "#45300E" },
        orange: { 100: "#F4E2D0", 700: "#86481F" },
        blue: { 50: "#F0F4F6", 100: "#DFE8ED", 600: "#3F5F73", 700: "#35505F" },
        brand: {
          dark: "#272925",
          soft: "#F7F3E8",
          ivory: "#FFFBF3",
          cream: "#F8F6ED",
          gold: "#D1A799",
          olive: "#50553C",
          wine: "#683730",
          coal: "#272925",
        },
      },

      boxShadow: {
        luxe: "0 12px 24px rgba(39,41,37,.08), 0 6px 16px rgba(209,167,153,.14)",
      },
    },
  },
  plugins: [],
};
