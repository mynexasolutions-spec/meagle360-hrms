import { EditorContent } from '@tiptap/react';
import { LetterHeader, LetterFooter, LetterSignature, AcceptanceBlock } from './LetterShell';
import { LetterValuesContext } from './LetterEditor';
import './letters.css';

// One A4 page: shared letterhead + footer, the template's layout in between.
// The editable body is the Tiptap editor; everything else is filled from data.
//
// template: { id, layout: 'sidebar' | 'classic', kicker, sidebarTitle,
//   sidebarRows: [[label, fieldKey]], closing, acceptance, footer }
// acceptanceName: shown under the "Accepted & Acknowledged" line when template.acceptance
// onFieldClick(key, rect): clicking data on the page opens the studio's popup
//   for that field ('__title' for the letter title).
export default function LetterDocument({
  template,
  themeVars,
  brand,
  values,
  editor,
  title,
  signatureUrl,
  acceptanceName,
  onFieldClick,
  pageRef,
}) {
  const body = <EditorContent editor={editor} className="lt-editor" />;
  const variant = template.layout === 'classic' ? 'classic' : 'modern';

  // Props that make an element open the popup for `key`.
  const click = (key) =>
    onFieldClick
      ? {
          className: 'lt-clickable',
          role: 'button',
          tabIndex: 0,
          onClick: (e) => onFieldClick(key, e.currentTarget.getBoundingClientRect()),
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onFieldClick(key, e.currentTarget.getBoundingClientRect());
            }
          },
        }
      : {};
  const withClass = (props, cls) => ({ ...props, className: [cls, props.className].filter(Boolean).join(' ') });

  const signatures = (
    <div className={`lt-sign-row${template.acceptance ? ' lt-sign-row-dual' : ''}`}>
      <div {...click('signatory_name')}>
        <LetterSignature
          variant={variant}
          closing={template.closing}
          signatureUrl={signatureUrl}
          name={values.signatory_name}
          role={values.signatory_role}
          company={variant === 'modern' ? values.company_name : undefined}
        />
      </div>
      {template.acceptance && <AcceptanceBlock variant={variant} name={acceptanceName} />}
    </div>
  );

  return (
    <LetterValuesContext.Provider value={{ values, onFieldClick }}>
      <div id="letter-print-page" ref={pageRef} className={`lt-page lt-tpl-${template.layout}`} style={themeVars}>
        <LetterHeader brand={brand} />

        <div className="lt-body">
          {template.layout === 'sidebar' && (
            <>
              <div className="lt-title-row">
                <div>
                  <h1 {...withClass(click('__title'), 'lt-h1')}>{title}</h1>
                  <div className="lt-h1-underline" />
                </div>
                <div className="lt-refdate">
                  {values.ref_no && (
                    <div>
                      Ref No: <span {...withClass(click('ref_no'), 'lt-ref')}>{values.ref_no}</span>
                    </div>
                  )}
                  <div>
                    Date: <strong {...click('letter_date')}>{values.letter_date}</strong>
                  </div>
                </div>
              </div>
              {template.kicker && <div className="lt-concern">{template.kicker}</div>}
              <div className="lt-split">
                <div className="lt-sidebar">
                  <div className="lt-sidebar-head">{template.sidebarTitle}</div>
                  <div className="lt-sidebar-underline" />
                  {template.sidebarRows
                    .filter(([, key]) => values[key])
                    .map(([label, key]) => (
                      <div key={key} {...withClass(click(key), 'lt-sidebar-row')}>
                        <div className="lt-sidebar-label">{label}</div>
                        <div className="lt-sidebar-value">{values[key]}</div>
                      </div>
                    ))}
                </div>
                <div className="lt-main">{body}</div>
              </div>
              {signatures}
            </>
          )}

          {template.layout === 'standard' && (
            <>
              <h1 {...withClass(click('__title'), 'lt-std-title')}>{title}</h1>
              <div className="lt-std-row">
                <div className="lt-std-company">
                  <div className="lt-std-strong" {...click('company_name')}>{values.company_name}</div>
                  {(values.work_location || brand.address) && <div>{values.work_location || brand.address}</div>}
                  {(brand.email || brand.phone) && <div>{[brand.email, brand.phone].filter(Boolean).join(' | ')}</div>}
                </div>
                <div className="lt-std-date">
                  {values.ref_no && (
                    <div>
                      Ref No: <span {...withClass(click('ref_no'), 'lt-ref')}>{values.ref_no}</span>
                    </div>
                  )}
                  <strong {...click('letter_date')}>{values.letter_date}</strong>
                </div>
              </div>
              <div className="lt-std-meta">
                <div {...withClass(click('candidate_name'), 'lt-std-candidate')}>{values.candidate_name}</div>
                {values.candidate_address && (
                  <div {...withClass(click('candidate_address'), 'lt-std-address')}>{values.candidate_address}</div>
                )}
                <div className="lt-std-subject">
                  Subject: Job Offer for <span {...click('designation')}>{values.designation}</span>
                </div>
              </div>
              {body}
              {signatures}
            </>
          )}

          {template.layout === 'classic' && (
            <>
              <div className="lt-classic-meta">
                <span>
                  Ref. <span {...withClass(click('ref_no'), 'lt-mono')}>{values.ref_no}</span>
                </span>
                <span {...click('letter_date')}>{values.letter_date}</span>
              </div>
              <h1 {...withClass(click('__title'), 'lt-classic-title')}>{title}</h1>
              {body}
              {signatures}
            </>
          )}
        </div>

        <LetterFooter brand={brand} variant={template.footer} />
      </div>
    </LetterValuesContext.Provider>
  );
}
