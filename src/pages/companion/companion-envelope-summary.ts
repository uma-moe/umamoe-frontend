import type { ClientEnvelope } from '@/services/client/generated/client-envelope';

export const MAX_ENVELOPE_LOG = 25;
export const MAX_PREVIEW_CHARS = 512;

export interface CompanionEnvelopeSummary {
  messageId: string;
  sequence: number;
  timestamp: string;
  type: string;
  mode: string;
  region?: string;
  source?: string;
  byteSize: number;
  preview: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeTwelveDigits(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const digits = String(Math.trunc(value));
    return /^\d{9,12}$/.test(digits) ? digits.padStart(12, '0') : null;
  }
  if (typeof value === 'string') {
    const clean = value.replace(/\D/g, '');
    return /^\d{9,12}$/.test(clean) ? clean.padStart(12, '0') : null;
  }
  return null;
}

export function extractDetectedTrainerId(envelope: ClientEnvelope): string | null {
  const fromRef = normalizeTwelveDigits(envelope.accountRef);
  if (fromRef) return fromRef;
  if (envelope.type === 'profile.sync' && isRecord(envelope.payload)) {
    return (
      normalizeTwelveDigits(envelope.payload.account_id) ??
      normalizeTwelveDigits(envelope.payload.viewer_id)
    );
  }
  return null;
}

function truncatePreview(text: string): string {
  if (text.length <= MAX_PREVIEW_CHARS) return text;
  return `${text.slice(0, MAX_PREVIEW_CHARS - 3)}...`;
}

function summarizeScalar(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return truncatePreview(JSON.stringify(value));
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[Array(${value.length})]`;
  if (isRecord(value)) return `{...(${Object.keys(value).length} keys)}`;
  return String(value);
}

function estimateArrayBytes(arr: unknown[]): number {
  const len = arr.length;
  if (len === 0) return 2;
  if (len <= 16) return JSON.stringify(arr).length;
  const sampleCount = Math.min(4, len);
  let sampleBytes = 0;
  for (let i = 0; i < sampleCount; i++) {
    sampleBytes += JSON.stringify(arr[i]).length;
  }
  return Math.round((sampleBytes / sampleCount) * len) + len;
}

function formatRaceDataPreview(payload: Record<string, unknown>): string {
  const parts: string[] = [];
  const raceKind =
    typeof payload.race_kind === 'string' && payload.race_kind.trim()
      ? payload.race_kind.trim()
      : 'other';
  parts.push(raceKind);
  parts.push(payload.active === false ? 'inactive' : 'active');

  if (typeof payload.course_id === 'number' && Number.isFinite(payload.course_id)) {
    parts.push(`course ${Math.trunc(payload.course_id)}`);
  }

  if (typeof payload.cm_id === 'number' && Number.isFinite(payload.cm_id)) {
    parts.push(`cm ${Math.trunc(payload.cm_id)}`);
  }

  if (typeof payload.race_id === 'number' && Number.isFinite(payload.race_id)) {
    parts.push(`race ${Math.trunc(payload.race_id)}`);
  }

  if (typeof payload.capture_id === 'string' && payload.capture_id.trim()) {
    parts.push(`capture ${payload.capture_id.trim()}`);
  }

  return truncatePreview(`race (${parts.join(', ')})`);
}

function formatRaceLifecyclePreview(payload: Record<string, unknown>): string {
  const state =
    typeof payload.state === 'string' && payload.state.trim()
      ? payload.state.trim()
      : payload.cleared === true
        ? 'ended'
        : 'unknown';
  const details: string[] = [];

  if (payload.cleared === true) {
    details.push('cleared');
  }

  if (typeof payload.race_kind === 'string' && payload.race_kind.trim()) {
    details.push(payload.race_kind.trim());
  }

  if (typeof payload.capture_id === 'string' && payload.capture_id.trim()) {
    details.push(`capture ${payload.capture_id.trim()}`);
  }

  return truncatePreview(
    details.length > 0 ? `lifecycle ${state} (${details.join(', ')})` : `lifecycle ${state}`
  );
}

export function summarizeEnvelope(envelope: ClientEnvelope): CompanionEnvelopeSummary {
  const payload = envelope.payload;
  let byteSize = 2;
  let preview = '';

  if (Array.isArray(payload)) {
    byteSize = estimateArrayBytes(payload);
    const firstKeys =
      payload.length > 0 && isRecord(payload[0])
        ? Object.keys(payload[0]).slice(0, 6).join(', ')
        : '';
    preview = truncatePreview(
      firstKeys
        ? `Array(${payload.length}) - first item keys: ${firstKeys}`
        : `Array(${payload.length})`
    );
  } else if (isRecord(payload)) {
    const entries = Object.entries(payload);
    if (envelope.type === 'race.data') {
      preview = formatRaceDataPreview(payload);
    } else if (envelope.type === 'race.lifecycle') {
      preview = formatRaceLifecyclePreview(payload);
    } else {
      const parts: string[] = [];
      for (const [k, v] of entries.slice(0, 10)) {
        parts.push(`${k}: ${summarizeScalar(v)}`);
      }
      if (entries.length > 10) parts.push(`+${entries.length - 10} more`);
      preview = truncatePreview(`{ ${parts.join(', ')} }`);
    }

    // Estimate size cheaply without serializing huge nested arrays if avoidable
    let estimated = 2;
    for (const [k, v] of entries) {
      estimated += k.length + 4;
      if (Array.isArray(v)) estimated += estimateArrayBytes(v);
      else if (typeof v === 'string') estimated += v.length + 2;
      else if (isRecord(v)) estimated += Object.keys(v).length * 24;
      else estimated += 8;
    }
    byteSize = estimated;
  } else {
    const serialized = JSON.stringify(payload) ?? 'null';
    byteSize = serialized.length;
    preview = truncatePreview(serialized);
  }

  return {
    messageId: envelope.messageId,
    sequence: envelope.sequence,
    timestamp: envelope.timestamp,
    type: envelope.type,
    mode: envelope.mode,
    region: envelope.region,
    source: envelope.source,
    byteSize,
    preview
  };
}
