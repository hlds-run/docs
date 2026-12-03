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
  const diagrams = document.querySelectorAll<HTMLPreElement>('.sl-markdown-content pre.mermaid');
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
  let opener: HTMLButtonElement | undefined;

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

  for (const diagram of diagrams) {
    const frame = document.createElement('div');
    frame.className = 'mermaid-frame';
    const toolbar = document.createElement('div');
    toolbar.className = 'mermaid-frame-toolbar';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mermaid-expand';
    button.setAttribute('aria-label', 'Expand diagram');
    button.setAttribute('aria-haspopup', 'dialog');
    button.title = 'Expand diagram';
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/></svg><span>Expand</span>';
    button.hidden = true;
    diagram.before(frame);
    toolbar.append(button);
    frame.append(toolbar, diagram);
    const reveal = () => { button.hidden = !diagram.querySelector('svg'); };
    new MutationObserver(reveal).observe(diagram, { childList: true });
    reveal();
    button.addEventListener('click', () => {
      const current = diagram.querySelector('svg');
      if (!current) return;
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
      opener = button;
      dialog.showModal();
      fittedWidth = Math.min(canvas.clientWidth, width);
      setZoom(1);
      close.focus();
    });
  }
}
