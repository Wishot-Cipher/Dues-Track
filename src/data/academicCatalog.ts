/**
 * Suggested faculties and departments so founders PICK instead of typing.
 *
 * - COMMON_FACULTIES: standard Nigerian university faculties with the departments usually found in
 *   them, including the common variants real schools use. These are suggestions only; the UI always
 *   offers "Other (type my own)".
 * - SCHOOL_FACULTY_ORDER: per-school faculty lists. UNN's 17 faculties are taken from
 *   unn.edu.ng/campuses/unn. Add more schools here as they are confirmed.
 *
 * WHY THIS FILE HAS MATCHING CODE
 * Schools group and name the same subjects differently, in every faculty, not just Engineering.
 * Checked on the schools' own websites (UNN, UNIZIK, OAU, UI, UNILAG, UNILORIN, FUTA, LASU, EKSU, AAUA,
 * KWASU, COOU, ACU and others):
 *   - Merged or split:  Electrical / Electronic / Computer Engineering; Agricultural Economics and Extension
 *     (UNN split them in 1981; BUK, COOU, KWASU, ACU still combine them); Political Science and Public
 *     Administration (AAUA) vs Public Administration and Local Government (UNN); Sociology and Anthropology
 *     (UNN, UNIZIK) vs Sociology (UI, UNILAG); Theatre Arts and Music (LASU) vs two departments elsewhere.
 *   - Renamed over time: History -> History and International Studies; Biology -> Cell Biology and Genetics.
 *   - Different names, same subject: English and Literary Studies / English Language and Literature /
 *     English; Religion and Cultural Studies / Religious Studies / Religions; Theatre and Film Studies /
 *     Theatre Arts / Theatre and Media Arts; Linguistics / Linguistics and Nigerian Languages /
 *     Linguistics, Igbo and other Nigerian Languages / Linguistics, African and Asian Studies.
 *   - Different faculty homes: Philosophy and Religion sit in Arts or Social Sciences; Accounting sits in
 *     Management Sciences, Business Administration or Social Sciences; Mass Communication sits in Arts,
 *     Social Sciences or its own Faculty of Communication and Media Studies (UNILAG); Computer Science sits
 *     in Science, Physical Sciences or Computing.
 *   - Different faculty names: Engineering is "Faculty of Technology" at OAU and UI; UNILAG split its Faculty
 *     of Science into Life Sciences, Physical and Earth Sciences and Computing and Informatics.
 *   - Programme length: Engineering and Agriculture are 5-year degrees (UNN, UNIZIK, OAU). Pharmacy is the
 *     6-year Pharm.D and Veterinary Medicine is a 6-year DVM (UNN, UNILORIN, FUNAAB). Direct Entry students
 *     skip 100L, so their programme is one year shorter; length is stored per class, never per department.
 *
 * So the helpers below (1) treat spelling and word-order variants as the same name, (2) warn, never block,
 * when a new department overlaps an existing one, and (3) leave genuine pairs like Electrical + Electronic
 * or Agricultural Economics + Economics alone.
 *
 * Nothing here is stored in the database. It only feeds the pickers and the duplicate warnings.
 */
export interface CatalogDepartment {
  name: string;
  short: string;
  /** Other names for the SAME department (spelling, word order, old names). Used for matching only. */
  aliases?: string[];
  /** One short line shown under the option so a founder can tell near-identical names apart. */
  note?: string;
  /** Years of study when this one department differs from its faculty and DEPARTMENT_YEARS. Rarely needed. */
  years?: number;
}
export interface CatalogFaculty {
  id: string;
  name: string;
  short: string;
  /** Other names schools use for this faculty, e.g. "Faculty of Technology". Matching only. */
  aliases?: string[];
  /** Typical programme length in years. A suggestion for course_duration; the school's handbook decides. */
  typicalYears?: number;
  departments: CatalogDepartment[];
}

const d = (name: string, short: string, aliases?: string[], note?: string, years?: number): CatalogDepartment => ({
  name,
  short,
  ...(aliases ? { aliases } : {}),
  ...(note ? { note } : {}),
  ...(years ? { years } : {}),
});

