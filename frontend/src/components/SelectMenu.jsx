import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

/**
 * Styled replacement for a native <select>. The list is rendered in a portal with
 * fixed positioning, so it is never clipped by a scrolling modal body, and it flips
 * above the trigger when there isn't room below.
 *
 * options: [{ value, label }]. A falsy-valued option (e.g. '') works as "none".
 */
export default function SelectMenu({ value, onChange, options, placeholder = 'Select', required = false }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const [active, setActive] = useState(-1);
  const triggerRef = useRef(null);
  const listRef = useRef(null);

  const selected = options.find((o) => o.value === value);
  const GAP = 6;

  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom - 12;
    const spaceAbove = r.top - 12;
    const want = Math.min(280, options.length * 42 + 12);
    const up = spaceBelow < want && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(280, up ? spaceAbove - GAP : spaceBelow - GAP));
    setPos({
      left: r.left,
      width: r.width,
      maxHeight,
      ...(up ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
    });
  };

  useLayoutEffect(() => {
    if (open) place();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || listRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onScrollOrResize = (e) => {
      if (listRef.current?.contains(e.target)) return;
      place();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the keyboard-highlighted row in view.
  useEffect(() => {
    if (open && active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const openMenu = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  const choose = (opt) => {
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (e) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // don't also close the surrounding modal
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className={`sm-trigger${open ? ' open' : ''}${selected && selected.value ? '' : ' placeholder'}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="sm-label">{selected && selected.value ? selected.label : (selected?.label || placeholder)}</span>
        <ChevronDown size={16} className="sm-chevron" />
      </button>
      {/* Keeps native "required" validation working with the custom control. */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          className="sm-required"
          value={value || ''}
          onChange={() => {}}
          required
          onFocus={() => triggerRef.current?.focus()}
        />
      )}
      {open && pos && createPortal(
        <ul ref={listRef} className="sm-list" role="listbox" style={pos}>
          {options.map((o, i) => {
            const isSel = o.value === value;
            return (
              <li
                key={String(o.value)}
                role="option"
                aria-selected={isSel}
                className={`sm-opt${isSel ? ' selected' : ''}${i === active ? ' active' : ''}${o.value ? '' : ' none'}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
              >
                <span>{o.label}</span>
                {isSel && o.value ? <Check size={15} /> : null}
              </li>
            );
          })}
        </ul>,
        document.body,
      )}
    </>
  );
}
