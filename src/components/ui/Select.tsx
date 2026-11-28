import type React from 'react';
import type { CSSProperties, SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string;
  error?: string;
  helperText?: string;
  options: SelectOption[];
  placeholder?: string;
  fullWidth?: boolean;
}

const Select: React.FC<SelectProps> = ({
  label,
  error,
  helperText,
  options,
  placeholder = 'Select an option',
  fullWidth = false,
  className = '',
  style,
  disabled,
  ...props
}) => {
  const theme = useThemeTokens();
  const baseStyles: CSSProperties = {
    background: theme.input,
    border: error 
      ? `1px solid ${theme.danger}`
      : `1px solid ${theme.inputBorder}`,
    color: theme.text,
    outline: 'none',
    transition: 'all 0.3s ease',
    appearance: 'none',
    opacity: disabled ? 0.5 : 1,
    cursor: disabled ? 'not-allowed' : 'pointer',
  };

  const handleFocus = (e: React.FocusEvent<HTMLSelectElement>) => {
    if (!error && !disabled) {
      e.target.style.borderColor = theme.primary;
      e.target.style.boxShadow = `0 0 20px ${theme.primary}40`;
    }
    props.onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLSelectElement>) => {
    if (!error) {
      e.target.style.borderColor = theme.inputBorder;
      e.target.style.boxShadow = 'none';
    }
    props.onBlur?.(e);
  };

  return (
    <div className={`${fullWidth ? 'w-full' : ''}`}>
      {label && (
        <label 
          className="block text-sm font-medium mb-2"
          style={{ color: error ? theme.danger : theme.text }}
        >
          {label}
          {props.required && <span style={{ color: theme.primary }}> *</span>}
        </label>
      )}

      <div className="relative">
        <select
          {...props}
          disabled={disabled}
          className={`w-full px-4 py-3 pr-10 rounded-xl ${className}`}
          style={{ ...baseStyles, ...style }}
          onFocus={handleFocus}
          onBlur={handleBlur}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              style={{
                background: theme.input,
                color: theme.text,
              }}
            >
              {option.label}
            </option>
          ))}
        </select>

        <div
          className="absolute right-4 top-1/2 transform -translate-y-1/2 pointer-events-none"
          style={{ color: theme.textSec }}
        >
          <ChevronDown size={20} />
        </div>
      </div>

      {error && (
        <p className="text-xs mt-2" style={{ color: theme.danger }}>
          {error}
        </p>
      )}

      {!error && helperText && (
        <p className="text-xs mt-2" style={{ color: theme.textSec }}>
          {helperText}
        </p>
      )}
    </div>
  );
};

export default Select;
