/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#f3f5f8', cream: '#f7f8fa', line: '#eceef2', brand: { DEFAULT: '#005A9C', dark: '#1B365D', soft: '#E6F6FB' }, navy: '#1B365D', sky: '#60C1E5', aqua: '#A0E0EF', ink: { DEFAULT: '#1d2a33', soft: '#4a5a66', mute: '#7b8791' },
        trust: { DEFAULT: '#005A9C', dark: '#1B365D', soft: '#E6F6FB' }, info: { DEFAULT: '#005A9C', soft: '#E6F6FB' },
        warn: { DEFAULT: '#a86a0c', soft: '#fbf0dc' }, danger: { DEFAULT: '#b3321f', soft: '#fbe6e1' }, crit: { DEFAULT: '#7d1a12', soft: '#f6d9d4' },
        price: '#005A9C',
      },
      fontFamily: { sans: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'], display: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'] },
      borderRadius: { sm: '0.625rem', DEFAULT: '0.5rem', md: '0.75rem', lg: '0.875rem', xl: '1rem', '2xl': '1.25rem', '3xl': '1.5rem', xs: '0.375rem' },
      boxShadow: { card: '0 1px 2px rgba(16,24,40,.04), 0 4px 16px -6px rgba(16,24,40,.08)', sm: '0 1px 2px rgba(16,24,40,.04), 0 2px 10px -4px rgba(16,24,40,.07)', lift: '0 10px 28px -10px rgba(0,90,156,.28)' },
    },
  },
  plugins: [],
};
