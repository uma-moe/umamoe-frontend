const CONTACT_KEY = 'uma:feedback-contact';

/** Matches the backend cap so a pasted block of text cannot pad the Discord embed. */
export const CONTACT_MAX_LENGTH = 64;

function normalized(contact: string): string {
  return contact.trim().slice(0, CONTACT_MAX_LENGTH);
}

/** Remembered across opens so a repeat reporter does not retype their handle. */
export function readSavedContact(): string {
  try {
    return normalized(window.localStorage.getItem(CONTACT_KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveContact(contact: string): void {
  const value = normalized(contact);

  try {
    if (value) window.localStorage.setItem(CONTACT_KEY, value);
    else window.localStorage.removeItem(CONTACT_KEY);
  } catch {
    /* Remembering the handle is a convenience, a blocked store must not block the report. */
  }
}
