/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        navy: "#0b1f3f",
        goldtext: "#ffd228"
      },
      fontFamily: {
        heading: ["'Archivo Black'", "sans-serif"],
        sans: ["'Belleza'", "sans-serif"],
        serif: ["'Belleza'", "sans-serif"]
      }
    }
  },
  plugins: []
};
