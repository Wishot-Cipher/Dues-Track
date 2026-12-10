/**
 * Suggested faculties and departments so founders PICK instead of typing.
 *
 * - COMMON_FACULTIES: standard Nigerian university faculties with the departments
 *   usually found in them. Real schools differ, so these are suggestions only and
 *   the UI always offers "Other (type my own)".
 * - SCHOOL_FACULTY_ORDER: per-school faculty lists. UNN's 17 faculties are taken
 *   from unn.edu.ng/campuses/unn. Add more schools here as they are confirmed.
 */
export interface CatalogDepartment { name: string; short: string; /** Years of study; 4 when omitted */ years?: number }
export interface CatalogFaculty { id: string; name: string; short: string; departments: CatalogDepartment[] }

const d = (name: string, short: string, years?: number): CatalogDepartment => ({ name, short, ...(years ? { years } : {}) });

export const COMMON_FACULTIES: CatalogFaculty[] = [
  { id: 'agriculture', name: 'Faculty of Agriculture', short: 'AGRIC', departments: [
    d('Agricultural Economics', 'AEC'), d('Agricultural Extension', 'AGX'), d('Agronomy', 'AGR'), d('Animal Science', 'ANS'),
    d('Crop Science', 'CRS'), d('Food Science and Technology', 'FST'), d('Soil Science', 'SSC'), d('Fisheries and Aquaculture', 'FAQ'),
  ] },
  { id: 'arts', name: 'Faculty of Arts', short: 'ARTS', departments: [
    d('English and Literary Studies', 'ENG'), d('History and Archaeology', 'HIS'), d('Linguistics', 'LIN'), d('Philosophy', 'PHL'),
    d('Religion and Cultural Studies', 'REL'), d('Theatre and Film Studies', 'TFS'), d('Music', 'MUS'), d('Fine and Applied Arts', 'FAA'),
    d('Foreign Languages and Literary Studies', 'FLL'), d('Mass Communication', 'MAC'),
  ] },
  { id: 'basic-medical', name: 'Faculty of Basic Medical Sciences', short: 'BMS', departments: [
    d('Anatomy', 'ANA'), d('Physiology', 'PHY'), d('Biochemistry', 'BCH'), d('Medical Laboratory Science', 'MLS', 5), d('Nursing Science', 'NUR', 5),
  ] },
  { id: 'biological', name: 'Faculty of Biological Sciences', short: 'BIO', departments: [
    d('Biochemistry', 'BCH'), d('Microbiology', 'MCB'), d('Plant Science and Biotechnology', 'PSB'), d('Zoology and Environmental Biology', 'ZEB'),
    d('Genetics and Biotechnology', 'GBT'),
  ] },
  { id: 'business', name: 'Faculty of Business Administration', short: 'FBA', departments: [
    d('Accountancy', 'ACC'), d('Banking and Finance', 'BNF'), d('Business Administration', 'BUS'), d('Management', 'MGT'), d('Marketing', 'MKT'),
  ] },
  { id: 'dentistry', name: 'Faculty of Dentistry', short: 'DEN', departments: [
    d('Dentistry and Dental Surgery', 'BDS', 6),
  ] },
  { id: 'education', name: 'Faculty of Education', short: 'EDU', departments: [
    d('Adult Education and Extra-Mural Studies', 'AEE'), d('Arts Education', 'ARE'), d('Educational Foundations', 'EDF'),
    d('Human Kinetics and Health Education', 'HKH'), d('Library and Information Science', 'LIS'), d('Science Education', 'SCE'),
    d('Social Science Education', 'SSE'), d('Guidance and Counselling', 'GCE'),
  ] },
  { id: 'engineering', name: 'Faculty of Engineering', short: 'ENG', departments: [
    d('Agricultural and Bioresources Engineering', 'ABE', 5), d('Chemical Engineering', 'CHE', 5), d('Civil Engineering', 'CVE', 5),
    d('Computer Engineering', 'CPE', 5), d('Electrical Engineering', 'EEE', 5), d('Electronic Engineering', 'ELE', 5),
    d('Mechanical Engineering', 'MEE', 5), d('Metallurgical and Materials Engineering', 'MME', 5), d('Petroleum Engineering', 'PET', 5),
    d('Mechatronics Engineering', 'MCT', 5), d('Biomedical Engineering', 'BME', 5),
  ] },
  { id: 'environmental', name: 'Faculty of Environmental Studies', short: 'ENV', departments: [
    d('Architecture', 'ARC', 5), d('Estate Management', 'EST'), d('Geoinformatics and Surveying', 'GIS'), d('Quantity Surveying', 'QTS', 5),
    d('Urban and Regional Planning', 'URP'), d('Building', 'BLD', 5),
  ] },
  { id: 'health-sciences', name: 'Faculty of Health Sciences and Technology', short: 'FHST', departments: [
    d('Medical Laboratory Science', 'MLS', 5), d('Medical Rehabilitation', 'MRH', 5), d('Nursing Sciences', 'NUR', 5), d('Radiography and Radiation Science', 'RAD', 5),
    d('Public Health', 'PUH'),
  ] },
  { id: 'law', name: 'Faculty of Law', short: 'LAW', departments: [
    d('Law', 'LAW', 5), d('Commercial and Property Law', 'CPL'), d('Public and Private Law', 'PPL'), d('International Law and Jurisprudence', 'ILJ'),
  ] },
  { id: 'medicine', name: 'Faculty of Medicine', short: 'MED', departments: [
    d('Medicine and Surgery', 'MBBS', 6), d('Anaesthesia', 'ANS'), d('Community Medicine', 'COM'), d('Medical Biochemistry', 'MBC'),
    d('Paediatrics', 'PAE'), d('Surgery', 'SUR'),
  ] },
  { id: 'pharmacy', name: 'Faculty of Pharmaceutical Sciences', short: 'PHARM', departments: [
    d('Pharmacy', 'PHM', 5), d('Clinical Pharmacy and Pharmacy Management', 'CPM'), d('Pharmaceutical Microbiology', 'PMB'),
    d('Pharmaceutical Chemistry', 'PCH'), d('Pharmacology and Toxicology', 'PTX'), d('Pharmacognosy', 'PCG'),
  ] },
  { id: 'physical', name: 'Faculty of Physical Sciences', short: 'PHS', departments: [
    d('Computer Science', 'CSC'), d('Geology', 'GLY'), d('Mathematics', 'MTH'), d('Physics and Astronomy', 'PHY'),
    d('Pure and Industrial Chemistry', 'CHM'), d('Statistics', 'STA'),
  ] },
  { id: 'social', name: 'Faculty of Social Sciences', short: 'SOC', departments: [
    d('Economics', 'ECO'), d('Geography', 'GEO'), d('Political Science', 'POL'), d('Psychology', 'PSY'), d('Sociology and Anthropology', 'SOA'),
    d('Mass Communication', 'MAC'), d('Public Administration and Local Government', 'PAL'), d('Social Work', 'SWK'),
  ] },
  { id: 'veterinary', name: 'Faculty of Veterinary Medicine', short: 'VET', departments: [
    d('Veterinary Medicine', 'DVM', 6), d('Veterinary Anatomy', 'VAN'), d('Veterinary Physiology', 'VPH'), d('Veterinary Pathology', 'VPA'),
  ] },
  { id: 'vocational', name: 'Faculty of Vocational Teacher Education', short: 'FVTE', departments: [
    d('Agricultural Education', 'AGE'), d('Business Education', 'BUE'), d('Home Economics and Hospitality Management Education', 'HEH'),
    d('Industrial Technical Education', 'ITE'), d('Computer and Robotics Education', 'CRE'),
  ] },
  { id: 'computing', name: 'Faculty of Computing', short: 'COMP', departments: [
    d('Computer Science', 'CSC'), d('Software Engineering', 'SEN'), d('Information Technology', 'IFT'), d('Cyber Security', 'CYB'), d('Data Science', 'DTS'),
  ] },
  { id: 'management-sciences', name: 'Faculty of Management Sciences', short: 'MGS', departments: [
    d('Accounting', 'ACC'), d('Banking and Finance', 'BNF'), d('Business Administration', 'BUS'), d('Marketing', 'MKT'), d('Public Administration', 'PAD'),
  ] },
];

