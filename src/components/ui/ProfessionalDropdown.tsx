import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface DropdownOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  description?: string;
  disabled?: boolean;
  /** Small status pill on the right of the row (e.g. "Added", "Overlaps"). */
  badge?: { label: string; tone?: 'muted' | 'warn' };
}

interface ProfessionalDropdownProps {
  options: DropdownOption[];
  value: string | string[];
  onChange: (value: string | string[]) => void;
  placeholder?: string;
  label?: string;
  multiple?: boolean;
  searchable?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
  variant?: 'default' | 'filled' | 'outlined';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  maxHeight?: number;
  clearable?: boolean;
}

export default function ProfessionalDropdown({
  options,
  value,
  onChange,
  placeholder = 'Select an option',
  label,
  multiple = false,
  searchable = false,
  disabled = false,
  error,
  helperText,
  icon,
  variant = 'default',
  size = 'md',
  className = '',
  maxHeight = 280,
  clearable = false,
}: ProfessionalDropdownProps) {
  const theme = useThemeTokens();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuRect, setMenuRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Close on outside click — checks both the trigger/wrapper AND the
  // portaled menu, since the menu renders at document.body and is no
  // longer a DOM descendant of dropdownRef once portaled.
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideTrigger = dropdownRef.current?.contains(target);
      const insideMenu = menuRef.current?.contains(target);
      if (!insideTrigger && !insideMenu) {
        setIsOpen(false);
        setSearchQuery('');
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input when opened
  useEffect(() => {
    if (isOpen && searchable && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 100);
    }
  }, [isOpen, searchable]);

  // Recompute the trigger's viewport position whenever the menu opens,
  // and keep it in sync on scroll/resize while open. Since the panel
  // now renders in a portal at document.body, it can no longer rely on
  // a positioned ancestor for placement and must track the trigger's
  // real screen position manually. This is what makes the menu immune
  // to being painted-over by later siblings (e.g. cards in a list
  // below the form) regardless of how many nested stacking contexts
  // sit between this component and the page root.
  useEffect(() => {
    if (!isOpen || !triggerRef.current) return;
    const updateRect = () => {
      const r = triggerRef.current?.getBoundingClientRect();
      if (r) setMenuRect({ top: r.bottom + window.scrollY + 8, left: r.left + window.scrollX, width: r.width });
    };
    updateRect();
    window.addEventListener('scroll', updateRect, true);
    window.addEventListener('resize', updateRect);
    return () => {
      window.removeEventListener('scroll', updateRect, true);
      window.removeEventListener('resize', updateRect);
    };
  }, [isOpen]);

  const getFilteredOptions = useCallback(() => {
    if (!searchQuery) return options;
    return options.filter(opt =>
      opt.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      opt.description?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [searchQuery, options]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const filteredOptions = getFilteredOptions();
      
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setHighlightedIndex(prev => 
            prev < filteredOptions.length - 1 ? prev + 1 : 0
          );
          break;
        case 'ArrowUp':
          e.preventDefault();
          setHighlightedIndex(prev => 
            prev > 0 ? prev - 1 : filteredOptions.length - 1
          );
          break;
        case 'Enter':
          e.preventDefault();
          if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
            const selectedValue = filteredOptions[highlightedIndex].value;
            if (multiple) {
              const currentValues = Array.isArray(value) ? value : [];
              if (currentValues.includes(selectedValue)) {
                onChange(currentValues.filter(v => v !== selectedValue));
              } else {
                onChange([...currentValues, selectedValue]);
              }
            } else {
              onChange(selectedValue);
              setIsOpen(false);
              setSearchQuery('');
            }
          }
          break;
        case 'Escape':
          setIsOpen(false);
          setSearchQuery('');
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, highlightedIndex, getFilteredOptions, multiple, value, onChange]);

  const handleSelect = (optionValue: string) => {
    if (multiple) {
      const currentValues = Array.isArray(value) ? value : [];
      if (currentValues.includes(optionValue)) {
        onChange(currentValues.filter(v => v !== optionValue));
      } else {
        onChange([...currentValues, optionValue]);
      }
    } else {
      onChange(optionValue);
      setIsOpen(false);
      setSearchQuery('');
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(multiple ? [] : '');
  };

  const getDisplayValue = (): string => {
    if (multiple) {
      const values = Array.isArray(value) ? value : [];
      if (values.length === 0) return '';
      if (values.length === 1) {
        const opt = options.find(o => o.value === values[0]);
        return opt?.label || values[0];
      }
      return `${values.length} selected`;
    }
    const opt = options.find(o => o.value === value);
    return opt?.label || '';
  };

  const isSelected = (optionValue: string): boolean => {
    if (multiple) {
      return Array.isArray(value) && value.includes(optionValue);
    }
    return value === optionValue;
  };

  const hasValue = multiple 
    ? Array.isArray(value) && value.length > 0 
    : Boolean(value);

  // Size styles
  const sizeStyles = {
    sm: { padding: 'py-1.5 px-3', text: 'text-sm', iconSize: 'w-4 h-4' },
    md: { padding: 'py-2.5 px-4', text: 'text-base', iconSize: 'w-5 h-5' },
    lg: { padding: 'py-3.5 px-5', text: 'text-lg', iconSize: 'w-6 h-6' },
  };

  // Variant styles
  const variantStyles = {
    default: {
      base: 'border',
      focus: 'focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20',
      style: { background: theme.overlay, borderColor: theme.inputBorder },
    },
    filled: {
      base: 'border border-transparent',
      focus: 'focus-within:ring-2 focus-within:ring-orange-500/20',
      style: { background: theme.cardHover, borderColor: 'transparent' },
    },
    outlined: {
      base: 'border-2',
      focus: 'focus-within:border-orange-500',
      style: { background: 'transparent', borderColor: theme.inputBorder },
    },
  };

  const currentSize = sizeStyles[size];
  const currentVariant = variantStyles[variant];
  const filteredOptions = getFilteredOptions();

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* Label */}
      {label && (
        <label className="block text-sm font-medium mb-2" style={{ color: theme.text }}>
          {label}
        </label>
      )}

      {/* Trigger Button */}
      <motion.button
        ref={triggerRef}
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        whileTap={{ scale: disabled ? 1 : 0.99 }}
        className={`
          w-full flex items-center justify-between gap-3 rounded-xl
          transition-all duration-200 cursor-pointer
          ${currentSize.padding} ${currentSize.text}
          ${currentVariant.base} ${currentVariant.focus}
          ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
          ${error ? 'border-red-500 focus-within:border-red-500 focus-within:ring-red-500/20' : ''}
          ${isOpen ? 'ring-2 ring-orange-500/20 border-orange-500' : ''}
        `}
        style={{ ...currentVariant.style, color: hasValue ? theme.text : theme.textTer }}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {icon && (
            <span className={`${currentSize.iconSize} shrink-0`} style={{ color: theme.primary }}>
              {icon}
            </span>
          )}
          <span className="truncate">
            {hasValue ? getDisplayValue() : placeholder}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {clearable && hasValue && !disabled && (
            <motion.span
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              onClick={handleClear}
              className="p-1 rounded-full transition-colors"
              style={{ color: theme.textSec }}
            >
              <X className="w-4 h-4" />
            </motion.span>
          )}
          <motion.span
            animate={{ rotate: isOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            <ChevronDown className="w-5 h-5" style={{ color: theme.textSec }} />
          </motion.span>
        </div>
      </motion.button>

      {/* Dropdown Menu — portaled to document.body so it always paints
          above sibling content (cards, lists, buttons below it) no
          matter how deeply nested this component is, or how many
          intermediate stacking contexts (transforms from framer-motion,
          z-index islands from surrounding layout) sit between this
          trigger and the page root. Position is computed from the
          trigger's real getBoundingClientRect() and kept in sync on
          scroll/resize while open, since a portaled element can no
          longer anchor to a positioned ancestor via plain CSS. */}
      {isOpen && menuRect && createPortal(
        <AnimatePresence>
          <motion.div
            ref={menuRef}
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="rounded-xl overflow-hidden shadow-2xl"
            style={{
              position: 'absolute',
              top: menuRect.top,
              left: menuRect.left,
              width: menuRect.width,
              zIndex: 9999,
              background: theme.isLight ? '#FFFFFF' : '#1A0E09',
              color: theme.text,
              border: `1px solid ${theme.inputBorder}`,
              boxShadow: theme.shadowLg,
            }}
          >
            {/* Search Input */}
            {searchable && (
              <div className="p-3" style={{ borderBottom: `1px solid ${theme.divider}` }}>
                <div className="relative">
                  <Search 
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" 
                    style={{ color: theme.textSec }}
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    placeholder="Search..."
                    className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border placeholder:opacity-60 focus:outline-none focus:border-orange-500/50"
                    style={{
                      background: theme.input,
                      borderColor: theme.inputBorder,
                      color: theme.text,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Options List */}
            <div 
              className="overflow-y-auto custom-scrollbar"
              style={{ maxHeight }}
            >
              {filteredOptions.length === 0 ? (
                <div className="py-8 text-center" style={{ color: theme.textSec }}>
                  <p className="text-sm">No options found</p>
                </div>
              ) : (
                filteredOptions.map((option, index) => (
                  <motion.button
                    key={option.value}
                    type="button"
                    onClick={() => !option.disabled && handleSelect(option.value)}
                    disabled={option.disabled}
                    whileHover={{ backgroundColor: theme.overlay }}
                    className={`
                      w-full flex items-center gap-3 px-4 py-3 text-left transition-colors
                      ${option.disabled ? (option.badge ? 'cursor-not-allowed' : 'opacity-40 cursor-not-allowed') : 'cursor-pointer'}
                    `}
                    style={{
                      background: isSelected(option.value)
                        ? theme.primarySoft
                        : highlightedIndex === index
                          ? theme.overlay
                          : 'transparent',
                      borderBottom: index < filteredOptions.length - 1 ? `1px solid ${theme.divider}` : 'none',
                    }}
                  >
                    {/* Selection indicator */}
                    <div 
                      className={`
                        w-5 h-5 rounded-md flex items-center justify-center shrink-0
                        transition-all duration-200
                        ${isSelected(option.value) 
                          ? 'bg-orange-500 text-white' 
                          : 'border'
                        }
                      `}
                      style={isSelected(option.value) ? undefined : { borderColor: theme.inputBorder }}
                    >
                      {isSelected(option.value) && <Check className="w-3.5 h-3.5" />}
                    </div>

                    {/* Option icon */}
                    {option.icon && (
                      <span className="w-5 h-5 shrink-0" style={{ color: theme.primary }}>
                        {option.icon}
                      </span>
                    )}

                    {/* Option content */}
                    <div className="flex-1 min-w-0" style={{ opacity: option.disabled && option.badge ? 0.6 : 1 }}>
                      <p className="truncate font-medium" style={{ color: isSelected(option.value) ? theme.primary : theme.text }}>
                        {option.label}
                      </p>
                      {option.description && (
                        <p className="text-xs truncate mt-0.5" style={{ color: theme.textSec }}>
                          {option.description}
                        </p>
                      )}
                    </div>

                    {/* Status pill (Added / Overlaps / Code in use) */}
                    {option.badge && (
                      <span
                        className="shrink-0 text-[11px] font-semibold px-2 py-1 rounded-full whitespace-nowrap"
                        style={{
                          background: option.badge.tone === 'warn' ? `${theme.amber}22` : theme.overlay,
                          color: option.badge.tone === 'warn'
                            ? (theme.isLight ? '#8A4B00' : theme.amber)
                            : theme.textSec,
                          border: `1px solid ${option.badge.tone === 'warn' ? `${theme.amber}50` : theme.inputBorder}`,
                        }}
                      >
                        {option.badge.label}
                      </span>
                    )}
                  </motion.button>
                ))
              )}
            </div>

            {/* Multi-select footer */}
            {multiple && filteredOptions.length > 0 && (
              <div
                className="px-4 py-3 border-t flex items-center justify-between"
                style={{ background: theme.cardHover, borderColor: theme.divider }}
              >
                <span className="text-sm" style={{ color: theme.textSec }}>
                  {Array.isArray(value) ? value.length : 0} of {options.length} selected
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onChange(options.filter(o => !o.disabled).map(o => o.value))}
                    className="text-xs px-3 py-1 rounded-lg transition-colors"
                    style={{ background: theme.overlay, color: theme.text }}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="text-xs px-3 py-1 rounded-lg transition-colors"
                    style={{ background: theme.overlay, color: theme.textSec }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>,
        document.body
      )}

      {/* Helper/Error Text */}
      {(error || helperText) && (
        <p className="mt-2 text-sm" style={{ color: error ? theme.danger : theme.textSec }}>
          {error || helperText}
        </p>
      )}
    </div>
  );
}