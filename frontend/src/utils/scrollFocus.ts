/**
 * Returns the computed CSS grid column count for gridEl (or fallback if not a CSS grid).
 */
export function getGridColumnCount(gridEl: HTMLElement | null, fallback = 5): number {
  if (!gridEl) return fallback;
  const style = getComputedStyle(gridEl);
  if (style.display !== 'grid' && style.display !== 'inline-grid') {
    return fallback;
  }
  const cols = style.gridTemplateColumns.split(' ').filter(Boolean).length;
  return cols > 0 ? cols : fallback;
}

function findVerticalScrollParent(el: HTMLElement): HTMLElement | null {
  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const oy = getComputedStyle(parent).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && parent.scrollHeight > parent.clientHeight) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

/**
 * Smoothly scrolls an element into view. When isFirstRow is true, scrolls the
 * nearest vertical scroll container all the way to top: 0 so headers, filters,
 * and focus rings are never clipped at the top edge.
 */
export function scrollElementIntoView(
  el: HTMLElement | null,
  opts?: { isFirstRow?: boolean; inline?: ScrollLogicalPosition }
): void {
  if (!el) return;
  if (opts?.isFirstRow) {
    const scroller = findVerticalScrollParent(el);
    if (scroller) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  el.scrollIntoView({
    behavior: 'smooth',
    block: 'nearest',
    inline: opts?.inline ?? 'nearest',
  });
}
