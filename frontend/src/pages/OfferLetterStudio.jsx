import { useState, useEffect, useMemo } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { getDepartments, getDesignations, getSites, getDirectory } from '../api/employees';
import { useAuth } from '../context/AuthContext';
import useLetterPreview from '../hooks/useLetterPreview';
import { StudioTabs, StudioPrintBar } from '../components/LetterStudioMobile';
import LetterDocument from '../components/letters/LetterDocument';
import { OFFER_TEMPLATES } from '../components/letters/offerTemplates';
import { OFFER_FIELDS, buildOfferValues } from '../components/letters/letterFields';
import {
  useLetterTemplates,
  useLetterhead,
  useMissingFields,
  useFieldPopup,
  useLetterDraft,
  bindInput,
  autoRefNo,
  printLetter,
} from '../components/letters/useLetterStudio';
import {
  LetterPreviewPane,
  TemplatePicker,
  StudioSection,
  MoreSection,
  SettingsNote,
  FieldPopover,
  useStudioGrid,
  DraftStatus,
  Field,
} from '../components/letters/LetterStudioParts';
import { FileText, User, Printer, ArrowLeft } from 'lucide-react';

const EMPLOYMENT_TYPES = [
  { value: 'full_time', label: 'Full-Time' },
  { value: 'fixed_term', label: 'Fixed-Term Contract' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'intern', label: 'Internship' },
];

const SALARY_FREQUENCIES = [
  { value: 'annual', label: 'Per year' },
  { value: 'monthly', label: 'Per month' },
  { value: 'hourly', label: 'Per hour' },
];

const isoDay = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86400000).toISOString().split('T')[0];

const findByName = (list, key, name) =>
  name ? list.find((x) => String(x[key] || '').toLowerCase() === String(name).toLowerCase()) : null;

