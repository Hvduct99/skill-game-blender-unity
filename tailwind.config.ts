import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["var(--font-sans)", "system-ui", "sans-serif"] },
      colors: {
        brand: { red: "#DC2626", orange: "#F97316" },
      },
      boxShadow: {
        glass: "0 12px 32px -12px rgba(124, 45, 18, 0.28)",
      },
    },
  },
  plugins: [],
};

export default config;
