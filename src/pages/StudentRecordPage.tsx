import { uiError, uiText } from "../localization";
import { useEffect, useState, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  Loader2,
  User,
  HeartPulse,
  GraduationCap,
  Clock,
  Download,
  Printer,
  Upload,
  X,
  Users,
  MapPin,
  Building,
  Calendar,
  CreditCard,
  PhoneCall,
  ExternalLink,
  Copy,
  Check,
  Edit2,
  Save,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { formatEthiopianLabel, gregorianToEthiopian, ethiopianToGregorianIso } from '../utils/ethiopianCalendar';
import api from '../services/api';
import {
  getStudentAdmissionRecord,
  updateStudentAdmissionRecord,
  type StudentAdmissionRecord
} from '../services/schoolAdminService';
import { useUser } from '../context/UserContext';
import { EthiopianDatePicker } from '../components/EthiopianDatePicker';
import { exportToExcel } from '../utils/exportUtils';
import { buildStudentRecordPdf } from '../utils/studentRecordPdf';
import { buildStudentRecordExportSheet, studentRecordFilename } from '../utils/studentRecordExport';
import { printStudentRecord } from '../utils/studentRecordPrint';
import { StudentRecordDownloadDialog, type StudentRecordDownloadFormat } from '../components/StudentRecordDownloadDialog';

const displayValue = (value?: string | number | null) => {
  if (value === null || value === undefined || String(value).trim() === '') return '—';
  return String(value).trim();
};

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  if (Number.isNaN(Date.parse(value))) return value;
  const formatted = formatEthiopianLabel(value);
  return formatted || value;
};

const inputClass =
  'w-full mt-1 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-slate-800 dark:text-slate-100 transition-all';
const selectClass =
  'w-full mt-1 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-slate-800 dark:text-slate-100 transition-all cursor-pointer';

