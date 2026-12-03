// Placeholder fields a letter template can use. In the editor they show as
// chips; on the page they are replaced by the person's data.
const COMMON_FIELDS = [
  { key: 'letter_date', label: 'Letter date' },
  { key: 'ref_no', label: 'Reference no.' },
  { key: 'company_name', label: 'Company name' },
  { key: 'signatory_name', label: 'Signatory name' },
  { key: 'signatory_role', label: 'Signatory designation' },
];

export const RELIEVING_FIELDS = [
  { key: 'employee_name', label: 'Employee name' },
  { key: 'employee_name_upper', label: 'Employee name (CAPS)' },
  { key: 'first_name', label: 'First name' },
  { key: 'first_name_upper', label: 'First name (CAPS)' },
  { key: 'name_with_title', label: 'Mr./Ms. + name' },
  { key: 'salutation', label: 'Mr. / Ms.' },
  { key: 'his_her', label: 'his / her' },
  { key: 'his_her_cap', label: 'His / Her' },
  { key: 'employee_code', label: 'Employee ID' },
  { key: 'designation', label: 'Designation' },
  { key: 'department', label: 'Department' },
  { key: 'manager_name', label: 'Reporting manager' },
  { key: 'employment_type', label: 'Employment type' },
  { key: 'employee_city', label: 'Employee city' },
  { key: 'joining_date', label: 'Date of joining' },
  { key: 'resignation_date', label: 'Date of resignation' },
  { key: 'last_working_day', label: 'Last working day' },
  { key: 'tenure', label: 'Total tenure' },
  ...COMMON_FIELDS,
];

export const OFFER_FIELDS = [
  { key: 'candidate_name', label: 'Candidate name' },
  { key: 'candidate_name_upper', label: 'Candidate name (CAPS)' },
  { key: 'first_name', label: 'First name' },
  { key: 'candidate_address', label: 'Candidate address' },
  { key: 'designation', label: 'Designation' },
  { key: 'department', label: 'Department' },
  { key: 'manager_name', label: 'Reporting manager' },
  { key: 'employment_type', label: 'Employment type' },
  { key: 'work_location', label: 'Work location' },
  { key: 'start_date', label: 'Joining date' },
  { key: 'end_date', label: 'Contract end date' },
  { key: 'ctc_annual', label: 'CTC (annual)' },
  { key: 'ctc_monthly', label: 'CTC (monthly)' },
  { key: 'salary_text', label: 'Salary (with frequency)' },
  { key: 'bonus_details', label: 'Bonus / incentives' },
  { key: 'other_benefits', label: 'Other benefits' },
  { key: 'acceptance_deadline', label: 'Accept by date' },
  { key: 'hr_contact_name', label: 'HR contact name' },
  { key: 'hr_contact_email', label: 'HR contact email' },
  ...COMMON_FIELDS,
];

const ALL_FIELDS = [...RELIEVING_FIELDS, ...OFFER_FIELDS];
export const fieldLabel = (key) => ALL_FIELDS.find((f) => f.key === key)?.label || key;

