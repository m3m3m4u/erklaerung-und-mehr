export const CONSENT_COOKIE = 'eum_preferences_v2';

export type ConsentChoice = 'essential' | 'media' | 'analytics' | 'all';

export function allowsMedia(choice: string | null | undefined) {
  return choice === 'media' || choice === 'all';
}

export function allowsAnalytics(choice: string | null | undefined) {
  return choice === 'analytics' || choice === 'all';
}
