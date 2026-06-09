/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans:    ['Outfit', 'system-ui', 'sans-serif'],
        display: ['Cinzel Decorative', 'serif'],
      },
      colors: {
        ink:  '#080810',
        void: '#0E0E1A',
        deep: '#141428',
        card: '#1C1C34',
        rim:  '#2C2C50',
        soft: '#3C3C60',
        dim:  '#7070A0',
        pale: '#B0B0D0',
        snow: '#E8E8F8',
        gold: '#F0C040',
        saf:  '#FF9020',
        jade: '#20D4A0',
        vio:  '#7060FF',
        lav:  '#9080FF',
      },
      animation: {
        'float':   'float 4s ease-in-out infinite',
        'shimmer': 'shimmer 2s linear infinite',
        'blink':   'blink 1s step-end infinite',
        'spin-slow': 'spin 12s linear infinite',
      },
      keyframes: {
        float:   { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
        blink:   { '0%,100%': { opacity: 1 }, '50%': { opacity: 0 } },
      },
    },
  },
  plugins: [],
}
