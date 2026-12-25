const v = (n) => `var(--${n})`
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'), card: v('card'), line: v('line'), gold: v('gold'), goldhi: v('gold-hi'),
        ink: v('text'), ink2: v('text-2'), ink3: v('text-3'),
        redbg: v('red-bg'), redfg: v('red-fg'), whitebg: v('white-bg'), whitefg: v('white-fg'), ok: v('success'),
      },
      fontFamily: {
        serif: ['Cinzel', '"Noto Serif TC"', '"Songti TC"', 'serif'],
        sans: ['"Noto Sans TC"', '"PingFang HK"', 'sans-serif'],
      },
      borderRadius: { card: '8px' },
    },
  },
}
