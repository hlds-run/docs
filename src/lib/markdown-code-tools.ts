import './markdown-code-tools.css';

const icon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-16-4 20"/></svg>';

export function enableMarkdownCodeTools() {
  let renderer: Promise<typeof import('./markdown-code')> | undefined;
  const loadRenderer = () => renderer ??= import('./markdown-code').catch(error => {
    renderer = undefined;
    throw error;
  });

  for (const pre of document.querySelectorAll<HTMLPreElement>('.sl-markdown-content .expressive-code .frame > pre')) {
    const frame = pre.parentElement;
    // Tiny snippets get the existing static line numbers, notes, and copy button.
    // More than three lines also gives two touch controls room in the copy gutter.
    if (!frame || frame.querySelector('.markdown-code-tools') || !pre.querySelector('.ec-line:nth-child(4)')) continue;

    const name = frame.querySelector('.header .title')?.textContent?.trim();
    const label = name ? `Code tools: ${name}` : 'Code tools';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'markdown-code-tools';
    button.title = button.ariaLabel = label;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = icon;
    frame.append(button);

    let active: Awaited<ReturnType<typeof import('./markdown-code')['mountMarkdownCode']>>;
    let pending = false;
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') void loadRenderer().catch(() => undefined);
    });

    button.addEventListener('click', async () => {
      if (pending) return;
      if (active) {
        active.destroy();
        active = undefined;
        button.setAttribute('aria-pressed', 'false');
        return;
      }

      pending = true;
      button.setAttribute('aria-busy', 'true');
      button.title = label;
      try {
        active = await (await loadRenderer()).mountMarkdownCode(pre);
        if (!active) return;
        button.setAttribute('aria-pressed', 'true');
        if (document.activeElement === button) active.content.focus({ preventScroll: true });
      } catch {
        button.title = 'Code tools could not load. Try again.';
      } finally {
        pending = false;
        button.removeAttribute('aria-busy');
      }
    });
  }
}
