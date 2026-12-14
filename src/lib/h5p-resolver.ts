import AdmZip from 'adm-zip';
import path from 'path';
import fs from 'fs/promises';
import fsSync from 'fs';
import { applyH5PCompatibilityPatches, extractLibrariesFromZip } from './h5p';
import bucharenaMap from './bucharena-map.json';
import h5pCorrectionFiles from './h5p-correction-files.json';
import h5pMappingsData from './h5p-mappings.json';
import { getReviewedH5P } from './reviewed-h5p';

export interface ResolvedH5P {
  found: boolean;
  id?: string;
  title?: string;
  slug?: string;
  contentPath?: string;
  sourceFile?: string;
}

const mappings: Record<string, string> = h5pMappingsData;

function slugify(text: string): string {
  return text
    .replace(/Ä/g, 'ae')
    .replace(/Ö/g, 'oe')
    .replace(/Ü/g, 'ue')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function normalize(text: string): string {
  return text
    .replace(/Ä/g, 'Ae')
    .replace(/Ö/g, 'Oe')
    .replace(/Ü/g, 'Ue')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[_–—\-]+/g, ' ')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase();
}

function formatTitle(raw: string): string {
  return raw
    .replace(/\.h5p$/i, '')
    .replace(/-\d+$/, '')
    .replace(/[_–—\-]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export async function resolveH5P(rawQuery: string): Promise<ResolvedH5P> {
  const query = decodeURIComponent(rawQuery).trim().toLowerCase();
  let resolvedId: string = query;

  // 1. Try direct lookup in mappings
  let relPath: string | undefined = mappings[query];
  const postId = query.match(/^h5p-(\d+)$/)?.[1];
  const bookFile = postId && (bucharenaMap as Record<string, string>)[postId];
  if (bookFile) {
    relPath = `html/bucharena/${bookFile}`;
  }

  if (!relPath) {
    const norm = normalize(query);
    relPath = mappings[norm];
  }

  if (!relPath) {
    const slug = slugify(query);
    relPath = mappings[slug];
  }

  // 2. If starts with h5p- (e.g. /h5p-354 or /h5p-0354)
  if (!relPath && query.startsWith('h5p-')) {
    const stripped = query.replace(/^h5p-/i, '').trim();
    resolvedId = stripped;
    relPath =
      mappings[stripped] ||
      mappings[normalize(stripped)] ||
      mappings[slugify(stripped)];

    if (!relPath && /^\d+$/.test(stripped)) {
      const intId = parseInt(stripped, 10).toString();
      const padded = intId.padStart(4, '0');
      relPath =
        mappings[intId] ||
        mappings[padded] ||
        mappings[`h5p-${intId}`] ||
        mappings[`h5p-${padded}`];
    }
  }

  // 3. If pure numeric query (e.g. /354 or /0354)
  if (!relPath && /^\d+$/.test(query)) {
    resolvedId = query;
    const intId = parseInt(query, 10).toString();
    const padded = intId.padStart(4, '0');
    relPath =
      mappings[query] ||
      mappings[intId] ||
      mappings[padded] ||
      mappings[`h5p-${query}`] ||
      mappings[`h5p-${intId}`] ||
      mappings[`h5p-${padded}`];
  }

  // 4. Fallback search in mappings keys
  if (!relPath) {
    const normQ = normalize(query);
    for (const [key, val] of Object.entries(mappings)) {
      if (key.length > 5 && (key.includes(normQ) || normQ.includes(key))) {
        relPath = val;
        break;
      }
    }
  }

  // 5. If not found in mappings, try local folder fallback (for local development)
  if (!relPath) {
    const directSlug = slugify(query);
    const directDir = path.join(process.cwd(), 'public', 'h5p-content', directSlug);
    const directH5PJson = path.join(directDir, 'h5p.json');
    if (fsSync.existsSync(directH5PJson)) {
      let title = formatTitle(directSlug);
      try {
        const jsonContent = await fs.readFile(directH5PJson, 'utf8');
        const meta = JSON.parse(jsonContent);
        if (meta.title) title = meta.title;
      } catch {}
      return {
        found: true,
        id: resolvedId,
        title,
        slug: directSlug,
        contentPath: `/h5p-content/${directSlug}`,
      };
    }

    // If numeric query, look for matching folder ending in -ID (e.g. /354 -> ...-354)
    if (/^\d+$/.test(query)) {
      const h5pContentDir = path.join(process.cwd(), 'public', 'h5p-content');
      if (fsSync.existsSync(h5pContentDir)) {
        try {
          const folders = fsSync.readdirSync(h5pContentDir);
          const matched = folders.find((f) => f === query || f.endsWith(`-${query}`));
          if (matched) {
            const dir = path.join(h5pContentDir, matched);
            const jsonPath = path.join(dir, 'h5p.json');
            if (fsSync.existsSync(jsonPath)) {
              let title = formatTitle(matched);
              try {
                const jsonContent = await fs.readFile(jsonPath, 'utf8');
                const meta = JSON.parse(jsonContent);
                if (meta.title) title = meta.title;
              } catch {}
              return {
                found: true,
                id: query,
                title,
                slug: matched,
                contentPath: `/h5p-content/${matched}`,
              };
            }
          }
        } catch {}
      }
    }

    return { found: false };
  }

  // 6. Resolve mapping target
  const filename = path.basename(relPath);
  const baseSlug = slugify(filename.replace(/\.(h5p|html)$/i, ''));
  const contentPath = `/h5p-content/${baseSlug}`;
  let title = formatTitle(filename);

  // For exports (hosted on Hetzner Storage Box):
  if (relPath.startsWith('exports/')) {
    const publicDir = path.join(process.cwd(), 'public', 'h5p-content', baseSlug);
    const h5pJsonPath = path.join(publicDir, 'h5p.json');
    const fullSourcePath = path.join(process.cwd(), relPath);

    // If running in local dev and source file exists, ensure local extraction
    if (fsSync.existsSync(fullSourcePath)) {
      try {
        if (!fsSync.existsSync(h5pJsonPath)) {
          await fs.mkdir(publicDir, { recursive: true });
          const zip = new AdmZip(fullSourcePath);
          zip.extractAllTo(publicDir, true);
          await extractLibrariesFromZip(zip);
          await applyH5PCompatibilityPatches(publicDir);
        }

        if (fsSync.existsSync(h5pJsonPath)) {
          const jsonContent = await fs.readFile(h5pJsonPath, 'utf8');
          const meta = JSON.parse(jsonContent);
          if (meta.title) {
            title = meta.title;
          }
        }
      } catch (err) {
        console.warn(`Error on-demand extracting ${relPath}:`, err);
      }
    }

    return {
      found: true,
      id: resolvedId,
      title: getReviewedH5P(contentPath)?.title ?? title,
      slug: baseSlug,
      contentPath,
      sourceFile: relPath,
    };
  }

  // For html paths (e.g. html/sport/... or html/musik/...)
  if (relPath.startsWith('html/')) {
    const reviewedExercise = getReviewedH5P(contentPath);
    if (
      reviewedExercise &&
      h5pCorrectionFiles.includes(`${contentPath}/h5p.json`) &&
      h5pCorrectionFiles.includes(`${contentPath}/content/content.json`)
    ) {
      return {
        found: true,
        id: resolvedId,
        title: reviewedExercise.title,
        slug: baseSlug,
        contentPath,
        sourceFile: relPath,
      };
    }

    const dir = path.dirname(relPath);
    const baseName = path.basename(relPath).replace(/\.h5p$/i, '').replace(/\.html$/i, '').trim();

    // Check if direct path with spaces exists locally (or fallback to underscore format on Hetzner)
    const directLocal = path.join(process.cwd(), dir, `${baseName}.html`);
    let finalHtmlName = `${baseName.replace(/\s+/g, '_')}.html`;
    if (fsSync.existsSync(directLocal)) {
      finalHtmlName = `${baseName}.html`;
    }

    const htmlPath = `/${dir}/${finalHtmlName}`;

    return {
      found: true,
      id: resolvedId,
      title: reviewedExercise?.title ?? formatTitle(baseName),
      slug: slugify(baseName),
      contentPath: htmlPath,
      sourceFile: relPath,
    };
  }

  // For any other relative paths
  return {
    found: true,
    id: resolvedId,
    title,
    slug: baseSlug,
    contentPath: `/${relPath.replace(/\.h5p$/i, '')}`,
    sourceFile: relPath,
  };
}
