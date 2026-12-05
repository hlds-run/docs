import { defineEcConfig } from '@astrojs/starlight/expressive-code';
import { pluginLineNumbers } from '@expressive-code/plugin-line-numbers';
import { playgroundCodeAction } from './scripts/remark-playground.mjs';
import codeLineNotes from './scripts/code-line-notes.mjs';
import pawn from './syntax/pawn.json' with { type: 'json' };
import pawnRoleColors from './syntax/pawn-role-colors.json' with { type: 'json' };

// Shared configuration for Markdown fences and Astro's <Code> component.
export default defineEcConfig({
  plugins: [pluginLineNumbers(), codeLineNotes(), playgroundCodeAction()],
  shiki: { langs: [pawn] },
  customizeTheme(theme) {
    for (const { scope, light, dark } of Object.values(pawnRoleColors)) {
      theme.settings.push({ scope, settings: { foreground: theme.type === 'light' ? light : dark } });
    }
  },
  styleOverrides: {
    borderRadius: 'calc(0.5rem - 1px)',
    codeFontFamily: 'var(--__sl-font-mono)',
    codeFontSize: '0.875rem',
    codeLineHeight: '1.5',
    codePaddingBlock: '0.5rem',
    codePaddingInline: '0.75rem',
  },
});
