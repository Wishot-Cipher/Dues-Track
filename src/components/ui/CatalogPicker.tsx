import ProfessionalDropdown from '@/components/ui/ProfessionalDropdown';

export const CUSTOM_OPTION = '__custom__';

interface CatalogPickerProps {
  options: { name: string; short: string }[];
  /** Currently chosen name (empty = nothing chosen). */
  value: string;
  /** True once the user chose "Other" and is typing their own. */
  custom: boolean;
  /** Names that already exist; they are shown but not selectable. */
  taken?: string[];
  placeholder: string;
  onPick: (choice: { name: string; short: string } | null) => void;
  onCustom: () => void;
}

/** Dropdown of suggestions plus an "Other (type my own)" escape hatch. */
export default function CatalogPicker({ options, value, custom, taken = [], placeholder, onPick, onCustom }: CatalogPickerProps) {
  const takenSet = new Set(taken.map((n) => n.trim().toLowerCase()));
  return (
    <ProfessionalDropdown
      value={custom ? CUSTOM_OPTION : value}
      searchable
      placeholder={placeholder}
      onChange={(next) => {
        const v = String(next);
        if (v === CUSTOM_OPTION) { onCustom(); return; }
        const hit = options.find((o) => o.name === v);
        onPick(hit ?? null);
      }}
      options={[
        ...options.map((o) => ({
          value: o.name,
          label: o.name,
          description: takenSet.has(o.name.toLowerCase()) ? 'Already added' : o.short,
          disabled: takenSet.has(o.name.toLowerCase()),
        })),
        { value: CUSTOM_OPTION, label: 'Other (type my own)', description: "Can't find yours? Add it yourself" },
      ]}
    />
  );
}