export const COMMON_FACULTIES: CatalogFaculty[] = [
  // Agriculture is a 5-year B.Agric at UNN and OAU.
  { id: 'agriculture', name: 'Faculty of Agriculture', short: 'AGRIC', typicalYears: 5, departments: [
    d('Agricultural Economics', 'AEC'),
    d('Agricultural Extension', 'AGX', ['Agricultural Extension and Rural Development', 'Agricultural Extension and Rural Sociology']),
    d('Agricultural Economics and Extension', 'AEX'),
    d('Agronomy', 'AGR'),
    d('Animal Science', 'ANS', ['Animal Sciences', 'Animal Production']),
    d('Crop Science', 'CRS', ['Crop Production']),
    d('Crop Protection', 'CRP'),
    d('Crop Production and Protection', 'CPP'),
    d('Crop Science and Horticulture', 'CSH'),
    d('Crop and Animal Science', 'CAS'),
    d('Soil Science', 'SSC', ['Soil and Land Resources Management', 'Soil and Land Management']),
    d('Fisheries and Aquaculture', 'FAQ'),
    d('Forestry and Environment', 'FOR'),
    d('Food Science and Technology', 'FST'),
    d('Home Science and Management', 'HSM'),
  ] },
  { id: 'arts', name: 'Faculty of Arts', short: 'ARTS', departments: [
    d('English and Literary Studies', 'ENG', ['English Language and Literature', 'English Language and Literature in English']),
    d('English', 'ENG'),
    d('History and International Studies', 'HIS'),
    d('History', 'HIS'),
    d('Archaeology and Tourism', 'ATO'),
    d('Linguistics', 'LIN'),
    d('Linguistics and Nigerian Languages', 'LNL'),
    d('Linguistics, Igbo and other Nigerian Languages', 'LIN'),
    d('Linguistics, African and Asian Studies', 'LAS'),
    d('Philosophy', 'PHL'),
    d('Religion and Cultural Studies', 'REL', ['Religions', 'Religions and Cultural Studies']),
    d('Religious Studies', 'RLS'),
    d('Religions and Peace Studies', 'RPS'),
    d('Christian Studies', 'CHS'),
    d('Islamic Studies', 'ISL'),
    d('Theatre and Film Studies', 'TFS', ['Theatre Arts', 'Theatre and Media Arts', 'Dramatic Arts']),
    d('Theatre Arts and Music', 'TAM'),
    d('Music', 'MUS'),
    d('Fine and Applied Arts', 'FAA'),
    d('Foreign Languages and Literary Studies', 'FLL'),
    d('Modern European Languages', 'MEL'),
    d('French', 'FRE'),
    d('Arabic', 'ARA'),
    d('Mass Communication', 'MAC'),
  ] },
  // No faculty-wide length here: Anatomy, Physiology and Biochemistry are 4 years; Medical Laboratory Science and
  // Nursing Science (also listed here at UNN) are 5, set per department in DEPARTMENT_YEARS.
  { id: 'basic-medical', name: 'Faculty of Basic Medical Sciences', short: 'BMS', departments: [
    d('Anatomy', 'ANA'), d('Physiology', 'PSL'), d('Biochemistry', 'BCH'), d('Medical Laboratory Science', 'MLS'),
    d('Nursing Science', 'NUR', ['Nursing']),
  ] },
  { id: 'biological', name: 'Faculty of Biological Sciences', short: 'BIO', aliases: ['Faculty of Life Sciences'], departments: [
    d('Biochemistry', 'BCH'), d('Microbiology', 'MCB'), d('Plant Science and Biotechnology', 'PSB'), d('Zoology and Environmental Biology', 'ZEB'),
    d('Genetics and Biotechnology', 'GBT'), d('Botany', 'BOT'), d('Zoology', 'ZOO'), d('Cell Biology and Genetics', 'CBG'),
    d('Marine Science', 'MSC', ['Marine Sciences']), d('Fisheries and Aquaculture', 'FAQ'),
  ] },
  { id: 'business', name: 'Faculty of Business Administration', short: 'FBA', departments: [
    d('Accountancy', 'ACC', ['Accounting']), d('Banking and Finance', 'BNF'), d('Business Administration', 'BUS'), d('Management', 'MGT'), d('Marketing', 'MKT'),
  ] },
  { id: 'dentistry', name: 'Faculty of Dentistry', short: 'DEN', typicalYears: 6, departments: [
    d('Dentistry and Dental Surgery', 'BDS'),
  ] },
  { id: 'education', name: 'Faculty of Education', short: 'EDU', departments: [
    d('Adult Education and Extra-Mural Studies', 'AEE'), d('Arts Education', 'ARE'), d('Educational Foundations', 'EDF'),
    d('Human Kinetics and Health Education', 'HKH'), d('Library and Information Science', 'LIS'), d('Science Education', 'SCE'),
    d('Social Science Education', 'SSE'), d('Guidance and Counselling', 'GCE'),
  ] },
  // Engineering: faculty short is FOE. Other names in use: Faculty of Technology (OAU, UI), Faculty of Engineering and
  // Technology (UNILORIN), School of Engineering and Engineering Technology (FUTA), College of Engineering.
  { id: 'engineering', name: 'Faculty of Engineering', short: 'FOE', typicalYears: 5,
    aliases: ['Faculty of Technology', 'Faculty of Engineering and Technology', 'School of Engineering and Engineering Technology',
      'College of Engineering', 'College of Engineering and Technology', 'School of Engineering'],
    departments: [
      d('Agricultural and Bioresources Engineering', 'ABE', ['Agricultural Engineering', 'Agricultural and Environmental Engineering']),
      d('Biomedical Engineering', 'BME'),
      d('Chemical Engineering', 'CHE'),
      d('Civil Engineering', 'CVE', ['Civil and Environmental Engineering']),
      d('Computer Engineering', 'CPE'),
      d('Computer Science and Engineering', 'CSE'),
      d('Electrical Engineering', 'EEE', undefined, 'Kept separate from Electronic (UNN, UNIZIK)'),
      d('Electrical and Electronics Engineering', 'EEE', ['Electrical and Electronic Engineering', 'Electrical/Electronic Engineering', 'Electronic and Electrical Engineering'], 'One merged department (UI, UNILAG, UNILORIN)'),
      d('Electronic Engineering', 'ELE', undefined, 'Kept separate from Electrical (UNN lists it this way)'),
      d('Electronic and Computer Engineering', 'ECE', ['Electronics and Computer Engineering'], 'Name used on UNN\'s engineering site and by UNIZIK'),
      d('Electrical and Computer Engineering', 'ECE'),
      d('Telecommunication Engineering', 'TEL', ['Telecommunications Engineering']),
      d('Industrial and Production Engineering', 'IPE'),
      d('Materials Science and Engineering', 'MSE'),
      d('Mechanical Engineering', 'MEE'),
      d('Mechatronics Engineering', 'MCT'),
      d('Metallurgical and Materials Engineering', 'MME'),
      d('Mining Engineering', 'MNE'),
      d('Petroleum Engineering', 'PET', ['Petroleum and Gas Engineering']),
      d('Polymer and Textile Engineering', 'PTE'),
      d('Wood Products Engineering', 'WPE'),
    ] },
  { id: 'environmental', name: 'Faculty of Environmental Studies', short: 'ENV', departments: [
    d('Architecture', 'ARC'), d('Estate Management', 'EST'), d('Geoinformatics and Surveying', 'GIS'), d('Quantity Surveying', 'QTS'),
    d('Urban and Regional Planning', 'URP'), d('Building', 'BLD'),
  ] },
  { id: 'health-sciences', name: 'Faculty of Health Sciences and Technology', short: 'FHST', departments: [
    d('Medical Laboratory Science', 'MLS'), d('Medical Rehabilitation', 'MRH'), d('Physiotherapy', 'PHT'),
    d('Nursing Sciences', 'NUR'), d('Radiography and Radiation Science', 'RAD'), d('Public Health', 'PUH'),
  ] },
  { id: 'law', name: 'Faculty of Law', short: 'LAW', typicalYears: 5, departments: [
    d('Law', 'LAW'), d('Commercial and Property Law', 'CPL'), d('Public and Private Law', 'PPL'), d('International Law and Jurisprudence', 'ILJ'),
  ] },
  { id: 'medicine', name: 'Faculty of Medicine', short: 'MED', typicalYears: 6, departments: [
    d('Medicine and Surgery', 'MBBS'), d('Anaesthesia', 'ANE'), d('Community Medicine', 'COM'), d('Medical Biochemistry', 'MBC'),
    d('Paediatrics', 'PAE'), d('Surgery', 'SUR'),
  ] },
  // Pharmacy is now the 6-year Pharm.D (NUC and PCN, from 2016/17). UNN inducted its first Pharm.D graduates in
  // February 2026; the 5-year B.Pharm is being phased out, so an older class may still be on 5 years.
  { id: 'pharmacy', name: 'Faculty of Pharmaceutical Sciences', short: 'PHARM', typicalYears: 6, departments: [
    d('Pharmacy', 'PHM', undefined, 'Pharm.D is 6 years (Direct Entry 5). Older B.Pharm classes are 5.'),
    d('Clinical Pharmacy and Pharmacy Management', 'CPM'), d('Pharmaceutical Microbiology', 'PMB'),
    d('Pharmaceutical Chemistry', 'PCH'), d('Pharmacology and Toxicology', 'PTX'), d('Pharmacognosy', 'PCG'),
  ] },
  { id: 'physical', name: 'Faculty of Physical Sciences', short: 'PHS', aliases: ['Faculty of Physical and Earth Sciences'], departments: [
    d('Computer Science', 'CSC'), d('Geology', 'GLY'), d('Geosciences', 'GES'), d('Mathematics', 'MTH'),
    d('Physics and Astronomy', 'PHY'), d('Physics', 'PHY'),
    d('Pure and Industrial Chemistry', 'CHM'), d('Chemistry', 'CHM'), d('Industrial Chemistry', 'ICH'), d('Statistics', 'STA'),
  ] },
  // One faculty for all the sciences (UI, and UNILAG before its split into Life / Physical and Earth / Computing).
  { id: 'science', name: 'Faculty of Science', short: 'SCI', aliases: ['Faculty of Sciences', 'Faculty of Natural Sciences'], departments: [
    d('Biochemistry', 'BCH'), d('Botany', 'BOT'), d('Cell Biology and Genetics', 'CBG'), d('Chemistry', 'CHM'),
    d('Computer Science', 'CSC'), d('Geology', 'GLY'), d('Marine Science', 'MSC', ['Marine Sciences']), d('Mathematics', 'MTH'),
    d('Microbiology', 'MCB'), d('Physics', 'PHY'), d('Statistics', 'STA'), d('Zoology', 'ZOO'),
  ] },
  // UNN keeps Philosophy and Religion and Cultural Studies in Social Sciences; AAUA merges Political Science with
  // Public Administration; UI has Sociology without Anthropology. UNN also offers combined-honours pairs such as
  // Economics/Geography, which are not separate departments.
  { id: 'social', name: 'Faculty of Social Sciences', short: 'SOC', aliases: ['Faculty of Social and Management Sciences', 'Faculty of the Social Sciences'], departments: [
    d('Economics', 'ECO'), d('Geography', 'GEO'), d('Geography and Planning Sciences', 'GPS'),
    d('Political Science', 'POL'), d('Political Science and Public Administration', 'PSP'),
    d('Psychology', 'PSY'), d('Pure and Applied Psychology', 'PAP'),
    d('Sociology and Anthropology', 'SOA', ['Sociology/Anthropology']), d('Sociology', 'SOC'),
    d('Philosophy', 'PHL'), d('Religion and Cultural Studies', 'REL'),
    d('Public Administration and Local Government', 'PAL'), d('Public Administration', 'PAD'),
    d('Social Work', 'SWK'), d('Library and Information Science', 'LIS'), d('Mass Communication', 'MAC'),
  ] },
  // DVM at UNN and FUNAAB: 6 years from 100L, 5 for Direct Entry (who start at 200L, "DVM I").
  { id: 'veterinary', name: 'Faculty of Veterinary Medicine', short: 'VET', typicalYears: 6, departments: [
    d('Veterinary Medicine', 'DVM', undefined, 'DVM is 6 years (Direct Entry 5)'),
    d('Veterinary Anatomy', 'VAN'), d('Veterinary Physiology', 'VPH'), d('Veterinary Pathology', 'VPA'),
  ] },
  { id: 'vocational', name: 'Faculty of Vocational Teacher Education', short: 'FVTE', departments: [
    d('Agricultural Education', 'AGE'), d('Business Education', 'BUE'), d('Home Economics and Hospitality Management Education', 'HEH'),
    d('Industrial Technical Education', 'ITE'), d('Computer and Robotics Education', 'CRE'),
  ] },
  { id: 'computing', name: 'Faculty of Computing', short: 'COMP', aliases: ['Faculty of Computing and Informatics'], departments: [
    d('Computer Science', 'CSC'), d('Software Engineering', 'SEN'), d('Information Technology', 'IFT'), d('Cyber Security', 'CYB'), d('Data Science', 'DTS'),
    d('Information and Communication Technology', 'ICT'), d('Information Systems', 'INS'),
  ] },
  // UNILAG has Mass Communication in its own faculty.
  { id: 'media', name: 'Faculty of Communication and Media Studies', short: 'FCMS', departments: [
    d('Mass Communication', 'MAC'),
  ] },
  { id: 'management-sciences', name: 'Faculty of Management Sciences', short: 'MGS', departments: [
    d('Accounting', 'ACC', ['Accountancy']), d('Banking and Finance', 'BNF'), d('Finance', 'FIN'), d('Business Administration', 'BUS'),
    d('Marketing', 'MKT'), d('Public Administration', 'PAD'), d('Actuarial Science and Insurance', 'ACS'),
    d('Employment Relations and Human Resource Management', 'ERH'),
  ] },
];

