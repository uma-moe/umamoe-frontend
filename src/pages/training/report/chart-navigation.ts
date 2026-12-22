export function focusAdjacentPoint(event: KeyboardEvent) {
  const point = event.currentTarget;
  if (!(point instanceof HTMLButtonElement || point instanceof HTMLAnchorElement)) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

  const next = event.key === 'ArrowRight' ? point.nextElementSibling : point.previousElementSibling;
  if (!(next instanceof HTMLElement) || next.tagName !== point.tagName) return;

  event.preventDefault();
  next.focus();
}
