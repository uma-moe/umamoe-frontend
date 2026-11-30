export const SEND_FEEDBACK_EVENT = 'uma:send-feedback';

export function requestFeedback(): void {
  window.dispatchEvent(new Event(SEND_FEEDBACK_EVENT));
}
