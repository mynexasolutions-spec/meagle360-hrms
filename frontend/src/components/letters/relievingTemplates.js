// Relieving letter templates. `content` is the editable body (Tiptap HTML);
// <span data-var="key"></span> is an auto-filled field (see letterFields.js).
// Header, footer, sidebar and signature are drawn by the studio around it.
const v = (key) => `<span data-var="${key}"></span>`;
const b = (key) => `<strong>${v(key)}</strong>`;

export const RELIEVING_TEMPLATES = [
  {
    id: 'detailed',
    name: 'Detailed',
    description: 'Experience & relieving letter with an employment details panel',
    layout: 'sidebar',
    title: 'Experience & Relieving Letter',
    kicker: 'To whomsoever it may concern',
    sidebarTitle: 'Employment Details',
    sidebarRows: [
      ['Employee Name', 'employee_name'],
      ['Employee ID', 'employee_code'],
      ['Designation', 'designation'],
      ['Department', 'department'],
      ['Employment Type', 'employment_type'],
      ['Reporting Manager', 'manager_name'],
      ['Date of Joining', 'joining_date'],
      ['Date of Resignation', 'resignation_date'],
      ['Last Working Day', 'last_working_day'],
      ['Total Tenure', 'tenure'],
    ],
    closing: 'Sincerely,',
    dateStyle: 'long',
    footer: 'simple',
    content: `
<p>This is to certify that ${b('name_with_title')} (Employee ID: ${v('employee_code')}) was associated with ${v('company_name')} from ${b('joining_date')} to ${b('last_working_day')}. During ${v('his_her')} tenure, ${v('first_name')} served as a ${v('designation')} in the ${v('department')} department, reporting to ${v('manager_name')}.</p>
<h3>Key Responsibilities</h3>
<ul>
  <li><p>Developed and maintained core modules of the company's applications</p></li>
  <li><p>Collaborated with product and design teams to deliver new features</p></li>
  <li><p>Conducted code reviews and mentored junior team members</p></li>
  <li><p>Improved application performance and reliability</p></li>
</ul>
<h3>Conduct &amp; Relieving</h3>
<p>Throughout ${v('his_her')} tenure, ${v('his_her')} conduct was professional and ${v('his_her')} performance was consistently found to be good. ${v('first_name')} has been a valued member of the team.</p>
<p>${v('his_her_cap')} resignation has been accepted, and ${v('first_name')} stands relieved from all duties and responsibilities with effect from the close of working hours on ${b('last_working_day')}. We wish ${v('first_name')} every success in the future.</p>`,
  },
  {
    id: 'classic',
    name: 'Classic',
    description: 'Elegant serif letter with a signature',
    layout: 'classic',
    title: 'Relieving Letter',
    dateStyle: 'plain',
    footer: 'registered',
    content: `
<p><strong>Subject:</strong> Relieving letter</p>
<p>Dear ${v('first_name')},</p>
<p style="text-align: justify">This is to confirm that your resignation from the position of ${v('designation')} has been accepted, and you are relieved of your duties with ${v('company_name')} with effect from ${v('last_working_day')}.</p>
<p style="text-align: justify">You worked with us from ${v('joining_date')} to ${v('last_working_day')}. All dues have been settled and there is nothing outstanding from your side.</p>
<p>We thank you for your contributions and wish you the very best for the future.</p>
<p>Best regards,</p>`,
  },
];

export const getRelievingTemplate = (id) =>
  RELIEVING_TEMPLATES.find((t) => t.id === id) || RELIEVING_TEMPLATES[0];
