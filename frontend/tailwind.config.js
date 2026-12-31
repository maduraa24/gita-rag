/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        maroon: "#6b1e1e",
        ink: "#3b2a1a",
        gold: "#b8862f",
        sandalwood: "#f1e3c6",
        parchment: "#faf0da"
      },
      fontFamily: {
        heading: ["'Cormorant Garamond'", "Georgia", "serif"],
        sans: ["'Inter'", "system-ui", "sans-serif"],
        serif: ["'Cormorant Garamond'", "Georgia", "serif"]
      }
    }
  },
  plugins: []
};
