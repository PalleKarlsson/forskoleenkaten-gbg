/** Loads JSON files from public/data/ — no API calls */

const BASE = import.meta.env.BASE_URL + "data";

export interface YearEntry {
  year: number;
  crawledAt: string | null;
}

export interface AreaEntry {
  id: number;
  year: number;
  name: string;
  slug: string;
}

export interface UnitEntry {
  reportId: number | null;
  name: string;
  avgMean: number | null;
  avgNormalized: number | null;
  respondents: number | null;
  responseRate: number | null;
}

export interface SchoolEntry {
  id: number;
  areaId: number;
  year: number;
  name: string;
  areaName: string;
  reportId: number | null;
  avgMean: number | null;
  avgNormalized: number | null;
  /** Answer scale, e.g. "1-5" (2020+), "1-7" (2015–18), "1-3"/"1-10" (2007–09) */
  scale?: string;
  /** "barn" when only the 2007–09 children's survey exists for this school */
  category?: "barn";
  respondents: number | null;
  responseRate: number | null;
  lat: number | null;
  lng: number | null;
  units?: UnitEntry[];
}

export interface Index {
  years: YearEntry[];
  areas: AreaEntry[];
  schools: SchoolEntry[];
  /** Earlier names per school id, for search ("Förskolan Januarigatan 5") */
  aliases?: Record<string, string[]>;
}

/** A preschool in SCB's register (registry.json), surveyed or not. */
export interface RegistryEntry {
  name: string;
  address: string;
  lat: number;
  lng: number;
  fristaende: boolean;
}

export interface AreaSchoolSummary {
  id: number;
  name: string;
  responseRate: number | null;
  respondents: number | null;
  areaMeans: Array<{ area: string; mean: number }>;
}

export interface AreaSchools {
  year: number;
  area: string;
  schools: AreaSchoolSummary[];
}

export interface MeanEntry {
  question: string;
  area: string;
  gr: number | null;
  goteborg: number | null;
  district: number | null;
  school: number | null;
  history: Record<string, number | null>;
}

export interface ResponseEntry {
  question: string;
  stronglyAgree: number | null;
  agree: number | null;
  neither: number | null;
  disagree: number | null;
  stronglyDisagree: number | null;
  dontKnow: number | null;
}

export interface GenderEntry {
  question: string;
  total: number | null;
  flicka: number | null;
  pojke: number | null;
}

export interface ImportantEntry {
  question: string;
  rank: number;
  pct: number | null;
}

export interface UnitMeanEntry {
  unit: string;
  area: string;
  mean: number | null;
}

export interface RelatedReport {
  reportId: number;
  reportType: string;
  unitName: string | null;
  schoolName: string;
  /** 2007–2011 had separate children's ("barn") and parents' ("foralder") surveys */
  category?: string | null;
}

export interface SchoolDetail {
  id: number;
  schoolId: number;
  schoolName: string;
  areaName: string;
  year: number;
  reportType: string;
  unitName: string | null;
  reportCategory?: string | null;
  /** The report's third comparison column: district, private group or parent preschool (2017+) */
  comparisonName?: string | null;
  scale?: string;
  pdfUrl: string;
  metadata: {
    responseRate: number | null;
    respondents: number | null;
    totalInvited: number | null;
    birthYearDistribution: Record<string, number> | null;
    childGenderDistribution: Record<string, number> | null;
    parentGenderDistribution: Record<string, number> | null;
  } | null;
  means: MeanEntry[];
  responses: ResponseEntry[];
  genderSplit: GenderEntry[];
  importantQuestions: ImportantEntry[];
  unitMeans: UnitMeanEntry[];
  relatedReports?: RelatedReport[];
}

let indexCache: Index | null = null;

export async function loadIndex(): Promise<Index> {
  if (indexCache) return indexCache;
  const res = await fetch(`${BASE}/index.json`);
  if (!res.ok) throw new Error(`Failed to load index: ${res.status}`);
  indexCache = await res.json();
  return indexCache!;
}

let registryCache: RegistryEntry[] | null = null;

/** SCB's preschool register; empty if the file is missing (it's optional). */
export async function loadRegistry(): Promise<RegistryEntry[]> {
  if (registryCache) return registryCache;
  const res = await fetch(`${BASE}/registry.json`);
  registryCache = res.ok ? await res.json() : [];
  return registryCache!;
}

export async function loadAreaSchools(
  year: number,
  areaSlug: string,
): Promise<AreaSchools> {
  const res = await fetch(`${BASE}/schools/${year}-${areaSlug}.json`);
  if (!res.ok) throw new Error(`Failed to load area schools: ${res.status}`);
  return res.json();
}

export async function loadSchoolDetail(id: number): Promise<SchoolDetail> {
  const res = await fetch(`${BASE}/detail/${id}.json`);
  if (!res.ok) throw new Error(`Failed to load detail: ${res.status}`);
  return res.json();
}
