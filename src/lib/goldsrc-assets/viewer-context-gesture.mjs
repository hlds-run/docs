/** Delay custom menus until release (some browsers dispatch contextmenu before release). */
export function createViewerContextGesture(open, enabled = () => true) {
  let press = null;
  const exceedsThreshold = (event) => Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4;
  return {
    down(event) {
      if (!enabled() || event.button !== 2 || event.isPrimary === false) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
    },
    move(event) {
      if (press?.id === event.pointerId && exceedsThreshold(event)) press.dragged = true;
    },
    up(event) {
      if (press?.id !== event.pointerId) return;
      const click = event.button === 2 && !press.dragged && !exceedsThreshold(event);
      press = null;
      if (click && enabled()) open(event);
    },
    cancel(event) {
      if (press?.id === event.pointerId) press = null;
    },
    native(event) {
      // The keyboard menu is opened via keydown; the pointer menu via pointerup.
      if (enabled()) event.preventDefault();
    },
    key(event) {
      if (enabled() && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey
        && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) open(event);
    },
  };
}