const toDate = (value) => {
  if (!value) return null;
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

// style: 'long' → 01 January 2023 · 'us' → January 01, 2023 · 'plain' → 1 January 2023
export function formatLetterDate(value, style = 'long') {
  const d = toDate(value);
  if (!d) return '';
  if (style === 'us') {
    return d.toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
  }
  return d.toLocaleDateString('en-GB', {
    day: style === 'plain' ? 'numeric' : '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function tenureText(from, to) {
  const a = toDate(from);
  const b = toDate(to);
  if (!a || !b || b < a) return '';
  b.setDate(b.getDate() + 1); // the last working day counts as worked
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  const y = Math.floor(months / 12);
  const m = months % 12;
  const part = (n, word) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'Year'), part(m, 'Month')].filter(Boolean).join(' ') || 'Less than a month';
}

const pronouns = (gender) => {
  const g = String(gender || '').toLowerCase();
  if (g.startsWith('m')) return { salutation: 'Mr.', his: 'his' };
  if (g.startsWith('f')) return { salutation: 'Ms.', his: 'her' };
  return { salutation: '', his: 'their' };
};

const EMPLOYMENT_TYPE_LABELS = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  fixed_term: 'Fixed-term contract',
  contractor: 'Contractor',
  intern: 'Internship',
};
export const employmentTypeLabel = (v) =>
  EMPLOYMENT_TYPE_LABELS[v] || String(v || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const firstName = (name) => (name || '').trim().split(/\s+/)[0] || '';

const common = (form, dateStyle) => ({
  letter_date: formatLetterDate(form.letterDate, dateStyle),
  ref_no: form.refNo || '',
  company_name: form.companyName || '',
  signatory_name: form.signatoryName || '',
  signatory_role: form.signatoryRole || '',
});

// form: the relieving studio's editable data. Returns { fieldKey: text }.
export function buildLetterValues(form, dateStyle = 'long') {
  const name = (form.employeeName || '').trim();
  const first = firstName(name);
  const p = pronouns(form.gender);
  return {
    employee_name: name,
    employee_name_upper: name.toUpperCase(),
    first_name: first,
    first_name_upper: first.toUpperCase(),
    name_with_title: [p.salutation, name].filter(Boolean).join(' '),
    salutation: p.salutation,
    his_her: p.his,
    his_her_cap: p.his.charAt(0).toUpperCase() + p.his.slice(1),
    employee_code: form.employeeCode || '',
    designation: form.designation || '',
    department: form.department || '',
    manager_name: form.managerName || '',
    employment_type: employmentTypeLabel(form.employmentType),
    employee_city: form.employeeCity || '',
    joining_date: formatLetterDate(form.joiningDate, dateStyle),
    resignation_date: formatLetterDate(form.resignationDate, dateStyle),
    last_working_day: formatLetterDate(form.lastWorkingDate, dateStyle),
    tenure: tenureText(form.joiningDate, form.lastWorkingDate),
    ...common(form, dateStyle),
  };
}

export const formatINR = (n) =>
  `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// form: the offer studio's editable data.
export function buildOfferValues(form, dateStyle = 'long') {
  const name = (form.candidateName || '').trim();
  const amount = Number(form.salaryAmount);
  const hasAmount = form.salaryAmount !== '' && Number.isFinite(amount) && amount > 0;
  let annual = '';
  let monthly = '';
  let salaryText = '';
  if (hasAmount) {
    if (form.salaryFrequency === 'monthly') {
      monthly = amount;
      annual = amount * 12;
    } else if (form.salaryFrequency === 'hourly') {
      salaryText = `${formatINR(amount)} per hour`;
    } else {
      annual = amount;
      monthly = amount / 12;
    }
    if (!salaryText) salaryText = `${formatINR(annual)} per annum`;
  }
  return {
    candidate_name: name,
    candidate_name_upper: name.toUpperCase(),
    first_name: firstName(name),
    candidate_address: form.candidateAddress || '',
    designation: form.designation || '',
    department: form.department || '',
    manager_name: form.managerName || '',
    employment_type: employmentTypeLabel(form.employmentType),
    work_location: form.workLocation || '',
    start_date: formatLetterDate(form.startDate, dateStyle),
    end_date: formatLetterDate(form.endDate, dateStyle),
    ctc_annual: annual === '' ? '' : formatINR(Math.round(annual * 100) / 100),
    ctc_monthly: monthly === '' ? '' : formatINR(Math.round(monthly * 100) / 100),
    salary_text: salaryText,
    bonus_details: form.bonusDetails || '',
    other_benefits: form.otherBenefits || '',
    acceptance_deadline: formatLetterDate(form.acceptanceDeadline, dateStyle),
    hr_contact_name: form.hrContactName || '',
    hr_contact_email: form.hrContactEmail || '',
    ...common(form, dateStyle),
  };
}
