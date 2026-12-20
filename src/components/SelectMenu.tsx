import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectMenuOption {
  value: string;
  label: string;
}

export interface SelectMenuGroup {
  label?: string;
  options: SelectMenuOption[];
}

interface SelectMenuProps {
  value: string;
  options?: SelectMenuOption[];
  groups?: SelectMenuGroup[];
  onChange: (value: string) => void;
  ariaLabel: string;
  title?: string;
  className?: string;
  icon?: ReactNode;
  disabled?: boolean;
  variant?: 'map' | 'sidebar';
}

export function SelectMenu({
  value,
  options,
  groups,
  onChange,
  ariaLabel,
  title,
  className,
  icon,
  disabled = false,
  variant = 'map',
}: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const [floatStyle, setFloatStyle] = useState<CSSProperties | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const listId = useId();
  const flatOptions = groups ? groups.flatMap((group) => group.options) : (options ?? []);
  const selected = flatOptions.find((option) => option.value === value) ?? flatOptions[0];
  const isSidebar = variant === 'sidebar';

  const updateFloatPosition = useCallback(() => {
    if (!isSidebar || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 8;
    const width = Math.min(Math.max(rect.width, 200), viewportW - margin * 2);
    let left = rect.left;
    if (left + width > viewportW - margin) left = viewportW - margin - width;
    left = Math.max(margin, left);
    const below = viewportH - rect.bottom - gap - margin;
    const above = rect.top - gap - margin;
    const openUp = below < 200 && above > below;
    const available = openUp ? above : below;
    setFloatStyle({
      left,
      width,
      maxHeight: Math.min(320, Math.max(160, available)),
      ...(openUp ? { bottom: viewportH - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }, [isSidebar]);

  useLayoutEffect(() => {
    if (!open || !isSidebar) {
      setFloatStyle(null);
      return;
    }
    updateFloatPosition();
    window.addEventListener('resize', updateFloatPosition);
    window.addEventListener('scroll', updateFloatPosition, true);
    return () => {
      window.removeEventListener('resize', updateFloatPosition);
      window.removeEventListener('scroll', updateFloatPosition, true);
    };
  }, [open, isSidebar, updateFloatPosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Close only the menu; do not also close the sidebar or detail sheet.
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const current =
      listRef.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ??
      listRef.current?.querySelector<HTMLElement>('[role="option"]');
    current?.focus();
  }, [open]);

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const renderOption = (option: SelectMenuOption) => {
    const isSelected = option.value === value;
    return (
      <li key={option.value} role="none">
        <button
          type="button"
          role="option"
          aria-selected={isSelected}
          className={`select-menu-option${isSelected ? ' is-selected' : ''}`}
          onClick={() => choose(option.value)}
          tabIndex={isSelected ? 0 : -1}
        >
          <span>{option.label}</span>
          {isSelected && <Check size={14} aria-hidden="true" />}
        </button>
      </li>
    );
  };

  const menu = open ? (
    <ul
      ref={listRef}
      id={listId}
      className={`select-menu-list${isSidebar ? ' select-menu-list-floating' : ''}`}
      style={isSidebar ? (floatStyle ?? undefined) : undefined}
      role="listbox"
      aria-label={ariaLabel}
      onKeyDown={onListKeyDown}
    >
      {groups
        ? groups.map((group, groupIndex) => (
            <Fragment key={`${group.label ?? 'group'}-${groupIndex}`}>
              {group.label && (
                <li className="select-menu-group-label" role="presentation">
                  {group.label}
                </li>
              )}
              {group.options.map(renderOption)}
            </Fragment>
          ))
        : (options ?? []).map(renderOption)}
    </ul>
  ) : null;

  const rootClassName = isSidebar
    ? `select-wrap select-menu${className ? ` ${className}` : ''}${value !== 'all' ? ' is-active' : ''}${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`
    : `map-route-filter select-menu${className ? ` ${className}` : ''}${value !== 'all' ? ' is-active' : ''}${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`;
  const triggerClassName = isSidebar ? 'select-menu-trigger' : 'map-route-filter-trigger';
  const valueClassName = isSidebar ? 'select-menu-value' : 'map-route-filter-value';
  const chevronClassName = isSidebar ? 'select-chevron' : 'map-route-filter-chevron';
  const chevronSize = isSidebar ? 12 : 12;

  return (
    <div ref={rootRef} className={rootClassName} title={title}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
      >
        {icon}
        <span className={valueClassName}>{selected?.label ?? ''}</span>
      </button>
      <ChevronDown size={chevronSize} className={chevronClassName} aria-hidden="true" />
      {isSidebar ? (menu ? createPortal(menu, document.body) : null) : menu}
    </div>
  );
}
