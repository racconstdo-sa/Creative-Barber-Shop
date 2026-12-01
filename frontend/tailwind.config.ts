import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Los colores se definen como variables CSS para poder cambiarlos desde
      // /admin sin recompilar Tailwind. Cada variable guarda un triplete RGB.
      colors: {
        ink: 'rgb(var(--color-ink) / <alpha-value>)',
        coal: 'rgb(var(--color-coal) / <alpha-value>)',
        bone: 'rgb(var(--color-bone) / <alpha-value>)',
        paper: 'rgb(var(--color-paper) / <alpha-value>)',
        brass: 'rgb(var(--color-brass) / <alpha-value>)',
        concrete: 'rgb(var(--color-concrete) / <alpha-value>)',
        line: 'rgb(var(--color-line) / <alpha-value>)',
      },
      fontFamily: {
        display: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        sans: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        script: ['"Pinyon Script"', 'cursive'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      letterSpacing: {
        tightest: '-0.055em',
        header: '-0.02em',
      },
      fontSize: {
        display: ['clamp(3.4rem, 11vw, 9.5rem)', { lineHeight: '0.86', letterSpacing: '-0.05em' }],
        headline: ['clamp(2.4rem, 6vw, 4.6rem)', { lineHeight: '0.94', letterSpacing: '-0.04em' }],
      },
      opacity: Object.fromEntries(
        Array.from({ length: 101 }, (_, index) => [index, String(index / 100)]),
      ),
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        rise: {
          '0%': { opacity: '0', transform: 'translateY(24px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        marquee: 'marquee 28s linear infinite',
        rise: 'rise 0.8s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
} satisfies Config