/**
 * Departments whose usual length differs from their faculty's (keyed by departmentKey). Suggestion only.
 * Quantity Surveying and Building carry over from the earlier branch and are not yet checked against a school.
 */
const DEPARTMENT_YEARS: Record<string, number> = {
  architecture: 5,
  'quantity-surveying': 5,
  building: 5,
  'nursing-science': 5,
  'laboratory-medical-science': 5,
  'radiation-radiography-science': 5,
  'medical-rehabilitation': 5,
  physiotherapy: 5,
};
const ownYears = (key: string): number | undefined =>
  (key && Object.prototype.hasOwnProperty.call(DEPARTMENT_YEARS, key) ? DEPARTMENT_YEARS[key] : undefined);

/** Faculty ids, in the order a given school uses them. Keys are lowercase school names or abbreviations. */
export const SCHOOL_FACULTY_ORDER: Record<string, string[]> = {
  // UNN: the 17 faculties listed at unn.edu.ng/campuses/unn
  unn: ['agriculture', 'arts', 'basic-medical', 'biological', 'business', 'dentistry', 'education', 'engineering', 'environmental',
    'health-sciences', 'law', 'medicine', 'pharmacy', 'social', 'physical', 'veterinary', 'vocational'],
};

/**
 * Schools that call a faculty something else. The id stays the same, only the label changes.
 * Confirmed on each school's own site: OAU and UI use "Faculty of Technology"; UNILORIN uses "Faculty of Engineering and Technology".
 */
