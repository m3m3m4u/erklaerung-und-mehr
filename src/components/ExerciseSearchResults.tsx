'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type Match = {
  title: string;
  subject: string;
  topicTitle: string;
  url: string;
};

type SearchAnswer = {
  results: Match[];
  total: number;
};

const PAGE_SIZE = 12;
const MAX_VISIBLE = 100;

export default function ExerciseSearchResults({ query, subject }: { query: string; subject: string }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [answer, setAnswer] = useState<SearchAnswer | null>(null);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ q: query, subject, limit: String(limit) });
      try {
        const response = await fetch('/api/h5p/search?' + params, { signal: controller.signal });
        if (!response.ok) throw new Error('Suche nicht erreichbar');
        const result: SearchAnswer = await response.json();
        if (!controller.signal.aborted) setAnswer(result);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, subject, limit, attempt]);

  function requestMore() {
    setPending(true);
    setError(false);
    setLimit(Math.min(limit + PAGE_SIZE, MAX_VISIBLE));
  }

  return (
    <section className="exercise-search-results" aria-labelledby="exercise-search-heading" aria-busy={pending}>
      <h3 id="exercise-search-heading">Übungen</h3>
      <p className="exercise-search-status" role="status">
        {error ? 'Die Suche ist gerade nicht erreichbar.' :
          pending ? 'Übungen werden gesucht …' :
          answer?.total ? String(answer.total) + (answer.total === 1 ? ' Übung gefunden' : ' Übungen gefunden') :
          'Keine passende Übung gefunden.'}
      </p>
      {answer && answer.results.length > 0 && (
        <ul className="exercise-search-list">
          {answer.results.map(match => (
            <li key={match.url}>
              <Link href={match.url} prefetch={false}>
                <strong>{match.title}</strong>
                <span>{match.subject}{match.topicTitle && ' · ' + match.topicTitle}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <button type="button" className="admin-action-btn" onClick={() => {
          setError(false);
          setPending(true);
          setAttempt(attempt + 1);
        }}>
          Erneut suchen
        </button>
      ) : answer && answer.total > answer.results.length && (
        limit < MAX_VISIBLE ? (
          <button type="button" className="admin-action-btn" disabled={pending} onClick={requestMore}>
            Weitere Übungen anzeigen
          </button>
        ) : <p className="exercise-search-status">Für mehr passende Treffer grenze die Suche ein.</p>
      )}
    </section>
  );
}
