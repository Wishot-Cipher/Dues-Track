import ProfessionalDropdown from '@/components/ui/ProfessionalDropdown';
import { classifyDepartmentOptions, suggestFreeShort } from '@/data/academicCatalog';

export const CUSTOM_OPTION = '__custom__';

interface CatalogOption { name: string; short: string; note?: string }
interface ExistingDepartment { name: string; short?: string | null }

interface CatalogPickerProps {
  options: CatalogOption[];
  /** Currently chosen name (empty = nothing chosen). */
  value: string;
  /** True once the user chose "Other" and is typing their own. */
  custom: boolean;
  /**
   * Plain names that already exist (used for faculties). Matched by exact text only, so for departments pass
   * `existing` instead, which matches by meaning ("Electrical and Electronic" = "Electrical and Electronics").
   */
  taken?: string[];
  /** Departments already in this faculty. Turns on meaning-based matching and overlap warnings. */
  existing?: ExistingDepartment[];
  /** Every department in the whole school, so a code used in another faculty is caught too. Defaults to `existing`. */
  shortsInUse?: ExistingDepartment[];
  placeholder: string;
  onPick: (choice: { name: string; short: string } | null) => void;
  onCustom: () => void;
}

type Badge = { label: string; tone: 'muted' | 'warn' };
interface Row {
  o: CatalogOption;
  disabled: boolean;
  description: string;
  badge?: Badge;
  /** 0 = free, 1 = usable with a warning, 2 = already added. Used to sort. */
  rank: number;
}

/** Dropdown of suggestions plus an "Other (type my own)" escape hatch. */
export default function CatalogPicker({
  options, value, custom, taken = [], existing, shortsInUse, placeholder, onPick, onCustom,
}: CatalogPickerProps) {
  const takenSet = new Set(taken.map((n) => n.trim().toLowerCase()));
  const statuses = existing ? classifyDepartmentOptions(options, existing, shortsInUse) : null;
  const inUse = shortsInUse ?? existing;

  const rows: Row[] = options
    .map((o, index): Row => {
      const status = statuses?.[index];
      if (status?.kind === 'taken') {
        return { o, disabled: true, description: `Same as "${status.existing}"`, badge: { label: 'Added', tone: 'muted' }, rank: 2 };
      }
      if (status?.kind === 'overlap') {
        return { o, disabled: false, description: `${o.short} · overlaps "${status.existing}"`, badge: { label: 'Overlaps', tone: 'warn' }, rank: 1 };
      }
      if (status?.kind === 'short') {
        const code = inUse ? suggestFreeShort(o.short, inUse) : o.short;
        return { o, disabled: false, description: `Will use code ${code}`, badge: { label: 'Code in use', tone: 'warn' }, rank: 1 };
      }
      if (takenSet.has(o.name.toLowerCase())) {
        return { o, disabled: true, description: 'Already added', badge: { label: 'Added', tone: 'muted' }, rank: 2 };
      }
      return { o, disabled: false, description: o.note ? `${o.short} · ${o.note}` : o.short, rank: 0 };
    })
    // Free options first, already-added last. Original order is kept inside each group.
    .map((row, i) => ({ row, i }))
    .sort((a, b) => a.row.rank - b.row.rank || a.i - b.i)
    .map(({ row }) => row);

  return (
    <ProfessionalDropdown
      value={custom ? CUSTOM_OPTION : value}
      searchable
      placeholder={placeholder}
      onChange={(next) => {
        const v = String(next);
        if (v === CUSTOM_OPTION) { onCustom(); return; }
        const hit = options.find((o) => o.name === v);
        if (!hit) { onPick(null); return; }
        // A code another department already uses is swapped for a free variant, so the new department stays reachable.
        onPick({ name: hit.name, short: inUse ? suggestFreeShort(hit.short, inUse) : hit.short });
      }}
      options={[
        ...rows.map(({ o, disabled, description, badge }) => ({ value: o.name, label: o.name, description, disabled, badge })),
        { value: CUSTOM_OPTION, label: 'Other (type my own)', description: "Can't find yours? Add it yourself" },
      ]}
    />
  );
}