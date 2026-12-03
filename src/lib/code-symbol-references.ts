import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';

export interface CodeSymbolReference {
  from: number;
  to: number;
  label: string;
  summary: string;
  href: string;
}

export function codeSymbolReferences(references: readonly CodeSymbolReference[]) {
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    private anchor: HTMLElement | null = null;
    private popup: HTMLElement;
    private title: HTMLElement;
    private summary: HTMLElement;
    private link: HTMLAnchorElement;
    private closeTimer = 0;
    private events = new AbortController();
    private sticky = false;

    constructor(private view: EditorView) {
      this.decorations = Decoration.set(references.flatMap((reference, index) =>
        reference.from >= 0 && reference.to > reference.from && reference.to <= view.state.doc.length
          ? [Decoration.mark({
              class: 'cm-symbol-reference',
              attributes: {
                'data-code-reference': String(index), tabindex: '0', role: 'button',
                'aria-label': `About ${reference.label}`, 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
              },
            }).range(reference.from, reference.to)]
          : []), true);
      this.popup = document.createElement('div');
      this.popup.className = 'cm-symbol-popup';
      this.popup.hidden = true;
      this.popup.setAttribute('role', 'dialog');
      this.popup.setAttribute('popover', 'manual');
      this.title = document.createElement('code');
      this.summary = document.createElement('p');
      this.link = document.createElement('a');
      this.link.textContent = 'Open API reference';
      this.popup.append(this.title, this.summary, this.link);
      view.dom.append(this.popup);
      const event = { signal: this.events.signal };
      view.dom.addEventListener('pointerover', this.onPointerOver, event);
      view.dom.addEventListener('pointerout', this.onPointerOut, event);
      view.dom.addEventListener('focusin', this.onFocus, event);
      view.dom.addEventListener('focusout', this.onFocusOut, event);
      view.dom.addEventListener('keydown', this.onKey, event);
      view.dom.addEventListener('click', this.onClick, event);
      document.addEventListener('pointerdown', this.onOutside, event);
      window.addEventListener('resize', this.place, event);
      window.addEventListener('scroll', this.place, { ...event, capture: true });
    }

    update(update: ViewUpdate) {
      if (update.docChanged) this.decorations = this.decorations.map(update.changes);
      if (this.anchor && (update.docChanged || !this.anchor.isConnected)) this.close();
    }

    private token(target: EventTarget | null) {
      return target instanceof Element ? target.closest<HTMLElement>('[data-code-reference]') ?? null : null;
    }

    private keep(target: EventTarget | null) {
      return target instanceof Node && (this.anchor?.contains(target) || this.popup.contains(target));
    }

    private onPointerOver = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (this.keep(event.target)) window.clearTimeout(this.closeTimer);
      const token = this.token(event.target);
      if (token && !this.sticky) this.open(token);
    };

    private onPointerOut = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !this.keep(event.target) || this.keep(event.relatedTarget) || this.sticky) return;
      this.closeTimer = window.setTimeout(() => {
        if (!this.keep(document.activeElement)) this.close();
      }, 180);
    };

    private onFocus = (event: FocusEvent) => {
      window.clearTimeout(this.closeTimer);
      const token = this.token(event.target);
      if (token) this.open(token);
    };

    private onFocusOut = (event: FocusEvent) => {
      if (this.keep(event.target) && !this.keep(event.relatedTarget)) this.close();
    };

    private onOutside = (event: PointerEvent) => {
      if (this.anchor && !this.keep(event.target) && !this.token(event.target)) this.close();
    };

    private onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && this.anchor && this.keep(event.target)) {
        const { anchor } = this;
        this.close();
        // Keep focus on the token, but do not reopen simply to return focus.
        this.view.dom.removeEventListener('focusin', this.onFocus);
        anchor.focus({ preventScroll: true });
        this.view.dom.addEventListener('focusin', this.onFocus, { signal: this.events.signal });
        event.stopPropagation();
        event.preventDefault();
      } else if (event.key === 'Enter' || event.key === ' ') {
        const token = this.token(event.target);
        if (!token) return;
        event.preventDefault();
        event.stopPropagation();
        this.open(token, true);
      }
    };

    private onClick = (event: MouseEvent) => {
      const token = this.token(event.target);
      if (!token) return;
      event.preventDefault();
      this.open(token, true);
    };

    private open(anchor: HTMLElement, focus = false) {
      const reference = references[Number(anchor.dataset.codeReference)];
      if (!reference) return;
      if (this.anchor !== anchor) {
        this.anchor?.setAttribute('aria-expanded', 'false');
        this.sticky = false;
      }
      window.clearTimeout(this.closeTimer);
      this.anchor = anchor;
      this.sticky ||= focus;
      anchor.setAttribute('aria-expanded', 'true');
      this.title.textContent = reference.label;
      this.summary.textContent = reference.summary;
      this.popup.setAttribute('aria-label', `About ${reference.label}`);
      this.link.href = reference.href;
      this.popup.hidden = false;
      if (typeof this.popup.showPopover === 'function' && !this.popup.matches(':popover-open')) this.popup.showPopover();
      this.place();
      if (focus) this.link.focus({ preventScroll: true });
    }

    private close() {
      window.clearTimeout(this.closeTimer);
      this.anchor?.setAttribute('aria-expanded', 'false');
      this.anchor = null;
      this.sticky = false;
      if (typeof this.popup.hidePopover === 'function' && this.popup.matches(':popover-open')) this.popup.hidePopover();
      this.popup.hidden = true;
    }

    private place = () => {
      if (!this.anchor || this.popup.hidden) return;
      const token = this.anchor.getBoundingClientRect();
      const bounds = this.view.dom.getBoundingClientRect();
      if (token.right <= Math.max(0, bounds.left) || token.left >= Math.min(innerWidth, bounds.right) || token.bottom < 0 || token.top > innerHeight || !token.width) {
        this.close();
        return;
      }
      const gap = 7, margin = 10;
      this.popup.style.left = `${Math.max(margin, Math.min(token.left, innerWidth - this.popup.offsetWidth - margin))}px`;
      this.popup.style.top = `${token.bottom + gap + this.popup.offsetHeight <= innerHeight - margin
        ? token.bottom + gap : Math.max(margin, token.top - gap - this.popup.offsetHeight)}px`;
    };

    destroy() {
      this.events.abort();
      this.close();
      this.popup.remove();
    }
  }, { decorations: plugin => plugin.decorations });
}

