import { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { getDirectory, getEmployee, createRelievingLetter, exitEmployeeNow } from '../api/employees';
import { fmtDate } from '../components/OffboardModal';
import { useAuth } from '../context/AuthContext';
import useLetterPreview from '../hooks/useLetterPreview';
import { StudioTabs, StudioPrintBar } from '../components/LetterStudioMobile';
import LetterDocument from '../components/letters/LetterDocument';
import { RELIEVING_TEMPLATES } from '../components/letters/relievingTemplates';
import { RELIEVING_FIELDS, buildLetterValues, employmentTypeLabel } from '../components/letters/letterFields';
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
import { FileText, User, Printer, ArrowLeft, ChevronDown, Search, Check, LogOut } from 'lucide-react';

const dateOnly = (v) => (v ? String(v).slice(0, 10) : '');

const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'fixed_term', 'contractor', 'intern'];
const GENDER_OPTIONS = [
  { value: '', label: 'Not specified' },
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
];
const employmentTypeOptions = (current) => [
  { value: '', label: 'Not specified' },
  ...EMPLOYMENT_TYPES.concat(current && !EMPLOYMENT_TYPES.includes(current) ? [current] : []).map((t) => ({
    value: t,
    label: employmentTypeLabel(t),
  })),
];

export default function RelievingLetterStudio() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialEmployeeId = searchParams.get('employee_id') || '';

  // Offboarding: after printing, the letter is saved to the employee's record
  // and HR is offered to exit them now (or let it happen after their LWD).
  const [issued, setIssued] = useState(null); // { employeeId, name, status, lwd }
  const [exitState, setExitState] = useState(''); // '' | 'busy' | 'done' | error text

  const [employees, setEmployees] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(initialEmployeeId);
  const loadingEmployee = useRef(null);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const dropdownRef = useRef(null);

  const pv = useLetterPreview(0.78);
  const [gridRef, gridClass] = useStudioGrid();
  const [mobileTab, setMobileTab] = useState('edit');
  const [previewFull, setPreviewFull] = useState(false);
  const [openSecs, setOpenSecs] = useState([true, true]);
  const toggleSec = (i) => setOpenSecs((o) => o.map((v, k) => (k === i ? !v : v)));

  const studio = useLetterTemplates(RELIEVING_TEMPLATES, 'letterStudio.relieving');
  const { template, editor } = studio;

  // ── Letter data (the auto-filled fields) ───────────────────────────────────
  const [form, setForm] = useState({
    employeeName: '',
    employeeCode: '',
    designation: '',
    department: '',
    managerName: '',
    employmentType: '',
    gender: '',
    employeeCity: '',
    joiningDate: '',
    resignationDate: '',
    lastWorkingDate: '',
    letterDate: new Date().toISOString().split('T')[0],
    refNo: '', // blank = generated
    signatoryName: '',
    signatoryRole: 'HR Manager',
  });
  // Auto-saved draft of the letter, one per employee (this browser only).
  const draftKey = (empId) => (user?.id && empId ? `.relieving.${empId}` : null);
  const draft = useLetterDraft(draftKey(selectedEmployeeId), studio, form);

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
    }))
  );

  const refNo = form.refNo || autoRefNo(brand.name, 'REL', form.letterDate, form.employeeCode);
  const values = useMemo(
    () => buildLetterValues({ ...form, companyName: brand.name, refNo }, template.dateStyle),
    [form, brand.name, refNo, template.dateStyle]
  );

  // ── Field popup: click data on the letter to change it ─────────────────────
  const popup = useFieldPopup();
  const inp = bindInput(form, setField);
  const nameInput = inp('employeeName', 'Full name');
  const genderInput = inp('gender', 'Gender (sets Mr./Ms. and his/her)', 'select', GENDER_OPTIONS);
  const joiningInput = inp('joiningDate', 'Date of joining', 'date');
  const lwdInput = inp('lastWorkingDate', 'Last working day', 'date');
  const signatoryInputs = [inp('signatoryName', 'Signatory name'), inp('signatoryRole', 'Signatory designation')];
  const POPUPS = {
    __title: {
      title: 'Letter title',
      inputs: [{ label: 'Title', value: studio.title, onChange: (v) => { studio.setTitle(v); draft.touch(); } }],
    },
    employee_name: { title: 'Employee name', inputs: [nameInput] },
    name_with_title: { title: 'Employee name', inputs: [nameInput, genderInput] },
    salutation: { title: 'Gender', inputs: [genderInput], note: 'Not specified leaves out Mr./Ms. and uses "their".' },
    employee_code: { title: 'Employee ID', inputs: [inp('employeeCode', 'Employee ID')] },
    designation: { title: 'Designation', inputs: [inp('designation', 'Designation')] },
    department: { title: 'Department', inputs: [inp('department', 'Department')] },
    manager_name: { title: 'Reporting manager', inputs: [inp('managerName', 'Reporting manager')] },
    employment_type: {
      title: 'Employment type',
      inputs: [inp('employmentType', 'Employment type', 'select', employmentTypeOptions(form.employmentType))],
    },
    employee_city: { title: 'City / location', inputs: [inp('employeeCity', 'City / location')] },
    joining_date: { title: 'Date of joining', inputs: [joiningInput] },
    resignation_date: { title: 'Date of resignation', inputs: [inp('resignationDate', 'Date of resignation', 'date')] },
    last_working_day: {
      title: 'Last working day',
      inputs: [lwdInput],
      note: "Saved to the employee's record when you print the letter.",
    },
    tenure: { title: 'Total tenure', inputs: [joiningInput, lwdInput], note: 'Worked out from these two dates.' },
    letter_date: { title: 'Letter date', inputs: [inp('letterDate', 'Letter date', 'date')] },
    ref_no: { title: 'Reference no.', inputs: [{ label: 'Reference no.', value: refNo, onChange: (v) => setField('refNo', v) }] },
    signatory_name: { title: 'Signatory', inputs: signatoryInputs },
    company_name: { title: 'Company name', note: <>The company name comes from <Link to="/settings">Settings</Link>.</> },
  };
  ['employee_name_upper', 'first_name', 'first_name_upper'].forEach((k) => (POPUPS[k] = POPUPS.employee_name));
  ['his_her', 'his_her_cap'].forEach((k) => (POPUPS[k] = POPUPS.salutation));
  POPUPS.signatory_role = POPUPS.signatory_name;
  const missing = useMissingFields(
    studio.usedKeys,
    values,
    ['signatory_name', 'letter_date']
  );

  // ── Loading ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) setIsDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const applyEmployee = async (emp) => {
    if (!emp) return;
    loadingEmployee.current = emp.id;
    const saved = draft.load(draftKey(emp.id));
    setForm((prev) => ({
      ...prev,
      employeeName: emp.full_name || '',
      employeeCode: emp.employee_code || '',
      department: emp.department_name || '',
      employeeCity: emp.site_name || '',
      joiningDate: dateOnly(emp.date_of_hire),
      lastWorkingDate: dateOnly(emp.last_working_date || emp.date_of_exit),
      designation: '',
      managerName: '',
      employmentType: '',
      gender: '',
      resignationDate: '',
      refNo: '',
    }));
    try {
      const { data: p } = await getEmployee(emp.id);
      if (loadingEmployee.current !== emp.id) return; // another employee was picked meanwhile
      setForm((prev) => ({
        ...prev,
        designation: p.designation_name || '',
        managerName: p.manager_name || '',
        employmentType: p.employment_type || '',
        gender: p.gender || '',
        resignationDate: dateOnly(p.resignation_date),
        lastWorkingDate: dateOnly(p.last_working_date || p.date_of_exit) || prev.lastWorkingDate,
      }));
    } catch {
      // Directory data is enough to fill the basics; HR can type the rest.
    }
    // HR's own changes from the saved draft win over the record.
    if (saved?.form && loadingEmployee.current === emp.id) setForm((prev) => ({ ...prev, ...saved.form }));
  };

  const discardDraft = async () => {
    if (!(await draft.confirmDiscard())) return;
    draft.discard();
    applyEmployee(employees.find((e) => String(e.id) === String(selectedEmployeeId)));
  };

  useEffect(() => {
    getDirectory()
      .then((res) => {
        const list = res.data || [];
        setEmployees(list);
        if (list.length > 0) {
          const matched = list.find((e) => String(e.id) === String(initialEmployeeId)) || list[0];
          setSelectedEmployeeId(matched.id);
          applyEmployee(matched);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEmployeeId]);

  // ── Issue / print ──────────────────────────────────────────────────────────
  const recordLetter = async () => {
    const emp = employees.find((e) => String(e.id) === String(selectedEmployeeId));
    if (!emp || !form.lastWorkingDate) return;
    try {
      await createRelievingLetter({
        employee_id: emp.id,
        last_working_date: form.lastWorkingDate,
        custom_paragraph: null,
      });
    } catch (err) {
      console.error('Could not save relieving letter record', err);
    }
    setExitState('');
    setIssued({
      employeeId: emp.id,
      name: emp.full_name,
      status: emp.employment_status !== 'active' ? 'exited' : emp.offboarding_status,
      lwd: emp.last_working_date,
    });
  };

  const handleExitNow = async () => {
    if (!issued) return;
    setExitState('busy');
    try {
      await exitEmployeeNow(issued.employeeId);
      setExitState('done');
    } catch (err) {
      setExitState(err.response?.data?.detail || 'Could not exit the employee.');
    }
  };

  const handlePrint = () => {
    recordLetter();
    printLetter(`Relieving_Letter_${form.employeeName || 'Employee'}`, editor);
  };

  const selectedEmp = employees.find((item) => String(item.id) === String(selectedEmployeeId));
  const filteredEmployees = employees.filter((emp) => {
    const q = searchTerm.toLowerCase();
    return (
      emp.full_name?.toLowerCase().includes(q) ||
      emp.employee_code?.toLowerCase().includes(q) ||
      emp.department_name?.toLowerCase().includes(q)
    );
  });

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
            to="/employees"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', fontWeight: 600, color: '#3d4a5e', marginBottom: 4, textDecoration: 'none' }}
          >
            <ArrowLeft size={13} /> Back to Directory
          </Link>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={20} style={{ color: '#2563eb' }} /> Relieving Letter Studio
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

      {issued && issued.status !== 'exited' && (
        <div
          className="no-print"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
            padding: '12px 16px', borderRadius: 12, marginBottom: 18, fontSize: '0.85rem',
            background: exitState === 'done' ? '#ecfdf5' : '#fffbeb',
            border: `1px solid ${exitState === 'done' ? '#a7f3d0' : '#fde68a'}`,
            color: exitState === 'done' ? '#047857' : '#92400e',
          }}
        >
          {exitState === 'done' ? (
            <span><strong>{issued.name}</strong> has been moved to Ex-employees. Their login is disabled.</span>
          ) : issued.status === 'notice' ? (
            <>
              <span>
                Relieving letter issued for <strong>{issued.name}</strong>. Their last working day is{' '}
                <strong>{fmtDate(issued.lwd)}</strong> and they will be moved to Ex-employees automatically after it.
                {exitState && exitState !== 'busy' && <span style={{ color: '#b91c1c' }}> {exitState}</span>}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary" disabled={exitState === 'busy'} onClick={() => setIssued(null)}>
                  Keep until last day
                </button>
                <button type="button" className="btn btn-primary" disabled={exitState === 'busy'} onClick={handleExitNow}>
                  <LogOut size={15} /> Exit now
                </button>
              </div>
            </>
          ) : (
            <>
              <span>
                Relieving letter saved for <strong>{issued.name}</strong>. To remove them from the directory, start
                offboarding from <Link to="/employees">Employee Directory → Offboard</Link>.
              </span>
              <button type="button" className="btn btn-secondary" onClick={() => setIssued(null)}>Dismiss</button>
            </>
          )}
        </div>
      )}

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
          label={`${template.name} letter · click text to edit`}
          editor={editor}
          fields={RELIEVING_FIELDS}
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
          <TemplatePicker
            open={openSecs[0]}
            onToggle={() => toggleSec(0)}
            templates={RELIEVING_TEMPLATES}
            studio={studio}
          />

          <StudioSection open={openSecs[1]} onToggle={() => toggleSec(1)} icon={User} title="Employee">
            <div className="studio-fields" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
              <div className="input-group" style={{ position: 'relative' }} ref={dropdownRef}>
                <label className="input-label">Auto-fill from Employee Directory</label>
                <button
                  type="button"
                  onClick={() => { setIsDropdownOpen(!isDropdownOpen); setSearchTerm(''); }}
                  style={{
                    width: '100%', padding: '8px 12px', background: '#ffffff',
                    border: isDropdownOpen ? '1.5px solid #2563eb' : '1px solid #cbd5e1', borderRadius: 8,
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  {selectedEmp ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', overflow: 'hidden' }}>
                      <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.86rem' }}>{selectedEmp.full_name}</span>
                      <span style={{ fontSize: '0.70rem', fontWeight: 700, background: '#f1f5f9', color: '#475569', padding: '1px 5px', borderRadius: 4, border: '1px solid #e2e8f0' }}>
                        {selectedEmp.employee_code}
                      </span>
                      <span style={{ fontSize: '0.75rem', color: '#3d4a5e' }}>• {selectedEmp.department_name || 'General'}</span>
                    </span>
                  ) : (
                    <span style={{ color: '#475569', fontSize: '0.86rem' }}>-- Choose employee --</span>
                  )}
                  <ChevronDown size={16} style={{ color: '#3d4a5e', transform: isDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease', flexShrink: 0, marginLeft: 8 }} />
                </button>

                {isDropdownOpen && (
                  <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 50, background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 10, boxShadow: '0 10px 25px -5px rgba(0,0,0,0.12)', overflow: 'hidden' }}>
                    <div style={{ padding: '8px 10px', borderBottom: '1px solid #f1f5f9', background: '#f8fafc', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Search size={14} style={{ color: '#475569', flexShrink: 0 }} />
                      <input
                        type="text"
                        placeholder="Search employee by name, code, dept..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        autoFocus
                        style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '0.80rem', color: '#0f172a' }}
                      />
                    </div>
                    <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                      {filteredEmployees.map((emp) => {
                        const isSelected = String(emp.id) === String(selectedEmployeeId);
                        return (
                          <div
                            key={emp.id}
                            onClick={() => { setSelectedEmployeeId(emp.id); applyEmployee(emp); setIsDropdownOpen(false); }}
                            style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', background: isSelected ? '#eff6ff' : '#ffffff', borderBottom: '1px solid #f8fafc' }}
                          >
                            <div>
                              <div style={{ fontWeight: isSelected ? 800 : 600, color: isSelected ? '#1d4ed8' : '#0f172a', fontSize: '0.82rem' }}>{emp.full_name}</div>
                              <div style={{ fontSize: '0.72rem', color: '#3d4a5e' }}>{emp.employee_code} · {emp.department_name || 'General'}</div>
                            </div>
                            {isSelected && <Check size={15} style={{ color: '#2563eb', flexShrink: 0 }} />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="studio-fields" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                <Field label="Last working day *">
                  <input type="date" name="lastWorkingDate" className="input-field" value={form.lastWorkingDate} onChange={onInput} required />
                </Field>
                <Field label="Letter date">
                  <input type="date" name="letterDate" className="input-field" value={form.letterDate} onChange={onInput} />
                </Field>
              </div>
              <p className="lt-tip">Tip: click any highlighted value on the letter (name, dates, designation…) to change it there.</p>
              <DraftStatus savedAt={draft.savedAt} onDiscard={discardDraft} />
            </div>
          </StudioSection>

          <MoreSection title="More details" hint="Name, ID, designation, dates, reference no. and signatory. Most of these are filled from the employee's record.">
            <div className="studio-fields" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                <Field label="Full name" span>
                  <input type="text" name="employeeName" className="input-field" value={form.employeeName} onChange={onInput} />
                </Field>
                <Field label="Employee ID">
                  <input type="text" name="employeeCode" className="input-field" value={form.employeeCode} onChange={onInput} />
                </Field>
                <Field label="Gender (for Mr./Ms., his/her)">
                  <select name="gender" className="input-field" value={form.gender} onChange={onInput}>
                    <option value="">Not specified</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </Field>
                <Field label="Designation">
                  <input type="text" name="designation" className="input-field" value={form.designation} onChange={onInput} />
                </Field>
                <Field label="Department">
                  <input type="text" name="department" className="input-field" value={form.department} onChange={onInput} />
                </Field>
                <Field label="Reporting manager">
                  <input type="text" name="managerName" className="input-field" value={form.managerName} onChange={onInput} />
                </Field>
                <Field label="Employment type">
                  <select name="employmentType" className="input-field" value={form.employmentType} onChange={onInput}>
                    {employmentTypeOptions(form.employmentType).map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="City / location" span>
                  <input type="text" name="employeeCity" className="input-field" value={form.employeeCity} onChange={onInput} />
                </Field>
                <Field label="Date of joining">
                  <input type="date" name="joiningDate" className="input-field" value={form.joiningDate} onChange={onInput} />
                </Field>
                <Field label="Date of resignation">
                  <input type="date" name="resignationDate" className="input-field" value={form.resignationDate} onChange={onInput} />
                </Field>
                <Field label="Reference no." span>
                  <input type="text" name="refNo" className="input-field" value={refNo} onChange={onInput} />
                </Field>
                <Field label="Signatory name">
                  <input type="text" name="signatoryName" className="input-field" value={form.signatoryName} onChange={onInput} />
                </Field>
                <Field label="Signatory designation">
                  <input type="text" name="signatoryRole" className="input-field" value={form.signatoryRole} onChange={onInput} />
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
