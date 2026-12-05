/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#eff6f2',
          100: '#d8eadf',
          200: '#b4d6c2',
          300: '#84ba9c',
          400: '#539973',
          500: '#317b54',
          600: '#216141',
          700: '#1a4d34',
          800: '#163d2b',
          900: '#123223',
        },
        canvas: '#F6F4EE',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(18, 30, 22, 0.04), 0 8px 24px -16px rgba(18, 30, 22, 0.08)',
      },
    },
  },
  plugins: [],
};
