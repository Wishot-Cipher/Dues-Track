// Run with: npx tsx src/data/academicCatalog.check.ts   (throws if any check fails)
import * as C from './academicCatalog';

let pass = 0;
let fail = 0;
const ok = (name: string, cond: boolean, extra: unknown = '') => {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL:', name, extra); }
};
const k = C.departmentKey;
const ov = C.departmentsOverlap;
const cc = C.checkDepartmentConflict;

// spelling / order = same name
ok('EEE spellings', k('Electrical/Electronic Engineering') === k('Electrical and Electronics Engineering') && k('Electronic and Electrical Engineering') === k('Electrical and Electronic Engineering'));
ok('Accountancy=Accounting', k('Accountancy') === k('Accounting'));
ok('Nursing Science(s)', k('Nursing Science') === k('Nursing Sciences'));
ok('Sociology/Anthropology slash', k('Sociology/Anthropology') === k('Sociology and Anthropology'));
ok('Local Govt order', k('Local Government and Public Administration') === k('Public Administration and Local Government'));
ok('Marine Sciences', k('Marine Sciences') === k('Marine Science'));
ok('Electrical != Electronic', k('Electrical Engineering') !== k('Electronic Engineering'));

// engineering
ok('UNN split not overlap', !ov('Electrical Engineering', 'Electronic Engineering'));
ok('combined overlaps electrical', ov('Electrical Engineering', 'Electrical and Electronics Engineering'));
ok('combined overlaps electronic', ov('Electronic Engineering', 'Electrical and Electronic Engineering'));
ok('computer overlaps electronic+computer', ov('Computer Engineering', 'Electronic and Computer Engineering'));
ok('FUTA civil rename', ov('Civil Engineering', 'Civil and Environmental Engineering'));
ok('Mechanical vs Mechatronics apart', !ov('Mechanical Engineering', 'Mechatronics Engineering'));
ok('Computer Science vs Computer Engineering apart', !ov('Computer Science', 'Computer Engineering'));
ok('Civil vs Chemical apart', !ov('Civil Engineering', 'Chemical Engineering'));

// other faculties
ok('Ag Econ vs Ag Econ and Ext', ov('Agricultural Economics', 'Agricultural Economics and Extension'));
ok('Ag Ext vs Ag Econ and Ext', ov('Agricultural Extension', 'Agricultural Economics and Extension'));
ok('Ag Econ vs Ag Ext apart (UNN)', !ov('Agricultural Economics', 'Agricultural Extension'));
ok('Economics vs Agricultural Economics apart', !ov('Economics', 'Agricultural Economics'));
ok('Sociology vs Sociology and Anthropology', ov('Sociology', 'Sociology and Anthropology'));
ok('Political Science vs PS and Public Admin', ov('Political Science', 'Political Science and Public Administration'));
ok('Public Admin vs PS and Public Admin', ov('Public Administration', 'Political Science and Public Administration'));
ok('Political Science vs Public Admin apart', !ov('Political Science', 'Public Administration and Local Government'));
ok('Theatre Arts = Theatre and Film (alias exact)', cc('Theatre Arts', [{ name: 'Theatre and Film Studies' }])?.level === 'exact');
ok('Theatre Arts and Music overlaps Music', ov('Theatre Arts and Music', 'Music'));
ok('Theatre Arts and Music overlaps Theatre Arts', ov('Theatre Arts and Music', 'Theatre Arts'));
ok('History vs History and Intl Studies', ov('History', 'History and International Studies'));
ok('History vs Archaeology apart', !ov('History', 'Archaeology and Tourism'));
ok('Linguistics vs Linguistics and Nigerian Languages', ov('Linguistics', 'Linguistics and Nigerian Languages'));
ok('Linguistics vs Linguistics Igbo', ov('Linguistics', 'Linguistics, Igbo and other Nigerian Languages'));
ok('Linguistics vs Linguistics African and Asian', ov('Linguistics', 'Linguistics, African and Asian Studies'));
ok('English vs English and Literary', ov('English', 'English and Literary Studies') || cc('English', [{ name: 'English and Literary Studies' }]) !== null);
ok('English vs History apart', !ov('English and Literary Studies', 'History and International Studies'));
ok('Pure and Industrial Chemistry vs Chemistry', ov('Pure and Industrial Chemistry', 'Chemistry'));
ok('Pure and Industrial Chemistry vs Industrial Chemistry', ov('Pure and Industrial Chemistry', 'Industrial Chemistry'));
ok('Physics vs Physics and Astronomy', ov('Physics', 'Physics and Astronomy'));
ok('Chemistry vs Physics apart', !ov('Chemistry', 'Physics'));
ok('Biochemistry vs Microbiology apart', !ov('Biochemistry', 'Microbiology'));
ok('Banking and Finance vs Finance', ov('Banking and Finance', 'Finance'));
ok('Accounting vs Banking and Finance apart', !ov('Accounting', 'Banking and Finance'));
ok('Business Admin vs Public Admin apart', !ov('Business Administration', 'Public Administration'));
ok('Business Education vs Science Education apart', !ov('Business Education', 'Science Education'));
ok('Science Education vs Social Science Education apart', !ov('Science Education', 'Social Science Education'));
ok('Pure and Applied Psychology vs Psychology', ov('Pure and Applied Psychology', 'Psychology'));
ok('Crop Production and Protection vs Crop Protection', ov('Crop Production and Protection', 'Crop Protection'));
ok('Animal Science vs Soil Science apart', !ov('Animal Science', 'Soil Science'));
ok('Nursing alias exact', cc('Nursing', [{ name: 'Nursing Sciences' }])?.level === 'exact');
ok('Ag Ext rename exact', cc('Agricultural Extension and Rural Development', [{ name: 'Agricultural Extension' }])?.level === 'exact');
ok('Mass Comm exact', cc('Mass Communication', [{ name: 'Mass Communication' }])?.level === 'exact');

