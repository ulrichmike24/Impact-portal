import { fetchPublicProfiles } from '../profiles/profileService';
import { fetchPublicCompanies } from '../companies/companyService';
import { fetchPublishedJobs } from '../jobs/jobService';
import type { Company, JobListing, PublicProfile } from '../../types/domain';
import {
  filterPublicCompanies,
  filterPublicJobs,
  filterPublicProfiles,
} from '../../utils/starterCatalogIds';

export interface GlobalSearchDataset {
  profiles: PublicProfile[];
  companies: Company[];
  jobs: JobListing[];
}

export interface GlobalSearchResults {
  professionals: PublicProfile[];
  companies: Company[];
  jobs: JobListing[];
  totals: {
    professionals: number;
    companies: number;
    jobs: number;
  };
}

const CACHE_TTL_MS = 60_000;
let cachedDataset: GlobalSearchDataset | null = null;
let cachedAt = 0;
let inFlightLoad: Promise<GlobalSearchDataset> | null = null;

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreFieldMatch(
  fields: Array<{ text: string; weight: number }>,
  tokens: string[],
): number {
  if (tokens.length === 0) return 0;

  const normalizedFields = fields
    .map((f) => ({ text: normalizeSearchText(f.text), weight: f.weight }))
    .filter((f) => f.text.length > 0);

  if (normalizedFields.length === 0) return 0;

  let totalScore = 0;
  for (const token of tokens) {
    let bestTokenScore = 0;
    for (const field of normalizedFields) {
      if (field.text === token) {
        bestTokenScore = Math.max(bestTokenScore, field.weight * 3);
      } else if (field.text.startsWith(token)) {
        bestTokenScore = Math.max(bestTokenScore, field.weight * 2);
      } else if (field.text.includes(token)) {
        bestTokenScore = Math.max(bestTokenScore, field.weight);
      }
    }
    if (bestTokenScore === 0) {
      return 0;
    }
    totalScore += bestTokenScore;
  }

  return totalScore;
}

export function rankGlobalSearch(
  dataset: GlobalSearchDataset,
  rawQuery: string,
  maxPerGroup = 4,
): GlobalSearchResults {
  const normalized = normalizeSearchText(rawQuery.slice(0, 100));
  if (normalized.length < 2) {
    return {
      professionals: [],
      companies: [],
      jobs: [],
      totals: { professionals: 0, companies: 0, jobs: 0 },
    };
  }

  const tokens = normalized.split(' ').filter(Boolean).slice(0, 8);

  const scoredProfiles = filterPublicProfiles(dataset.profiles)
    .map((profile) => {
      const score = scoreFieldMatch(
        [
          { text: profile.displayName, weight: 10 },
          { text: profile.headline, weight: 7 },
          { text: profile.profession || '', weight: 7 },
          { text: (profile.skillsList || []).join(' '), weight: 6 },
          { text: profile.industry || '', weight: 5 },
          { text: profile.specialization || '', weight: 5 },
          { text: `${profile.city} ${profile.country}`, weight: 4 },
          { text: profile.profileTypes.join(' '), weight: 3 },
        ],
        tokens,
      );
      return {
        item: profile,
        score: score > 0 ? score + (profile.verified ? 2 : 0) : 0,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || (b.item.viewsCount ?? 0) - (a.item.viewsCount ?? 0),
    );

  const scoredCompanies = filterPublicCompanies(dataset.companies)
    .map((company) => {
      const score = scoreFieldMatch(
        [
          { text: company.name, weight: 10 },
          { text: company.industry, weight: 7 },
          { text: `${company.city} ${company.country}`, weight: 5 },
          { text: company.description || '', weight: 3 },
        ],
        tokens,
      );
      return {
        item: company,
        score: score > 0 ? score + (company.verified ? 2 : 0) : 0,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || (b.item.viewsCount ?? 0) - (a.item.viewsCount ?? 0),
    );

  const scoredJobs = filterPublicJobs(dataset.jobs)
    .map((job) => {
      const score = scoreFieldMatch(
        [
          { text: job.title, weight: 10 },
          { text: job.companyName, weight: 7 },
          { text: job.requiredSkills.join(' '), weight: 6 },
          { text: `${job.city} ${job.country}`, weight: 5 },
          { text: `${job.workMode} ${job.employmentType}`, weight: 4 },
          { text: job.description, weight: 2 },
        ],
        tokens,
      );
      return {
        item: job,
        score,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || (b.item.viewsCount ?? 0) - (a.item.viewsCount ?? 0),
    );

  return {
    professionals: scoredProfiles.slice(0, maxPerGroup).map((e) => e.item),
    companies: scoredCompanies.slice(0, maxPerGroup).map((e) => e.item),
    jobs: scoredJobs.slice(0, maxPerGroup).map((e) => e.item),
    totals: {
      professionals: scoredProfiles.length,
      companies: scoredCompanies.length,
      jobs: scoredJobs.length,
    },
  };
}

export async function loadGlobalSearchIndex(forceRefresh = false): Promise<GlobalSearchDataset> {
  const now = Date.now();
  if (!forceRefresh && cachedDataset && now - cachedAt < CACHE_TTL_MS) {
    return cachedDataset;
  }
  if (!forceRefresh && inFlightLoad) {
    return inFlightLoad;
  }

  inFlightLoad = Promise.all([
    fetchPublicProfiles({ maxResults: 80 }),
    fetchPublicCompanies(80),
    fetchPublishedJobs({ maxResults: 80 }),
  ])
    .then(([profiles, companies, jobs]) => {
      const next: GlobalSearchDataset = { profiles, companies, jobs };
      cachedDataset = next;
      cachedAt = Date.now();
      return next;
    })
    .finally(() => {
      inFlightLoad = null;
    });

  return inFlightLoad;
}

export function clearGlobalSearchCache(): void {
  cachedDataset = null;
  cachedAt = 0;
}
