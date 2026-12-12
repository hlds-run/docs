type MermaidTheme = 'default' | 'dark';

let queue: Promise<void> = Promise.resolve();
let diagramId = 0;

// Mermaid 12.4.1 accepts accTitle/accDescr in timelines but omits their SVG
// nodes. Preserve the author-provided text for both inline and exported SVGs.
function restoreTimelineMetadata(svg: string, source: string, id: string) {
  const title = source.match(/^\s*accTitle:[ \t]*(.+)$/m)?.[1].trim();
  const description = source.match(/^\s*accDescr:[ \t]*(.+)$/m)?.[1].trim();
  if (!title && !description) return svg;

  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg') return svg;

  function add(tag: 'title' | 'desc', attribute: string, value?: string) {
    if (!value || root.querySelector(`:scope > ${tag}`)) return;
    const label = doc.createElementNS(root.namespaceURI, tag);
    label.setAttribute('id', `${id}-${tag}`);
    label.textContent = value;
    root.prepend(label);
    root.setAttribute(attribute, `${id}-${tag}`);
  }
  add('desc', 'aria-describedby', description);
  add('title', 'aria-labelledby', title);
  return new XMLSerializer().serializeToString(root);
}

// initialize() changes Mermaid's shared configuration, so keep the theme
// stable for each render even when several diagrams enter the viewport.
export function renderMermaid(source: string, theme: MermaidTheme) {
  const rendering = queue.then(async () => {
    const { default: mermaid } = await import('mermaid');
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', htmlLabels: false, theme });
    const id = `hlds-mermaid-${++diagramId}`;
    const { svg } = await mermaid.render(id, source);
    const body = source.trimStart().replace(/^---[ \t]*\r?\n[\s\S]*?^---[ \t]*\r?\n/m, '').trimStart();
    return /^timeline(?:\s|$)/i.test(body) ? restoreTimelineMetadata(svg, source, id) : svg;
  });
  queue = rendering.then(() => undefined, () => undefined);
  return rendering;
}