// combined honours
ok('Economics/Geography is a pair', C.splitCombinedHonours('Economics/Geography') !== null);
ok('Electrical/Electronic Eng is not a pair', C.splitCombinedHonours('Electrical/Electronic Engineering') === null);
ok('Sociology/Anthropology is not a pair', C.splitCombinedHonours('Sociology/Anthropology') === null);
ok('pair does not warn vs halves', cc('Economics/Geography', [{ name: 'Economics' }, { name: 'Geography' }]) === null);
ok('pair exact vs reversed pair', cc('Geography/Economics', [{ name: 'Economics/Geography' }])?.level === 'exact');

// conflict checker
const unnEng = [{ name: 'Electrical Engineering', short: 'EEE' }, { name: 'Electronic Engineering', short: 'ELE' }];
ok('UNN existing + Electronic and Computer => overlap', cc('Electronic and Computer Engineering', unnEng)?.level === 'overlap');
ok('UNN existing + Civil => ok', cc('Civil Engineering', unnEng) === null);
ok('Economics next to Agricultural Economics fine', cc('Economics', [{ name: 'Agricultural Economics' }]) === null);
ok('typed unknown works', cc('Space Studies', unnEng) === null);
ok('empty candidate', cc('   ', unnEng) === null);
ok('short clash', cc('Mechanical Engineering', [{ name: 'Civil Engineering', short: 'MEE' }], 'mee')?.level === 'short');

// lookups, faculties
ok('CS in 3 faculties', (C.findCatalogDepartment('Computer Science')?.faculties.length ?? 0) === 3);
ok('Mass Comm in arts, social, media', (C.findCatalogDepartment('Mass Communication')?.faculties.length ?? 0) === 3);
ok('Philosophy in arts and social', (C.findCatalogDepartment('Philosophy')?.faculties.length ?? 0) === 2);
ok('find by alias', C.findCatalogDepartment('Electronic and Electrical Engineering')?.department.name === 'Electrical and Electronics Engineering');
const L = C.COMMON_FACULTIES;
ok('engineering FOE', L.find((f) => f.id === 'engineering')!.short === 'FOE');
ok('Life Sciences', C.matchFaculty(L, 'Faculty of Life Sciences')?.id === 'biological');
ok('Physical and Earth Sciences', C.matchFaculty(L, 'Faculty of Physical and Earth Sciences')?.id === 'physical');
ok('Computing and Informatics', C.matchFaculty(L, 'Faculty of Computing and Informatics')?.id === 'computing');
ok('Social and Management Sciences', C.matchFaculty(L, 'Faculty of Social and Management Sciences')?.id === 'social');
ok('Faculty of Science', C.matchFaculty(L, 'Faculty of Science')?.id === 'science');
ok('Comm and Media', C.matchFaculty(L, 'Faculty of Communication and Media Studies')?.id === 'media');
ok('Faculty of Technology', C.matchFaculty(L, 'Faculty of Technology')?.id === 'engineering');
ok('plain "Engineering" still matches (old behaviour)', C.matchFaculty(L, 'Engineering')?.id === 'engineering');
ok('Faculty of Arts', C.matchFaculty(L, 'arts')?.id === 'arts');
ok('no false match', C.matchFaculty(L, 'Faculty of Cooking') === undefined);
ok('UNN 17 faculties, engineering 8th', C.facultiesForSchool('UNN').length === 17 && C.facultiesForSchool('University of Nigeria, Nsukka')[7].id === 'engineering');
ok('OAU label', C.facultiesForSchool('OAU').find((f) => f.id === 'engineering')?.name === 'Faculty of Technology');
ok('unknown school = common list', C.facultiesForSchool('Some Poly') === C.COMMON_FACULTIES);