const SCHOOL_FACULTY_NAMES: Record<string, Record<string, string>> = {
  oau: { engineering: 'Faculty of Technology' },
  ui: { engineering: 'Faculty of Technology' },
  unilorin: { engineering: 'Faculty of Engineering and Technology' },
};

const SCHOOL_ALIASES: Record<string, string> = {
  'university of nigeria, nsukka': 'unn',
  'university of nigeria nsukka': 'unn',
  'university of nigeria': 'unn',
  unn: 'unn',
  'obafemi awolowo university': 'oau',
  'obafemi awolowo university, ile-ife': 'oau',
  oau: 'oau',
  'university of ibadan': 'ui',
  ui: 'ui',
  'university of ilorin': 'unilorin',
  'university of ilorin, ilorin': 'unilorin',
  unilorin: 'unilorin',
};

export function facultiesForSchool(schoolNameOrShort?: string | null): CatalogFaculty[] {
  const key = SCHOOL_ALIASES[(schoolNameOrShort || '').trim().toLowerCase()];
  const order = key ? SCHOOL_FACULTY_ORDER[key] : null;
  const base = order
    ? order.map((id) => COMMON_FACULTIES.find((f) => f.id === id)).filter((f): f is CatalogFaculty => Boolean(f))
    : COMMON_FACULTIES;
  const names = key ? SCHOOL_FACULTY_NAMES[key] : undefined;
  if (!names) return base;
  return base.map((f) => (names[f.id] ? { ...f, name: names[f.id] } : f));
}

