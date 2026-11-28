import type React from 'react';
import type { CSSProperties, InputHTMLAttributes, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
  error?: string;
  helperText?: string;
}

const Checkbox: React.FC<CheckboxProps> = ({
  label,
  error,
  helperText,
  className = '',
  checked,
  disabled,
  ...props
}) => {
  const theme = useThemeTokens();
  const checkboxStyles: CSSProperties = {
    width: '20px',
    height: '20px',
    borderRadius: '6px',
    border: error 
      ? `2px solid ${theme.danger}`
      : `2px solid ${checked ? theme.primary : theme.inputBorder}`,
    background: checked 
      ? theme.primary
      : theme.input,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    transition: 'all 0.3s ease',
  };

  return (
    <div>
      <label className={`flex items-start gap-3 cursor-pointer ${className}`}>
        <div className="relative shrink-0 mt-0.5">
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            {...props}
            className="sr-only"
          />
          <div style={checkboxStyles}>
            {checked && (
              <Check 
                size={14} 
                style={{ color: theme.isLight ? theme.text : '#FFFFFF' }}
                strokeWidth={3}
              />
            )}
          </div>
        </div>

        {label && (
          <span 
            className="text-sm flex-1"
            style={{ 
              color: error ? theme.danger : theme.text,
              opacity: disabled ? 0.5 : 1,
            }}
          >
            {label}
          </span>
        )}
      </label>

      {error && (
        <p className="text-xs mt-2 ml-8" style={{ color: theme.danger }}>
          {error}
        </p>
      )}

      {!error && helperText && (
        <p className="text-xs mt-2 ml-8" style={{ color: theme.textSec }}>
          {helperText}
        </p>
      )}
    </div>
  );
};

export default Checkbox;
