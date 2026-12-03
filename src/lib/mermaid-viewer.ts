import './mermaid-viewer.css';

const mobileOpeningZoom = 1.15;
const currentTheme = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default';

function whenIdle(callback: () => void) {
  if ('requestIdleCallback' in window) window.requestIdleCallback(callback, { timeout: 500 });
  else setTimeout(callback, 0);
}

const template = `<header>
  <h2 id="mermaid-viewer-title">Diagram</h2>
  <button type="button" class="mermaid-viewer-close">Close</button>
</header>
<div class="mermaid-viewer-tools" role="group" aria-label="Diagram zoom">
  <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
  <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
  <button type="button" data-zoom="reset">Fit</button>
  <a target="_blank" rel="noopener">Open SVG in a new tab</a>
</div>
<div class="mermaid-viewer-canvas" tabindex="0" role="region" aria-label="Scrollable diagram">
  <img alt="" draggable="false">
</div>`;

export function mountMermaidViewers() {
  const diagrams = [...document.querySelectorAll<HTMLPreElement>('.sl-markdown-content pre.mermaid')]
    .filter(diagram => !diagram.closest('.mermaid-frame'));
  if (!diagrams.length) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'mermaid-viewer';
  dialog.setAttribute('aria-labelledby', 'mermaid-viewer-title');
  dialog.innerHTML = template;
  document.body.append(dialog);

  const heading = dialog.querySelector('h2')!;
  const close = dialog.querySelector<HTMLButtonElement>('.mermaid-viewer-close')!;
  const canvas = dialog.querySelector<HTMLDivElement>('.mermaid-viewer-canvas')!;
  const image = dialog.querySelector('img')!;
  const raw = dialog.querySelector('a')!;
  const out = dialog.querySelector<HTMLButtonElement>('[data-zoom="out"]')!;
  const reset = dialog.querySelector<HTMLButtonElement>('[data-zoom="reset"]')!;
  const zoomIn = dialog.querySelector<HTMLButtonElement>('[data-zoom="in"]')!;
  let fittedWidth = 0;
  let scale = 1;
  let url: string | undefined;
  let opener: HTMLElement | undefined;

  function setZoom(value: number) {
    const focusX = (canvas.scrollLeft + canvas.clientWidth / 2) / Math.max(1, canvas.scrollWidth);
    const focusY = (canvas.scrollTop + canvas.clientHeight / 2) / Math.max(1, canvas.scrollHeight);
    scale = Math.max(1, Math.min(4, value));
    image.style.inlineSize = `${Math.round(fittedWidth * scale)}px`;
    out.disabled = scale <= 1;
    zoomIn.disabled = scale >= 4;
    if (scale === 1) canvas.scrollTo(0, 0);
    else canvas.scrollTo(focusX * canvas.scrollWidth - canvas.clientWidth / 2,
      focusY * canvas.scrollHeight - canvas.clientHeight / 2);
  }

  out.addEventListener('click', () => setZoom(scale / 1.4));
  reset.addEventListener('click', () => setZoom(1));
  zoomIn.addEventListener('click', () => setZoom(scale * 1.4));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    const previousUrl = url;
    if (previousUrl) window.setTimeout(() => URL.revokeObjectURL(previousUrl), 60_000);
    image.removeAttribute('src');
    raw.removeAttribute('href');
    opener?.focus();
  });

  const diagramObservers = new Map<Element, (visible: boolean) => void>();
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) diagramObservers.get(entry.target)?.(entry.isIntersecting);
  }) : undefined;
  const refreshVisible: (() => void)[] = [];

  for (const diagram of diagrams) {
    const source = diagram.textContent ?? '';
    const frame = document.createElement('div');
    frame.className = 'mermaid-frame';
    const toolbar = document.createElement('div');
    toolbar.className = 'mermaid-frame-toolbar';
    toolbar.setAttribute('data-pagefind-ignore', '');
    const status = document.createElement('span');
    status.className = 'mermaid-render-status';
    status.setAttribute('role', 'status');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mermaid-render';
    button.textContent = 'Render diagram';
    diagram.before(frame);
    toolbar.append(button);
    frame.append(toolbar, diagram, status);

    let visible = false;
    let scheduled = false;
    let rendering = false;
    let failed = false;
    let diagramTheme: ReturnType<typeof currentTheme> | undefined;

    function requestVisible() {
      if (!visible || failed || scheduled || rendering || diagramTheme === currentTheme()) return;
      scheduled = true;
      whenIdle(() => {
        scheduled = false;
        if (visible) void render();
      });
    }

    async function render() {
      const theme = currentTheme();
      if (rendering || diagramTheme === theme || !frame.isConnected) return;
      rendering = true;
      failed = false;
      button.setAttribute('aria-disabled', 'true');
      status.textContent = 'Rendering diagram…';
      try {
        const { renderMermaid } = await import('./mermaid-renderer');
        const svg = await renderMermaid(source, theme);
        if (!frame.isConnected) return;
        diagram.innerHTML = svg;
        diagram.dataset.processed = 'true';
        diagramTheme = theme;
        const hadRenderFocus = document.activeElement === button;
        diagram.tabIndex = 0;
        diagram.setAttribute('role', 'button');
        const title = diagram.querySelector('svg title')?.textContent?.trim();
        diagram.setAttribute('aria-label', title ? `Open diagram: ${title}` : 'Open diagram');
        diagram.setAttribute('aria-haspopup', 'dialog');
        frame.dataset.ready = 'true';
        toolbar.hidden = true;
        if (hadRenderFocus) diagram.focus({ preventScroll: true });
        status.textContent = 'Diagram ready.';
      } catch {
        failed = true;
        // Keep either the readable original source or the previous-theme SVG.
        if (!diagramTheme) button.textContent = 'Retry diagram';
        status.textContent = 'Unable to render the diagram.';
      } finally {
        rendering = false;
        button.removeAttribute('aria-disabled');
        requestVisible();
      }
    }

    diagramObservers.set(diagram, isVisible => {
      visible = isVisible;
      requestVisible();
    });
    observer?.observe(diagram);
    refreshVisible.push(requestVisible);

    button.addEventListener('click', () => {
      if (!rendering) void render();
    });

    function openDiagram() {
      const current = diagram.querySelector('svg');
      if (!current || dialog.open) return;
      const title = current.querySelector('title')?.textContent?.trim() || 'Diagram';
      const svg = current.cloneNode(true) as SVGSVGElement;
      const { width, height } = current.viewBox.baseVal;
      if (!(width > 0 && height > 0)) return;
      svg.setAttribute('width', String(width));
      svg.setAttribute('height', String(height));
      svg.style.removeProperty('max-width');
      svg.style.backgroundColor = getComputedStyle(document.documentElement)
        .getPropertyValue('--sl-color-bg').trim() || '#fff';
      url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
      image.src = url;
      image.alt = title;
      raw.href = url;
      heading.textContent = title;
      opener = diagram;
      dialog.showModal();
      fittedWidth = Math.min(canvas.clientWidth, width);
      const touchScreen = window.matchMedia('(max-width: 48rem) and (pointer: coarse)').matches;
      setZoom(touchScreen ? mobileOpeningZoom : 1);
      canvas.scrollTo((canvas.scrollWidth - canvas.clientWidth) / 2, 0);
      close.focus();
    }

    frame.addEventListener('click', event => {
      if (!diagramTheme || (event.target as Element).closest('a, button')) return;
      const selection = window.getSelection();
      if (selection?.anchorNode && !selection.isCollapsed && diagram.contains(selection.anchorNode)) return;
      openDiagram();
    });
    diagram.addEventListener('keydown', event => {
      if (!diagramTheme || event.target !== diagram || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      if (!event.repeat) openDiagram();
    });
  }

  new MutationObserver(() => refreshVisible.forEach(refresh => refresh())).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
}
