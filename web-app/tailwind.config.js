/** @type {import('tailwindcss').Config} */
export default {
  future: {
    hoverOnlyWhenSupported: true,
  },
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['"Inter"', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"Inter"', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      colors: {
        coui: {
          primary: 'var(--coui-primary)',
          'primary-hover': 'var(--coui-primary-hover)',
          'primary-text': 'var(--coui-primary-text)',
          'primary-tint': 'var(--coui-secondary)',
          bg: 'var(--coui-bg-with-card)',
          surface: 'var(--coui-surface)',
          card: 'var(--coui-card)',
          bar: 'var(--coui-bar)',
          label: 'var(--coui-label-primary)',
          secondary: 'var(--coui-label-secondary)',
          tertiary: 'var(--coui-label-tertiary)',
          divider: 'var(--coui-divider)',
          outline: 'var(--coui-outline)',
          solid: 'var(--coui-container-solid)',
          error: 'var(--coui-error)',
          red: 'var(--coui-red)',
          orange: 'var(--coui-orange)',
          blue: 'var(--coui-blue)',
          green: 'var(--coui-green)',
        },
      },
      borderRadius: {
        'coui-xs': '5px',
        'coui-s': '10px',
        'coui-m': '15px',
        'coui-l': '19px',
        'coui-xl': '24px',
        'coui-xxl': '28px',
      },
    },
  },
  plugins: [],
};
