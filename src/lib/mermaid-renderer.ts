type MermaidTheme = 'default' | 'dark';

let queue: Promise<void> = Promise.resolve();
let diagramId = 0;

// initialize() changes Mermaid's shared configuration, so keep the theme
// stable for each render even when several diagrams enter the viewport.
export function renderMermaid(source: string, theme: MermaidTheme) {
  const rendering = queue.then(async () => {
    const { default: mermaid } = await import('mermaid');
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', htmlLabels: false, theme });
    const { svg } = await mermaid.render(`hlds-mermaid-${++diagramId}`, source);
    return svg;
  });
  queue = rendering.then(() => undefined, () => undefined);
  return rendering;
}
