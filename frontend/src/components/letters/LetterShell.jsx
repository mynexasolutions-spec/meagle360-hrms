import { MapPin, Globe, Mail, Phone } from 'lucide-react';

// Letterhead shared by every letter template (relieving now, offer letter next).
// brand: { logo, name, tagline, address, website, email, phone, registeredAddress, cin }
export function LetterHeader({ brand }) {
  const contacts = [
    [MapPin, brand.address],
    [Globe, brand.website],
    [Mail, brand.email],
    [Phone, brand.phone],
  ].filter(([, v]) => v);

  return (
    <div className="lt-header">
      <div className="lt-header-band">
        <div className="lt-header-left">
          {brand.logo && (
            <div className="lt-logo-card">
              <img src={brand.logo} alt="" />
            </div>
          )}
          <div className="lt-brand">
            <div className="lt-brand-name">{brand.name}</div>
            {brand.tagline && <div className="lt-brand-tagline">{brand.tagline}</div>}
          </div>
        </div>
        {contacts.length > 0 && (
          <div className="lt-contacts">
            {contacts.map(([Icon, text]) => (
              <div className="lt-contact" key={text}>
                <Icon size={14} className="lt-contact-icon" />
                <span>{text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="lt-header-bar" />
    </div>
  );
}

// variant: 'simple' (one verification line) | 'registered' (HR division + regd. office)
export function LetterFooter({ brand, variant = 'simple' }) {
  const sep = <span className="lt-footer-sep">|</span>;
  const join = (parts) =>
    parts.filter(Boolean).flatMap((p, i) => (i ? [<span key={`s${i}`}>{sep}</span>, <span key={i}>{p}</span>] : [<span key={i}>{p}</span>]));

  return (
    <div className={`lt-footer lt-footer-${variant}`}>
      <div className="lt-footer-bar" />
      {variant === 'registered' ? (
        <div className="lt-footer-text">
          <div>Human Resources Division, {brand.name}</div>
          <div>
            {join([
              (brand.registeredAddress || brand.address) && `Regd. Office: ${brand.registeredAddress || brand.address}`,
              brand.cin && `CIN: ${brand.cin}`,
              brand.email,
              brand.website,
            ])}
          </div>
        </div>
      ) : (
        <div className="lt-footer-text">
          <div>{join([brand.email && `For verification, contact ${brand.email}`, brand.website])}</div>
        </div>
      )}
    </div>
  );
}

// Signature image from company settings, else the signatory's name in a script font.
export function LetterSignature({ signatureUrl, name, role, company, closing, variant = 'modern' }) {
  return (
    <div className={`lt-sign lt-sign-${variant}`}>
      {closing && <div className="lt-sign-closing">{closing}</div>}
      <div className="lt-sign-mark">
        {signatureUrl ? <img src={signatureUrl} alt="Signature" /> : <span className="lt-sign-script">{name}</span>}
      </div>
      <div className="lt-sign-line" />
      <div className="lt-sign-name">{name}</div>
      {role && <div className="lt-sign-role">{role}</div>}
      {company && <div className="lt-sign-role">{company}</div>}
    </div>
  );
}

// Blank signature line for the person accepting the letter (offer letters).
export function AcceptanceBlock({ name, variant = 'modern' }) {
  return (
    <div className={`lt-sign lt-sign-${variant} lt-accept`}>
      <div className="lt-sign-closing">Accepted &amp; Acknowledged</div>
      <div className="lt-sign-mark" />
      <div className="lt-sign-line" />
      <div className="lt-sign-name">{name}</div>
      <div className="lt-sign-role">Signature &amp; Date</div>
    </div>
  );
}
