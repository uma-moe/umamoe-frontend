import type { LinkedAccount } from '@/services/auth/auth-types';

export function trainerDisplayName(
  name: string | null | undefined,
  accountId: string | number | null | undefined,
  fallback = 'Unknown'
) {
  const label = name?.trim();
  if (!label || /^trainer(?:\s*#[\da-f]+)?$/i.test(label)) return fallback;

  // Older records can use the account number as the name.
  const possibleId = label.replace(/^trainer\s+/i, '').replace(/\s/g, '');
  if (accountId != null && possibleId === String(accountId)) return fallback;
  if (/^\d{12}$/.test(possibleId)) return fallback;

  return label;
}

export function namedTrainerAccounts(accounts: readonly LinkedAccount[]) {
  const counts = new Map<string, number>();
  return accounts.map((account) => {
    const value = account.account_id;
    const fallback = account.verification_status === 'verified' ? 'You' : 'Unverified account';
    const name = trainerDisplayName(account.trainer_name, value, fallback);
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);

    return { account, label: count === 1 ? name : name + ' (' + count + ')' };
  });
}

export function verifiedTrainerOptions(accounts: readonly LinkedAccount[]) {
  const verified = accounts.filter((account) => account.verification_status === 'verified');
  return namedTrainerAccounts(verified).map(({ account, label }) => ({
    value: account.account_id,
    label
  }));
}

export function trainerWorkspaces(accounts: readonly LinkedAccount[]) {
  return verifiedTrainerOptions(accounts).map(({ value, label }) => ({ accountId: value, label }));
}
