import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Settings as SettingsIcon, Building, Shield, Calendar, ScrollText, MapPin, Wallet, Pencil, Trash2,
  Image as ImageIcon, FileSignature, UploadCloud, CheckCircle2, Building2, Phone, Mail, Globe, Camera, ChevronDown, Check
} from 'lucide-react';
import { getHolidays, createHoliday, updateHoliday, deleteHoliday } from '../api/attendance';
import { getDepartments, createDepartment, updateDepartment, deleteDepartment, getEmployees, getSites, createSite } from '../api/employees';
import { getAuditLogs } from '../api/audit';
import { actionLabel, entityLabel, actionTone } from '../utils/auditLabels';
import { getMyCompany, updateMyCompany, uploadCompanyBranding } from '../api/company';
import client from '../api/client';
import Modal from '../components/Modal';
import GeofenceSettings from '../components/GeofenceSettings';
import SelfieSettings from '../components/SelfieSettings';
import { usePopup } from '../context/PopupContext';
import { rowClick } from '../utils/rowClick';

const WEEKDAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function Settings() {
  const navigate = useNavigate();
  const { showAlert, showConfirm, showToast } = usePopup();
  const [tab, setTab] = useState('branding');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [holidays, setHolidays] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [sites, setSites] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [company, setCompany] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [deptSearch, setDeptSearch] = useState('');
  const [regLimitInput, setRegLimitInput] = useState('');
  const [savingRegLimit, setSavingRegLimit] = useState(false);

  // Branding states
  const [brandingForm, setBrandingForm] = useState({
    authorized_signatory_name: '',
    phone: '',
    email: '',
    website: '',
    company_address: '',
    footer_text: '',
    registered_address: '',
    cin_number: '',
  });
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingSuccess, setBrandingSuccess] = useState('');

  useEffect(() => { loadAll(); }, []);

  useEffect(() => {
    if (company) {
      setRegLimitInput(String(company.max_monthly_regularizations));
      setBrandingForm({
        authorized_signatory_name: company.authorized_signatory_name || '',
        phone: company.phone || '',
        email: company.email || '',
        website: company.website || '',
        company_address: company.company_address || '',
        footer_text: company.footer_text || '',
        registered_address: company.registered_address || '',
        cin_number: company.cin_number || '',
      });
    }
  }, [company]);

  const loadAll = async () => {
    try {
      const [hRes, dRes, sRes, alRes, cRes] = await Promise.all([
        getHolidays().catch(() => ({ data: [] })),
        getDepartments().catch(() => ({ data: [] })),
        getSites().catch(() => ({ data: [] })),
        getAuditLogs().catch(() => ({ data: [] })),
        getMyCompany().catch(() => ({ data: null })),
      ]);
      setHolidays(hRes.data);
      setDepartments(dRes.data);
      setSites(sRes.data);
      setAuditLogs(alRes.data);
      setCompany(cRes.data);
    } catch (e) {
      console.error(e);
    }
  };

  const toggleWeeklyOff = async (dayIndex) => {
    const current = company.weekly_off_days || [];
    const next = current.includes(dayIndex) ? current.filter((d) => d !== dayIndex) : [...current, dayIndex];
    try {
      const res = await updateMyCompany({ weekly_off_days: next });
      setCompany(res.data);
    } catch (err) {
      showAlert({
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Failed to update weekly off days',
        type: 'error',
      });
    }
  };

  const handleSaveRegLimit = async () => {
    const value = Number(regLimitInput);
    if (!Number.isInteger(value) || value < 0) {
      showAlert({
        title: 'Invalid Limit',
        message: 'Please enter a whole number of 0 or more.',
        type: 'warning',
      });
      return;
    }
    setSavingRegLimit(true);
    try {
      const res = await updateMyCompany({ max_monthly_regularizations: value });
      setCompany(res.data);
    } catch (err) {
      showAlert({
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Failed to update regularization limit',
        type: 'error',
      });
    } finally {
      setSavingRegLimit(false);
    }
  };

  const handleDeleteHoliday = async (h) => {
    const ok = await showConfirm({
      title: 'Delete Holiday',
      message: `Delete "${h.name}" (${h.holiday_date})?`,
      type: 'danger',
      confirmText: 'Delete Holiday',
    });
    if (!ok) return;
    try {
      await deleteHoliday(h.id);
      loadAll();
    } catch (err) {
      showAlert({
        title: 'Delete Failed',
        message: err.response?.data?.detail || 'Failed to delete holiday',
        type: 'error',
      });
    }
  };

  const handleDeleteDepartment = async (d) => {
    const ok = await showConfirm({
      title: 'Delete Department',
      message: `Delete "${d.name}"?`,
      type: 'danger',
      confirmText: 'Delete Department',
    });
    if (!ok) return;
    try {
      await deleteDepartment(d.id);
      loadAll();
    } catch (err) {
      showAlert({
        title: 'Delete Failed',
        message: err.response?.data?.detail || 'Failed to delete department',
        type: 'error',
      });
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setBrandingSuccess('');
    try {
      const res = await uploadCompanyBranding(file, 'logo');
      setCompany(res.data);
      setBrandingSuccess('Company logo uploaded to Cloudinary successfully!');
      setTimeout(() => setBrandingSuccess(''), 4000);
    } catch (err) {
      showAlert({
        title: 'Upload Failed',
        message: err.response?.data?.detail || 'Failed to upload company logo',
        type: 'error',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSignatureUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSignature(true);
    setBrandingSuccess('');
    try {
      const res = await uploadCompanyBranding(file, 'signature');
      setCompany(res.data);
      setBrandingSuccess('Authorized signature uploaded to Cloudinary successfully!');
      setTimeout(() => setBrandingSuccess(''), 4000);
    } catch (err) {
      showAlert({
        title: 'Upload Failed',
        message: err.response?.data?.detail || 'Failed to upload authorized signature',
        type: 'error',
      });
    } finally {
      setUploadingSignature(false);
    }
  };

  const handleSaveBrandingDetails = async (e) => {
    e.preventDefault();
    setSavingBranding(true);
    setBrandingSuccess('');
    try {
      const res = await updateMyCompany(brandingForm);
      setCompany(res.data);
      setBrandingSuccess('Company branding details saved successfully!');
      setTimeout(() => setBrandingSuccess(''), 4000);
    } catch (err) {
      showAlert({
        title: 'Save Failed',
        message: err.response?.data?.detail || 'Failed to update branding details',
        type: 'error',
      });
    } finally {
      setSavingBranding(false);
    }
  };

  const tabs = [
    { id: 'branding', label: 'Company Branding', icon: ImageIcon },
    { id: 'holidays', label: 'Holidays', icon: Calendar },
    { id: 'departments', label: 'Departments', icon: Building },
    { id: 'sites', label: 'Sites', icon: MapPin },
    { id: 'geofence', label: 'Geofencing', icon: MapPin },
    { id: 'selfie', label: 'Selfie Verification', icon: Camera },
    { id: 'payroll-policy', label: 'Payroll Policy', icon: Wallet },
    { id: 'audit-log', label: 'Audit Log', icon: ScrollText },
  ];

  return (
    <div className="animate-fade-in" style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 48, height: 48, borderRadius: 16, flexShrink: 0,
              background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.13)',
            }}
          >
            <SettingsIcon size={22} style={{ color: '#2563eb' }} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 'clamp(1.25rem, 4.5vw, 1.75rem)', fontWeight: 800, color: '#0f172a' }}>Settings</h1>
            <p style={{ color: '#3d4a5e', fontSize: '0.875rem' }}>Configure company branding, policies, holiday calendars, work sites &amp; system audit logs</p>
          </div>
        </div>
      </div>

      {/* Phones: one section picker instead of 8 tabs */}
      <div className="pay-tab-picker">
        <button type="button" onClick={() => setPickerOpen(true)} aria-haspopup="dialog">
          <span>
            <small>Section</small>
            {tabs.find((t) => t.id === tab)?.label}
          </span>
          <ChevronDown size={18} />
        </button>
      </div>
      {pickerOpen && (
        <Modal sheet title="Go to section" onClose={() => setPickerOpen(false)} closeOnOverlay>
          <div className="pay-picker-list">
            {tabs.map((t) => (
              <button
                key={t.id} type="button" className={tab === t.id ? 'active' : ''}
                onClick={() => { setTab(t.id); setPickerOpen(false); }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <t.icon size={16} style={{ color: tab === t.id ? '#1d4ed8' : '#2563eb' }} />
                  {t.label}
                </span>
                {tab === t.id && <Check size={18} />}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {/* Modern Pill Tabs */}
      <div className="pill-tabs pay-tabs-desktop" style={{ marginBottom: 24 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '9px 18px',
              borderRadius: 12,
              fontSize: '0.85rem',
              fontWeight: 700,
              border: tab === t.id ? 'none' : '1px solid #cbd5e1',
              background: tab === t.id ? '#0f172a' : '#ffffff',
              color: tab === t.id ? '#ffffff' : '#475569',
              cursor: 'pointer',
              boxShadow: tab === t.id ? '0 4px 12px rgba(15, 23, 42, 0.15)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              transition: 'all 0.15s ease',
            }}
          >
            <t.icon size={15} style={{ color: tab === t.id ? '#ffffff' : '#2563eb' }} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Branding Tab */}
      {tab === 'branding' && (
        <div style={{ display: 'grid', gap: 24 }}>
          {brandingSuccess && (
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                padding: '12px 18px',
                borderRadius: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontWeight: 600,
                fontSize: '0.875rem',
              }}
            >
              <CheckCircle2 size={18} style={{ color: '#059669' }} />
              <span>{brandingSuccess}</span>
            </div>
          )}

          {/* Top 2 Cards: Logo & Signature Uploads */}
          <div className="set-auto" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
            {/* Card 1: Company Logo */}
            <div className="section-card" style={{ borderTop: '3px solid #2563eb', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px 0' }}>
                  <ImageIcon size={18} style={{ color: '#2563eb' }} /> Company Logo
                </h3>
                <p style={{ fontSize: '0.8125rem', color: '#3d4a5e', margin: '0 0 16px 0' }}>
                  Uploaded logo will appear on all employee payslips, offer letters, and system headers.
                </p>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
                  <div
                    style={{
                      width: 90,
                      height: 90,
                      borderRadius: 12,
                      border: '1.5px dashed #cbd5e1',
                      background: '#f8fafc',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    {company?.logo_url ? (
                      <img src={company.logo_url} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    ) : (
                      <Building2 size={36} style={{ color: '#475569' }} />
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0f172a' }}>
                      {company?.logo_url ? 'Active Logo' : 'No Logo Uploaded'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#3d4a5e', marginTop: 2 }}>
                      PNG, JPG or SVG (Max 5MB)
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label
                  className="set-upload"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    width: '100%',
                    padding: '10px 16px',
                    borderRadius: 10,
                    background: uploadingLogo ? '#94a3b8' : '#2563eb',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    cursor: uploadingLogo ? 'not-allowed' : 'pointer',
                    textAlign: 'center',
                    boxShadow: '0 2px 8px rgba(37, 99, 235, 0.2)',
                  }}
                >
                  <UploadCloud size={16} />
                  <span>{uploadingLogo ? 'Uploading to Cloudinary...' : 'Choose & Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    disabled={uploadingLogo}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>

            {/* Card 2: Authorized Signature */}
            <div className="section-card" style={{ borderTop: '3px solid #0056d6', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px 0' }}>
                  <FileSignature size={18} style={{ color: '#0056d6' }} /> Authorized Signature
                </h3>
                <p style={{ fontSize: '0.8125rem', color: '#3d4a5e', margin: '0 0 16px 0' }}>
                  Official digital signature used for salary slip approval and legal letters.
                </p>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
                  <div
                    style={{
                      width: 140,
                      height: 90,
                      borderRadius: 12,
                      border: '1.5px dashed #cbd5e1',
                      background: '#f8fafc',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    {company?.signature_url ? (
                      <img src={company.signature_url} alt="Signature" style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 4 }} />
                    ) : (
                      <span style={{ fontSize: '0.75rem', color: '#475569', fontStyle: 'italic' }}>No Signature</span>
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0f172a' }}>
                      {company?.signature_url ? 'Active Signature' : 'No Signature Uploaded'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#3d4a5e', marginTop: 2 }}>
                      Transparent PNG recommended (Max 5MB)
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label
                  className="set-upload"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    width: '100%',
                    padding: '10px 16px',
                    borderRadius: 10,
                    background: uploadingSignature ? '#94a3b8' : '#0056d6',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    cursor: uploadingSignature ? 'not-allowed' : 'pointer',
                    textAlign: 'center',
                    boxShadow: '0 2px 8px rgba(0, 86, 214, 0.2)',
                  }}
                >
                  <UploadCloud size={16} />
                  <span>{uploadingSignature ? 'Uploading to Cloudinary...' : 'Choose & Upload Signature'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSignatureUpload}
                    disabled={uploadingSignature}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Card 3: Signatory & Corporate Details Form */}
          <div className="section-card" style={{ borderTop: '3px solid #10b981' }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
              Signatory &amp; Document Footer Information
            </h3>
            <form onSubmit={handleSaveBrandingDetails} style={{ display: 'grid', gap: 16 }}>
              <div className="set-auto" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
                <div className="input-group">
                  <label className="input-label">Authorized Signatory Name / Title</label>
                  <input
                    className="input-field"
                    placeholder="e.g. Rahul Sharma (HR Department)"
                    value={brandingForm.authorized_signatory_name}
                    onChange={(e) => setBrandingForm({ ...brandingForm, authorized_signatory_name: e.target.value })}
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">Official Phone Number</label>
                  <input
                    className="input-field"
                    placeholder="e.g. +91 98765 43210"
                    value={brandingForm.phone}
                    onChange={(e) => setBrandingForm({ ...brandingForm, phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="set-auto" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
                <div className="input-group">
                  <label className="input-label">Official Email</label>
                  <input
                    type="email"
                    className="input-field"
                    placeholder="e.g. hr@company.com"
                    value={brandingForm.email}
                    onChange={(e) => setBrandingForm({ ...brandingForm, email: e.target.value })}
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">Official Website</label>
                  <input
                    className="input-field"
                    placeholder="e.g. www.company.com"
                    value={brandingForm.website}
                    onChange={(e) => setBrandingForm({ ...brandingForm, website: e.target.value })}
                  />
                </div>
              </div>

              <div className="input-group">
                <label className="input-label">Company Official Address</label>
                <input
                  className="input-field"
                  placeholder="e.g. Plot 45, Sector 62, Noida, UP - 201301"
                  value={brandingForm.company_address}
                  onChange={(e) => setBrandingForm({ ...brandingForm, company_address: e.target.value })}
                />
              </div>

              <div className="input-group">
                <label className="input-label">Registered Office (shown in letter footers)</label>
                <input
                  className="input-field"
                  placeholder="Leave blank if same as the official address"
                  value={brandingForm.registered_address}
                  onChange={(e) => setBrandingForm({ ...brandingForm, registered_address: e.target.value })}
                />
              </div>

              <div className="input-group">
                <label className="input-label">CIN Number</label>
                <input
                  className="input-field"
                  placeholder="e.g. U72900DL2020PTC123456"
                  value={brandingForm.cin_number}
                  onChange={(e) => setBrandingForm({ ...brandingForm, cin_number: e.target.value })}
                />
              </div>

              <div className="input-group">
                <label className="input-label">Payslip Footer Note / Disclaimer</label>
                <input
                  className="input-field"
                  placeholder="e.g. This is a computer-generated salary slip. We appreciate your hard work."
                  value={brandingForm.footer_text}
                  onChange={(e) => setBrandingForm({ ...brandingForm, footer_text: e.target.value })}
                />
              </div>

              <div className="set-save-row" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                <button
                  type="submit"
                  disabled={savingBranding}
                  style={{
                    padding: '10px 24px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#047857',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.875rem',
                    cursor: savingBranding ? 'not-allowed' : 'pointer',
                    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.25)',
                  }}
                >
                  {savingBranding ? 'Saving Details...' : 'Save Branding Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Holidays Tab */}
      {tab === 'holidays' && (
        <div className="section-card" style={{ borderTop: '3px solid #d97706' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
            <h3 style={{ marginBottom: 0 }}><Calendar size={18} style={{ color: 'var(--accent-amber)' }} /> Holiday Calendar</h3>
            <button
              onClick={() => setShowAdd('holiday')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 16px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
              className="set-add-btn"
            >
              + Add Holiday
            </button>
          </div>
                    <div className="pay-cards">
            {holidays.map((h) => (
              <div className="pay-card pay-card-row" key={h.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="pay-card-title" style={{ fontWeight: 700 }}>{h.name}</div>
                  <div className="pay-card-range">{h.holiday_date}</div>
                </div>
                <div className="set-actions">
                  <button type="button" className="pay-icon-btn" onClick={() => setShowAdd({ type: 'edit-holiday', holiday: h })} aria-label={`Edit ${h.name}`}>
                    <Pencil size={16} style={{ color: '#2563eb' }} />
                  </button>
                  <button type="button" className="pay-icon-btn pay-icon-danger" onClick={() => handleDeleteHoliday(h)} aria-label={`Delete ${h.name}`}>
                    <Trash2 size={16} style={{ color: '#e11d48' }} />
                  </button>
                </div>
              </div>
            ))}
          </div>
<div className="pay-table-view" style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead><tr><th style={{ whiteSpace: 'nowrap' }}>Date</th><th style={{ whiteSpace: 'nowrap' }}>Holiday</th><th style={{ whiteSpace: 'nowrap' }}>Actions</th></tr></thead>
              <tbody>
                {holidays.map((h) => (
                  <tr key={h.id}>
                    <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{h.holiday_date}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{h.name}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div className="table-row-actions">
                        <button className="btn btn-secondary btn-sm" onClick={() => setShowAdd({ type: 'edit-holiday', holiday: h })}>
                          <Pencil size={14} />
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDeleteHoliday(h)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {holidays.length === 0 && <div className="empty-state"><p>No holidays configured</p></div>}
        </div>
      )}

      {/* Departments */}
      {tab === 'departments' && (() => {
        const q = deptSearch.trim().toLowerCase();
        const visible = departments.filter((d) => !q || d.name.toLowerCase().includes(q) || (d.head_name || '').toLowerCase().includes(q));
        const noHead = departments.filter((d) => !d.head_id).length;
        const totalEmployees = departments.reduce((n, d) => n + (d.employee_count || 0), 0);
        const chip = (label, value, tone) => (
          <div style={{ padding: '8px 14px', borderRadius: 10, background: tone.bg, color: tone.fg, fontSize: '0.8rem', fontWeight: 600 }}>
            {label}: <span style={{ fontWeight: 800 }}>{value}</span>
          </div>
        );
        return (
          <div className="section-card" style={{ borderTop: '3px solid #2563eb' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
              <h3 style={{ marginBottom: 0 }}><Building size={18} style={{ color: 'var(--accent-blue)' }} /> Departments</h3>
              <button className="btn btn-primary btn-sm set-add-btn" onClick={() => setShowAdd('department')}>+ Add</button>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
              {chip('Departments', departments.length, { bg: '#eff6ff', fg: '#1d4ed8' })}
              {chip('Employees', totalEmployees, { bg: '#ecfdf5', fg: '#047857' })}
              {chip('Without head', noHead, noHead ? { bg: '#fffbeb', fg: '#b45309' } : { bg: '#f1f5f9', fg: '#475569' })}
              <input
                className="input-field set-search"
                style={{ marginLeft: 'auto', maxWidth: 260 }}
                placeholder="Search department or head..."
                value={deptSearch}
                onChange={(e) => setDeptSearch(e.target.value)}
              />
            </div>
                        <div className="pay-cards">
              {visible.map((d) => (
                <div
                  key={d.id}
                  {...rowClick(d.employee_count > 0 ? () => navigate(`/employees?department=${encodeURIComponent(d.name)}`) : null, 'pay-card')}
                >
                  <div className="pay-card-top">
                    <strong className="pay-card-title">{d.name}</strong>
                    <span className="pay-card-date">
                      {d.employee_count > 0 ? `${d.employee_count} ${d.employee_count === 1 ? 'employee' : 'employees'}` : 'Empty'}
                    </span>
                  </div>
                  <div>
                    {d.head_name ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.875rem' }}>
                        <span className="avatar" style={{ width: 28, height: 28, fontSize: '0.68rem' }}>
                          {d.head_name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                        </span>
                        {d.head_name}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowAdd({ type: 'edit-department', department: d })}
                        style={{ background: '#fffbeb', color: '#b45309', border: '1px dashed #f59e0b', borderRadius: 999, padding: '8px 14px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', minHeight: 40 }}
                      >
                        ⚠ No head · Assign
                      </button>
                    )}
                  </div>
                  <div className="set-actions" style={{ justifyContent: 'flex-end' }}>
                    <button type="button" className="pay-icon-btn" onClick={() => setShowAdd({ type: 'edit-department', department: d })} aria-label={`Edit ${d.name}`}>
                      <Pencil size={16} style={{ color: '#2563eb' }} />
                    </button>
                    <button type="button" className="pay-icon-btn pay-icon-danger" onClick={() => handleDeleteDepartment(d)} aria-label={`Delete ${d.name}`}>
                      <Trash2 size={16} style={{ color: '#e11d48' }} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
<div className="pay-table-view" style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead><tr><th style={{ whiteSpace: 'nowrap' }}>Name</th><th style={{ whiteSpace: 'nowrap' }}>Head</th><th style={{ whiteSpace: 'nowrap' }}>Employees</th><th style={{ whiteSpace: 'nowrap' }}>Actions</th></tr></thead>
                <tbody>
                  {visible.map((d) => (
                    <tr key={d.id} {...rowClick(d.employee_count > 0 ? () => navigate(`/employees?department=${encodeURIComponent(d.name)}`) : null)}>
                      <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{d.name}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {d.head_name ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span className="avatar" style={{ width: 26, height: 26, fontSize: '0.65rem' }}>
                              {d.head_name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                            </span>
                            {d.head_name}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowAdd({ type: 'edit-department', department: d })}
                            style={{ background: '#fffbeb', color: '#b45309', border: '1px dashed #f59e0b', borderRadius: 999, padding: '3px 12px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                          >
                            ⚠ No head · Assign
                          </button>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {d.employee_count > 0
                          ? `${d.employee_count} ${d.employee_count === 1 ? 'employee' : 'employees'}`
                          : <span style={{ color: 'var(--text-muted)' }}>Empty</span>}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div className="table-row-actions">
                          <button className="btn btn-secondary btn-sm" onClick={() => setShowAdd({ type: 'edit-department', department: d })}>
                            <Pencil size={14} />
                          </button>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteDepartment(d)}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {departments.length === 0 && <div className="empty-state"><p>No departments</p></div>}
            {departments.length > 0 && visible.length === 0 && <div className="empty-state"><p>No matching departments</p></div>}
          </div>
        );
      })()}

      {/* Sites */}
      {tab === 'sites' && (
        <div className="section-card" style={{ borderTop: '3px solid #059669' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
            <h3 style={{ marginBottom: 0 }}><MapPin size={18} style={{ color: 'var(--accent-emerald)' }} /> Sites</h3>
            <button className="btn btn-primary btn-sm set-add-btn" onClick={() => setShowAdd('site')}>+ Add</button>
          </div>
                    <div className="pay-cards">
            {sites.map((st) => (
              <div className="pay-card" key={st.id}>
                <strong className="pay-card-title">{st.name}</strong>
                <div className="pay-card-range">{[st.city, st.state, st.country].filter(Boolean).join(', ') || '—'}</div>
              </div>
            ))}
          </div>
<div className="pay-table-view" style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead><tr><th style={{ whiteSpace: 'nowrap' }}>Name</th><th style={{ whiteSpace: 'nowrap' }}>City</th><th style={{ whiteSpace: 'nowrap' }}>State</th><th style={{ whiteSpace: 'nowrap' }}>Country</th></tr></thead>
              <tbody>
                {sites.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{s.name}</td>
                    <td style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{s.city || '—'}</td>
                    <td style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{s.state || '—'}</td>
                    <td style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{s.country || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sites.length === 0 && <div className="empty-state"><MapPin size={48} /><p>No sites registered yet</p></div>}
        </div>
      )}

      {/* Geofencing */}
      {tab === 'geofence' && <GeofenceSettings />}

      {/* Selfie Verification */}
      {tab === 'selfie' && <SelfieSettings />}

      {/* Payroll Policy */}
      {tab === 'payroll-policy' && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="section-card" style={{ borderTop: '3px solid #7c3aed' }}>
            <h3 style={{ marginBottom: 8 }}><Wallet size={18} style={{ color: 'var(--accent-emerald)' }} /> Weekly Off Days</h3>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginBottom: 16 }}>
              Used by Payroll to tell a weekly off apart from an unpaid absence when calculating Loss of Pay.
            </p>
            {company && (
              <div className="set-days" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {WEEKDAY_LABELS.map((label, i) => {
                  const isOff = (company.weekly_off_days || []).includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      className={`btn ${isOff ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                      onClick={() => toggleWeeklyOff(i)}
                    >
                      <span className="sh-long">{label}</span><span className="sh-short">{label.slice(0, 3)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="section-card" style={{ borderTop: '3px solid #d97706' }}>
            <h3 style={{ marginBottom: 8 }}><Calendar size={18} style={{ color: 'var(--accent-amber)' }} /> Monthly Regularization Limit</h3>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginBottom: 16 }}>
              Maximum number of attendance regularization requests (pending + approved) an employee can submit per calendar month.
            </p>
            {company && (
              <div className="set-reg" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="input-field"
                  style={{ maxWidth: 120 }}
                  value={regLimitInput}
                  onChange={(e) => setRegLimitInput(e.target.value)}
                />
                <button
                  className="btn btn-primary btn-sm"
                  onClick={handleSaveRegLimit}
                  disabled={savingRegLimit || Number(regLimitInput) === company.max_monthly_regularizations}
                >
                  {savingRegLimit ? 'Saving...' : 'Save'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Audit Log */}
      {tab === 'audit-log' && (
        <div className="section-card" style={{ borderTop: '3px solid #dc2626' }}>
          <h3><ScrollText size={18} style={{ color: 'var(--accent-rose)' }} /> Audit Log</h3>
                    <div className="pay-cards">
            {auditLogs.map((log) => (
              <div className="pay-card" key={log.id}>
                <div className="pay-card-top">
                  <span style={{
                    display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: '0.8125rem', fontWeight: 600,
                    ...({
                      success: { background: '#ecfdf5', color: '#047857' },
                      danger: { background: '#fff1f2', color: '#be123c' },
                      neutral: { background: '#f1f5f9', color: '#475569' },
                    }[actionTone(log.action)]),
                  }}>{actionLabel(log.action)}</span>
                  <span className="pay-card-date">{new Date(log.created_at).toLocaleString()}</span>
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{log.actor_name}</div>
                <div className="pay-card-range">
                  {log.target_label
                    ? <>{log.target_label} <span style={{ color: 'var(--text-muted)' }}>· {entityLabel(log.entity_type)}</span></>
                    : entityLabel(log.entity_type)}
                </div>
              </div>
            ))}
          </div>
<div className="pay-table-view" style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead><tr><th style={{ whiteSpace: 'nowrap' }}>When</th><th style={{ whiteSpace: 'nowrap' }}>Actor</th><th style={{ whiteSpace: 'nowrap' }}>Action</th><th style={{ whiteSpace: 'nowrap' }}>Target</th></tr></thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', whiteSpace: 'nowrap' }}>{new Date(log.created_at).toLocaleString()}</td>
                    <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{log.actor_name}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{
                        display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: '0.8125rem', fontWeight: 600,
                        ...({
                          success: { background: '#ecfdf5', color: '#047857' },
                          danger: { background: '#fff1f2', color: '#be123c' },
                          neutral: { background: '#f1f5f9', color: '#475569' },
                        }[actionTone(log.action)]),
                      }}>{actionLabel(log.action)}</span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {log.target_label
                        ? <><span style={{ fontWeight: 500 }}>{log.target_label}</span> <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>· {entityLabel(log.entity_type)}</span></>
                        : <span style={{ color: 'var(--text-muted)' }}>{entityLabel(log.entity_type)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {auditLogs.length === 0 && <div className="empty-state"><ScrollText size={48} /><p>No audit activity yet</p></div>}
        </div>
      )}

      {/* Add Modals */}
      {showAdd === 'holiday' && (
        <AddHolidayModal onClose={() => setShowAdd(false)} onSuccess={loadAll} weeklyOffDays={company?.weekly_off_days || [5, 6]} />
      )}
      {showAdd?.type === 'edit-holiday' && (
        <EditHolidayModal holiday={showAdd.holiday} onClose={() => setShowAdd(false)} onSuccess={loadAll} />
      )}
      {showAdd === 'department' && (
        <AddDepartmentModal onClose={() => setShowAdd(false)} onSuccess={loadAll} />
      )}
      {showAdd?.type === 'edit-department' && (
        <EditDepartmentModal department={showAdd.department} onClose={() => setShowAdd(false)} onSuccess={loadAll} />
      )}
      {showAdd === 'site' && (
        <AddSiteModal onClose={() => setShowAdd(false)} onSuccess={loadAll} />
      )}
    </div>
  );
}

function AddHolidayModal({ onClose, onSuccess, weeklyOffDays = [5, 6] }) {
  const [form, setForm] = useState({ holiday_date: '', end_date: '', name: '', skip_weekends: true });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Mirror of the backend rule, used for the preview only. Backend is authoritative.
  const days = (() => {
    if (!form.holiday_date) return [];
    const start = new Date(`${form.holiday_date}T00:00:00`);
    const end = new Date(`${form.end_date || form.holiday_date}T00:00:00`);
    if (end < start) return [];
    const isRangeNow = form.end_date && form.end_date !== form.holiday_date;
    const out = [];
    for (let d = new Date(start); d <= end && out.length < 400; d.setDate(d.getDate() + 1)) {
      const mondayBased = (d.getDay() + 6) % 7;
      if (isRangeNow && form.skip_weekends && weeklyOffDays.includes(mondayBased)) continue;
      out.push(new Date(d));
    }
    return out;
  })();
  const isRange = !!form.end_date && form.end_date !== form.holiday_date;
  const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await createHoliday({
        holiday_date: form.holiday_date,
        name: form.name,
        end_date: isRange ? form.end_date : null,
        skip_weekends: isRange ? form.skip_weekends : false,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to add holiday');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal sheet title="Add Holiday" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        {error && <div style={{ marginBottom: 12, color: 'var(--accent-rose)', fontSize: '0.875rem' }}>{error}</div>}
        <div className="set-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="input-group">
            <label className="input-label">Start Date</label>
            <input type="date" className="input-field" value={form.holiday_date} onChange={(e) => setForm({ ...form, holiday_date: e.target.value })} required />
          </div>
          <div className="input-group">
            <label className="input-label">End Date <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
            <input type="date" className="input-field" min={form.holiday_date || undefined} value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
          </div>
        </div>
        <div className="input-group">
          <label className="input-label">Holiday Name</label>
          <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        {isRange && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', marginBottom: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.skip_weekends} onChange={(e) => setForm({ ...form, skip_weekends: e.target.checked })} />
            Skip weekly offs
          </label>
        )}
        {days.length > 0 && (
          <div style={{ padding: '8px 12px', borderRadius: 8, background: '#eff6ff', color: '#1d4ed8', fontSize: '0.8rem', fontWeight: 600 }}>
            {days.length === 1 ? fmt(days[0]) : `${days.length} days: ${fmt(days[0])} – ${fmt(days[days.length - 1])}`}
          </div>
        )}
        <div className="pay-modal-actions" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Adding...' : 'Add'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditHolidayModal({ holiday, onClose, onSuccess }) {
  const [form, setForm] = useState({ holiday_date: holiday.holiday_date, name: holiday.name });
  const [error, setError] = useState('');
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await updateHoliday(holiday.id, form);
      onSuccess();
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update holiday');
    }
  };
  return (
    <Modal sheet title="Edit Holiday" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        {error && <div style={{ marginBottom: 12, color: 'var(--accent-rose)', fontSize: '0.875rem' }}>{error}</div>}
        <div className="input-group">
          <label className="input-label">Date</label>
          <input type="date" className="input-field" value={form.holiday_date} onChange={(e) => setForm({ ...form, holiday_date: e.target.value })} required />
        </div>
        <div className="input-group">
          <label className="input-label">Holiday Name</label>
          <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div className="pay-modal-actions" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

function useEmployeeOptions() {
  const [employees, setEmployees] = useState([]);
  useEffect(() => {
    getEmployees(0, 1000)
      .then((res) => setEmployees(res.data.filter((e) => e.employment_status === 'active')))
      .catch(() => setEmployees([]));
  }, []);
  return employees;
}

function DepartmentFormModal({ title, submitLabel, initial, onSubmit, onClose }) {
  const employees = useEmployeeOptions();
  const [form, setForm] = useState({ name: initial?.name || '', head_id: initial?.head_id || '' });
  const [error, setError] = useState('');
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await onSubmit({ name: form.name, head_id: form.head_id || null });
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save department');
    }
  };
  return (
    <Modal sheet title={title} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        {error && <div style={{ marginBottom: 12, color: 'var(--accent-rose)', fontSize: '0.875rem' }}>{error}</div>}
        <div className="input-group">
          <label className="input-label">Department Name</label>
          <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div className="input-group">
          <label className="input-label">Department Head</label>
          <select className="input-field" value={form.head_id} onChange={(e) => setForm({ ...form, head_id: e.target.value })}>
            <option value="">Not assigned</option>
            {initial?.head_id && !employees.some((emp) => emp.id === initial.head_id) && (
              <option value={initial.head_id}>{initial.head_name}</option>
            )}
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.full_name}</option>
            ))}
          </select>
        </div>
        <div className="pay-modal-actions" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

function AddDepartmentModal({ onClose, onSuccess }) {
  return (
    <DepartmentFormModal
      title="Add Department"
      submitLabel="Create"
      onClose={onClose}
      onSubmit={async (data) => { await createDepartment(data); onSuccess(); }}
    />
  );
}

function EditDepartmentModal({ department, onClose, onSuccess }) {
  return (
    <DepartmentFormModal
      title="Edit Department"
      submitLabel="Save"
      initial={department}
      onClose={onClose}
      onSubmit={async (data) => { await updateDepartment(department.id, data); onSuccess(); }}
    />
  );
}

function AddSiteModal({ onClose, onSuccess }) {
  const [form, setForm] = useState({ name: '', address: '', city: '', state: '', country: '' });
  const handleSubmit = async (e) => {
    e.preventDefault();
    await createSite(form);
    onSuccess();
    onClose();
  };
  return (
    <Modal sheet title="Add Site" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="input-group">
          <label className="input-label">Site Name</label>
          <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div className="input-group">
          <label className="input-label">Address</label>
          <input className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </div>
        <div className="input-group">
          <label className="input-label">City</label>
          <input className="input-field" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </div>
        <div className="input-group">
          <label className="input-label">State</label>
          <input className="input-field" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
        </div>
        <div className="input-group">
          <label className="input-label">Country</label>
          <input className="input-field" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
        </div>
        <div className="pay-modal-actions" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Create</button>
        </div>
      </form>
    </Modal>
  );
}
