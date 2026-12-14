export function focusAdjacentPoint(event: KeyboardEvent) {
  const button = event.currentTarget;
  if (!(button instanceof HTMLButtonElement)) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

  const next =
    event.key === 'ArrowRight' ? button.nextElementSibling : button.previousElementSibling;
  if (!(next instanceof HTMLButtonElement)) return;

  event.preventDefault();
  next.focus();
}
