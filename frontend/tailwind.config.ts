import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        sst: {
          50: '#fff7ed',
          100: '#ffedd5',
          200: '#fed7aa',
          300: '#fdba74',
          400: '#fb923c',
          500: '#e87722',
          600: '#d4691e',
          700: '#b45a1a',
          800: '#934a16',
          900: '#7a3d13',
        },
      },
    },
  },
  plugins: [],
}

export default config