export const StudentRecordPage = () => {
  const { role } = useUser();
  const isSchoolAdmin = role === 'school-admin';
  const canEdit = role === 'school-admin' || role === 'super-admin';
  const { studentId } = useParams<{ studentId: string }>();
  const currentStudentIdRef = useRef(studentId);
  currentStudentIdRef.current = studentId;
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo =
    (location.state as { returnTo?: string } | null)?.returnTo || '/students';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<StudentAdmissionRecord | null>(null);

  const [viewingDoc, setViewingDoc] = useState<{ applicationId: string; fileName: string; hasFile?: boolean } | null>(null);
  const [docUrl, setDocUrl] = useState<string | null>(null);
  const [docType, setDocType] = useState<string | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [copiedParentId, setCopiedParentId] = useState(false);

  // ── Edit Mode State ──
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recordStudentId, setRecordStudentId] = useState<string | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [showDownloadDialog, setShowDownloadDialog] = useState(false);
  const [busyDownloadFormat, setBusyDownloadFormat] = useState<StudentRecordDownloadFormat | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const outputControllerRef = useRef<AbortController | null>(null);

  const handlePrint = async () => {
    if (!record || isPrinting) return;
    setIsPrinting(true);
    const controller = new AbortController();
    outputControllerRef.current = controller;
    try {
      await printStudentRecord(record, controller.signal);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        alert(uiError(err?.message || 'Failed to print record'));
      }
    } finally {
      setIsPrinting(false);
      outputControllerRef.current = null;
    }
  };

  const handleSelectDownloadFormat = async (format: StudentRecordDownloadFormat) => {
    if (!record || busyDownloadFormat) return;
    setBusyDownloadFormat(format);
    setDownloadError(null);
    try {
      const sheet = buildStudentRecordExportSheet(record);
      const filename = studentRecordFilename(record);
      if (format === 'pdf') {
        const blob = await buildStudentRecordPdf(sheet);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${filename}.pdf`;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        exportToExcel([sheet], filename);
      }
      setShowDownloadDialog(false);
    } catch (err: any) {
      setDownloadError(uiError(err?.message || 'Failed to download record'));
    } finally {
      setBusyDownloadFormat(null);
    }
  };

  const gregToEthStr = (dateStr?: string | null): string => {
    if (!dateStr || Number.isNaN(Date.parse(dateStr))) return '';
    const { year, month, day } = gregorianToEthiopian(dateStr);
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };

  const emptyForm = {
    name: '',
    ethDob: '',
    gender: '',
    place_of_birth: '',
    religion: '',
    ethDateRegistered: '',
    father_name: '',
    father_occupation: '',
    father_phone: '',
    mother_name: '',
    mother_occupation: '',
    mother_phone: '',
    address: '',
    applicant_phone: '',
    grade_applying: '',
    last_grade_completed: '',
    previous_school: '',
    blood_group: '',
    allergies: '',
    chronic_conditions: '',
    medications: '',
  };

  const [formData, setFormData] = useState(emptyForm);

  const handleStartEdit = () => {
    const a = record?.application;
    const s = record?.student;
    setFormData({
      name: a?.name || s?.name || '',
      ethDob: gregToEthStr(a?.dob),
      gender: a?.gender || '',
      place_of_birth: a?.place_of_birth || '',
      religion: a?.religion || '',
      ethDateRegistered: gregToEthStr(a?.date_registered || a?.created_at),
      father_name: a?.father_name || a?.parent_name || '',
      father_occupation: a?.father_occupation || '',
      father_phone: a?.father_phone || a?.parent_phone || '',
      mother_name: a?.mother_name || '',
      mother_occupation: a?.mother_occupation || '',
      mother_phone: a?.mother_phone || '',
      address: a?.address || '',
      applicant_phone: a?.applicant_phone || a?.phone || '',
      grade_applying: a?.grade_applying || a?.grade || '',
      last_grade_completed: a?.last_grade_completed || a?.grade || '',
      previous_school: a?.previous_school || '',
      blood_group: a?.blood_group || '',
      allergies: a?.allergies || '',
      chronic_conditions: a?.chronic_conditions || '',
      medications: a?.medications || '',
    });
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setFormData(emptyForm);
  };

  const handleSaveRecord = async () => {
    if (!studentId || saving) return;
    setSaving(true);
    try {
      const payload: Record<string, any> = { ...formData };
      // Convert Ethiopian dates to Gregorian ISO for the backend
      if (formData.ethDob) {
        payload.dob = ethiopianToGregorianIso(formData.ethDob);
      }
      if (formData.ethDateRegistered) {
        payload.date_registered = ethiopianToGregorianIso(formData.ethDateRegistered);
      }
      delete payload.ethDob;
      delete payload.ethDateRegistered;

      const updated = await updateStudentAdmissionRecord(studentId, payload);
      setRecord(updated);
      setRecordStudentId(studentId);
      setIsEditing(false);
      setFormData(emptyForm);
    } catch (err: any) {
      alert(uiError(err.response?.data?.message || err.message || 'Failed to save changes'));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyParentId = (text: string) => {
    if (!text || text === '—') return;
    navigator.clipboard.writeText(text);
    setCopiedParentId(true);
    setTimeout(() => setCopiedParentId(false), 2000);
  };

  const triggerFileSelect = (appId: string) => {
    setReplacingDocId(appId);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replacingDocId) return;

    if (file.size > 2 * 1024 * 1024) {
      alert(uiText("File size must be less than 2MB"));
      return;
    }

    const formDataUpload = new FormData();
    formDataUpload.append('transcript', file);

    try {
      setUploading(true);
      await api.post(`/school-admin/applications/${replacingDocId}/transcript/replace`, formDataUpload, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      alert(uiText("Transcript uploaded successfully"));

      // Refresh admission record and automatically preview
      if (studentId) {
        const res = await getStudentAdmissionRecord(studentId);
        if (currentStudentIdRef.current !== studentId) return;
        setRecord(res);
        setRecordStudentId(studentId);
        const updatedDoc = res.documents.find((d) => d.applicationId === replacingDocId || d.id.includes(replacingDocId));
        setViewingDoc({
          applicationId: replacingDocId,
          fileName: updatedDoc?.file_name || file.name,
          hasFile: true
        });
      }
    } catch (err: any) {
      alert(uiError(err.response?.data?.message || err.message || 'Failed to replace transcript'));
    } finally {
      setUploading(false);
      setReplacingDocId(null);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!studentId) return;
      setLoading(true);
      setError(null);
      setRecord(null);
      setRecordStudentId(null);
      setShowDownloadDialog(false);
      setBusyDownloadFormat(null);
      setDownloadError(null);
      setIsPrinting(false);
      try {
        const res = await getStudentAdmissionRecord(studentId);
        if (!cancelled) {
          setRecord(res);
          setRecordStudentId(studentId);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(
            uiError(err.response?.data?.message ||
              err.message ||
              'Failed to load student admission record')
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
      outputControllerRef.current?.abort();
      outputControllerRef.current = null;
    };
  }, [studentId]);

  useEffect(() => {
    let objectUrl: string | null = null;

    const fetchDoc = async () => {
      if (!viewingDoc) return;
      if (viewingDoc.hasFile === false) {
        setDocLoading(false);
        setDocUrl(null);
        setDocType(null);
        setDocError('No transcript document uploaded for this record yet.');
        return;
      }

      setDocLoading(true);
      setDocError(null);
      setDocUrl(null);
      setDocType(null);
      try {
        const response = await api.get(
          `/school-admin/applications/${viewingDoc.applicationId}/transcript`,
          { responseType: 'blob' }
        );
        const rawHeader = response.headers['content-type'];
        const contentType = typeof rawHeader === 'string' ? rawHeader : 'application/pdf';
        const blob = new Blob([response.data], { type: contentType });
        objectUrl = URL.createObjectURL(blob);
        setDocUrl(objectUrl);
        setDocType(contentType);
      } catch (err: any) {
        setDocError(
          err.response?.data?.message ||
          err.message ||
          'No transcript document uploaded for this record yet.'
        );
      } finally {
        setDocLoading(false);
      }
    };

    fetchDoc();
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setDocUrl(null);
      setDocType(null);
    };
  }, [viewingDoc]);

  const student = record?.student;
  const app = record?.application;
  const studentName = student?.name || app?.name || 'Student';
  const enrollmentStatus =
    student?.student_status ||
    (student?.status === 'Pending' ? 'Active' : student?.status) ||
    'Active';
  const applicationStatusLabel =
    app?.student_user_id || app?.registration_completed_at
      ? 'Enrolled / Active'
      : displayValue(app?.status).replace(/-/g, ' ');

  return (
    <div className="space-y-6 pb-12">
      <button
        type="button"
        onClick={() => navigate(returnTo)}
        className="flex items-center gap-1 text-blue-600 hover:underline text-xs font-bold uppercase tracking-widest"
      >
        <ArrowLeft size={14} />{uiText("Back")}</button>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">{uiText("Student Admission Record")}</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">{uiText("Complete admission details filled during student registration")}</p>
        </div>
        {record && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isPrinting}
              onClick={handlePrint}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              title={uiText("Print Admission Record")}
            >
              {isPrinting ? <Loader2 size={14} className="animate-spin text-blue-600" /> : <Printer size={14} />}
              {uiText("Print")}
            </button>
            <button
              type="button"
              disabled={busyDownloadFormat !== null}
              onClick={() => setShowDownloadDialog(true)}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
              title={uiText("Download Admission Record")}
            >
              {busyDownloadFormat ? <Loader2 size={14} className="animate-spin text-white" /> : <Download size={14} />}
              {uiText("Download")}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="animate-spin text-blue-600" size={32} />
        </div>
      ) : error ? (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-6">
          <p className="text-sm text-red-800 dark:text-red-200">{uiError(error)}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Current Enrollment Badge */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800 p-6 md:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-2xl">
                  <User size={24} />
                </div>
                <div>
                  <h2 className="text-xl font-black text-slate-900 dark:text-white">
                    {uiText(isEditing ? (formData.name || studentName) : studentName)}
                  </h2>
                  <p className="text-xs text-slate-400">{uiText("Digital ID: ")}<span className="font-mono font-bold text-slate-700 dark:text-slate-300">{uiText(displayValue(student?.digital_id || app?.digital_id))}</span></p>
                </div>
              </div>
              <span className="px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50 w-fit">
                {uiText(enrollmentStatus)}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Assigned Grade")}</p>
                <p className="font-bold dark:text-slate-200">{uiText(displayValue(student?.grade || app?.grade_applying))}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Assigned Section")}</p>
                <p className="font-bold dark:text-slate-200">
                  {uiText(student?.section_label
                    ? `${student.section_name || ''} — Section ${student.section_label}`.trim()
                    : displayValue(student?.section_name))}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Enrolled Date")}</p>
                <p className="font-bold dark:text-slate-200">{uiText(formatDate(student?.enrolled_at))}</p>
              </div>
            </div>
          </div>

          {/* Detailed Admission Application Data */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800 p-6 md:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-xl">
                  <GraduationCap size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">{uiText("Student Personal & Admission Details")}</h2>
                  <p className="text-xs text-slate-500">{uiText("Data submitted during application for admission")}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 w-fit">{uiText("Status: ")}{uiText(applicationStatusLabel)}
                </span>
                {record && !isEditing && (
                  <>
                    <button
                      type="button"
                      disabled={isPrinting}
                      onClick={handlePrint}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title={uiText("Print Admission Record")}
                    >
                      {isPrinting ? <Loader2 size={14} className="animate-spin text-blue-600" /> : <Printer size={14} />}
                      {uiText("Print")}
                    </button>
                    <button
                      type="button"
                      disabled={busyDownloadFormat !== null}
                      onClick={() => setShowDownloadDialog(true)}
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
                      title={uiText("Download Admission Record")}
                    >
                      {busyDownloadFormat ? <Loader2 size={14} className="animate-spin text-white" /> : <Download size={14} />}
                      {uiText("Download")}
                    </button>
                  </>
                )}
                {canEdit && !isEditing && (
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-lg shadow-blue-500/20 cursor-pointer"
                  >
                    <Edit2 size={14} />
                    {uiText("Edit Record")}
                  </button>
                )}
              </div>
            </div>

            {isEditing && (
              <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/40 rounded-xl flex items-center gap-2.5 text-xs text-blue-700 dark:text-blue-300 font-medium animate-in fade-in duration-300">
                <Edit2 size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{uiText("You are currently editing the demographic and admission details. Update the information below and click Save Changes.")}</span>
              </div>
            )}

            {/* 1. Student Personal Information (Demographics) */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                <User size={14} className="text-indigo-500" />{uiText("Personal Information")}</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Full Name")}</p>
                  {isEditing ? (
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className={inputClass}
                      placeholder={uiText("Student full name")}
                    />
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.name || student?.name))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Date of Birth")}</p>
                  {isEditing ? (
                    <div className="mt-1">
                      <EthiopianDatePicker
                        value={formData.ethDob}
                        onChange={(val) => setFormData({ ...formData, ethDob: val })}
                        placeholder={uiText("YYYY-MM-DD")}
                      />
                    </div>
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(formatDate(app?.dob))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Gender")}</p>
                  {isEditing ? (
                    <select
                      value={formData.gender}
                      onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                      className={selectClass}
                    >
                      <option value="">{uiText("Select Gender")}</option>
                      <option value="Male">{uiText("Male")}</option>
                      <option value="Female">{uiText("Female")}</option>
                    </select>
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.gender))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Digital ID")}</p>
                  <p className="font-bold dark:text-slate-200 font-mono">
                    {uiText(displayValue(student?.digital_id || app?.digital_id))}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Place of Birth")}</p>
                  {isEditing ? (
                    <input
                      type="text"
                      value={formData.place_of_birth}
                      onChange={(e) => setFormData({ ...formData, place_of_birth: e.target.value })}
                      className={inputClass}
                      placeholder={uiText("e.g. Bishoftu")}
                    />
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.place_of_birth))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Religion")}</p>
                  {isEditing ? (
                    <select
                      value={formData.religion}
                      onChange={(e) => setFormData({ ...formData, religion: e.target.value })}
                      className={selectClass}
                    >
                      <option value="">{uiText("Select Religion")}</option>
                      <option value="Orthodox">{uiText("Orthodox")}</option>
                      <option value="Muslim">{uiText("Muslim")}</option>
                      <option value="Protestant">{uiText("Protestant")}</option>
                      <option value="Catholic">{uiText("Catholic")}</option>
                      <option value="Other">{uiText("Other")}</option>
                      {Boolean(formData.religion && !['Orthodox', 'Muslim', 'Protestant', 'Catholic', 'Other'].includes(formData.religion)) && (
                        <option value={formData.religion}>{formData.religion}</option>
                      )}
                    </select>
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.religion))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Date Registered")}</p>
                  {isEditing ? (
                    <div className="mt-1">
                      <EthiopianDatePicker
                        value={formData.ethDateRegistered}
                        onChange={(val) => setFormData({ ...formData, ethDateRegistered: val })}
                        placeholder={uiText("YYYY-MM-DD")}
                      />
                    </div>
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(formatDate(app?.date_registered || app?.created_at))}</p>
                  )}
                </div>
              </div>
            </div>

            {/* 2. Family & Parent Information */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                <Users size={14} className="text-blue-500" />{uiText("Parents & Family Background")}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Father Info */}
                <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl space-y-2 border border-slate-100 dark:border-slate-800">
                  <p className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">{uiText("Father's Information")}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Full Name")}</p>
                      {isEditing ? (
                        <input
                          type="text"
                          value={formData.father_name}
                          onChange={(e) => setFormData({ ...formData, father_name: e.target.value })}
                          className={inputClass}
                          placeholder={uiText("Father's name")}
                        />
                      ) : (
                        <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.father_name || app?.parent_name))}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Occupation")}</p>
                      {isEditing ? (
                        <input
                          type="text"
                          value={formData.father_occupation}
                          onChange={(e) => setFormData({ ...formData, father_occupation: e.target.value })}
                          className={inputClass}
                          placeholder={uiText("Occupation")}
                        />
                      ) : (
                        <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.father_occupation))}</p>
                      )}
                    </div>
                    <div className="col-span-2">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Phone Number")}</p>
                      {isEditing ? (
                        <input
                          type="text"
                          value={formData.father_phone}
                          onChange={(e) => setFormData({ ...formData, father_phone: e.target.value })}
                          className={inputClass}
                          placeholder="+2519..."
                        />
                      ) : (
                        <p className="font-bold dark:text-slate-200 flex items-center gap-1">
                          <PhoneCall size={12} className="text-slate-400" />
                          {uiText(displayValue(app?.father_phone || app?.parent_phone))}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Mother Info */}
                <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl space-y-2 border border-slate-100 dark:border-slate-800">
                  <p className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">{uiText("Mother's Information")}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Full Name")}</p>
                      {isEditing ? (
                        <input
                          type="text"
                          value={formData.mother_name}
                          onChange={(e) => setFormData({ ...formData, mother_name: e.target.value })}
                          className={inputClass}
                          placeholder={uiText("Mother's name")}
                        />
                      ) : (
                        <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.mother_name))}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Occupation")}</p>
                      {isEditing ? (
                        <input
                          type="text"
                          value={formData.mother_occupation}
                          onChange={(e) => setFormData({ ...formData, mother_occupation: e.target.value })}
                          className={inputClass}
                          placeholder={uiText("Occupation")}
                        />
                      ) : (
                        <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.mother_occupation))}</p>
                      )}
                    </div>
                    <div className="col-span-2">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Phone Number")}</p>
                      {isEditing ? (
                        <input
                          type="text"
                          value={formData.mother_phone}
                          onChange={(e) => setFormData({ ...formData, mother_phone: e.target.value })}
                          className={inputClass}
                          placeholder="+2519..."
                        />
                      ) : (
                        <p className="font-bold dark:text-slate-200 flex items-center gap-1">
                          <PhoneCall size={12} className="text-slate-400" />
                          {uiText(displayValue(app?.mother_phone))}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Address & Residence Details */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                <MapPin size={14} className="text-rose-500" />{uiText("Address & Location Information")}</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-xs bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Full Address")}</p>
                  {isEditing ? (
                    <input
                      type="text"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      className={inputClass}
                      placeholder={uiText("Full address / City / Kebele")}
                    />
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.address))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Parent ID")}</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <p className="font-bold dark:text-slate-200 font-mono text-xs">
                      {uiText(displayValue(student?.parent_digital_id || app?.parent_digital_id || app?.parent_id || student?.parent_user_id))}
                    </p>
                    {Boolean(student?.parent_digital_id || app?.parent_digital_id || app?.parent_id || student?.parent_user_id) && (
                      <button
                        type="button"
                        onClick={() => handleCopyParentId(String(student?.parent_digital_id || app?.parent_digital_id || app?.parent_id || student?.parent_user_id))}
                        title={uiText("Copy Parent ID")}
                        className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        {copiedParentId ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Applicant Phone")}</p>
                  {isEditing ? (
                    <input
                      type="text"
                      value={formData.applicant_phone}
                      onChange={(e) => setFormData({ ...formData, applicant_phone: e.target.value })}
                      className={inputClass}
                      placeholder="+2519..."
                    />
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.applicant_phone || app?.phone))}</p>
                  )}
                </div>
              </div>
            </div>

            {/* 4. Academic Background */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                <Building size={14} className="text-amber-500" />{uiText("Academic History")}</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-xs bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Grade Applying For")}</p>
                  {isEditing ? (
                    <input
                      type="text"
                      value={formData.grade_applying}
                      onChange={(e) => setFormData({ ...formData, grade_applying: e.target.value })}
                      className={inputClass}
                      placeholder={uiText("e.g. 1, 2, KG 3")}
                    />
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.grade_applying || app?.grade))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Last Grade Completed")}</p>
                  {isEditing ? (
                    <input
                      type="text"
                      value={formData.last_grade_completed}
                      onChange={(e) => setFormData({ ...formData, last_grade_completed: e.target.value })}
                      className={inputClass}
                      placeholder={uiText("e.g. KG 3")}
                    />
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.last_grade_completed || app?.grade))}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Previous School")}</p>
                  {isEditing ? (
                    <input
                      type="text"
                      value={formData.previous_school}
                      onChange={(e) => setFormData({ ...formData, previous_school: e.target.value })}
                      className={inputClass}
                      placeholder={uiText("Previous school name")}
                    />
                  ) : (
                    <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.previous_school))}</p>
                  )}
                </div>
              </div>
            </div>

            {/* 5. Medical Information */}
            {Boolean(isEditing || app?.blood_group || app?.allergies || app?.chronic_conditions || app?.medications) && (
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                  <HeartPulse size={14} className="text-rose-500" />{uiText("Medical & Health Records")}</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs bg-rose-50/50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 p-4 rounded-xl">
                  <div>
                    <span className="text-[10px] font-bold text-rose-500 uppercase">{uiText("Blood Group")}</span>
                    {isEditing ? (
                      <select
                        value={formData.blood_group}
                        onChange={(e) => setFormData({ ...formData, blood_group: e.target.value })}
                        className={selectClass}
                      >
                        <option value="">{uiText("Select Blood Group")}</option>
                        <option value="A+">A+</option>
                        <option value="A-">A-</option>
                        <option value="B+">B+</option>
                        <option value="B-">B-</option>
                        <option value="AB+">AB+</option>
                        <option value="AB-">AB-</option>
                        <option value="O+">O+</option>
                        <option value="O-">O-</option>
                      </select>
                    ) : (
                      <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.blood_group))}</p>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-rose-500 uppercase">{uiText("Allergies")}</span>
                    {isEditing ? (
                      <input
                        type="text"
                        value={formData.allergies}
                        onChange={(e) => setFormData({ ...formData, allergies: e.target.value })}
                        className={inputClass}
                        placeholder={uiText("e.g. None or Peanuts")}
                      />
                    ) : (
                      <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.allergies))}</p>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-rose-500 uppercase">{uiText("Chronic Conditions")}</span>
                    {isEditing ? (
                      <input
                        type="text"
                        value={formData.chronic_conditions}
                        onChange={(e) => setFormData({ ...formData, chronic_conditions: e.target.value })}
                        className={inputClass}
                        placeholder={uiText("e.g. None or Asthma")}
                      />
                    ) : (
                      <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.chronic_conditions))}</p>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-rose-500 uppercase">{uiText("Current Medications")}</span>
                    {isEditing ? (
                      <input
                        type="text"
                        value={formData.medications}
                        onChange={(e) => setFormData({ ...formData, medications: e.target.value })}
                        className={inputClass}
                        placeholder={uiText("e.g. None or Inhaler")}
                      />
                    ) : (
                      <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.medications))}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom action buttons while editing */}
            {isEditing && (
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 animate-in fade-in duration-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleCancelEdit}
                  className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <X size={15} />
                  {uiText("Cancel")}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveRecord}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  {saving ? uiText("Saving Changes...") : uiText("Save Changes")}
                </button>
              </div>
            )}

            {/* 6. Exam Info if present */}
            {uiText((app?.exam_date || app?.exam_time || app?.exam_location || app?.exam_subjects || app?.exam_notes) && (
              <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-800/30 rounded-xl">
                <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-2 flex items-center gap-2">
                  <Clock size={12} />{uiText(" Placement Exam Information")}</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-[10px] text-amber-500 font-bold uppercase">{uiText("Date")}</span>
                    <p className="font-bold text-amber-800 dark:text-amber-200">{uiText(formatDate(app?.exam_date))}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-amber-500 font-bold uppercase">{uiText("Time")}</span>
                    <p className="font-bold text-amber-800 dark:text-amber-200">{uiText(displayValue(app?.exam_time))}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-amber-500 font-bold uppercase">{uiText("Location")}</span>
                    <p className="font-bold text-amber-800 dark:text-amber-200">{uiText(displayValue(app?.exam_location))}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-amber-500 font-bold uppercase">{uiText("Subjects")}</span>
                    <p className="font-bold text-amber-800 dark:text-amber-200">{uiText(displayValue(app?.exam_subjects))}</p>
                  </div>
                  {uiText(app?.exam_notes && (
                    <div className="md:col-span-4">
                      <span className="text-[10px] text-amber-500 font-bold uppercase">{uiText("Notes")}</span>
                      <p className="font-bold text-amber-800 dark:text-amber-200">{uiText(app.exam_notes)}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* 7. Finance & Registration completion if present */}
            {uiText((app?.finance_status || app?.registration_completed_at || app?.payment_amount != null || app?.payment_reference) && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs pt-4 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Finance Status")}</p>
                  <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.finance_status))}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Payment Amount")}</p>
                  <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.payment_amount))}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Payment Reference")}</p>
                  <p className="font-bold dark:text-slate-200">{uiText(displayValue(app?.payment_reference))}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Registration Completed")}</p>
                  <p className="font-bold dark:text-slate-200">{uiText(formatDate(app?.registration_completed_at))}</p>
                </div>
              </div>
            ))}
          </div>

          {/* 8. Documents & Transcripts */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800 p-6 md:p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-purple-100 text-purple-600 rounded-lg">
                <FileText size={20} />
              </div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">{uiText("Submitted Documents & Transcripts")}</h2>
            </div>

            {(!record?.documents || record.documents.length === 0) ? (
              <p className="text-sm text-slate-500">{uiText("No documents were submitted with this application.")}</p>
            ) : (
              <div className="space-y-3">
                {record.documents.map((doc) => {
                  const targetAppId = doc.applicationId || app?.id;
                  return (
                    <div
                      key={doc.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-blue-200 dark:hover:border-blue-800 transition-colors"
                    >
                      <div
                        className="cursor-pointer group flex-1"
                        onClick={() => {
                          if (targetAppId) {
                            setViewingDoc({ applicationId: targetAppId, fileName: doc.file_name, hasFile: doc.has_file });
                          }
                        }}
                      >
                        <p className="font-bold text-sm text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors flex items-center gap-2">
                          <FileText size={16} className="text-purple-500" />
                          {doc.file_name}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">{uiText("Academic Transcript Document")}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        {uiText(targetAppId && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setViewingDoc({ applicationId: targetAppId, fileName: doc.file_name, hasFile: doc.has_file })
                              }
                              className="px-4 py-2 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <FileText size={14} />{uiText(" View")}</button>
                            <a
                              href={`/api/school-admin/applications/${targetAppId}/transcript`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-4 py-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
                              onClick={(e) => {
                                e.preventDefault();
                                api
                                  .get(`/school-admin/applications/${targetAppId}/transcript`, {
                                    responseType: 'blob'
                                  })
                                  .then((res) => {
                                    const url = URL.createObjectURL(res.data);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    a.download = doc.file_name;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                  })
                                  .catch((err) => {
                                    alert(uiError(err.response?.data?.message || 'No transcript file available to download yet.'));
                                  });
                              }}
                            >
                              <Download size={14} />{uiText(" Download")}</a>
                            {isSchoolAdmin && (
                              <button
                                type="button"
                                disabled={uploading}
                                onClick={() => triggerFileSelect(targetAppId)}
                                className="px-4 py-2 text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 rounded-lg text-xs font-bold flex items-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                {uploading && replacingDocId === targetAppId ? (
                                  <>
                                    <Loader2 className="animate-spin" size={14} />{uiText(" Uploading...")}</>
                                ) : (
                                  <>
                                    <Upload size={14} />{uiText(" Re-upload")}</>
                                )}
                              </button>
                            )}
                          </>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Document viewer modal */}
      {viewingDoc && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800 w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-800/50">
              <h3 className="font-bold text-slate-800 dark:text-slate-100 truncate pr-4 text-sm flex items-center gap-2">
                <FileText size={16} className="text-blue-500" />
                {uiText(viewingDoc.fileName)}
              </h3>
              <div className="flex items-center gap-2">
                {uiText(docUrl && (
                  <a
                    href={docUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/40 hover:bg-blue-100 rounded-lg transition-colors"
                  >
                    <ExternalLink size={14} />{uiText("Open in New Tab / Print")}</a>
                ))}
                <button
                  type="button"
                  onClick={() => setViewingDoc(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                  title={uiText("Close document viewer")}
                  aria-label={uiText("Close document viewer")}
                >
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="flex-1 p-4 bg-slate-100 dark:bg-slate-950 overflow-auto flex items-center justify-center">
              {docLoading ? (
                <div className="flex flex-col items-center justify-center gap-2">
                  <Loader2 className="animate-spin text-blue-600" size={32} />
                  <span className="text-xs font-bold text-slate-400">{uiText("Loading Document...")}</span>
                </div>
              ) : docError ? (
                <div className="text-center p-6 bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/50 shadow-sm max-w-md">
                  <p className="text-sm font-bold text-rose-500 mb-2">{uiError(docError)}</p>
                  {isSchoolAdmin && (
                    <>
                      <p className="text-xs text-slate-400 mb-4">{uiText("Click below to upload a transcript document for this student record.")}</p>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => {
                          setViewingDoc(null);
                          if (viewingDoc) triggerFileSelect(viewingDoc.applicationId);
                        }}
                        className="px-4 py-2.5 bg-blue-600 text-white hover:bg-blue-700 rounded-xl text-xs font-bold inline-flex items-center gap-2 shadow-md transition-all cursor-pointer"
                      >
                        <Upload size={14} />{uiText(" Upload Transcript Document Now")}</button>
                    </>
                  )}
                </div>
              ) : docUrl ? (
                docType?.startsWith('image/') || viewingDoc.fileName.match(/\.(png|jpg|jpeg|gif|webp)$/i) ? (
                  <img src={docUrl} alt={uiText(viewingDoc.fileName)} className="max-w-full max-h-full object-contain rounded-lg shadow-md" />
                ) : (
                  <object data={docUrl} type={docType || 'application/pdf'} className="w-full h-full rounded-lg border border-slate-200 dark:border-slate-800">
                    <iframe title={uiText(viewingDoc.fileName)} src={docUrl} className="w-full h-full rounded-lg" />
                  </object>
                )
              ) : null}
            </div>
          </div>
        </div>
      )}
      {/* Download modal dialog */}
      {showDownloadDialog && (
        <StudentRecordDownloadDialog
          busyFormat={busyDownloadFormat}
          error={downloadError}
          onClose={() => {
            if (!busyDownloadFormat) {
              setShowDownloadDialog(false);
              setDownloadError(null);
            }
          }}
          onSelect={handleSelectDownloadFormat}
        />
      )}

      {/* Hidden file input for re-uploading documents */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".pdf,.png,.jpg,.jpeg"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  );
};

export default StudentRecordPage;
