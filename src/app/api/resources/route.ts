import { allSubjectDatasets } from '@/lib/exercise-catalog';

type ResourceType = 'exercise' | 'course' | 'worksheet' | 'tool';

/**
 * GET /api/resources?subject=biologie&topic=zelle&type=exercise
 * Public, read-only catalogue intended for integrations and AI clients.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const subjectFilter = params.get('subject')?.trim().toLocaleLowerCase('de');
  const topicFilter = params.get('topic')?.trim().toLocaleLowerCase('de');
  const typeFilter = params.get('type')?.trim().toLocaleLowerCase('de');

  if (typeFilter && !['exercise', 'course', 'worksheet', 'tool'].includes(typeFilter)) {
    return Response.json({ error: 'type muss exercise, course, worksheet oder tool sein' }, { status: 400 });
  }

  const origin = new URL(request.url).origin;
  const resources: {
    type: ResourceType;
    title: string;
    description: string;
    subject: string;
    subjectSlug: string;
    topic: string;
    topicSlug: string;
    url: string;
    youtubeUrl: string | null;
  }[] = [];

  for (const { subject, subjectSlug, topics } of allSubjectDatasets) {
    if (subjectFilter && !subject.toLocaleLowerCase('de').includes(subjectFilter) && !subjectSlug.includes(subjectFilter)) continue;
    for (const [key, topic] of Object.entries(topics)) {
      const topicSlug = topic.slug || key;
      if (topicFilter && !`${topic.title} ${topicSlug}`.toLocaleLowerCase('de').includes(topicFilter)) continue;
      const description = (topic as typeof topic & { shortDesc?: string }).shortDesc || '';
      for (const exercise of topic.exercises || []) {
        const isCourse = /\bkurs(?:e|einheit)?\b/i.test(exercise.title);
        resources.push({ type: isCourse ? 'course' : 'exercise', title: exercise.title, description, subject, subjectSlug,
          topic: topic.title, topicSlug, url: `${origin}/${exercise.id}`, youtubeUrl: null });
      }
      const worksheetLink = (topic as typeof topic & { worksheetLink?: string }).worksheetLink;
      if (worksheetLink) {
        resources.push({ type: 'worksheet', title: `Arbeitsblatt: ${topic.title}`, description, subject, subjectSlug,
          topic: topic.title, topicSlug, url: worksheetLink.startsWith('http') ? worksheetLink : `${origin}${worksheetLink.startsWith('/') ? '' : '/'}${worksheetLink}`, youtubeUrl: null });
      }
    }
  }

  const filtered = typeFilter ? resources.filter((item) => item.type === typeFilter) : resources;
  return Response.json({ resources: filtered, total: filtered.length, filters: { subject: subjectFilter ?? null, topic: topicFilter ?? null, type: typeFilter ?? null } }, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' },
  });
}