// years of study: one pipeline, three doors
ok('years: engineering 5', C.suggestedYears('engineering', 'Electrical Engineering') === 5);
ok('years: agriculture 5', C.suggestedYears('agriculture', 'Crop Science') === 5);
ok('years: medicine 6', C.suggestedYears('medicine', 'Medicine and Surgery') === 6);
ok('years: dentistry 6', C.suggestedYears('dentistry', 'Dentistry and Dental Surgery') === 6);
ok('years: PHARMACY 6', C.suggestedYears('pharmacy', 'Pharmacy') === 6);
ok('years: pharmacy dept 6', C.suggestedYears('pharmacy', 'Pharmaceutical Chemistry') === 6);
ok('years: VETERINARY 6', C.suggestedYears('veterinary', 'Veterinary Medicine') === 6);
ok('years: law 5', C.suggestedYears('law', 'Law') === 5);
ok('years: arts 4', C.suggestedYears('arts', 'Music') === 4);
ok('years: architecture 5', C.suggestedYears('environmental', 'Architecture') === 5);
ok('years: estate management 4', C.suggestedYears('environmental', 'Estate Management') === 4);
ok('years: building 5', C.suggestedYears('environmental', 'Building') === 5);
ok('years: nursing 5', C.suggestedYears('health-sciences', 'Nursing Sciences') === 5);
ok('years: physio 5', C.suggestedYears('health-sciences', 'Physiotherapy') === 5);
ok('years: MLS in basic medical 5', C.suggestedYears('basic-medical', 'Medical Laboratory Science') === 5);
ok('years: Anatomy 4 (not 5)', C.suggestedYears('basic-medical', 'Anatomy') === 4);
ok('years: Biochemistry 4', C.suggestedYears('basic-medical', 'Biochemistry') === 4);
ok('years: Software Engineering in Computing 4', C.suggestedYears('computing', 'Software Engineering') === 4);
ok('years: unknown 4', C.suggestedYears(null, null) === 4);
const pharmFaculty = C.facultiesForSchool('UNN').find((f) => f.id === 'pharmacy');
ok('programYearsFor pharmacy', C.programYearsFor('Pharmacy', pharmFaculty) === 6);
ok('programYearsFor no faculty', C.programYearsFor('Pharmacy') === 6 && C.programYearsFor('Electrical Engineering') === 5);
ok('programYearsFor typed name in engineering', C.programYearsFor('Space Engineering', C.facultiesForSchool('UNN').find((f) => f.id === 'engineering')) === 5);
ok('yearsForDepartmentName by faculty name', C.yearsForDepartmentName('Pharmacy', 'Faculty of Pharmaceutical Sciences') === 6);
ok('yearsForDepartmentName OAU Technology', C.yearsForDepartmentName('Mechanical Engineering', 'Faculty of Technology') === 5);
ok('yearsForDepartmentName no faculty, catalog dept', C.yearsForDepartmentName('Pharmaceutical Chemistry') === 6 && C.yearsForDepartmentName('Veterinary Anatomy') === 6);
ok('yearsForDepartmentName no faculty, ambiguous dept', C.yearsForDepartmentName('Biochemistry') === 4 && C.yearsForDepartmentName('Computer Science') === 4);
ok('yearsForDepartmentName typed unknown', C.yearsForDepartmentName('Electrical Power Systems Engineering') === 5 && C.yearsForDepartmentName('Basket Weaving') === 4);
ok('years: odd names do not crash', C.yearsForDepartmentName('constructor') === 4 && C.suggestedYears(null, '__proto__') === 4);
ok('levelOptions 4,5,6', C.levelOptions(4).join() === '100L,200L,300L,400L' && C.levelOptions(6).length === 6 && C.levelOptions(0).length === 4);
ok('impliedEntryYear Dec 2026 300L = 2024', C.impliedEntryYear('300L', new Date(2026, 11, 9)) === 2024);
ok('impliedEntryYear Mar 2027 300L = 2024', C.impliedEntryYear('300L', new Date(2027, 2, 9)) === 2024);
ok('impliedEntryYear bad level', C.impliedEntryYear('abc') === null);

