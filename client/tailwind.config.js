/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        discord: {
          darkest: '#1e1f22',
          sidebar: '#2b2d31',
          bg: '#313338',
          input: '#383a40',
          hover: '#3f4147',
          border: '#3f4147',
          muted: '#949ba4',
          text: '#dbdee1',
          heading: '#f2f3f5',
          blurple: '#5865f2',
          blurpleHover: '#4752c4',
          green: '#23a559',
          red: '#da373c',
          amber: '#f0b232',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      keyframes: {
        'pulse-ring': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.6', transform: 'scale(1.06)' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.8s ease-in-out infinite',
        'fade-in': 'fade-in 0.2s ease-out',
      },
    },
  },
  plugins: [],
};
