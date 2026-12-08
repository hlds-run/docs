// Horizontal, automatically activated tabs. Consumers supply enabled tabs
// in their visual order and own selection state, focus and panel rendering.
export function nextTabIndex(key, current, count, rtl = false) {
  if (count < 1 || current < 0 || current >= count) return -1;
  switch (key) {
    case 'Home': return 0;
    case 'End': return count - 1;
    case 'ArrowLeft': return (current + (rtl ? 1 : count - 1)) % count;
    case 'ArrowRight': return (current + (rtl ? count - 1 : 1)) % count;
    default: return -1;
  }
}
