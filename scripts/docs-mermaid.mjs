import astroMermaid from 'astro-mermaid';

// Keep the upstream processor registration (including Sätteri and MDX),
// but let the docs viewer control when the browser renders each diagram.
export default function docsMermaid() {
  const integration = astroMermaid({ enableLog: false });
  const setup = integration.hooks['astro:config:setup'];
  if (!setup) throw new Error('Astro Mermaid no longer provides its Markdown setup hook.');
  return {
    ...integration,
    hooks: {
      ...integration.hooks,
      'astro:config:setup': (context) => setup({ ...context, injectScript() {} }),
    },
  };
}
