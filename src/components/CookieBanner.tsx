'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { allowsAnalytics, allowsMedia, type ConsentChoice } from '@/lib/consent';
import { readConsent, saveConsent, useConsent } from '@/lib/consent-client';

export default function CookieBanner() {
  const [showSettings, setShowSettings] = useState(false);
  const [media, setMedia] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const consent = useConsent();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const documentAllowsMedia = useRef<boolean | undefined>(undefined);
  const isOpen = showSettings || (consent === null && !dismissed);

  useEffect(() => {
    if (consent === undefined) return;
    const allowed = allowsMedia(consent);
    if (documentAllowsMedia.current !== undefined && documentAllowsMedia.current !== allowed) {
      // Reapply the server's media policy and tear down any existing third-party frames.
      window.location.reload();
      return;
    }
    documentAllowsMedia.current = allowed;
  }, [consent]);

  function dismiss() {
    setShowSettings(false);
    setDismissed(true);
  }

  function applyChoice(choice: ConsentChoice) {
    saveConsent(choice);
    dismiss();
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) dialog.showModal();
      headingRef.current?.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, showSettings]);

  // Re-open listener for footer link
  useEffect(() => {
    const handleReopen = () => {
      const current = readConsent();
      setMedia(allowsMedia(current));
      setAnalytics(allowsAnalytics(current));
      setShowSettings(true);
    };
    window.addEventListener('reopen_cookie_banner', handleReopen);
    return () => window.removeEventListener('reopen_cookie_banner', handleReopen);
  }, []);

  function handleDialogKey(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
      return;
    }

    if (event.key !== 'Tab') return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:enabled, input:enabled');
    const first = controls[0];
    const last = controls[controls.length - 1];

    if (event.shiftKey && (document.activeElement === first || document.activeElement === headingRef.current)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="cookie-container"
      aria-labelledby="cookie-heading"
      aria-describedby="cookie-description"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onKeyDown={handleDialogKey}
    >
      <h3 ref={headingRef} id="cookie-heading" className="cookie-title" tabIndex={-1}>
        Cookie- und Datenschutzeinstellungen
      </h3>
      <p id="cookie-description" className="cookie-desc">
        Wir nutzen Cookies und Web-Technologien, um grundlegende Funktionen unserer Lernplattform
        bereitzustellen (z. B. H5P-Übungen, Spielstände und Formulare). YouTube-Videos und unsere Nutzungsstatistik
        sind optional. Sie entscheiden, was Sie zulassen.
      </p>

      {showSettings && (
        <div className="cookie-options">
          <div className="cookie-option-item">
            <label className="cookie-checkbox-label">
              <input type="checkbox" checked disabled />
              <span className="cookie-option-title">Technisch notwendige Cookies (immer aktiv)</span>
            </label>
            <p className="cookie-option-info">
              Erforderlich für den Betrieb der Seite, Navigation, Sicherheitsfunktionen und die Ausführung interaktiver H5P-Übungen.
            </p>
          </div>

          <div className="cookie-option-item">
            <label className="cookie-checkbox-label">
              <input
                type="checkbox"
                checked={media}
                onChange={(e) => setMedia(e.target.checked)}
              />
              <span className="cookie-option-title">Externe Medien & Lernvideos (YouTube)</span>
            </label>
            <p className="cookie-option-info">
              Ermöglicht das direkte Abspielen von eingebetteten YouTube-Erklärvideos innerhalb der H5P-Module.
            </p>
          </div>
          <div className="cookie-option-item">
            <label className="cookie-checkbox-label">
              <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />
              <span className="cookie-option-title">Nutzungsstatistik</span>
            </label>
            <p className="cookie-option-info">
              Hilft uns zu verstehen, welche Seiten besucht und wie lange sie genutzt werden.
            </p>
          </div>
        </div>
      )}

      <div className="cookie-footer">
        <div className="cookie-links">
          <Link href="/datenschutz">Datenschutzerklärung</Link>
          <span>•</span>
          <Link href="/impressum">Impressum</Link>
        </div>

        <div className="cookie-buttons">
          {!showSettings ? (
            <>
              <button onClick={() => setShowSettings(true)} className="cookie-btn-secondary">
                Einstellungen
              </button>
              <button onClick={() => applyChoice('essential')} className="cookie-btn-secondary">
                Nur notwendige
              </button>
              <button onClick={() => applyChoice('all')} className="cookie-btn-primary">
                Alle akzeptieren
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setShowSettings(false)} className="cookie-btn-secondary">
                Zurück
              </button>
              <button
                onClick={() => applyChoice(media ? (analytics ? 'all' : 'media') : (analytics ? 'analytics' : 'essential'))}
                className="cookie-btn-primary"
              >
                Auswahl speichern
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
