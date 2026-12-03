// Colour presets for letters. Each preset sets every colour a template uses,
// so any template looks right in any preset. HR picks a preset, not raw colours.
export const LETTER_THEMES = [
  {
    id: 'blue',
    name: 'Blue',
    swatch: ['#2563eb', '#14b8a6', '#7c3aed'],
    vars: {
      '--lt-primary': '#2563eb',
      '--lt-title': '#1e3a8a',
      '--lt-band': '#eaf1fe',
      '--lt-grad': 'linear-gradient(90deg, #2563eb, #14b8a6, #7c3aed)',
      '--lt-accent': '#14b8a6',
      '--lt-panel': '#efebfc',
      '--lt-panel-head': '#6d28d9',
    },
  },
  {
    id: 'teal',
    name: 'Teal',
    swatch: ['#0d9488', '#22c55e', '#0ea5e9'],
    vars: {
      '--lt-primary': '#0d9488',
      '--lt-title': '#134e4a',
      '--lt-band': '#e6f6f3',
      '--lt-grad': 'linear-gradient(90deg, #0d9488, #22c55e, #0ea5e9)',
      '--lt-accent': '#0ea5e9',
      '--lt-panel': '#e8f7f3',
      '--lt-panel-head': '#0f766e',
    },
  },
  {
    id: 'purple',
    name: 'Purple',
    swatch: ['#7c3aed', '#c026d3', '#2563eb'],
    vars: {
      '--lt-primary': '#7c3aed',
      '--lt-title': '#4c1d95',
      '--lt-band': '#f2ecfe',
      '--lt-grad': 'linear-gradient(90deg, #7c3aed, #c026d3, #2563eb)',
      '--lt-accent': '#c026d3',
      '--lt-panel': '#f4eeff',
      '--lt-panel-head': '#6d28d9',
    },
  },
  {
    id: 'navy-gold',
    name: 'Navy & Gold',
    swatch: ['#1e3a8a', '#b8913a', '#334155'],
    vars: {
      '--lt-primary': '#1e3a8a',
      '--lt-title': '#1e3a8a',
      '--lt-band': '#eef2f9',
      '--lt-grad': 'linear-gradient(90deg, #1e3a8a, #b8913a)',
      '--lt-accent': '#b8913a',
      '--lt-panel': '#fbf7ec',
      '--lt-panel-head': '#8a6a1f',
    },
  },
  {
    id: 'maroon',
    name: 'Maroon',
    swatch: ['#9f1239', '#e11d48', '#d97706'],
    vars: {
      '--lt-primary': '#9f1239',
      '--lt-title': '#881337',
      '--lt-band': '#fcf0f3',
      '--lt-grad': 'linear-gradient(90deg, #9f1239, #e11d48, #d97706)',
      '--lt-accent': '#d97706',
      '--lt-panel': '#fdf2f4',
      '--lt-panel-head': '#9f1239',
    },
  },
];

export const getLetterTheme = (id) => LETTER_THEMES.find((t) => t.id === id) || LETTER_THEMES[0];
