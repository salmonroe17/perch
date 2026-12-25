// Toolbar themes. Every one but "light" is dark enough for white icons.
const solid = (id, name, color, dark = true) => ({ id, name, kind: 'solid', color, css: color, dark });
const gradient = (id, name, ...colors) => ({ id, name, kind: 'gradient', color: colors[0], css: `linear-gradient(100deg, ${colors.join(', ')})`, dark: true });
const THEMES = [
  solid('graphite', 'Graphite', '#26272b'), solid('light', 'Light', '#f1f1ee', false),
  solid('navy', 'Navy', '#17324d'), solid('blue', 'Blue', '#1557f0'),
  solid('purple', 'Purple', '#6a2be0'), solid('red', 'Red', '#b3123c'),
  solid('green', 'Green', '#14603f'), solid('orange', 'Orange', '#b8440c'),
  gradient('tipoff', 'Tip-off', '#c01874', '#6a2be0', '#1557f0'), gradient('hardwood', 'Hardwood', '#6e2a0c', '#b05512'),
  gradient('royal', 'Purple and gold', '#552583', '#9a6a00'), gradient('parquet', 'Parquet green', '#00471b', '#0d7a4d'),
  gradient('heat', 'Red and black', '#17171a', '#a8112b'), gradient('ocean', 'Ocean', '#0b3a67', '#0c7680'),
  gradient('sunset', 'Sunset', '#a81250', '#b8500c'), gradient('midnight', 'Midnight', '#0f1020', '#43308c'),
];
module.exports = { THEMES, themeOf: (id) => THEMES.find((t) => t.id === id) || null };
