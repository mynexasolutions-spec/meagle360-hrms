import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Expand,
  X as CloseIcon,
  LayoutTemplate,
  SlidersHorizontal,
  ChevronDown,
  Check,
} from 'lucide-react';
import { LetterToolbar } from './LetterEditor';
import { LETTER_THEMES } from './letterThemes';

const A4_HEIGHT = 1123;

// Below this width the studio grid (preview + form side by side) no longer
// fits, so the form goes under the preview. Measured on the grid itself, so it
// also works when the app sidebar is open on a laptop screen.
const STACK_BELOW = 900;

// Props for the studio's two-column grid: [ref, className].
export function useStudioGrid() {
  const ref = useRef(null);
  const [stacked, setStacked] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setStacked(el.clientWidth < STACK_BELOW));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, `studio-grid${stacked ? ' studio-grid-stacked' : ''}`];
}

export const secStyle = { background: '#f8fafc', padding: 16, borderRadius: 12, border: '1px solid #e2e8f0' };
export const secHeadStyle = { display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: '0.92rem', color: '#0f172a', marginBottom: 14 };

// A collapsible form section (collapses on phones only, see .studio-sec CSS).
export function StudioSection({ open, onToggle, icon: Icon, title, children }) {
  return (
    <div className={`studio-sec${open ? '' : ' closed'}`} style={secStyle}>
      <div className="studio-sec-head" onClick={onToggle} style={secHeadStyle}>
        <Icon size={17} style={{ color: '#2563eb' }} /> {title}
      </div>
      {children}
    </div>
  );
}

export function Field({ label, span, children }) {
  return (
    <div className="input-group" style={span ? { gridColumn: 'span 2' } : undefined}>
      <label className="input-label">{label}</label>
      {children}
    </div>
  );
}

// A section that starts closed on every screen size (for rarely changed fields).
export function MoreSection({ title, hint, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={secStyle}>
      <button type="button" className="lt-more-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <SlidersHorizontal size={17} style={{ color: '#2563eb' }} />
        <span style={{ flex: 1 }}>{title}</span>
        <ChevronDown size={17} style={{ color: '#64748b', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
      </button>
      {!open && hint && <p className="lt-more-hint">{hint}</p>}
      {open && <div style={{ marginTop: 14 }}>{children}</div>}
    </div>
  );
}

// "Draft saved at 10:42 · Discard changes" (auto-saved in this browser).
export function DraftStatus({ savedAt, onDiscard }) {
  if (!savedAt) {
    return <p className="lt-draft">Your changes are saved in this browser as you type.</p>;
  }
  const time = new Date(savedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <p className="lt-draft lt-draft-saved">
      <Check size={14} /> Draft saved · {time}
      <button type="button" onClick={onDiscard}>Discard changes</button>
    </p>
  );
}

// Where the letterhead and footer details come from.
export function SettingsNote() {
  return (
    <p className="lt-more-hint" style={{ gridColumn: '1 / -1', margin: 0 }}>
      Company name, logo, address, contact details, CIN and signature come from{' '}
      <Link to="/settings">Settings → Branding</Link>.
    </p>
  );
}

// Inputs of the field popup. input: { label, type, value, onChange(value), options: [{ value, label }] }
function PopoverInput({ input, autoFocus, onDone }) {
  const common = {
    className: 'input-field',
    value: input.value ?? '',
    autoFocus,
    onChange: (e) => input.onChange(e.target.value),
  };
  if (input.type === 'select') {
    return (
      <select {...common}>
        {input.options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    );
  }
  if (input.type === 'textarea') return <textarea rows={2} {...common} />;
  return (
    <input
      type={input.type || 'text'}
      {...common}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone();
      }}
    />
  );
}

// Small popup next to clicked data on the letter, to change the value behind it.
// popup: { key, rect } | null. config: { title, inputs, note } for popup.key.
export function FieldPopover({ popup, config, onClose }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!popup) return undefined;
    const openedAt = Date.now();
    const close = () => closeRef.current();
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    // Clicking a chip can scroll it into view; only scrolling afterwards closes.
    const onScroll = (e) => {
      if (ref.current?.contains(e.target) || Date.now() - openedAt < 400) return;
      close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [popup]);

  if (!popup || !config) return null;
  const width = 300;
  const left = Math.max(8, Math.min(popup.rect.left, window.innerWidth - width - 8));
  const placeAbove = popup.rect.bottom + 280 > window.innerHeight && popup.rect.top > 280;
  const position = placeAbove
    ? { bottom: window.innerHeight - popup.rect.top + 8 }
    : { top: popup.rect.bottom + 8 };

  return createPortal(
    <div ref={ref} className="lt-pop no-print" style={{ left, width, ...position }} role="dialog" aria-label={config.title}>
      <div className="lt-pop-title">{config.title}</div>
      {(config.inputs || []).map((input, i) => (
        <label key={input.label} className="lt-pop-field">
          <span>{input.label}</span>
          <PopoverInput input={input} autoFocus={i === 0} onDone={onClose} />
        </label>
      ))}
      {config.note && <div className="lt-pop-note">{config.note}</div>}
      <div className="lt-pop-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
      </div>
    </div>,
    document.body
  );
}