export function findFaculty(list: CatalogFaculty[], name: string): CatalogFaculty | undefined {
  const n = name.trim().toLowerCase();
  return n ? list.find((f) => f.name.toLowerCase() === n) : undefined;
}

const norm = (v: string) => v.toLowerCase().replace(/\b(faculty|school|college|department|of|and|the)\b/g, '').replace(/[^a-z]/g, '');

/** Loose match, so "School of Engineering" or "Faculty of Life Sciences" still finds the right faculty. */
export function matchFaculty(list: CatalogFaculty[], name: string): CatalogFaculty | undefined {
  const n = norm(name);
  if (!n) return undefined;
  return list.find((f) => norm(f.name) === n)
    || list.find((f) => (f.aliases || []).some((alias) => norm(alias) === n));
}

/* ------------------------------------------------------------------------------------------------
 * Department names: matching, duplicate warnings, typical length
 * ---------------------------------------------------------------------------------------------- */

const STOP_WORDS = new Set(['faculty', 'school', 'college', 'department', 'dept', 'of', 'and', 'the', 'in', 'for', 'a']);
const SYNONYMS: Record<string, string> = {
  electronics: 'electronic', accountancy: 'accounting', sciences: 'science', studies: 'study', systems: 'system',
  communications: 'communication', technologies: 'technology', resources: 'resource', bioresources: 'bioresource',
  telecommunications: 'telecommunication', arts: 'art', languages: 'language', religions: 'religion',
};
/** Words that finish a name and apply to every part of it: "Electrical and Electronics ENGINEERING". */
const HEAD_NOUNS = new Set(['engineering', 'science', 'study', 'education', 'technology', 'law', 'art']);
/** Words that decorate a name without saying which subject it is. */
const SOFT_WORDS = new Set(['science', 'study', 'pure', 'applied']);

function wordsOf(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => SYNONYMS[word] ?? word)
    .filter((word) => !STOP_WORDS.has(word));
}

/**
 * Order- and spelling-insensitive identity of a department name. "Electrical/Electronic Engineering",
 * "Electrical and Electronics Engineering" and "Electronic and Electrical Engineering" all give the same key;
 * "Accountancy" and "Accounting" do too.
 */
export function departmentKey(name: string): string {
  return [...new Set(wordsOf(name.replace(/&/g, ' and ')))].sort().join('-');
}

interface CatalogHit { department: CatalogDepartment; faculties: CatalogFaculty[] }
let catalogIndex: Map<string, CatalogHit> | null = null;

