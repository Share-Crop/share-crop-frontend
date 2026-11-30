const EXCEL_MIME_TYPE = 'application/vnd.ms-excel;charset=utf-8;';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const normalizeCellValue = (value) => {
  if (value == null) return '—';
  if (Array.isArray(value)) {
    const items = value
      .map((item) => (item == null ? '' : String(item).trim()))
      .filter(Boolean);
    return items.length ? items.join(', ') : '—';
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const text = String(value).trim();
  return text || '—';
};

const sanitizeFileName = (filename) => {
  const base = String(filename || 'sharecrop-export.xls').trim() || 'sharecrop-export.xls';
  const withExtension = /\.[a-z0-9]+$/i.test(base) ? base : `${base}.xls`;
  return withExtension
    .split('')
    .map((char) => (char.charCodeAt(0) < 32 ? '-' : char))
    .join('')
    .replace(/[<>:"/\\|?*]/g, '-');
};

export const downloadBlobFile = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeFileName(filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadExcelWorkbook = ({
  filename,
  title,
  subtitle,
  sections = [],
}) => {
  const renderedSections = sections
    .filter((section) => section && Array.isArray(section.rows) && section.rows.length > 0)
    .map((section) => {
      const rows = section.rows
        .map(
          ([label, value]) => `
            <tr>
              <td class="label">${escapeHtml(normalizeCellValue(label))}</td>
              <td class="value">${escapeHtml(normalizeCellValue(value))}</td>
            </tr>`
        )
        .join('');

      return `
        <table class="section">
          <tr><th colspan="2">${escapeHtml(normalizeCellValue(section.title || 'Details'))}</th></tr>
          ${rows}
        </table>`;
    })
    .join('');

  const workbookHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
  <head>
    <meta charset="UTF-8" />
    <meta name="ProgId" content="Excel.Sheet" />
    <meta name="Generator" content="ShareCrop" />
    <style>
      body { font-family: Arial, sans-serif; padding: 20px; color: #0f172a; }
      h1 { margin: 0 0 6px; color: #1e293b; }
      .subtitle { margin: 0 0 18px; color: #64748b; font-size: 12px; }
      table.section { border-collapse: collapse; width: 100%; margin: 0 0 18px; }
      table.section th { background: #4CAF50; color: #fff; text-align: left; padding: 10px 12px; font-size: 14px; }
      table.section td { border: 1px solid #dbe4ee; padding: 9px 12px; vertical-align: top; }
      table.section td.label { width: 32%; font-weight: 700; background: #f8fafc; color: #334155; }
      table.section td.value { width: 68%; color: #0f172a; white-space: pre-wrap; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(normalizeCellValue(title || 'ShareCrop Export'))}</h1>
    <p class="subtitle">${escapeHtml(normalizeCellValue(subtitle || `Generated ${new Date().toLocaleString()}`))}</p>
    ${renderedSections}
  </body>
</html>`;

  const blob = new Blob([`\ufeff${workbookHtml}`], { type: EXCEL_MIME_TYPE });
  downloadBlobFile(blob, filename);
};
