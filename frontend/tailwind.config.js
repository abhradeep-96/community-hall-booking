/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        sage: { DEFAULT: '#87A96B', dark: '#6B8E4E', light: '#E8F0DF' },
        walnut: { DEFAULT: '#5A3E2B', light: '#7A5A44', dark: '#432D1E' },
        glow: { DEFAULT: '#D5851F', dark: '#B86F14', light: '#F8E9D2' }, // Amber Glow
        cream: '#FAF6EE',
      },
      fontFamily: {
        serif: ['"Playfair Display"', 'Georgia', 'serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
        pop: {
          from: { opacity: 0, transform: 'translateY(12px) scale(.97)' },
          to: { opacity: 1, transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fadeIn .2s ease-out',
        pop: 'pop .25s ease-out',
      },
    },
  },
  plugins: [],
}
