import { searchExercises } from '@/lib/exercise-search';

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = params.get('q')?.trim().slice(0, 100) ?? '';
  const subject = params.get('subject')?.trim().slice(0, 80);
  const count = Number(params.get('limit'));
  const limit = count > 0 && Number.isInteger(count) ? Math.min(count, 100) : 12;
  const result = query.length >= 2 || /^\d$/.test(query) || subject
    ? searchExercises(query, subject, limit)
    : { results: [], total: 0 };
  return Response.json(result);
}
