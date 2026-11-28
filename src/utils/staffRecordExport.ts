import { localeTag, uiText } from '../localization';
import { formatEthiopianLabel } from './ethiopianCalendar';
import type { ExcelSheet } from './exportUtils';

type RecordSection = { title: string; fields: { label: string; value: string }[] };

const displayValue = (value: unknown): string =>
  value == null || String(value).trim() === '' ? '—' : String(value).trim();

const formatDate = (value?: string | null): string =>
  value ? Number.isNaN(Date.parse(value)) ? value : formatEthiopianLabel(value) || value : '—';

const roleLabel = (role: string) =>
  role ? role.replace(/[-_]/g, ' ').replace(/^./, value => value.toUpperCase()) : '—';

/** A single staff member's visible profile details, shared by print and download. */
export const staffRecordSections = (staff: any): RecordSection[] => {
  const p = staff.staffProfile || staff.staff_profile || {};
  const dob = p.dob ?? p.dateOfBirth ?? p.birthDate ?? staff.dob ?? '';
  const sections: RecordSection[] = [];
  const section = (title: string, fields: [string, unknown][]) => sections.push({
    title: uiText(title),
    fields: fields.map(([label, value]) => ({ label: uiText(label), value: displayValue(value) })),
  });

  const registeredAt = staff.createdAt || staff.created_at || p.registeredAt;

  section('Account & System Information', [
    ['Full Name', staff.name],
    ['Digital ID', staff.digitalId || staff.digital_id],
    ['Role', roleLabel(staff.role || staff.user_role || '')],
    ['Account Status', staff.status || 'Pending'],
    ['Email Address', staff.email],
    ['Registration Date', registeredAt ? formatDate(registeredAt) : '—'],
  ]);

  section('Personal & Professional Profile', [
    ['Phone Number', p.phoneNumber ?? p.phone ?? p.contactNumber ?? staff.phoneNumber],
    ['Date of Birth', dob ? (dob.includes('-') && dob.length === 10 ? dob : formatDate(dob)) : '—'],
    ['Age', p.age != null && p.age !== '' ? String(p.age) : '—'],
    ['Gender', p.gender],
    ['Education Status', p.educationLevel ?? p.educationStatus ?? staff.educationLevel],
    ['Specialty / Course', p.specialty ?? p.courseSpecialty ?? staff.specialty],
    ['Previous School', p.previousSchool ?? staff.previousSchool],
    ['Years of Experience', p.experienceYears ?? p.experience ?? staff.experienceYears],
    ['Job Title', p.title],
    ['Department', p.department],
  ]);

  section('Emergency Contact', [
    ['Emergency Contact Name', p.emergencyContactName ?? staff.emergencyContactName],
    ['Emergency Contact Phone', p.emergencyContactPhone ?? staff.emergencyContactPhone],
  ]);

  const documentName = staff.document_file_name || staff.documentFileName;
  section('Attached Document', [
    ['Document Name', documentName || uiText('No document uploaded')],
    ['Document Uploaded', uiText(documentName ? 'Yes' : 'No')],
  ]);

  return sections;
};

export const staffRecordFilename = (staff: any): string => {
  const identifier = staff.digitalId || staff.digital_id || staff.name || staff.id || 'staff';
  return `staff-profile-record_${String(identifier).replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 100)}`;
};

export const buildStaffRecordExportSheet = (staff: any): ExcelSheet => {
  const sections = staffRecordSections(staff);
  const name = staff.name || 'Staff Member';
  const digitalId = staff.digitalId || staff.digital_id || 'N/A';
  const role = roleLabel(staff.role || staff.user_role || 'Staff');

  return {
    name: 'Staff Record',
    rows: sections.flatMap(sec => sec.fields.map(f => ({
      section: sec.title,
      field: f.label,
      value: f.value,
    }))),
    report: {
      title: uiText('Staff Profile Record'),
      subtitle: `${displayValue(name)} | ${displayValue(digitalId)} | ${uiText(role)}`,
      filters: '',
      freezeColumns: 0,
      groups: [{
        label: uiText('Staff Registration Details'),
        color: '2563EB',
        tint: 'EFF6FF',
        columns: [
          { key: 'section', header: uiText('Section'), width: 32 },
          { key: 'field', header: uiText('Field'), width: 30 },
          { key: 'value', header: uiText('Value'), width: 65 },
        ],
      }],
    },
  };
};

