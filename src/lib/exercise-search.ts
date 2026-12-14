import { getAllExercises } from './exercise-catalog';
import { getReviewedExerciseCatalog } from './reviewed-h5p';

type ExerciseMatch = {
  title: string;
  subject: string;
  subjectSlug: string;
  topicTitle: string;
  url: string;
};

function normalize(text: string) {
  return text.toLowerCase().replaceAll('ß', 'ss').normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/ae|oe|ue/g, sequence => sequence[0]);
}

const topicById = new Map(
  getAllExercises().map(exercise => [Number(exercise.id.replace(/^h5p-/i, '')), exercise]),
);

const index = getReviewedExerciseCatalog().map(exercise => {
  const topic = topicById.get(exercise.id);
  const topicTitle = topic?.subjectSlug === exercise.subjectSlug ? topic.topicTitle : '';
  const row: ExerciseMatch = {
    title: exercise.title,
    subject: exercise.subject,
    subjectSlug: exercise.subjectSlug,
    topicTitle,
    url: exercise.url,
  };
  return {
    id: exercise.id,
    row,
    title: normalize(exercise.title),
    topic: normalize(topicTitle),
    subject: normalize(exercise.subject),
  };
});

export function searchExercises(query: string, subject?: string, limit = 12) {
  const filtered = subject ? index.filter(item => item.row.subjectSlug === subject) : index;
  const normalized = normalize(query);
  if (!normalized) return { results: filtered.slice(0, limit).map(item => item.row), total: filtered.length };

  const number = normalized.match(/^(?:h5p )?0*(\d+)$/)?.[1];
  if (number) {
    const results = filtered.filter(item => item.id === Number(number)).map(item => item.row);
    return { results, total: results.length };
  }

  const terms = [...new Set(normalized.split(' '))];
  const matches = [];
  for (const item of filtered) {
    const words = item.title.split(' ');
    let score = item.title === normalized ? 100 : item.title.includes(normalized) ? 30 : 0;
    for (const term of terms) {
      if (words.includes(term)) score += 12;
      else if (term.length > 2 && words.some(word => word.startsWith(term))) score += 7;
      else if (item.title.includes(term)) score += 4;
      else if (item.topic.includes(term)) score += 2;
      else if (item.subject.includes(term)) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score > 0) matches.push({ item, score });
  }
  matches.sort((a, b) => b.score - a.score || a.item.row.title.localeCompare(b.item.row.title, 'de') || a.item.id - b.item.id);
  return { results: matches.slice(0, limit).map(match => match.item.row), total: matches.length };
}
