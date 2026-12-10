/**
 * Course code + course title helpers for Results.
 *
 * Storage stays exactly as it is today, so no migration and no changes to ResultCard:
 *   result_sheets.course_code = "EEE 301"
 *   result_sheets.title       = "EEE 301 · Circuit Theory II"   (code, then name)
 * The forms now ask for the two parts separately and build the title from them, so
 * "eee301", "EEE 301" and "Eee  301" all end up as the same "EEE 301". That also makes
 * the duplicate check (which compares the title) reliable.
 */

export const COURSE_NAME_MAX = 120; // 20 (code) + 3 (" · ") + 120 stays under the 160 title limit

const COURSE_CODE_PATTERN = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9][A-Z0-9 ./-]{1,18}[A-Z0-9]$/;

/** "eee301" -> "EEE 301", "mth  305a" -> "MTH 305A". Anything unusual is just trimmed and upper-cased. */
export function normalizeCourseCode(input: string): string {
  const clean = input.toUpperCase().replace(/\s+/g, ' ').trim();
  const match = clean.match(/^([A-Z]{2,5})\s?(\d{2,4}[A-Z]?)$/);
  return match ? `${match[1]} ${match[2]}` : clean;
}

/** A code needs 3 to 20 characters with at least one letter and one digit. */
export function validCourseCode(code: string): boolean {
  return code.length >= 3 && code.length <= 20 && COURSE_CODE_PATTERN.test(code);
}

export function cleanCourseName(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

/** Builds the stored title: "EEE 301 · Circuit Theory II", or just one part when the other is empty. */
export function composeSheetTitle(code: string, name: string): string {
  return [code, name].filter(Boolean).join(' · ');
}

/** Reverse of composeSheetTitle, used to pre-fill the edit form. Also repairs older rows with no course_code. */
export function splitSheetTitle(title: string, courseCode?: string | null): { code: string; name: string } {
  const code = (courseCode || '').trim();
  if (code) {
    const rest = title.startsWith(code) ? title.slice(code.length).replace(/^[\s·\-–:]+/, '') : title;
    return { code, name: rest.trim() };
  }
  const [first, ...others] = title.split('·');
  return others.length
    ? { code: normalizeCourseCode(first), name: others.join('·').trim() }
    : { code: '', name: title.trim() };
}
