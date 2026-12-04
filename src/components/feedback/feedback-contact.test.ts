import { beforeEach, expect, it } from 'vitest';
import { CONTACT_MAX_LENGTH, readSavedContact, saveContact } from './feedback-contact';

beforeEach(() => localStorage.clear());

it('a saved handle comes back on the next open', () => {
  saveContact('  someone  ');

  expect(readSavedContact()).toBe('someone');
});

it('nothing saved reads as no handle', () => {
  expect(readSavedContact()).toBe('');
});

it('clearing the handle forgets it', () => {
  saveContact('someone');
  saveContact('   ');

  expect(readSavedContact()).toBe('');
});

it('a handle longer than the limit is clipped', () => {
  saveContact('a'.repeat(CONTACT_MAX_LENGTH + 10));

  expect(readSavedContact()).toHaveLength(CONTACT_MAX_LENGTH);
});
