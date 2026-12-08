import type { Config } from "tailwindcss";

// Every colour points at a CSS variable (defined in app/globals.css),
// so switching theme just swaps the variables — every page changes instantly.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: v("bg"),
        panel: v("panel"),
        card: v("card"),
        raised: v("raised"),
        line: v("line"),
        fg: v("fg"),
        muted: v("muted"),
        faint: v("faint"),
        accent: v("accent"),
        up: v("up"),
        down: v("down"),
        warn: v("warn"),
        info: v("info"),
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      fontSize: { "2xs": ["10px", "14px"] },
      borderRadius: { xl: "12px", "2xl": "16px" },
    },
  },
  plugins: [],
} satisfies Config;
