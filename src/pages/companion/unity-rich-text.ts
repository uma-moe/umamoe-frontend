const UNITY_TAG = /<\/?(?:atlas|b|color|i|size)\b[^>]*>/gi;

export function stripUnityTags(text: string): string {
  return text.replace(UNITY_TAG, '').replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim();
}
