import { uiError, uiText, localeTag } from "../localization";
import { useState, useEffect, useCallback } from 'react';
import {
  ChevronDown,
  Download,
  BarChart3,
  Users,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Filter,
  Lock,
  Power,
  RefreshCw,
  Search,
  Unlock,
} from 'lucide-react';
import * as vicePrincipalService from '../services/vicePrincipalService';
import { useUser } from '../context/UserContext';
import {
  getCurrentECYear,
  ecYearToGregorian,
  getCurrentSemester,
  formatSemester,
  getAvailableGregorianYears,
  gregorianToECYear,
} from '../utils/ethiopianCalendar';

interface VpGradeGroup {
  id: string;
  name: string;
  grade_name?: string;
  sections: Section[];
}

interface Section {
  id: string;
  section_name: string;
  student_count: number;
  capacity: number;
}

interface Student {
  id: string;
  user_id: string;
  name: string;
  grade: string;
  section: string;
  enrollment_date: string;
}

interface Course {
  id: string;
  name: string;
  code: string;
  teacher_id?: string;
  teacher_name?: string;
}

interface StudentGrade {
  id: string;
  name: string;
  total?: number;
  average?: number;
  rank?: number;
  grades: Record<string, any>;
}

type SubmissionStatusFilter = 'all' | 'submitted' | 'not_submitted' | 'unlocked';

interface VPGradeSubmission {
  id: string;
  course_id: string;
  course_name: string;
  course_code: string;
  grade_level?: string | null;
  section_name?: string | null;
  teacher_name: string;
  submission_type: string;
  academic_year: string;
  semester: number;
  submitted_at?: string | null;
  is_locked: boolean;
  submission_stage?: string | null;
}

