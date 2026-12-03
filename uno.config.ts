import { icons as lucide } from '@iconify-json/lucide';
import { defineConfig, presetIcons } from 'unocss';

export default defineConfig({
  presets: [presetIcons({ collections: { lucide }, autoInstall: false })],
  // Starlight resolves these classes from sidebar metadata at render time.
  safelist: ['i-lucide-graduation-cap', 'i-lucide-route', 'i-lucide-lightbulb'],
});