/** Faculty ids, in the order a given school uses them. Keys are lowercase school names or abbreviations. */
export const SCHOOL_FACULTY_ORDER: Record<string, string[]> = {
  // UNN: the 17 faculties listed at unn.edu.ng/campuses/unn
  unn: ['agriculture', 'arts', 'basic-medical', 'biological', 'business', 'dentistry', 'education', 'engineering', 'environmental',
    'health-sciences', 'law', 'medicine', 'pharmacy', 'social', 'physical', 'veterinary', 'vocational'],
};

const SCHOOL_ALIASES: Record<string, string> = {
  'university of nigeria, nsukka': 'unn',
  'university of nigeria nsukka': 'unn',
  'university of nigeria': 'unn',
  unn: 'unn',
};

export function facultiesForSchool(schoolNameOrShort?: string | null): CatalogFaculty[] {
  const key = SCHOOL_ALIASES[(schoolNameOrShort || '').trim().toLowerCase()];
  const order = key ? SCHOOL_FACULTY_ORDER[key] : null;
  if (!order) return COMMON_FACULTIES;
  return order.map((id) => COMMON_FACULTIES.find((f) => f.id === id)).filter((f): f is CatalogFaculty => Boolean(f));
}

export function findFaculty(list: CatalogFaculty[], name: string): CatalogFaculty | undefined {
  const n = name.trim().toLowerCase();
  return n ? list.find((f) => f.name.toLowerCase() === n) : undefined;
}