function buildIndex(): Map<string, CatalogHit> {
  const index = new Map<string, CatalogHit>();
  for (const faculty of COMMON_FACULTIES) {
    for (const department of faculty.departments) {
      const key = departmentKey(department.name);
      const hit = index.get(key);
      if (hit) {
        if (!hit.faculties.includes(faculty)) hit.faculties.push(faculty);
      } else {
        index.set(key, { department, faculties: [faculty] });
      }
    }
  }
  // Aliases point at the same entry, unless they already name a department of their own.
  for (const faculty of COMMON_FACULTIES) {
    for (const department of faculty.departments) {
      const target = index.get(departmentKey(department.name));
      if (!target) continue;
      for (const alias of department.aliases || []) {
        const key = departmentKey(alias);
        if (!index.has(key)) index.set(key, target);
      }
    }
  }
  return index;
}

/** Finds the catalog entry for a typed name, whatever its spelling or word order, and the faculties that list it. */
export function findCatalogDepartment(name: string): CatalogHit | undefined {
  catalogIndex ??= buildIndex();
  return catalogIndex.get(departmentKey(name));
}

/** The one key a department is known by: the catalog's own name when we recognise it, otherwise its own key. */
function canonicalKey(name: string): string {
  const hit = findCatalogDepartment(name);
  return hit ? departmentKey(hit.department.name) : departmentKey(name);
}

/**
 * "Economics/Geography": a combined-honours pair of two separate departments (UNN Social Sciences offers these).
 * Both halves must be departments we know, so "Electrical/Electronic Engineering" is NOT treated as a pair.
 */
export function splitCombinedHonours(name: string): [string, string] | null {
  const parts = name.split('/').map((part) => part.trim()).filter(Boolean);
  if (parts.length !== 2) return null;
  return findCatalogDepartment(parts[0]) && findCatalogDepartment(parts[1]) ? [parts[0], parts[1]] : null;
}

/**
 * The subjects a department name covers. "Electrical and Electronics Engineering" covers electrical engineering
 * AND electronic engineering; "Agricultural Economics and Extension" covers agricultural economics and
 * agricultural extension; "Sociology" covers sociology only.
 */
function subjectTags(name: string): Set<string> {
  const tags = new Set<string>();
  const add = (tokens: string[]) => {
    const core = tokens.filter((word) => !SOFT_WORDS.has(word));
    if (core.length === 0 || core.every((word) => HEAD_NOUNS.has(word))) return;
    tags.add([...new Set(core)].sort().join('-'));
  };
  const parts = name
    .toLowerCase()
    .replace(/[&,/]/g, ' and ')
    .split(/\band\b/)
    .map((part) => wordsOf(part))
    .filter((words) => words.length > 0);
  const head = parts.length ? parts[parts.length - 1].filter((word) => HEAD_NOUNS.has(word)).pop() : undefined;
  parts.forEach((words, index) => {
    const withHead = head && index < parts.length - 1 && !words.includes(head) ? [...words, head] : words;
    add(withHead);
    // "Agricultural Economics and Extension": the single word after "and" shares the first word before it.
    const previous = parts[index - 1];
    if (previous && previous.length >= 2 && words.length === 1 && !HEAD_NOUNS.has(words[0])) add([previous[0], words[0]]);
    // "Pure and Industrial Chemistry": the decorative first part also covers plain Chemistry.
    if (words.every((word) => SOFT_WORDS.has(word)) && parts[index + 1]) add([parts[index + 1][parts[index + 1].length - 1]]);
  });
  return tags;
}

/**
 * Two department names that cover part of the same ground, such as "Electrical Engineering" and
 * "Electrical and Electronics Engineering", "Agricultural Extension" and "Agricultural Economics and Extension",
 * or "Sociology" and "Sociology and Anthropology". Pairs that merely share a word do not count:
 * Electrical vs Electronic, Economics vs Agricultural Economics, Computer Science vs Computer Engineering.
 * Combined-honours pairs (Economics/Geography) are never flagged against their halves.
 */
export function departmentsOverlap(a: string, b: string): boolean {
  if (splitCombinedHonours(a) || splitCombinedHonours(b)) return false;
  const first = new Set([...subjectTags(a), ...(findCatalogDepartment(a) ? subjectTags(findCatalogDepartment(a)!.department.name) : [])]);
  const second = new Set([...subjectTags(b), ...(findCatalogDepartment(b) ? subjectTags(findCatalogDepartment(b)!.department.name) : [])]);
  for (const tag of first) if (second.has(tag)) return true;
  return false;
}
/** @deprecated Use departmentsOverlap. Kept so earlier imports keep working. */
export const engineeringOverlap = departmentsOverlap;

export interface DepartmentConflict {
  /** exact: same department already exists. overlap: covers part of the same ground. short: same code already used. */
  level: 'exact' | 'overlap' | 'short';
  existing: string;
  message: string;
}

/**
 * Compares a department the founder is about to create with the ones already in the school.
 * Callers should block "exact", and show "overlap" and "short" as a warning with a "Create anyway" choice,
 * because real schools sometimes do keep both (or are mid-split).
 */
