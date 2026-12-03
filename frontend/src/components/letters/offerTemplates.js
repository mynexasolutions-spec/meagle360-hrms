// Offer letter templates, same three layouts as the relieving letter.
// `content` is the editable body (Tiptap HTML); <span data-var="key"></span>
// is an auto-filled field (see OFFER_FIELDS in letterFields.js).
const v = (key) => `<span data-var="${key}"></span>`;
const b = (key) => `<strong>${v(key)}</strong>`;

export const OFFER_TEMPLATES = [
  {
    // The original offer letter body, inside the shared letterhead and footer.
    id: 'standard',
    name: 'Original',
    description: 'The original offer letter: position, compensation and terms',
    layout: 'standard',
    title: 'Offer Letter',
    closing: 'Best regards,',
    acceptance: true,
    dateStyle: 'plain',
    footer: 'simple',
    content: `
<p><strong>Dear ${v('candidate_name')},</strong></p>
<p style="text-align: justify">We are pleased to offer you the position of ${b('designation')} at ${b('company_name')}. After reviewing your qualifications and experience, we believe you will be a valuable addition to our team.</p>
<h3>Position Details:</h3>
<ul>
  <li><p><strong>Job Title:</strong> ${v('designation')}</p></li>
  <li><p><strong>Department:</strong> ${v('department')}</p></li>
  <li><p><strong>Reporting To:</strong> ${v('manager_name')}</p></li>
  <li><p><strong>Start Date:</strong> ${v('start_date')}</p></li>
  <li><p><strong>Employment Type:</strong> ${v('employment_type')}</p></li>
  <li><p><strong>Work Location:</strong> ${v('work_location')}</p></li>
</ul>
<h3>Compensation &amp; Benefits:</h3>
<ul>
  <li><p><strong>Salary:</strong> ${v('salary_text')}</p></li>
  <li><p><strong>Bonus/Incentives (if applicable):</strong> ${v('bonus_details')}</p></li>
  <li><p><strong>Other Benefits:</strong> ${v('other_benefits')}</p></li>
</ul>
<h3>Terms &amp; Conditions:</h3>
<ul>
  <li><p>Your employment will be subject to the terms outlined in the company's policies.</p></li>
  <li><p>You may be required to sign a confidentiality agreement and/or a non-compete clause.</p></li>
  <li><p>The employment is ${v('employment_type')}, and either party may terminate the agreement as per company policies.</p></li>
</ul>
<p style="text-align: justify">Please sign and return a copy of this letter by ${b('acceptance_deadline')} to confirm your acceptance of the offer. If you have any questions, feel free to reach out to ${b('hr_contact_name')} at ${b('hr_contact_email')}.</p>
<p>We are excited to have you on board and look forward to working together!</p>`,
  },
  {
    id: 'detailed',
    name: 'Detailed',
    description: 'Offer summary panel, salary table and terms',
    layout: 'sidebar',
    title: 'Offer Letter',
    kicker: 'Private & Confidential',
    sidebarTitle: 'Offer Summary',
    sidebarRows: [
      ['Candidate', 'candidate_name'],
      ['Position', 'designation'],
      ['Department', 'department'],
      ['Reporting To', 'manager_name'],
      ['Employment Type', 'employment_type'],
      ['Work Location', 'work_location'],
      ['Joining Date', 'start_date'],
      ['Contract Ends', 'end_date'],
      ['Annual CTC', 'ctc_annual'],
      ['Accept By', 'acceptance_deadline'],
    ],
    closing: 'Best regards,',
    acceptance: true,
    dateStyle: 'long',
    footer: 'simple',
    content: `
<p>Dear ${v('first_name')},</p>
<p>We are pleased to offer you the position of ${b('designation')} at ${v('company_name')}, in the ${v('department')} department. We believe you will be a valuable addition to our team.</p>
<h3>Compensation &amp; Benefits</h3>
<table>
  <tr><th><p>Component</p></th><th><p>Monthly</p></th><th><p>Annual</p></th></tr>
  <tr><td><p>Cost to Company (CTC)</p></td><td><p>${v('ctc_monthly')}</p></td><td><p>${v('ctc_annual')}</p></td></tr>
</table>
<ul>
  <li><p><strong>Bonus / incentives:</strong> ${v('bonus_details')}</p></li>
  <li><p><strong>Other benefits:</strong> ${v('other_benefits')}</p></li>
</ul>
<h3>Terms &amp; Conditions</h3>
<ul>
  <li><p>Your employment is subject to the company's policies, as amended from time to time.</p></li>
  <li><p>You may be required to sign a confidentiality agreement.</p></li>
  <li><p>This offer is subject to verification of your documents and references.</p></li>
</ul>
<p>Please sign and return a copy of this letter by ${b('acceptance_deadline')}. For any questions, write to ${v('hr_contact_name')} at ${v('hr_contact_email')}.</p>`,
  },
  {
    id: 'classic',
    name: 'Classic',
    description: 'Elegant serif letter with signatures',
    layout: 'classic',
    title: 'Offer of Employment',
    acceptance: true,
    dateStyle: 'plain',
    footer: 'registered',
    content: `
<p><strong>Subject:</strong> Offer of employment</p>
<p>Dear ${v('first_name')},</p>
<p style="text-align: justify">We are delighted to offer you the position of ${v('designation')} with ${v('company_name')}, starting on ${v('start_date')}. You will be based at ${v('work_location')} and will report to ${v('manager_name')}.</p>
<p style="text-align: justify">Your annual cost to company will be ${v('ctc_annual')}. The details of your salary structure and benefits will be shared with you separately.</p>
<p style="text-align: justify">This offer is subject to the verification of your documents and references. Please confirm your acceptance by signing and returning a copy of this letter by ${v('acceptance_deadline')}.</p>
<p>We look forward to welcoming you to the team.</p>
<p>Best regards,</p>`,
  },
];

export const getOfferTemplate = (id) => OFFER_TEMPLATES.find((t) => t.id === id) || OFFER_TEMPLATES[0];