export const VPGradeManagement = () => {
  const { gradeSubmissionOpen, setGradeSubmissionOpen, user } = useUser();
  const [grades, setGrades] = useState<VpGradeGroup[]>([]);
  const [selectedGrade, setSelectedGrade] = useState<string | null>(null);
  const [selectedGradeGroup, setSelectedGradeGroup] = useState<VpGradeGroup | null>(null);
  const [selectedSection, setSelectedSection] = useState<Section | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>(() => ecYearToGregorian(getCurrentECYear()));
  const [selectedSemester, setSelectedSemester] = useState<string>(() => formatSemester(getCurrentSemester()));
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [studentGrades, setStudentGrades] = useState<StudentGrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingSectionData, setLoadingSectionData] = useState(false);
  const [generatingResults, setGeneratingResults] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'section-grades' | 'submissions-review'>('section-grades');
  const [completionFilter, setCompletionFilter] = useState<'all' | 'complete' | 'incomplete'>('all');
  const [updatingSubmissionWindow, setUpdatingSubmissionWindow] = useState(false);
  const [submissions, setSubmissions] = useState<VPGradeSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [unlockingSubmissionId, setUnlockingSubmissionId] = useState<string | null>(null);
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState<SubmissionStatusFilter>('all');
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [submissionGradeFilter, setSubmissionGradeFilter] = useState('all');
  const [submissionSectionFilter, setSubmissionSectionFilter] = useState('all');
  const [submissionPage, setSubmissionPage] = useState(1);
  const [submissionMaxRows, setSubmissionMaxRows] = useState(10);
  const [unlockWindowDays, setUnlockWindowDays] = useState(100);
  const [toast, setToast] = useState<{ show: boolean; message: string; type: 'success' | 'error' }>({ show: false, message: '', type: 'success' });

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 4000);
  };

  useEffect(() => {
    fetchGradesAndSections();
    void vicePrincipalService.getGradeSubmissionPolicy()
      .then((policy) => setUnlockWindowDays(policy.unlockWindowDays))
      .catch(() => setUnlockWindowDays(100));
  }, []);

  useEffect(() => {
    const semNum = selectedSemester === 'First Semester' ? 1 : 2;
    void fetchGradeSubmissions(selectedYear, semNum);
  }, [selectedYear, selectedSemester]);

  const fetchGradesAndSections = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await vicePrincipalService.getGradesAndSections();
      setGrades(
        (Array.isArray(data) ? data : []).map((grade: any) => ({
          id: grade.id,
          name: grade.name ?? grade.grade_name ?? 'Unnamed Grade',
          grade_name: grade.grade_name ?? grade.name,
          sections: Array.isArray(grade.sections) ? grade.sections : [],
        }))
      );
    } catch (err: any) {
      const message = err.response?.data?.message || 'Failed to fetch grades and sections';
      setError(uiText(message));
      showToast(uiText(message), 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchGradeSubmissions = async (academicYear = selectedYear, semester = selectedSemester === 'First Semester' ? 1 : 2) => {
    try {
      setLoadingSubmissions(true);
      const data = await vicePrincipalService.getVPGradeSubmissions(academicYear, semester);
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch grade submissions:', err);
      showToast(uiText("Failed to fetch teacher grade submissions"), 'error');
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const normalizeGradeLevel = (gradeLevel?: string | null) => {
    if (!gradeLevel) return '';
    const normalized = gradeLevel.replace(/^Grade\s*/i, '').trim();
    return normalized ? `Grade ${normalized}` : '';
  };

  const isNotSubmitted = (submission: VPGradeSubmission) =>
    submission.submission_stage === 'not_submitted' || !submission.submitted_at;

  const isSubmittedAndLocked = (submission: VPGradeSubmission) =>
    submission.is_locked
    || submission.submission_stage === 'submitted'
    || submission.submission_stage === 'finalized';

  const currentAcademicYear = ecYearToGregorian(getCurrentECYear());
  const currentSemester = getCurrentSemester();
  const unlockWindowMs = unlockWindowDays * 24 * 60 * 60 * 1000;

  const canUnlockSubmission = (submission: VPGradeSubmission) => {
    if (!submission.is_locked || !submission.submitted_at) return false;
    const isCurrentPeriod = submission.academic_year === currentAcademicYear
      && Number(submission.semester) === currentSemester;
    const submittedAt = new Date(submission.submitted_at).getTime();
    const age = Date.now() - submittedAt;
    return isCurrentPeriod && Number.isFinite(submittedAt) && age >= 0 && age <= unlockWindowMs;
  };

  const handleUnlockSubmission = async (submission: VPGradeSubmission) => {
    if (!canUnlockSubmission(submission)) {
      showToast(uiText("Unlock denied: only submissions from the active semester and within {{value0}} days can be unlocked.", { value0: unlockWindowDays }), 'error');
      return;
    }

    const confirmed = window.confirm(
      uiText("Are you sure you want to unlock \"{{value0}}\" ({{value1}}) for {{value2}}?\n\nThis grants the teacher permission to correct and resubmit this assessment.", { value0: submission.course_name, value1: submission.submission_type, value2: submission.teacher_name })
    );
    if (!confirmed) return;

    try {
      setUnlockingSubmissionId(submission.id);
      const response = await vicePrincipalService.unlockGradeSubmission({
        courseId: submission.course_id,
        submissionType: submission.submission_type,
        academicYear: submission.academic_year,
        semester: Number(submission.semester),
      });
      showToast(uiText(response.message || 'Submission unlocked successfully'), 'success');
      await fetchGradeSubmissions(submission.academic_year, Number(submission.semester));
      if (selectedGradeGroup && selectedSection) {
        await handleSectionSelect(selectedGradeGroup, selectedSection, selectedYear, selectedSemester);
      }
    } catch (err: any) {
      const message = err.response?.data?.message || err.message || 'Failed to unlock grade submission';
      showToast(uiText(message), 'error');
    } finally {
      setUnlockingSubmissionId(null);
    }
  };

  const handleSectionSelect = useCallback(async (grade: VpGradeGroup, section: Section, yearOverride?: string, semOverride?: string) => {
    setSelectedGrade(grade.grade_name ?? grade.name);
    setSelectedGradeGroup(grade);
    setSelectedSection(section);
    setLoadingSectionData(true);

    const yearToUse = yearOverride ?? selectedYear;
    const semToUse = semOverride ?? selectedSemester;
    const semNum = semToUse === 'First Semester' ? 1 : 2;

    try {
      console.log(`[VPGradeManagement] Fetching data for section: ${section.id}, Year: ${yearToUse}, Semester: ${semNum} (${semToUse})`);

      const [studentsData, coursesData, gradesData] = await Promise.all([
        vicePrincipalService.getStudentsBySection(section.id, yearToUse),
        vicePrincipalService.getCoursesBySection(section.id),
        vicePrincipalService.getSectionGrades(section.id, yearToUse, semNum)
      ]);

      console.log(`[VPGradeManagement] Data fetched successfully - Students: ${studentsData.length}, Courses: ${coursesData.length}, Grades: ${gradesData.grades?.length || 0}`);

      setStudents(studentsData);
      setCourses(coursesData);
      setStudentGrades(gradesData.grades);

      // Check if data was fetched from a different semester
      if (gradesData.queriedSemester !== gradesData.availableDataSemester && gradesData.availableDataSemester) {
        const semesterName = gradesData.availableDataSemester === 1 ? 'First Semester' : 'Second Semester';
        showToast(uiText("Note: Showing grades from {{value0}} (no data for {{value1}})", { value0: semesterName, value1: semToUse }), 'success');
      }
    } catch (err: any) {
      const message = err.response?.data?.message || 'Failed to fetch section data';
      console.error(`[VPGradeManagement] Error fetching section data:`, err);
      showToast(uiText(message), 'error');
    } finally {
      setLoadingSectionData(false);
    }
  }, [selectedYear, selectedSemester]);

  const handleGradeSelect = useCallback((gradeName: string) => {
    const grade = grades.find((g) => g.grade_name === gradeName);
    if (!grade) {
      setSelectedGrade(null);
      setSelectedGradeGroup(null);
      setSelectedSection(null);
      setStudents([]);
      setCourses([]);
      setStudentGrades([]);
      return;
    }

    setSelectedGrade(grade.grade_name ?? grade.name);
    setSelectedGradeGroup(grade);
    setSelectedSection(null);
    setStudents([]);
    setCourses([]);
    setStudentGrades([]);

    if (grade.sections.length === 1) {
      handleSectionSelect(grade, grade.sections[0]);
    }
  }, [grades, handleSectionSelect]);

  const getExportPayload = () => {
    const headers = ['Student Name', ...courses.map(c => c.name), 'Total', 'Average', 'Rank'];
    const rows = studentGrades.map((student) => {
      const complete = isStudentGradeComplete(student);
      return [
        student.name,
        ...courses.map((course) => student.grades[course.id]?.score ?? '-'),
        complete && typeof student.total === 'number' && !isNaN(student.total) ? student.total.toFixed(2) : '-',
        complete && typeof student.average === 'number' && !isNaN(student.average) ? student.average.toFixed(2) : '-',
        complete && student.rank ? student.rank : '-'
      ];
    });

    return { headers, rows };
  };



  const exportToExcel = () => {
    if (!selectedSection || studentGrades.length === 0) return;

    const { headers, rows } = getExportPayload();
    const colCount = headers.length;
    const gradeName = selectedGrade || '';
    const sectionName = selectedSection.section_name || '';
    const ecYear = gregorianToECYear(selectedYear);
    const semesterLabel = selectedSemester === 'First Semester' ? '1st Semester' : '2nd Semester';

    const titleBlock = `
      <tr>
        <td colspan="${colCount}" style="text-align:center;font-size:16px;font-weight:bold;padding:14px 8px 2px;border:none;letter-spacing:0.5px;">
          ZIQUALA ABO MONASTERY PRIMARY SCHOOL STUDENT TRANSCRIPT SHEET
        </td>
      </tr>
      <tr>
        <td colspan="${colCount}" style="text-align:center;font-size:14px;font-weight:bold;padding:4px 8px 2px;border:none;">
          ${gradeName} &mdash; Section ${sectionName}
        </td>
      </tr>
      <tr>
        <td colspan="${colCount}" style="text-align:center;font-size:13px;padding:2px 8px 12px;border:none;">
          ${ecYear} E.C. &nbsp;|&nbsp; ${semesterLabel}
        </td>
      </tr>
      <tr><td colspan="${colCount}" style="padding:4px;border:none;"></td></tr>
    `;

    const tableRows = [
      `<tr>${headers.map((header) => `<th style="background:#1e3a5f;color:#ffffff;border:1px solid #d1d5db;padding:8px;text-align:left;font-size:13px;">${header}</th>`).join('')}</tr>`,
      ...rows.map((row, i) => `<tr>${row.map((cell) => `<td style="background:${i % 2 === 0 ? '#f9fafb' : '#ffffff'};border:1px solid #d1d5db;padding:8px;font-size:13px;">${String(cell)}</td>`).join('')}</tr>`)
    ].join('');

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{margin:1cm}body{font-family:Arial,sans-serif;}</style></head><body><table width="100%" style="border-collapse:collapse;">${titleBlock}${tableRows}</table></body></html>`;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);

    const element = document.createElement('a');
    element.href = url;
    element.download = `${gradeName}-Section-${sectionName}-grades.xls`;
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    URL.revokeObjectURL(url);

    showToast(uiText("Grades exported to Excel"), 'success');
  };

  // Reload section grades whenever the year or semester filter changes
  useEffect(() => {
    if (selectedSection && selectedGradeGroup) {
      handleSectionSelect(selectedGradeGroup, selectedSection, selectedYear, selectedSemester);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear, selectedSemester]);

  const handleGenerateResults = async () => {
    if (!selectedSection) return;

    const semNum = selectedSemester === 'First Semester' ? 1 : 2;
    setGeneratingResults(true);
    try {
      const results = await vicePrincipalService.generateSectionResults(selectedSection.id, selectedYear, semNum);

      // Update the studentGrades with the calculated values
      const updatedGrades = studentGrades.map(sg => {
        const result = results.find((r: any) => r.student_id === sg.id);
        if (result) {
          return {
            ...sg,
            total: result.total,
            average: result.average,
            rank: result.rank
          };
        }
        return sg;
      });

      setStudentGrades(updatedGrades);
      showToast(uiText("Results generated successfully"), 'success');
    } catch (err: any) {
      const message = err.response?.data?.message || 'Failed to generate results';
      showToast(uiText(message), 'error');
    } finally {
      setGeneratingResults(false);
    }
  };

  const handleSubmissionWindowToggle = async () => {
    if (updatingSubmissionWindow) return;
    const nextValue = !gradeSubmissionOpen;
    try {
      setUpdatingSubmissionWindow(true);
      await vicePrincipalService.setGradeSubmissionOpen(nextValue);
      setGradeSubmissionOpen(nextValue);
      showToast(uiText("Grade submission is now {{value0}}.", { value0: uiText(nextValue ? 'open' : 'closed') }), 'success');
    } catch (err: any) {
      const message = err.response?.data?.message || 'Failed to update grade submission status';
      showToast(uiText(message), 'error');
    } finally {
      setUpdatingSubmissionWindow(false);
    }
  };

  const isStudentGradeComplete = (student: StudentGrade) =>
    courses.length > 0 && Object.keys(student.grades).length === courses.length;

  const completeStudentCount = studentGrades.filter(isStudentGradeComplete).length;
  const incompleteStudentCount = studentGrades.length - completeStudentCount;
  const visibleStudentGrades = studentGrades.filter((student) => {
    if (completionFilter === 'complete') return isStudentGradeComplete(student);
    if (completionFilter === 'incomplete') return !isStudentGradeComplete(student);
    return true;
  });

  const submissionGradeOptions = Array.from(new Set(
    submissions.map((submission) => normalizeGradeLevel(submission.grade_level)).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const submissionSectionOptions = Array.from(new Set(
    submissions
      .filter((submission) => submissionGradeFilter === 'all'
        || normalizeGradeLevel(submission.grade_level) === submissionGradeFilter)
      .map((submission) => submission.section_name)
      .filter((section): section is string => Boolean(section))
  )).sort();

  const submissionsInSelectedClassFilters = submissions.filter((submission) => {
    if (submissionGradeFilter !== 'all'
      && normalizeGradeLevel(submission.grade_level) !== submissionGradeFilter) return false;
    if (submissionSectionFilter !== 'all'
      && submission.section_name !== submissionSectionFilter) return false;
    return true;
  });

  const visibleSubmissions = submissionsInSelectedClassFilters.filter((submission) => {
    const notSubmitted = isNotSubmitted(submission);
    const submitted = isSubmittedAndLocked(submission);
    const unlocked = !submission.is_locked && !notSubmitted;

    if (submissionStatusFilter === 'submitted' && !submitted) return false;
    if (submissionStatusFilter === 'not_submitted' && !notSubmitted) return false;
    if (submissionStatusFilter === 'unlocked' && !unlocked) return false;

    const query = submissionSearch.trim().toLowerCase();
    if (!query) return true;
    return [
      submission.teacher_name,
      submission.course_name,
      submission.course_code,
      submission.grade_level,
      submission.section_name,
      submission.submission_type,
    ].some((value) => value?.toLowerCase().includes(query));
  });

  const submissionTotalPages = Math.max(1, Math.ceil(visibleSubmissions.length / submissionMaxRows));
  const activeSubmissionPage = Math.min(submissionPage, submissionTotalPages);
  const submissionFirstRow = (activeSubmissionPage - 1) * submissionMaxRows;
  const paginatedSubmissions = visibleSubmissions.slice(
    submissionFirstRow,
    submissionFirstRow + submissionMaxRows
  );

  useEffect(() => {
    setSubmissionPage(1);
  }, [
    selectedYear,
    selectedSemester,
    submissionSearch,
    submissionGradeFilter,
    submissionSectionFilter,
    submissionStatusFilter,
    submissionMaxRows,
  ]);

  useEffect(() => {
    setSubmissionPage((page) => Math.min(page, submissionTotalPages));
  }, [submissionTotalPages]);

  const submittedCount = submissionsInSelectedClassFilters.filter(isSubmittedAndLocked).length;
  const notSubmittedCount = submissionsInSelectedClassFilters.filter(isNotSubmitted).length;
  const unlockedCount = submissionsInSelectedClassFilters.filter((submission) =>
    !submission.is_locked && !isNotSubmitted(submission)
  ).length;

  const renderSubmissionsReview = () => (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2rem] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
              <Unlock className="text-indigo-600" size={20} />{uiText("Teacher Grade Submissions & Unlock Permissions")}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{uiText("Filter submissions to detect who has and has not submitted grades.")}<span className="font-semibold text-amber-600 dark:text-amber-400 ml-1">{uiText("(Unlock Rule: Active Semester Only & ≤ ")}{unlockWindowDays}{uiText(" Days From Submission)")}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchGradeSubmissions()}
            disabled={loadingSubmissions}
            className="flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-all disabled:opacity-60"
          >
            <RefreshCw size={14} className={loadingSubmissions ? 'animate-spin' : ''} />{uiText("Refresh")}</button>
        </div>

        <div className="flex flex-col xl:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={uiText("Search by teacher, course, assessment, grade or section...")}
              value={submissionSearch}
              onChange={(event) => setSubmissionSearch(event.target.value)}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
            />
          </div>
          <div className="relative min-w-[160px]">
            <BookOpen size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <select
              value={submissionGradeFilter}
              onChange={(event) => {
                setSubmissionGradeFilter(event.target.value);
                setSubmissionSectionFilter('all');
              }}
              className="w-full pl-9 pr-8 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500 appearance-none cursor-pointer"
              aria-label={uiText("Filter submissions by grade level")}
            >
              <option value="all">{uiText("All Grade Levels")}</option>
              {submissionGradeOptions.map((grade) => <option key={grade} value={grade}>{uiText(grade)}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
          <div className="relative min-w-[150px]">
            <Users size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <select
              value={submissionSectionFilter}
              onChange={(event) => setSubmissionSectionFilter(event.target.value)}
              className="w-full pl-9 pr-8 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500 appearance-none cursor-pointer"
              aria-label={uiText("Filter submissions by section")}
            >
              <option value="all">{uiText("All Sections")}</option>
              {submissionSectionOptions.map((section) => <option key={section} value={section}>{uiText(section)}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0 overflow-x-auto">
            <Filter size={13} className="text-slate-400 ml-1 shrink-0" />
            {([
              { key: 'all', label: 'All', count: submissionsInSelectedClassFilters.length },
              { key: 'submitted', label: 'Submitted', count: submittedCount },
              { key: 'not_submitted', label: 'Not Submitted', count: notSubmittedCount },
              { key: 'unlocked', label: 'Unlocked', count: unlockedCount },
            ] as Array<{ key: SubmissionStatusFilter; label: string; count: number }>).map((filter) => (
              <button
                key={filter.key}
                type="button"
                onClick={() => setSubmissionStatusFilter(filter.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wide transition-all whitespace-nowrap ${submissionStatusFilter === filter.key
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
              >
                {uiText(filter.label)}{uiText(filter.key !== 'all' ? ` (${filter.count})` : '')}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-full text-[11px] font-bold text-slate-600 dark:text-slate-300">
            <span className="w-2 h-2 rounded-full bg-slate-400" />{uiText(" Total Assessments: ")}{submissionsInSelectedClassFilters.length}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 dark:bg-emerald-900/20 rounded-full text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            <Lock size={11} />{uiText(" Submitted & Locked: ")}{submittedCount}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 dark:bg-amber-900/20 rounded-full text-[11px] font-bold text-amber-700 dark:text-amber-400">
            <Clock3 size={11} />{uiText(" Not Submitted / Pending: ")}{notSubmittedCount}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 dark:bg-indigo-900/20 rounded-full text-[11px] font-bold text-indigo-700 dark:text-indigo-400">
            <Unlock size={11} />{uiText(" Unlocked (Editable): ")}{unlockedCount}
          </span>
        </div>

        {loadingSubmissions ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-10 h-10 border-4 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin" />
          </div>
        ) : visibleSubmissions.length === 0 ? (
          <div className="text-center py-16 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
            <Lock className="mx-auto text-slate-400 mb-3" size={32} />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              {uiText(submissions.length === 0 ? 'No Grade Submissions Found' : 'No results match your selected filters')}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {uiText(submissions.length === 0
                ? 'Submission records will appear here when courses and assessments are available.'
                : 'Try a different grade, section, status, or search term.')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4">{uiText("Course & Code")}</th>
                  <th className="py-3 px-4">{uiText("Grade & Section")}</th>
                  <th className="py-3 px-4">{uiText("Teacher Name")}</th>
                  <th className="py-3 px-4">{uiText("Assessment Type")}</th>
                  <th className="py-3 px-4">{uiText("Academic Period")}</th>
                  <th className="py-3 px-4">{uiText("Submitted At")}</th>
                  <th className="py-3 px-4">{uiText("Status")}</th>
                  <th className="py-3 px-4 text-right">{uiText("VP Permission Action")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedSubmissions.map((submission) => {
                  const notSubmitted = isNotSubmitted(submission);
                  const canUnlock = canUnlockSubmission(submission);
                  const samePeriod = submission.academic_year === currentAcademicYear
                    && Number(submission.semester) === currentSemester;
                  const gradeLabel = normalizeGradeLevel(submission.grade_level);

                  return (
                    <tr key={submission.id} className={notSubmitted ? 'bg-amber-50/30 dark:bg-amber-900/10' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'}>
                      <td className="py-4 px-4">
                        <p className="font-bold text-sm text-slate-800 dark:text-white">{uiText(submission.course_name)}</p>
                        <p className="text-xs text-slate-400">{uiText(submission.course_code)}</p>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {uiText(gradeLabel && <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded font-bold text-xs">{uiText(gradeLabel)}</span>)}
                          {uiText(submission.section_name && <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded font-bold text-xs">{uiText(submission.section_name)}</span>)}
                          {!gradeLabel && !submission.section_name && <span className="text-xs text-slate-400 italic">{uiText("General")}</span>}
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-xs font-black">
                            {uiText((submission.teacher_name || '?').charAt(0).toUpperCase())}
                          </div>
                          <span className="font-semibold text-sm text-slate-700 dark:text-slate-300">{uiText(submission.teacher_name || 'Unknown Teacher')}</span>
                        </div>
                      </td>
                      <td className="py-4 px-4"><span className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-lg text-xs font-bold uppercase tracking-wider">{uiText(submission.submission_type)}</span></td>
                      <td className="py-4 px-4 text-xs font-medium text-slate-600 dark:text-slate-400">{gregorianToECYear(submission.academic_year)}{uiText(" E.C. &bull; Semester ")}{submission.semester}</td>
                      <td className="py-4 px-4 text-xs text-slate-500">
                        {uiText(submission.submitted_at ? new Date(submission.submitted_at).toLocaleString(localeTag()) : <span className="text-amber-600 dark:text-amber-400 italic font-semibold">{uiText("Not yet submitted")}</span>)}
                      </td>
                      <td className="py-4 px-4">
                        {notSubmitted ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-full text-xs font-extrabold border border-amber-200 dark:border-amber-800"><Clock3 size={12} />{uiText(" Not Submitted")}</span>
                        ) : submission.is_locked ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400 rounded-full text-xs font-extrabold border border-rose-200 dark:border-rose-800"><Lock size={12} />{uiText(" Submitted & Locked")}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-full text-xs font-extrabold border border-emerald-200 dark:border-emerald-800"><Unlock size={12} />{uiText(" Unlocked (Editable)")}</span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-right">
                        {notSubmitted ? (
                          <span className="text-xs text-amber-600 dark:text-amber-400 font-bold inline-flex items-center gap-1"><Clock3 size={13} />{uiText(" Pending Submission")}</span>
                        ) : canUnlock ? (
                          <button
                            type="button"
                            onClick={() => void handleUnlockSubmission(submission)}
                            disabled={unlockingSubmissionId === submission.id}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95 disabled:opacity-50"
                          >
                            <Unlock size={14} /> {uiText(unlockingSubmissionId === submission.id ? 'Unlocking...' : 'Unlock & Grant Edit')}
                          </button>
                        ) : submission.is_locked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800" title={uiText("Cannot unlock: past semester or older than {{value0}} days.", { value0: unlockWindowDays })}>
                            <Clock3 size={13} /> {uiText(samePeriod ? `${unlockWindowDays}-Day Expired` : 'Past Semester')}
                          </span>
                        ) : (
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">{uiText("Teacher Can Edit")}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="sticky left-0 flex flex-col gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/30 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{uiText("Showing ")}{submissionFirstRow + 1}{uiText("&ndash;")}{Math.min(submissionFirstRow + submissionMaxRows, visibleSubmissions.length)}{uiText(" of ")}{visibleSubmissions.length}{uiText(" matching submissions")}</p>

              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="submission-max-rows" className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">{uiText("Max rows")}<input
                    id="submission-max-rows"
                    type="number"
                    min={1}
                    max={100}
                    value={submissionMaxRows}
                    onChange={(event) => {
                      const nextValue = Number(event.target.value);
                      setSubmissionMaxRows(Number.isFinite(nextValue) ? Math.min(100, Math.max(1, Math.trunc(nextValue))) : 10);
                    }}
                    className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-xs font-black text-slate-700 outline-none transition-all focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    aria-label={uiText("Maximum submission rows per page")}
                  />
                </label>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSubmissionPage(Math.max(1, activeSubmissionPage - 1))}
                    disabled={activeSubmissionPage === 1}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
                    aria-label={uiText("Previous submissions page")}
                  >
                    <ChevronLeft size={14} />{uiText(" Previous")}</button>
                  <span className="min-w-20 px-2 text-center text-xs font-black text-slate-700 dark:text-slate-200">{uiText("Page ")}{activeSubmissionPage}{uiText(" of ")}{submissionTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubmissionPage(Math.min(submissionTotalPages, activeSubmissionPage + 1))}
                    disabled={activeSubmissionPage === submissionTotalPages}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
                    aria-label={uiText("Next submissions page")}
                  >{uiText("Next ")}<ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-96">
        <div className="w-12 h-12 border-4 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin mb-4" />
        <p className="text-slate-500 dark:text-slate-400 animate-pulse font-medium">{uiText("Loading grade management...")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300 px-4 sm:px-6 lg:px-8 max-w-[95vw] xl:max-w-[1400px] mx-auto">
      {/* Header */}
      <section className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-950 text-white rounded-[2rem] p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(99,102,241,0.2),_transparent_50%)]" />
        <div className="absolute top-0 right-0 w-80 h-80 bg-white/5 rounded-full blur-3xl transform translate-x-20 -translate-y-20"></div>
        <div className="relative z-10">
          <p className="text-xs font-black uppercase tracking-[0.25em] text-indigo-400 mb-2">{uiText("Grade Management")}</p>
          <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight mb-2">{uiText("Student Grade Processing")}</h1>
          <p className="text-slate-400 text-sm max-w-2xl font-medium leading-relaxed">{uiText("View student grades by class section, submit grades, and generate comprehensive result reports with totals, averages, and rankings.")}</p>
        </div>
      </section>

      <button
        type="button"
        onClick={() => void handleSubmissionWindowToggle()}
        disabled={updatingSubmissionWindow}
        title={uiText(gradeSubmissionOpen ? 'Click to close grade submission' : 'Click to open grade submission')}
        className={`w-full p-4 rounded-2xl border-2 transition-all flex items-center justify-between text-left select-none hover:opacity-90 active:scale-[0.99] disabled:cursor-wait disabled:opacity-60 ${gradeSubmissionOpen
          ? 'border-emerald-200 bg-emerald-50 dark:bg-emerald-900/10'
          : 'border-rose-200 bg-rose-50 dark:bg-rose-900/10'
          }`}
      >
        <span className="flex items-center gap-3">
          <span className={`p-2 rounded-xl text-white ${gradeSubmissionOpen ? 'bg-emerald-500' : 'bg-rose-500'}`}>
            <Power size={18} />
          </span>
          <span>
            <span className={`block text-sm font-black uppercase tracking-tight ${gradeSubmissionOpen ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{uiText("Grade Submission Window: ")}{uiText(gradeSubmissionOpen ? 'OPEN' : 'CLOSED')}
            </span>
            <span className={`block text-[10px] font-medium ${gradeSubmissionOpen ? 'text-emerald-600 dark:text-emerald-500' : 'text-rose-600 dark:text-rose-500'}`}>
              {uiText(gradeSubmissionOpen
                ? 'Teachers can currently enter and submit grades for their assigned courses.'
                : 'System-wide grade submission is closed. Teachers cannot submit new grades.')}
            </span>
          </span>
        </span>
        <span className={`w-12 h-6 rounded-full relative transition-colors ${gradeSubmissionOpen ? 'bg-emerald-500' : 'bg-rose-500'}`}>
          <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${gradeSubmissionOpen ? 'right-1' : 'left-1'}`} />
        </span>
      </button>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('section-grades')}
          className={`flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all ${activeTab === 'section-grades'
            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-md border border-slate-200/60 dark:border-slate-700'
            : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
        >
          <BarChart3 size={16} />{uiText("1. Section Grade Processing & Completion Filter")}</button>
        <button
          type="button"
          onClick={() => setActiveTab('submissions-review')}
          className={`flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all ${activeTab === 'submissions-review'
            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-md border border-slate-200/60 dark:border-slate-700'
            : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
        >
          <Unlock size={16} />{uiText("2. Teacher Submissions & Re-submission Filter")}<span className="ml-1 px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[10px] rounded-full font-black">
            {submissions.length}{uiText(" Total")}</span>
        </button>
      </div>

      {activeTab === 'submissions-review' && renderSubmissionsReview()}

      <div className={activeTab === 'section-grades' ? 'contents' : 'hidden'}>

      {/* Academic Period Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2rem] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-6 items-end">
          <div className="flex-1">
            <label htmlFor="vp-academic-year" className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">{uiText("Academic Year")}</label>
            <div className="relative">
              <select
                id="vp-academic-year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full appearance-none px-5 py-3 bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-2xl text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-indigo-500 transition-all cursor-pointer pr-10"
              >
                {getAvailableGregorianYears().map((year) => {
                  const ecYear = gregorianToECYear(year);
                  return (
                    <option key={year} value={year}>
                      {ecYear}{uiText(" E.C. (")}{uiText(year)}{uiText(")")}</option>
                  );
                })}
              </select>
              <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>
          <div className="flex-1">
            <label htmlFor="vp-semester" className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">{uiText("Semester")}</label>
            <div className="relative">
              <select
                id="vp-semester"
                value={selectedSemester}
                onChange={(e) => setSelectedSemester(e.target.value)}
                className="w-full appearance-none px-5 py-3 bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-2xl text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-indigo-500 transition-all cursor-pointer pr-10"
              >
                <option value="First Semester">{uiText("First Semester")}</option>
                <option value="Second Semester">{uiText("Second Semester")}</option>
              </select>
              <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>
          <div className="flex-1 flex items-end">
            <div className="px-5 py-3 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-2xl text-sm">
              <span className="text-xs font-black text-indigo-500 uppercase tracking-widest">{uiText("Viewing")}</span>
              <p className="font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                {gregorianToECYear(selectedYear)}{uiText(" E.C. &bull; ")}{uiText(selectedSemester)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Error Display */}
      {uiText(error && (
        <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 rounded-2xl p-4 text-red-700 dark:text-red-400">
          {uiError(error)}
        </div>
      ))}

      {/* Grade and Section Selection */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Grade Dropdown */}
          <div>
            <label htmlFor="vp-grade" className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">{uiText("Grade")}</label>
            <div className="relative">
              <select
                id="vp-grade"
                value={selectedGrade ?? ''}
                onChange={(e) => {
                  const gradeName = e.target.value;
                  if (gradeName) {
                    handleGradeSelect(gradeName);
                  } else {
                    setSelectedGrade(null);
                    setSelectedGradeGroup(null);
                    setSelectedSection(null);
                    setStudents([]);
                    setCourses([]);
                    setStudentGrades([]);
                  }
                }}
                className="w-full appearance-none px-5 py-3 bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-2xl text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-indigo-500 transition-all cursor-pointer pr-10"
                title={uiText("Select a grade")}
              >
                <option value="">{uiText("Select Grade")}</option>
                {grades.map((grade) => (
                  <option key={grade.id} value={grade.grade_name ?? grade.name}>
                    {uiText(grade.grade_name ?? grade.name)}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Section Dropdown */}
          <div>
            <label htmlFor="vp-section" className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">{uiText("Section")}</label>
            <div className="relative">
              <select
                id="vp-section"
                value={selectedSection?.id ?? ''}
                onChange={(e) => {
                  const sectionId = e.target.value;
                  if (sectionId && selectedGradeGroup) {
                    const section = selectedGradeGroup.sections.find((s) => s.id === sectionId);
                    if (section) {
                      handleSectionSelect(selectedGradeGroup, section);
                    }
                  } else {
                    setSelectedSection(null);
                    setStudents([]);
                    setCourses([]);
                    setStudentGrades([]);
                  }
                }}
                disabled={!selectedGradeGroup}
                className="w-full appearance-none px-5 py-3 bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-2xl text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-indigo-500 transition-all cursor-pointer pr-10 disabled:opacity-50 disabled:cursor-not-allowed"
                title={uiText("Select a section (choose a grade first)")}
              >
                <option value="">
                  {uiText(selectedGradeGroup ? 'Select Section' : 'Choose Grade First')}
                </option>
                {selectedGradeGroup?.sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {uiText(section.section_name)}{uiText(" (")}{section.student_count}{uiText("/")}{section.capacity}{uiText(")")}</option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* Section Content */}
      {selectedSection && (
        <div className="space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-blue-50 dark:bg-blue-900/30 rounded-lg">
                  <Users className="text-blue-600 dark:text-blue-400" size={18} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold">{uiText("Total Students")}</p>
              </div>
              <p className="text-2xl font-bold text-slate-800 dark:text-white">{students.length}</p>
            </div>

            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-emerald-50 dark:bg-emerald-900/30 rounded-lg">
                  <BookOpen className="text-emerald-600 dark:text-emerald-400" size={18} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold">{uiText("Total Courses")}</p>
              </div>
              <p className="text-2xl font-bold text-slate-800 dark:text-white">{courses.length}</p>
            </div>

            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-purple-50 dark:bg-purple-900/30 rounded-lg">
                  <BarChart3 className="text-purple-600 dark:text-purple-400" size={18} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold">{uiText("Grades Submitted")}</p>
              </div>
              <p className="text-2xl font-bold text-slate-800 dark:text-white">
                {studentGrades.filter(sg => Object.keys(sg.grades).length > 0).length}
              </p>
            </div>
          </div>

          {/* Controls & Submission Status Filter */}
          <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-100 dark:border-slate-800 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-800 dark:text-white">{uiText("Grade Actions & Completion Filter")}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{uiText("Filter students by grade completion or calculate section results")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  {([
                    { key: 'all', label: `All (${studentGrades.length})` },
                    { key: 'complete', label: `Complete (${completeStudentCount})` },
                    { key: 'incomplete', label: `Incomplete / Missing (${incompleteStudentCount})` },
                  ] as Array<{ key: 'all' | 'complete' | 'incomplete'; label: string }>).map((filter) => (
                    <button
                      key={filter.key}
                      type="button"
                      onClick={() => setCompletionFilter(filter.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wide transition-all ${completionFilter === filter.key
                        ? 'bg-white dark:bg-slate-700 text-indigo-600 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                        }`}
                    >
                      {uiText(filter.label)}
                    </button>
                  ))}
                </div>
                <button
                  onClick={handleGenerateResults}
                  disabled={generatingResults || students.length === 0}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white rounded-xl text-xs font-bold transition-all shadow-lg shadow-indigo-600/10"
                >
                  {uiText(generatingResults ? 'Generating...' : 'Generate Results')}
                </button>
                <button
                  onClick={exportToExcel}
                  disabled={studentGrades.length === 0}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-lg shadow-emerald-600/10"
                >
                  <Download size={14} />{uiText("Export Excel")}</button>
              </div>
            </div>
          </div>

          {/* Grades Table */}
          {loadingSectionData ? (
            <div className="flex items-center justify-center h-64">
              <div className="text-center">
                <div className="w-12 h-12 border-4 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin mx-auto mb-3" />
                <p className="text-slate-500 dark:text-slate-400">{uiText("Loading grades...")}</p>
              </div>
            </div>
          ) : (
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-100 dark:border-slate-800 overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-700">
                    <th className="px-6 py-4 text-left text-xs font-bold text-slate-600 dark:text-slate-300 uppercase">{uiText("Student Name")}</th>
                    {courses.map((course) => (
                      <th key={course.id} className="px-4 py-4 text-center text-xs font-bold text-slate-600 dark:text-slate-300 uppercase whitespace-nowrap">
                        <div>{course.name}</div>
                        {uiText(course.teacher_name && (
                          <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                            {uiText(course.teacher_name)}
                          </div>
                        ))}
                      </th>
                    ))}
                    <th className="px-4 py-4 text-center text-xs font-bold text-slate-600 dark:text-slate-300 uppercase">{uiText("Total")}</th>
                    <th className="px-4 py-4 text-center text-xs font-bold text-slate-600 dark:text-slate-300 uppercase">{uiText("Average")}</th>
                    <th className="px-4 py-4 text-center text-xs font-bold text-slate-600 dark:text-slate-300 uppercase">{uiText("Rank")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  {visibleStudentGrades.map((student) => (
                    <tr key={student.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-medium text-slate-800 dark:text-white">{student.name}</div>
                      </td>
                      {courses.map((course) => (
                        <td key={course.id} className="px-4 py-4 text-center">
                          {student.grades[course.id] ? (
                            <div className="flex items-center justify-center gap-1">
                              <span className="font-semibold text-slate-800 dark:text-white">
                                {student.grades[course.id].score}
                              </span>
                              {student.grades[course.id].score !== undefined && (
                                <CheckCircle2 className="text-emerald-500" size={14} />
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500 text-sm font-bold">-</span>
                          )}
                        </td>
                      ))}
                      <td className="px-4 py-4 text-center font-semibold text-slate-800 dark:text-white">
                        {isStudentGradeComplete(student) && typeof student.total === 'number' && !isNaN(student.total)
                          ? student.total.toFixed(2)
                          : '-'}
                      </td>
                      <td className="px-4 py-4 text-center font-semibold text-slate-800 dark:text-white">
                        {isStudentGradeComplete(student) && typeof student.average === 'number' && !isNaN(student.average)
                          ? student.average.toFixed(2)
                          : '-'}
                      </td>
                      <td className="px-4 py-4 text-center">
                        {isStudentGradeComplete(student) && student.rank ? (
                          <span className="px-3 py-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-full text-sm font-bold">
                            {student.rank}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500 text-sm font-bold">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {studentGrades.length === 0 && (
                <div className="p-8 text-center">
                  <p className="text-slate-500 dark:text-slate-400">{uiText("No grades found for this section")}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      </div>

      {/* Toast Notification */}
      {toast.show && (
        <div className="fixed top-4 right-4 z-50 animate-in slide-in-from-top-2 duration-300">
          <div className={`flex items-center gap-3 px-6 py-4 rounded-2xl shadow-xl border ${toast.type === 'success'
            ? 'bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-900/40 text-green-800 dark:text-green-300'
            : 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900/40 text-red-800 dark:text-red-300'
            }`}>
            <CheckCircle2 className="text-emerald-500" size={20} />
            <p className="text-sm font-semibold">{uiText(toast.message)}</p>
          </div>
        </div>
      )}
    </div>
  );
};