export const codeReferenceTheme = EditorView.theme({
  '.cm-symbol-reference': {
    cursor: 'help', textDecoration: 'underline dotted', textUnderlineOffset: '.18em',
  },
  '.cm-symbol-reference:focus-visible': { outline: '2px solid var(--sl-color-text-accent)', outlineOffset: '2px' },
  '.cm-symbol-popup': {
    position: 'fixed', inset: 'auto', zIndex: '30', margin: '0', padding: '.62rem .75rem',
    inlineSize: 'max-content', maxInlineSize: 'min(17rem, calc(100vw - 20px))',
    color: 'var(--sl-color-text)', backgroundColor: 'var(--hlds-panel, var(--sl-color-bg))',
    border: '1px solid var(--sl-color-gray-4)', borderRadius: 'var(--hlds-control-radius, .4rem)',
    boxShadow: 'var(--sl-shadow-md)', font: '.825rem/1.45 var(--__sl-font)', whiteSpace: 'normal',
  },
  '.cm-symbol-popup[hidden]': { display: 'none' },
  '.cm-symbol-popup p': { margin: '.28rem 0 .45rem' },
  '.cm-symbol-popup > code': { color: 'var(--sl-color-text-accent)', fontWeight: '650', fontFamily: 'var(--__sl-font-mono)' },
  '.cm-symbol-popup a': { color: 'var(--sl-color-text-accent)' },
});
