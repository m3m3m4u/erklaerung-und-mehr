import type { MetadataRoute } from 'next';
import { allSubjectDatasets } from '@/lib/exercise-catalog';
import { getAllBuchTipps } from '@/lib/buchtipps/data';
import { getReviewedExerciseCatalog } from '@/lib/reviewed-h5p';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://erklaerung-und-mehr.org';
  const lastModified = new Date();

  const routes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/kischulgenie`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/buchtipps`,
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${baseUrl}/impressum`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/datenschutz`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
  ];

  const seenUrls = new Set<string>(routes.map((r) => r.url));

  // Subject overview pages and their topic pages
  for (const dataset of allSubjectDatasets) {
    const subjectUrl = `${baseUrl}/${dataset.subjectSlug}`;
    if (!seenUrls.has(subjectUrl)) {
      seenUrls.add(subjectUrl);
      routes.push({
        url: subjectUrl,
        lastModified,
        changeFrequency: 'weekly',
        priority: 0.9,
      });
    }

    for (const [topicKey, topic] of Object.entries(dataset.topics)) {
      const slug = topic.slug || topicKey;
      if (!slug) continue;
      const topicUrl = `${baseUrl}/${dataset.subjectSlug}/${slug}`;
      if (!seenUrls.has(topicUrl)) {
        seenUrls.add(topicUrl);
        routes.push({
          url: topicUrl,
          lastModified,
          changeFrequency: 'monthly',
          priority: 0.8,
        });
      }
    }
  }

  // Buchtipps Detailseiten
  for (const book of getAllBuchTipps()) {
    const bookUrl = `${baseUrl}/buchtipps/${book.id}`;
    if (!seenUrls.has(bookUrl)) {
      seenUrls.add(bookUrl);
      routes.push({
        url: bookUrl,
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.75,
      });
    }
  }

  // Keep one numbered exercise per subject and title, preferring the base
  // title over numbered repetitions. Other formats with their own titles remain.
  const exercises = new Map<string, { url: string; variant: boolean }>();
  for (const exercise of getReviewedExerciseCatalog()) {
    const title = exercise.title.toLocaleLowerCase('de').normalize('NFC').trim();
    const baseTitle = title.replace(/(?:[\s–-]+[2-9]|[\s–-]+\([2-9]\))$/, '');
    const key = exercise.subjectSlug + ':' + baseTitle;
    const previous = exercises.get(key);
    const variant = title !== baseTitle;
    if (!previous || (previous.variant && !variant)) {
      exercises.set(key, { url: exercise.url, variant });
    }
  }
  for (const exercise of exercises.values()) {
    routes.push({ url: baseUrl + exercise.url });
  }

  return routes;
}