const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Compact A4 form; cleanly fits one page. */
export const buildStaffRecordPrintHtml = (staff: any): string => {
  const title = uiText('Staff Profile Record');
  const name = displayValue(staff.name);
  const digitalId = displayValue(staff.digitalId || staff.digital_id || 'N/A');
  const role = uiText(roleLabel(staff.role || staff.user_role || 'Staff'));
  const sections = staffRecordSections(staff).map(section => `<section>
    <h2>${escapeHtml(section.title)}</h2>
    <dl>${section.fields.map(field => `<div class="field"><dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(field.value)}</dd></div>`).join('')}</dl>
  </section>`).join('');

  return `<!doctype html>
<html lang="${escapeHtml(localeTag())}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${escapeHtml(title)} — ${escapeHtml(name)} — ${escapeHtml(digitalId)}</title>
  <style>
    * { box-sizing: border-box; }
    :root { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #172033; background: #f1f5f9; }
    body { margin: 0; }
    main { max-width: 850px; margin: 24px auto; padding: 32px; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; }
    .record-header { margin-bottom: 18px; }
    h1 { font-size: 26px; margin: 0 0 10px; }
    .record-meta { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
    .identity { font-size: 16px; font-weight: 650; margin: 0; }
    .identifier { color: #526178; font-size: 13px; margin: 0; }
    .record-sections { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 22px; align-items: start; }
    section { min-width: 0; }
    h2 { font-size: 14px; color: #1e40af; border-bottom: 2px solid #dbeafe; padding-bottom: 8px; margin: 0; break-after: avoid; }
    dl { margin: 0; }
    .field { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 10px; padding: 5px 0; border-bottom: 1px solid #e2e8f0; }
    dt { color: #526178; font-size: 12px; }
    dd { margin: 0; font-size: 13px; white-space: pre-wrap; }
    h1, .identity, .identifier, dt, dd { overflow-wrap: anywhere; }
    @media (max-width: 600px) {
      main { margin: 12px; padding: 20px 16px; }
      h1 { font-size: 22px; }
      .record-sections { grid-template-columns: 1fr; }
    }
    @page { size: A4 portrait; margin: 10mm; }
    @media print {
      :root { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      main { max-width: none; margin: 0; padding: 0; border: 0; border-radius: 0; }
      .record-header { margin-bottom: 4mm; break-inside: avoid; }
      h1 { font-size: 14pt; line-height: 1.2; margin-bottom: 1.5mm; }
      .record-meta { gap: 1mm 4mm; }
      .identity { font-size: 10.5pt; line-height: 1.25; }
      .identifier { font-size: 9pt; line-height: 1.25; }
      .record-sections { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3mm 5mm; }
      section { break-inside: avoid; }
      h2 { font-size: 9.5pt; line-height: 1.25; padding: 1.2mm 1.4mm; margin-bottom: .5mm; background: #eff6ff; border-bottom: .3mm solid #cbd5e1; }
      .field { gap: 2mm; padding: .85mm .6mm; break-inside: avoid; }
      dt { font-size: 9pt; line-height: 1.25; }
      dd { font-size: 9.5pt; line-height: 1.25; }
    }
  </style>
</head>
<body>
  <main>
    <header class="record-header">
      <h1>${escapeHtml(title)}</h1>
      <div class="record-meta">
        <p class="identity">${escapeHtml(name)} (${escapeHtml(role)})</p>
        <p class="identifier">${escapeHtml(uiText('Digital ID'))}: ${escapeHtml(digitalId)}</p>
      </div>
    </header>
    <div class="record-sections">${sections}</div>
  </main>
</body>
</html>`;
};

/** Open the native print dialog for an isolated staff record without an extra preview tab. */
export const printStaffRecord = (staff: any, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const frame = document.createElement('iframe');
    frame.title = staff.name || 'Staff Member';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;';
    let timeout: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      frame.remove();
    };
    const abort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const finish = () => {
      cleanup();
      resolve();
    };
    signal.addEventListener('abort', abort, { once: true });
    timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Print document did not load'));
    }, 15000);
    frame.onload = async () => {
      try {
        const printWindow = frame.contentWindow;
        if (!printWindow) throw new Error('Print window is unavailable');
        await printWindow.document.fonts.ready;
        if (signal.aborted) return;
        clearTimeout(timeout);
        printWindow.addEventListener('afterprint', finish, { once: true });
        timeout = setTimeout(finish, 120000);
        printWindow.focus();
        printWindow.print();
      } catch (error) {
        cleanup();
        reject(error);
      }
    };
    frame.srcdoc = buildStaffRecordPrintHtml(staff);
    document.body.appendChild(frame);
  });
