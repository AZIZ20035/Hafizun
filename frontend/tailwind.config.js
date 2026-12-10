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
    themes: [
      {
        light: {
          ...require('daisyui/src/theming/themes')['light'],
          'color-scheme': 'light',
          primary: '#cfa83c',
          'primary-content': '#0d0d0d',
          secondary: '#aa7c11',
          accent: '#f3e5ab',
          neutral: '#1a1a1a',
          'neutral-content': '#faf9f5',
          'base-100': '#faf9f5',
          'base-200': '#f3f1ea',
          'base-300': '#ebe7dc',
          'base-content': '#1a1a1a',
        },
      },
      {
        dark: {
          ...require('daisyui/src/theming/themes')['dark'],
          'color-scheme': 'dark',
          primary: '#cfa83c',
          'primary-content': '#0d0d0d',
          secondary: '#aa7c11',
          accent: '#f3e5ab',
          neutral: '#1a1a1a',
          'neutral-content': '#faf9f5',
          /* DaisyUI default dark base-100 is navy #1d232a — replace with Kiswah */
          'base-100': '#0d0d0d',
          'base-200': '#141414',
          'base-300': '#1a1a1a',
          'base-content': '#faf9f5',
        },
      },
    ],
    defaultTheme: 'light',
    darkTheme: 'dark',
  },
}