const norm = (v: string) => v.toLowerCase().replace(/\b(faculty|school|college|department|of|and|the)\b/g, '').replace(/[^a-z]/g, '');

/** Loose match, so "School of Engineering" or "Engineering" still finds "Faculty of Engineering". */
export function matchFaculty(list: CatalogFaculty[], name: string): CatalogFaculty | undefined {
  const n = norm(name);
  return n ? list.find((f) => norm(f.name) === n) : undefined;
}

/**
 * Years of study for a department name that is not in the catalog (typed by hand).
 * Mirrors the usual Nigerian programme lengths; the founder can always change it.
 */
export function inferProgramYears(departmentName: string, facultyName = ''): number {
  const n = `${departmentName} ${facultyName}`.toLowerCase();
  if (/(medicine and surgery|dentistry|veterinary|\bmbbs\b|\bbds\b|\bdvm\b)/.test(n)) return 6;
  if (/(engineering|architecture|law\b|pharmacy|nursing|medical laboratory|radiograph|quantity surveying|building|medical rehabilitation|physiotherapy|optometry)/.test(n)) return 5;
  return 4;
}

export function programYearsFor(departmentName: string, faculty?: CatalogFaculty | null): number {
  const hit = faculty?.departments.find((x) => x.name.toLowerCase() === departmentName.trim().toLowerCase());
  return hit?.years ?? inferProgramYears(departmentName, faculty?.name || '');
}

/** "100L".."{years}00L" */
export function levelOptions(years: number): string[] {
  const n = Math.min(9, Math.max(1, Math.floor(years) || 4));
  return Array.from({ length: n }, (_, i) => `${(i + 1) * 100}L`);
}

/** Entry year implied by a level in the CURRENT academic session (session starts around September). */
export function impliedEntryYear(level: string, now = new Date()): number | null {
  const m = /^([1-9])00L$/.exec(level.trim().toUpperCase());
  if (!m) return null;
  const sessionStart = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return sessionStart - (Number(m[1]) - 1);
}

/** Years of study for any department name: catalog entry first, then the name-based guess. */
export function yearsForDepartmentName(departmentName: string, facultyName = ''): number {
  const n = departmentName.trim().toLowerCase();
  for (const f of COMMON_FACULTIES) {
    const hit = f.departments.find((x) => x.name.toLowerCase() === n);
    if (hit?.years) return hit.years;
  }
  return inferProgramYears(departmentName, facultyName);
}
