'use client';

import { useSyncExternalStore } from 'react';
import { CONSENT_COOKIE, type ConsentChoice } from './consent';

const changeEvent = 'eum_consent_changed';

export function readConsent(): ConsentChoice | null {
  const value = document.cookie.split('; ').find(part => part.startsWith(CONSENT_COOKIE + '='))?.slice(CONSENT_COOKIE.length + 1);
  if (value === 'essential' || value === 'media' || value === 'analytics' || value === 'all') return value;

  // A previous explicit rejection is safe to keep. Old grants cannot be distinguished
  // from saves of the formerly preselected checkbox and are not carried forward.
  try {
    const previous = JSON.parse(localStorage.getItem('eum_cookie_consent') ?? 'null');
    if (previous?.media === false) return 'essential';
  } catch {
    // Invalid or unavailable storage counts as no decision.
  }
  return null;
}

export function saveConsent(choice: ConsentChoice) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = CONSENT_COOKIE + '=' + choice + '; Path=/; Max-Age=15552000; SameSite=Lax' + secure;
  if (readConsent() !== choice) return false;

  try {
    localStorage.removeItem('eum_cookie_consent');
    localStorage.setItem(changeEvent, String(Date.now()));
  } catch {
    // The preference cookie works even without local storage.
  }
  window.dispatchEvent(new Event(changeEvent));
  return true;
}

function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  window.addEventListener('storage', listener);
  window.addEventListener('pageshow', listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener('storage', listener);
    window.removeEventListener('pageshow', listener);
  };
}

export function useConsent() {
  return useSyncExternalStore<ConsentChoice | null | undefined>(subscribe, readConsent, () => undefined);
}
