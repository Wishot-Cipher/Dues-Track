import ProfessionalDropdown from '@/components/ui/ProfessionalDropdown';
import { levelOptions } from '@/data/academicCatalog';

interface LevelPickerProps {
  value: string;
  years: number;
  onChange: (level: string) => void;
  onYearsChange: (years: number) => void;
  /** Levels that already have a class in this department; shown with a hint. */
  takenLevels?: string[];
}

/** Level (100L…) limited to the programme length, plus the programme length itself. */
export default function LevelPicker({ value, years, onChange, onYearsChange, takenLevels = [] }: LevelPickerProps) {
  const taken = new Set(takenLevels.map((l) => l.toUpperCase()));
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <p className="mb-1.5 text-xs font-semibold opacity-80">Class level</p>
        <ProfessionalDropdown
          value={value}
          onChange={(next) => onChange(String(next))}
          placeholder="Choose level"
          options={levelOptions(years).map((l) => ({ value: l, label: l, description: taken.has(l) ? 'A class exists' : undefined }))}
        />
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold opacity-80">Years of study</p>
        <ProfessionalDropdown
          value={String(years)}
          onChange={(next) => {
            const y = Number(next);
            onYearsChange(y);
            const n = /^([1-9])00L$/.exec(value);
            if (n && Number(n[1]) > y) onChange('');
          }}
          options={[3, 4, 5, 6, 7].map((y) => ({ value: String(y), label: `${y} years`, description: y === 5 ? 'Engineering, Law, Pharmacy…' : y === 6 ? 'Medicine, Dentistry, Vet' : undefined }))}
        />
      </div>
    </div>
  );
}
