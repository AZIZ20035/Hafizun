/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: [
    "./src/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        marble: '#faf9f5',
        kiswah: '#0d0d0d',
        gold: {
          DEFAULT: '#cfa83c',
          400: '#ffd700',
          500: '#cfa83c',
          600: '#aa7c11',
          light: '#f3e5ab',
        },
        charcoal: '#1a1a1a',
      },
      fontFamily: {
        sans: ['Cairo', 'sans-serif'],
        arabic: ['Cairo', 'sans-serif'],
        display: ['Cairo', 'sans-serif'],
        amiri: ['Amiri', 'serif'],
      },
      boxShadow: {
        goldGlow: '0 10px 30px -10px rgba(207, 168, 60, 0.45)',
        goldRing: '0 0 45px -5px rgba(207, 168, 60, 0.35)',
      }
    },
  },
  plugins: [require('daisyui')],
  daisyui: {
    themes: ['light', 'dark'],
    defaultTheme: 'light',
    darkTheme: 'dark',
  },
}