export function checkDepartmentConflict(
  candidate: string,
  existing: Array<{ name: string; short?: string | null }>,
  candidateShort?: string | null,
  /**
   * Every department code already used in the WHOLE school, not just this faculty. Department pages are found by
   * code (/d/:short), so two departments with the same code would make one of them unreachable. Defaults to `existing`.
   */
  shortsInUse?: Array<{ name: string; short?: string | null }>,
): DepartmentConflict | null {
  const key = canonicalKey(candidate);
  if (!key) return null;

  for (const item of existing) {
    if (canonicalKey(item.name) === key) {
      return {
        level: 'exact',
        existing: item.name,
        message: `"${item.name}" already exists in your school. Use it instead of creating another.`,
      };
    }
  }
  for (const item of existing) {
    if (departmentsOverlap(candidate, item.name)) {
      return {
        level: 'overlap',
        existing: item.name,
        message: `Your school already has "${item.name}", which covers part of the same ground as "${candidate}". `
          + 'Only continue if your school really keeps both.',
      };
    }
  }
  const short = (candidateShort || '').trim().toLowerCase();
  if (short) {
    for (const item of shortsInUse ?? existing) {
      if ((item.short || '').trim().toLowerCase() === short) {
        return {
          level: 'short',
          existing: item.name,
          message: `"${item.name}" already uses the code ${short.toUpperCase()}. Pick a different code so classes are easy to tell apart.`,
        };
      }
    }
  }
  return null;
}