const zoomBtn = { background: 'none', border: 'none', cursor: 'pointer', padding: 2, display: 'flex', color: '#475569' };

// Left pane of a letter studio: zoom bar, formatting toolbar, warnings and
// the scaled, editable A4 page (children).
export function LetterPreviewPane({ pv, hidden, full, onToggleFull, label, editor, fields, onReset, missing, children }) {
  const overflows = pv.natural.h > A4_HEIGHT + 2;
  return (
    <div
      className={`studio-pane-preview lt-print-reset${hidden ? ' studio-pane-hidden' : ''}${full ? ' studio-preview-full' : ''}`}
      style={{
        background: '#f8fafc', borderRadius: 16, border: '1px solid #e2e8f0', padding: '16px 14px',
        boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.02)', position: 'sticky', top: 20,
      }}
    >
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, padding: '0 4px', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} style={{ color: '#2563eb' }} /> {label}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#ffffff', padding: '4px 8px', borderRadius: 8, border: '1px solid #cbd5e1' }}>
          <button type="button" onClick={pv.zoomOut} className="studio-zoom-btn" title="Zoom Out" style={zoomBtn}>
            <ZoomOut size={13} />
          </button>
          <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#334155', minWidth: 38, textAlign: 'center' }}>
            {Math.round(pv.zoom * 100)}%
          </span>
          <button type="button" onClick={pv.zoomIn} className="studio-zoom-btn" title="Zoom In" style={zoomBtn}>
            <ZoomIn size={13} />
          </button>
          <div style={{ width: 1, height: 12, background: '#cbd5e1', margin: '0 2px' }} />
          <button type="button" onClick={pv.fit} className="studio-zoom-btn" title="Fit"
            style={{ ...zoomBtn, borderRadius: 4, padding: '2px 5px', fontSize: '0.70rem', fontWeight: 700, alignItems: 'center', gap: 3 }}>
            <Maximize2 size={12} /> Fit
          </button>
          <button type="button" className="studio-expand-btn" onClick={onToggleFull} title={full ? 'Close fullscreen' : 'Fullscreen'}>
            {full ? <CloseIcon size={16} /> : <Expand size={15} />}
          </button>
        </div>
      </div>

      <LetterToolbar editor={editor} fields={fields} onReset={onReset} />

      {missing.length > 0 && (
        <div className="lt-notice lt-notice-warn no-print">
          No value yet for: <strong>{missing.join(', ')}</strong>. Fill these in on the right, or edit the text. Empty fields are left out when printing.
        </div>
      )}
      {overflows && (
        <div className="lt-notice lt-notice-warn no-print">
          The letter is longer than one A4 page. Shorten the text so the footer is not cut off when printing.
        </div>
      )}

      <div ref={pv.boxRef} className="studio-scale-box lt-print-reset"
        style={{ width: '100%', overflowX: 'auto', overflowY: 'hidden', touchAction: 'pan-x pan-y' }}>
        <div className="lt-print-reset" style={{ width: pv.natural.w * pv.zoom, height: pv.natural.h * pv.zoom + 8, margin: '0 auto' }}>
          <div ref={pv.innerRef} className="lt-print-reset"
            style={{ transform: `scale(${pv.zoom})`, transformOrigin: 'top left', transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)', width: 794 }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

// "Template & Colour" section of the form pane.
export function TemplatePicker({ open, onToggle, templates, studio }) {
  const { template, themeId, setThemeId, switchTemplate } = studio;
  return (
    <StudioSection open={open} onToggle={onToggle} icon={LayoutTemplate} title="Template & Colour">
      <div className="studio-fields" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14 }}>
        <div className="lt-tpl-cards">
          {templates.map((t) => (
            <button key={t.id} type="button" className={`lt-tpl-card${t.id === template.id ? ' active' : ''}`} onClick={() => switchTemplate(t.id)}>
              <span className="lt-tpl-card-name">{t.name}</span>
              <span className="lt-tpl-card-desc">{t.description}</span>
            </button>
          ))}
        </div>
        <div className="lt-themes" role="radiogroup" aria-label="Letter colour">
          {LETTER_THEMES.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={t.id === themeId} className={`lt-theme${t.id === themeId ? ' active' : ''}`} onClick={() => setThemeId(t.id)}>
              <span className="lt-theme-dots">
                {t.swatch.map((c) => <i key={c} style={{ background: c }} />)}
              </span>
              {t.name}
            </button>
          ))}
        </div>
      </div>
    </StudioSection>
  );
}
