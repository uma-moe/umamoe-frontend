const FEEDBACK_EVENT = 'uma:open-feedback';

/** Opens the feedback dialog of the app shell from a page that hides the sidebar. */
export function requestFeedback(): void {
  window.dispatchEvent(new Event(FEEDBACK_EVENT));
}

export function onFeedbackRequest(open: () => void): () => void {
  window.addEventListener(FEEDBACK_EVENT, open);

  return () => window.removeEventListener(FEEDBACK_EVENT, open);
}