/** A code that is not in use yet: the wanted one if free, else WANTED2, WANTED3 ... Keeps the code readable. */
export function suggestFreeShort(wanted: string, inUse: Array<{ short?: string | null }>): string {
  const taken = new Set(inUse.map((item) => (item.short || '').trim().toLowerCase()).filter(Boolean));
  const base = wanted.trim().toUpperCase();
  if (!base || !taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 100; n += 1) {
    const next = `${base}${n}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
  return base;
}

export type OptionStatus =
  | { kind: 'free' }
  /** Same department already added, whatever its spelling. Not selectable. */
  | { kind: 'taken'; existing: string }
  /** Covers part of the same ground as one already added. Selectable, with a warning. */
  | { kind: 'overlap'; existing: string }
  /** Name is free but the code is used by another department in the school. Selectable; the code gets a free variant. */
  | { kind: 'short'; existing: string };

/**
 * Status of every picker option against the departments the school already has. Matching is by meaning, not exact
 * text, so "Electrical and Electronic Engineering" already added marks "Electrical and Electronics Engineering"
 * as taken, and "Electrical Engineering" as overlapping.
 */
export function classifyDepartmentOptions(
  options: Array<{ name: string; short: string }>,
  siblings: Array<{ name: string; short?: string | null }>,
  shortsInUse?: Array<{ name: string; short?: string | null }>,
): OptionStatus[] {
  return options.map((option) => {
    const hit = checkDepartmentConflict(option.name, siblings, option.short, shortsInUse);
    return hit ? { kind: hit.level === 'exact' ? 'taken' : hit.level, existing: hit.existing } as OptionStatus : { kind: 'free' };
  });
}

export interface SimilarName {
  name: string;
  short?: string | null;
  /** same: the identical department under another spelling. overlap: covers part of the same ground. close: looks like a typo or a partial name. */
  reason: 'same' | 'overlap' | 'close';
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length];
}

/** Words that name the discipline. "Engineering" alone says nothing, so Mechanical and Mechatronics are not alike. */
function disciplineTokens(name: string): string[] {
  const words = wordsOf(name.replace(/&/g, ' and '));
  const core = words.filter((word) => !HEAD_NOUNS.has(word));
  return core.length > 0 ? core : words;
}

function tokensAlike(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 4 && long.startsWith(short)) return true;
  if (short.length < 4) return false;
  return editDistance(a, b) <= (long.length >= 8 ? 2 : 1);
}

/**
 * Names in a list that a typed query could be meant as: the same department spelled differently, one that overlaps,
 * or a close match (partial word or small typo). Used for "Did you mean ...?" before someone adds a new department.
 * Best matches first. Returns nothing for very short queries.
 */
export function findSimilarNames(
  query: string,
  candidates: Array<{ name: string; short?: string | null }>,
  limit = 3,
): SimilarName[] {
  const text = query.trim();
  if (text.length < 2) return [];
  const queryKey = canonicalKey(text);
  const queryTokens = disciplineTokens(text);
  const lowered = text.toLowerCase();
  const rank = { same: 0, overlap: 1, close: 2 } as const;
  const found: SimilarName[] = [];
  for (const item of candidates) {
    let reason: SimilarName['reason'] | null = null;
    if (queryKey && canonicalKey(item.name) === queryKey) reason = 'same';
    else if (departmentsOverlap(text, item.name)) reason = 'overlap';
    else if ((item.short || '').trim().toLowerCase() === lowered) reason = 'same';
    else if (item.name.toLowerCase().includes(lowered)) reason = 'close';
    else {
      const other = disciplineTokens(item.name);
      if (queryTokens.some((q) => other.some((o) => tokensAlike(q, o)))) reason = 'close';
    }
    if (reason) found.push({ name: item.name, short: item.short ?? null, reason });
  }
  return found.sort((a, b) => rank[a.reason] - rank[b.reason]).slice(0, limit);
}

/* ------------------------------------------------------------------------------------------------
 * Years of study. ONE pipeline, three entry points (suggestedYears, programYearsFor, yearsForDepartmentName).
 * Only a starting point: the length is stored per class (organization_groups.course_duration), because one
 * department can have classes of different lengths (a 5-year B.Pharm cohort beside a 6-year Pharm.D cohort,
 * or Direct Entry students who skip 100L).
 * ---------------------------------------------------------------------------------------------- */

/**
 * Years of study from the name alone. Used only when we know nothing else: a name typed by hand and no
 * recognisable faculty.
 */
export function inferProgramYears(departmentName: string, facultyName = ''): number {
  const n = `${departmentName} ${facultyName}`.toLowerCase();
  if (/(medicine and surgery|dentistry|veterinary|pharmacy|pharm\.?\s?d\b|pharmaceutical sciences|\bmbbs\b|\bbds\b|\bdvm\b)/.test(n)) return 6;
  if (/(engineering|architecture|law\b|nursing|medical laboratory|radiograph|quantity surveying|building|medical rehabilitation|physiotherapy|optometry)/.test(n)) return 5;
  return 4;
}

/**
 * Order of preference: this department's own length, then the faculty's, then (only if the faculty is unknown)
 * the faculties the catalog lists it under when they agree, then a guess from the name, then 4.
 */
function yearsFor(departmentName: string, faculty: CatalogFaculty | null, facultyName: string): number {
  const hit = findCatalogDepartment(departmentName);
  const own = hit?.department.years ?? ownYears(departmentKey(hit ? hit.department.name : departmentName));
  if (own) return own;
  if (faculty) return faculty.typicalYears ?? 4;
  if (hit) {
    const lengths = hit.faculties.map((f) => f.typicalYears);
    if (lengths.length > 0 && lengths.every((years) => years && years === lengths[0])) return lengths[0] as number;
  }
  return inferProgramYears(departmentName, facultyName);
}

/** Suggested course_duration (years) for a department inside a known faculty id. */
export function suggestedYears(facultyId: string | null | undefined, departmentName?: string | null): number {
  const faculty = COMMON_FACULTIES.find((f) => f.id === facultyId) ?? null;
  return yearsFor(departmentName ?? '', faculty, '');
}

/** Same, when the page already holds the faculty object (it may be a renamed copy from facultiesForSchool). */
export function programYearsFor(departmentName: string, faculty?: CatalogFaculty | null): number {
  return yearsFor(departmentName, faculty ?? null, faculty?.name ?? '');
}

/** Same, when only names are known (a faculty group's name from the database, or none). */
export function yearsForDepartmentName(departmentName: string, facultyName = ''): number {
  return yearsFor(departmentName, facultyName ? matchFaculty(COMMON_FACULTIES, facultyName) ?? null : null, facultyName);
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

/**
 * Sanity checks for this file. Returns a list of problems (empty means fine). Run in a test so a bad edit is caught.
 * The same department listed in several faculties (Biochemistry, Computer Science...) is allowed and expected,
 * and so is one code shared by names that overlap (they are alternatives for different schools).
 */
export function catalogProblems(): string[] {
  const problems: string[] = [];
  const facultyShorts = new Map<string, string>();
  for (const faculty of COMMON_FACULTIES) {
    const seen = facultyShorts.get(faculty.short);
    if (seen) problems.push(`Faculty code ${faculty.short} is used by "${seen}" and "${faculty.name}".`);
    facultyShorts.set(faculty.short, faculty.name);

    const keys = new Map<string, string>();
    for (const department of faculty.departments) {
      const key = departmentKey(department.name);
      if (keys.has(key)) problems.push(`${faculty.name}: "${department.name}" repeats "${keys.get(key)}".`);
      keys.set(key, department.name);
    }
  }
  const byShort = new Map<string, { key: string; name: string }>();
  for (const faculty of COMMON_FACULTIES) {
    for (const department of faculty.departments) {
      const key = departmentKey(department.name);
      const known = byShort.get(department.short);
      if (!known) {
        byShort.set(department.short, { key, name: department.name });
      } else if (known.key !== key && !departmentsOverlap(known.name, department.name)) {
        problems.push(`Code ${department.short} is used by two different departments: "${known.name}" and "${department.name}".`);
      }
    }
  }
  return problems;
}