export default function OfferLetterStudio() {
  const location = useLocation();
  const candidateState = location.state || {};
  const { user } = useAuth();

  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [sites, setSites] = useState([]);
  const [managers, setManagers] = useState([]);

  const pv = useLetterPreview(0.78);
  const [gridRef, gridClass] = useStudioGrid();
  const [mobileTab, setMobileTab] = useState('edit');
  const [previewFull, setPreviewFull] = useState(false);
  const [openSecs, setOpenSecs] = useState([true, true]);
  const toggleSec = (i) => setOpenSecs((o) => o.map((v, k) => (k === i ? !v : v)));

  const studio = useLetterTemplates(OFFER_TEMPLATES, 'letterStudio.offer');
  const { template, editor } = studio;

  // ── Letter data (the auto-filled fields) ───────────────────────────────────
  const initialForm = () => ({
    candidateName: candidateState.candidate_name || '',
    candidateAddress: candidateState.candidate_address || '',
    departmentId: '',
    designationId: '',
    managerId: '',
    siteId: '',
    employmentType: 'full_time',
    startDate: isoDay(0),
    endDate: '',
    salaryAmount: candidateState.ctc ? String(candidateState.ctc) : '',
    salaryFrequency: 'annual',
    bonusDetails: 'Performance-linked bonus as per company policy',
    otherBenefits: 'Health insurance, paid leaves and other standard company benefits',
    acceptanceDeadline: isoDay(30),
    hrContactName: user?.name || user?.full_name || '',
    hrContactEmail: user?.email || '',
    signatoryName: '',
    signatoryRole: 'HR Manager',
    letterDate: isoDay(0),
    refNo: '', // blank = generated
  });
  const [form, setForm] = useState(initialForm);
  // Auto-saved draft of the letter (this browser only): one per ATS
  // application, and one for letters started from the directory.
  const draftKey = user?.id ? `${user.id}.offer.${candidateState.application_id || 'new'}` : null;
  const draft = useLetterDraft(draftKey, studio, form);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    draft.touch();
  };
  const onInput = (e) => setField(e.target.name, e.target.value);

  const { company, brand } = useLetterhead((c) =>
    setForm((prev) => ({
      ...prev,
      signatoryName:
        draft.saved('signatoryName') ??
        (c.authorized_signatory_name || user?.name || user?.full_name || prev.signatoryName),
      hrContactEmail: prev.hrContactEmail || c.email || '',
    }))
  );

  // Pick up where HR left off.
  useEffect(() => {
    const saved = draft.load(draftKey);
    if (saved?.form) setForm((prev) => ({ ...prev, ...saved.form }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  // Back to the template and the details from the ATS / defaults.
  const discardDraft = async () => {
    if (!(await draft.confirmDiscard())) return;
    draft.discard();
    setForm((prev) => ({
      ...initialForm(),
      departmentId: (findByName(departments, 'name', candidateState.department_name) || departments[0])?.id || '',
      designationId: (findByName(designations, 'title', candidateState.designation_name) || designations[0])?.id || '',
      siteId: sites[0]?.id || '',
      signatoryName: company?.authorized_signatory_name || user?.name || user?.full_name || prev.signatoryName,
      hrContactEmail: user?.email || company?.email || '',
    }));
  };

  useEffect(() => {
    getDepartments()
      .then((res) => {
        const list = res.data || [];
        setDepartments(list);
        const match = findByName(list, 'name', candidateState.department_name) || list[0];
        if (match) setForm((prev) => ({ ...prev, departmentId: prev.departmentId || match.id }));
      })
      .catch(() => {});
    getDesignations()
      .then((res) => {
        const list = res.data || [];
        setDesignations(list);
        const match = findByName(list, 'title', candidateState.designation_name) || list[0];
        if (match) setForm((prev) => ({ ...prev, designationId: prev.designationId || match.id }));
      })
      .catch(() => {});
    getSites()
      .then((res) => {
        const list = res.data || [];
        setSites(list);
        if (list[0]) setForm((prev) => ({ ...prev, siteId: prev.siteId || list[0].id }));
      })
      .catch(() => {});
    getDirectory()
      .then((res) => setManagers(res.data || []))
      .catch(() => {});
    // Runs once; the ATS hand-off is read from the initial location state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const site = sites.find((s) => String(s.id) === String(form.siteId));
  const initials = form.candidateName
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  const refNo = form.refNo || autoRefNo(brand.name, 'OFR', form.letterDate, initials);
  const hasEndDate = form.employmentType !== 'full_time';

  const values = useMemo(
    () =>
      buildOfferValues(
        {
          ...form,
          endDate: hasEndDate ? form.endDate : '',
          department: departments.find((d) => String(d.id) === String(form.departmentId))?.name,
          designation: designations.find((d) => String(d.id) === String(form.designationId))?.title,
          managerName: managers.find((m) => String(m.id) === String(form.managerId))?.full_name,
          workLocation: site ? [site.name, site.city].filter(Boolean).join(', ') : '',
          companyName: brand.name,
          refNo,
        },
        template.dateStyle
      ),
    [form, hasEndDate, departments, designations, managers, site, brand.name, refNo, template.dateStyle]
  );

  // ── Field popup: click data on the letter to change it ─────────────────────
  const popup = useFieldPopup();
  const inp = bindInput(form, setField);
  const opts = (list, label, labelOf) => [{ value: '', label }, ...list.map((x) => ({ value: String(x.id), label: labelOf(x) }))];
  const nameInput = inp('candidateName', 'Full name');
  const salaryInputs = [inp('salaryAmount', 'Salary / CTC (₹)', 'number'), inp('salaryFrequency', 'Paid', 'select', SALARY_FREQUENCIES)];
  const typeInput = inp('employmentType', 'Employment type', 'select', EMPLOYMENT_TYPES);
  const signatoryInputs = [inp('signatoryName', 'Signatory name'), inp('signatoryRole', 'Signatory designation')];
  const hrInputs = [inp('hrContactName', 'HR contact name'), inp('hrContactEmail', 'HR contact email', 'email')];
  const POPUPS = {
    __title: {
      title: 'Letter title',
      inputs: [{ label: 'Title', value: studio.title, onChange: (v) => { studio.setTitle(v); draft.touch(); } }],
    },
    candidate_name: { title: 'Candidate name', inputs: [nameInput] },
    candidate_address: { title: 'Candidate address', inputs: [inp('candidateAddress', 'Address', 'textarea')] },
    designation: {
      title: 'Designation',
      inputs: [inp('designationId', 'Designation', 'select', opts(designations, 'Select designation', (d) => d.title))],
    },
    department: {
      title: 'Department',
      inputs: [inp('departmentId', 'Department', 'select', opts(departments, 'Select department', (d) => d.name))],
    },
    manager_name: {
      title: 'Reporting manager',
      inputs: [inp('managerId', 'Reporting manager', 'select', opts(managers, 'Not specified', (m) => m.full_name))],
    },
    work_location: {
      title: 'Work location',
      inputs: [inp('siteId', 'Work site / branch', 'select', opts(sites, 'Not specified', (s) => (s.city ? `${s.name} (${s.city})` : s.name)))],
    },
    employment_type: { title: 'Employment type', inputs: [typeInput] },
    start_date: { title: 'Joining date', inputs: [inp('startDate', 'Joining date', 'date')] },
    end_date: { title: 'Contract end date', inputs: [typeInput, inp('endDate', 'Contract end date', 'date')] },
    ctc_annual: { title: 'Salary', inputs: salaryInputs, note: 'Rows of the salary table you add yourself are plain text: edit them on the letter.' },
    bonus_details: { title: 'Bonus / incentives', inputs: [inp('bonusDetails', 'Bonus / incentives', 'textarea')] },
    other_benefits: { title: 'Other benefits', inputs: [inp('otherBenefits', 'Other benefits', 'textarea')] },
    acceptance_deadline: { title: 'Accept by', inputs: [inp('acceptanceDeadline', 'Accept by', 'date')] },
    salary_text: { title: 'Salary', inputs: salaryInputs },
    hr_contact_name: { title: 'HR contact', inputs: hrInputs },
    hr_contact_email: { title: 'HR contact', inputs: hrInputs },
    letter_date: { title: 'Letter date', inputs: [inp('letterDate', 'Letter date', 'date')] },
    ref_no: { title: 'Reference no.', inputs: [{ label: 'Reference no.', value: refNo, onChange: (v) => setField('refNo', v) }] },
    signatory_name: { title: 'Signatory', inputs: signatoryInputs },
    company_name: { title: 'Company name', note: <>The company name comes from <Link to="/settings">Settings</Link>.</> },
  };
  ['candidate_name_upper', 'first_name'].forEach((k) => (POPUPS[k] = POPUPS.candidate_name));
  ['ctc_monthly', 'salary_text'].forEach((k) => (POPUPS[k] = POPUPS.ctc_annual));
  POPUPS.hr_contact_email = POPUPS.hr_contact_name;
  POPUPS.signatory_role = POPUPS.signatory_name;

  const missing = useMissingFields(
    studio.usedKeys,
    values,
    ['signatory_name', 'letter_date']
  );

  const handlePrint = () => printLetter(`Offer_Letter_${form.candidateName || 'Candidate'}`, editor);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: 40 }}>
      {/* ── Top bar ── */}
      <div
        className="no-print studio-topbar"
        style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16,
          background: '#ffffff', padding: '12px 20px', borderRadius: 14, border: '1px solid #e2e8f0',
          boxShadow: '0 2px 10px rgba(0,0,0,0.03)', marginBottom: 18,
        }}
      >
        <div>
          <Link
            to={candidateState.fromAts ? '/ats/applicants' : '/employees'}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', fontWeight: 600, color: '#3d4a5e', marginBottom: 4, textDecoration: 'none' }}
          >
            <ArrowLeft size={13} /> {candidateState.fromAts ? 'Back to Applicants' : 'Back to Directory'}
          </Link>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <FileText size={20} style={{ color: '#2563eb' }} /> Offer Letter Studio
            {candidateState.fromAts && candidateState.candidate_name && (
              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 9px', borderRadius: 9999, backgroundColor: '#ede9fe', color: '#7c3aed', border: '1px solid #ddd6fe' }}>
                Applicant: {candidateState.candidate_name}
              </span>
            )}
          </h1>
          <p className="studio-subtitle" style={{ fontSize: '0.75rem', color: '#3d4a5e', margin: '2px 0 0 0' }}>
            Pick a template, then click on the letter to edit its text
          </p>
        </div>
        <div className="studio-header-print" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePrint}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 20px', fontSize: '0.875rem', fontWeight: 700 }}
          >
            <Printer size={17} /> Print / Save as PDF
          </button>
        </div>
      </div>

      <StudioTabs tab={mobileTab} onChange={setMobileTab} />

      <div
        ref={gridRef}
        className={gridClass}
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(340px, 0.6fr)', gap: 24, alignItems: 'start' }}
      >
        <LetterPreviewPane
          pv={pv}
          hidden={mobileTab === 'edit'}
          full={previewFull}
          onToggleFull={() => setPreviewFull((f) => !f)}
          label={`${template.name} offer · click text to edit`}
          editor={editor}
          fields={OFFER_FIELDS}
          onReset={studio.resetBody}
          missing={missing}
        >
          <LetterDocument
            template={template}
            themeVars={studio.theme.vars}
            brand={brand}
            values={values}
            editor={editor}
            title={studio.title}
            signatureUrl={company?.signature_url}
            acceptanceName={values.candidate_name}
            onFieldClick={popup.open}
          />
        </LetterPreviewPane>
        <FieldPopover popup={popup.popup} config={popup.popup && POPUPS[popup.popup.key]} onClose={popup.close} />

        {/* ══ RIGHT: template, colour and data ══ */}
        <div
          className={`studio-pane-form no-print${mobileTab === 'preview' ? ' studio-pane-hidden' : ''}`}
          style={{
            background: '#ffffff', borderRadius: 16, border: '1px solid #e2e8f0', padding: '24px 22px',
            boxShadow: '0 2px 10px rgba(0,0,0,0.02)', display: 'flex', flexDirection: 'column', gap: 20,
          }}
        >
          <TemplatePicker open={openSecs[0]} onToggle={() => toggleSec(0)} templates={OFFER_TEMPLATES} studio={studio} />

          <StudioSection open={openSecs[1]} onToggle={() => toggleSec(1)} icon={User} title="Candidate">
            <div className="studio-fields" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              <Field label="Full name *" span>
                <input type="text" name="candidateName" className="input-field" value={form.candidateName} onChange={onInput} placeholder="e.g. Rahul Sharma" />
              </Field>
              <Field label="Designation" span>
                <select name="designationId" className="input-field" value={form.designationId} onChange={onInput}>
                  <option value="">Select designation</option>
                  {designations.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                </select>
              </Field>
              <Field label="Salary / CTC (₹)">
                <input type="number" min="0" name="salaryAmount" className="input-field" value={form.salaryAmount} onChange={onInput} placeholder="e.g. 600000" />
              </Field>
              <Field label="Paid">
                <select name="salaryFrequency" className="input-field" value={form.salaryFrequency} onChange={onInput}>
                  {SALARY_FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
              </Field>
              <Field label="Joining date" span>
                <input type="date" name="startDate" className="input-field" value={form.startDate} onChange={onInput} />
              </Field>
              <p className="lt-tip" style={{ gridColumn: '1 / -1' }}>Tip: click any highlighted value on the letter (name, salary, dates…) to change it there.</p>
              <div style={{ gridColumn: '1 / -1' }}><DraftStatus savedAt={draft.savedAt} onDiscard={discardDraft} /></div>
            </div>
          </StudioSection>

          <MoreSection title="More details" hint="Address, department, manager, location, contract dates, benefits, signatory and HR contact.">
            <div className="studio-fields" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              <Field label="Address" span>
                <textarea rows={2} name="candidateAddress" className="input-field" value={form.candidateAddress} onChange={onInput} placeholder="Street, city, state, PIN" />
              </Field>
              <Field label="Department">
                <select name="departmentId" className="input-field" value={form.departmentId} onChange={onInput}>
                  <option value="">Select department</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label="Employment type">
                <select name="employmentType" className="input-field" value={form.employmentType} onChange={onInput}>
                  {EMPLOYMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </Field>
              <Field label="Work site / branch">
                <select name="siteId" className="input-field" value={form.siteId} onChange={onInput}>
                  <option value="">Not specified</option>
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.name}{s.city ? ` (${s.city})` : ''}</option>)}
                </select>
              </Field>
              <Field label="Reporting manager" span>
                <select name="managerId" className="input-field" value={form.managerId} onChange={onInput}>
                  <option value="">Not specified</option>
                  {managers.map((m) => <option key={m.id} value={m.id}>{m.full_name} ({m.department_name || 'Management'})</option>)}
                </select>
              </Field>
              {hasEndDate && (
                <Field label="Contract end date">
                  <input type="date" name="endDate" className="input-field" value={form.endDate} onChange={onInput} />
                </Field>
              )}
              <Field label="Accept by" span={!hasEndDate}>
                <input type="date" name="acceptanceDeadline" className="input-field" value={form.acceptanceDeadline} onChange={onInput} />
              </Field>
              <Field label="Bonus / incentives" span>
                <input type="text" name="bonusDetails" className="input-field" value={form.bonusDetails} onChange={onInput} />
              </Field>
              <Field label="Other benefits" span>
                <input type="text" name="otherBenefits" className="input-field" value={form.otherBenefits} onChange={onInput} />
              </Field>
              <p className="lt-more-hint" style={{ gridColumn: '1 / -1', margin: 0 }}>
                For a full salary breakup, click inside the salary table on the letter and use the table buttons in the toolbar to add rows.
              </p>
              <Field label="Signatory name">
                <input type="text" name="signatoryName" className="input-field" value={form.signatoryName} onChange={onInput} />
              </Field>
              <Field label="Signatory designation">
                <input type="text" name="signatoryRole" className="input-field" value={form.signatoryRole} onChange={onInput} />
              </Field>
              <Field label="HR contact name">
                <input type="text" name="hrContactName" className="input-field" value={form.hrContactName} onChange={onInput} />
              </Field>
              <Field label="HR contact email">
                <input type="email" name="hrContactEmail" className="input-field" value={form.hrContactEmail} onChange={onInput} />
              </Field>
              <Field label="Letter date">
                <input type="date" name="letterDate" className="input-field" value={form.letterDate} onChange={onInput} />
              </Field>
              <Field label="Reference no.">
                <input type="text" name="refNo" className="input-field" value={refNo} onChange={onInput} />
              </Field>
              <p className="lt-more-hint" style={{ gridColumn: '1 / -1', margin: 0 }}>
                {company?.signature_url
                  ? 'The signature image from Settings is used.'
                  : 'No signature image in Settings, so the name is shown in a handwriting font.'}
              </p>
              <SettingsNote />
            </div>
          </MoreSection>
        </div>
      </div>
      <StudioPrintBar onPrint={handlePrint} />
    </div>
  );
}
