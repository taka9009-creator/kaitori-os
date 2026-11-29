import React, { useEffect, useState } from 'react';
import { formatNumber, parseMoneyInput, parseOptionalMoneyInput } from '../../utils/format';

interface CurrencyInputProps {
  id?: string;
  value: number | null;
  onChange: (value: number) => void;
  onChangeNullable?: (value: number | null) => void;
  allowEmpty?: boolean;
  inputMode?: 'numeric' | 'decimal';
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

/**
 * 全角数字・カンマ・円記号混入でも壊れずに数値化できる金額入力コンポーネント。
 * フォーカスアウト時に3桁カンマ区切りに整形し、右端に「円」単位を表示する。
 */
export function CurrencyInput({
  id,
  value,
  onChange,
  onChangeNullable,
  allowEmpty = false,
  inputMode = 'numeric',
  placeholder = '0',
  className = '',
  inputClassName = '',
  disabled = false,
  'aria-label': ariaLabel,
}: CurrencyInputProps) {
  const formatDisplay = (v: number | null): string => {
    if (v === null) return '';
    return formatNumber(v);
  };

  const [text, setText] = useState<string>(() => formatDisplay(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setText(formatDisplay(value));
    }
  }, [value, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextText = e.target.value;
    setText(nextText);
    if (allowEmpty && onChangeNullable) {
      const parsedNullable = parseOptionalMoneyInput(nextText);
      onChangeNullable(parsedNullable);
      onChange(parsedNullable ?? 0);
    } else {
      onChange(parseMoneyInput(nextText));
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    e.currentTarget.select();
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (allowEmpty) {
      const parsed = parseOptionalMoneyInput(text);
      setText(parsed === null ? '' : formatNumber(parsed));
    } else {
      const parsed = parseMoneyInput(text);
      setText(formatNumber(parsed));
    }
  };

  return (
    <div className={`relative flex items-center ${className}`}>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        value={text}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3 pr-9 text-right text-slate-900 tabular-nums transition-colors focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 disabled:bg-slate-100 disabled:text-slate-500 ${inputClassName}`}
      />
      <span className="pointer-events-none absolute right-3 text-sm font-medium text-slate-500">
        円
      </span>
    </div>
  );
}