// --- already-added detection (what the picker uses)
const status = (name: string, siblings: Array<{ name: string; short?: string }>, inUse?: Array<{ name: string; short?: string }>) => {
  const option = C.COMMON_FACULTIES.flatMap((f) => f.departments).find((x) => x.name === name)!;
  return C.classifyDepartmentOptions([option], siblings, inUse)[0];
};
ok('spelling variant already added -> taken', status('Electrical and Electronics Engineering', [{ name: 'Electrical and Electronic Engineering', short: 'EEE' }]).kind === 'taken');
ok('reversed order already added -> taken', status('Electrical and Electronics Engineering', [{ name: 'Electronic and Electrical Engineering', short: 'ELE' }]).kind === 'taken');
ok('exact name -> taken', status('Civil Engineering', [{ name: 'Civil Engineering', short: 'CVE' }]).kind === 'taken');
ok('lowercase/spacing -> taken', status('Civil Engineering', [{ name: '  civil   ENGINEERING ', short: 'CIV' }]).kind === 'taken');
ok('combined vs existing Electrical -> overlap', status('Electrical and Electronics Engineering', [{ name: 'Electrical Engineering', short: 'EEE2' }]).kind === 'overlap');
ok('Electrical vs existing combined -> overlap', status('Electrical Engineering', [{ name: 'Electrical and Electronic Engineering', short: 'EEE' }]).kind === 'overlap');
ok('Electrical existing, Electronic is free', status('Electronic Engineering', [{ name: 'Electrical Engineering', short: 'EEE' }]).kind === 'free');
ok('Electronic existing, Electrical is free', status('Electrical Engineering', [{ name: 'Electronic Engineering', short: 'ELE' }]).kind === 'free');
ok('Computer Eng vs existing Electronic and Computer -> overlap', status('Computer Engineering', [{ name: 'Electronic and Computer Engineering', short: 'ECE' }]).kind === 'overlap');
ok('Electronic and Computer vs existing Computer -> overlap', status('Electronic and Computer Engineering', [{ name: 'Computer Engineering', short: 'CPE' }]).kind === 'overlap');
ok('nothing added -> free', status('Mechanical Engineering', []).kind === 'free');
// codes are checked school-wide, not only inside this faculty
const school = [{ name: 'Mass Communication', short: 'MAC' }];
ok('same code in another faculty -> short', status('Mass Communication', [], school).kind === 'short' || status('Mass Communication', [], school).kind === 'taken');
const sociology = C.COMMON_FACULTIES.find((f) => f.id === 'social')!.departments.find((x) => x.name === 'Sociology')!;
ok('free name but code used elsewhere -> short', C.classifyDepartmentOptions([sociology], [], [{ name: 'Social Work', short: 'SOC' }])[0].kind === 'short');
ok('suggestFreeShort keeps free code', C.suggestFreeShort('soc', [{ short: 'MAC' }]) === 'SOC');
ok('suggestFreeShort adds number', C.suggestFreeShort('SOC', [{ short: 'soc' }]) === 'SOC2');
ok('suggestFreeShort skips used numbers', C.suggestFreeShort('SOC', [{ short: 'SOC' }, { short: 'SOC2' }]) === 'SOC3');
ok('free short, different code untouched', C.suggestFreeShort('CVE', [{ short: 'MEE' }]) === 'CVE');
ok('short clash uses school-wide list', C.checkDepartmentConflict('Space Studies', [], 'mac', school)?.level === 'short');
ok('engineering notes present', Boolean(C.COMMON_FACULTIES.find((f) => f.id === 'engineering')!.departments.find((x) => x.name === 'Electronic Engineering')?.note));

// --- "Did you mean" suggestions
const sim = C.findSimilarNames;
const mech = [{ name: 'Mechanical Engineering', short: 'MEE' }, { name: 'Civil Engineering', short: 'CVE' }, { name: 'Electrical Engineering', short: 'EEE' }, { name: 'Electronic Engineering', short: 'ELE' }];
ok('typo Civl finds Civil', sim('Civl Engineering', mech)[0]?.name === 'Civil Engineering');
ok('partial Mechanic finds Mechanical', sim('Mechanic', mech)[0]?.name === 'Mechanical Engineering');
ok('Mechatronics does NOT suggest Mechanical', sim('Mechatronics Engineering', mech).length === 0);
ok('Engineering alone suggests nothing by itself being generic', sim('Space Engineering', mech).length === 0);
ok('spelling variant is same', sim('Electronic and Electrical Engineering', [{ name: 'Electrical and Electronics Engineering' }])[0]?.reason === 'same');
ok('overlap flagged', sim('Electrical and Electronics Engineering', mech)[0]?.reason === 'overlap');
ok('code typed finds department', sim('mee', mech)[0]?.name === 'Mechanical Engineering');
ok('Electrical does not suggest Electronic', !sim('Electrical Engineering', mech).some((m) => m.name === 'Electronic Engineering'));
ok('best first', sim('Electrical Engineering', mech)[0]?.reason === 'same');
ok('short query empty', sim('a', mech).length === 0);
ok('limit respected', sim('Engineering', mech, 2).length <= 2);
ok('no candidates', sim('Civil Engineering', []).length === 0);

const problems = C.catalogProblems();
ok('catalog has no problems', problems.length === 0, problems);
console.log(`${pass} passed, ${fail} failed`);
if (fail > 0) throw new Error(`${fail} catalog check(s) failed`);