// An Excel sheet made to be filled in: coloured headings, dropdowns, date and number checks, and a tip on each cell.
// SheetJS can't write any of that, so it makes the file and we swap in our own sheet and styles.

export interface FormColumn {
  header: string;
  width: number;
  colour: 'red' | 'amber' | 'grey';
  kind: 'text' | 'date' | 'money' | 'number';
  /** Shown beside the cell when it's selected (Excel allows 255 characters) */
  tip: string;
  /** Dropdown choices. No commas inside a choice, and 255 characters in all. */
  choices?: string[];
  /** Choices are suggestions: other text is allowed */
  open?: boolean;
}

export type FormCell = string | number | null;

const COLOURS = { red: 'FFB4232D', amber: 'FFB45309', grey: 'FF57534E' };
const COLOUR_KEYS = ['red', 'amber', 'grey'] as const;
/** Rows that get dropdowns and checks */
const LAST_ROW = 1000;
const STYLE = { text: 1, date: 2, money: 3, number: 0, wrap: 7, bold: 8 };

// eslint-disable-next-line no-control-regex
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
const cell = (ref: string, v: FormCell, style: number) =>
  v == null || v === '' ? '' : typeof v === 'number' ? `<c r="${ref}" s="${style}"><v>${v}</v></c>` : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const FROZEN = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';

const stylesXml = () =>
  `${HEAD}<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\ mmm\\ yyyy"/></numFmts>` +
  '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  `<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${COLOUR_KEYS.map((k) => `<fill><patternFill patternType="solid"><fgColor rgb="${COLOURS[k]}"/></patternFill></fill>`).join('')}</fills>` +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="9">' +
  [0, 49, 164, 4].map((f) => `<xf numFmtId="${f}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('') +
  [2, 3, 4].map((f) => `<xf numFmtId="0" fontId="1" fillId="${f}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`).join('') +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>' +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function checkXml(c: FormColumn, i: number): string {
  const tip = `allowBlank="1" showInputMessage="1" promptTitle="${esc(c.header.slice(0, 32))}" prompt="${esc(c.tip.slice(0, 255))}" sqref="${letter(i)}2:${letter(i)}${LAST_ROW}"`;
  const stop = (text: string) => `showErrorMessage="1" errorTitle="Please check" error="${text}"`;
  if (c.choices) return `<dataValidation type="list" ${c.open ? '' : stop('Please pick one from the list.')} ${tip}><formula1>"${esc(c.choices.join(','))}"</formula1></dataValidation>`;
  // 7306 is 1 Jan 1920
  if (c.kind === 'date') return `<dataValidation type="date" operator="greaterThan" ${stop('Please enter a date such as 4 Nov 2026.')} ${tip}><formula1>7306</formula1></dataValidation>`;
  if (c.kind !== 'text') return `<dataValidation type="decimal" operator="greaterThanOrEqual" ${stop('Please enter a number.')} ${tip}><formula1>0</formula1></dataValidation>`;
  return `<dataValidation ${tip}/>`;
}

const widthsXml = (cols: { width: number; style: number }[]) => `<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" style="${c.style}" customWidth="1"/>`).join('')}</cols>`;

function formXml(columns: FormColumn[], rows: FormCell[][]): string {
  const head = `<row r="1" ht="34" customHeight="1">${columns.map((c, i) => cell(`${letter(i)}1`, c.header, 4 + COLOUR_KEYS.indexOf(c.colour))).join('')}</row>`;
  const body = rows.map((r, y) => `<row r="${y + 2}">${r.map((v, i) => cell(`${letter(i)}${y + 2}`, v, STYLE[columns[i].kind])).join('')}</row>`).join('');
  return `${HEAD}<worksheet ${NS}>${FROZEN}${widthsXml(columns.map((c) => ({ width: c.width, style: STYLE[c.kind] })))}<sheetData>${head}${body}</sheetData>` +
    `<dataValidations count="${columns.length}">${columns.map(checkXml).join('')}</dataValidations></worksheet>`;
}

const guideXml = (rows: string[][]) =>
  `${HEAD}<worksheet ${NS}>${widthsXml([30, 22, 90].map((width) => ({ width, style: STYLE.wrap })))}<sheetData>` +
  rows.map((r, y) => `<row r="${y + 1}">${r.map((v, i) => cell(`${letter(i)}${y + 1}`, v, i === 0 ? STYLE.bold : STYLE.wrap)).join('')}</row>`).join('') + '</sheetData></worksheet>';

export async function formWorkbook(spec: { name: string; columns: FormColumn[]; rows: FormCell[][]; guideName: string; guide: string[][] }): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const name of [spec.name, spec.guideName]) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['']]), name);
  const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
  const put = (path: string, xml: string) => {
    const file = XLSX.CFB.find(zip, path);
    file.content = new TextEncoder().encode(xml);
    file.size = file.content.length;
  };
  put('/xl/styles.xml', stylesXml());
  put('/xl/worksheets/sheet1.xml', formXml(spec.columns, spec.rows));
  put('/xl/worksheets/sheet2.xml', guideXml(spec.guide));
  return new Uint8Array(XLSX.CFB.write(zip, { fileType: 'zip', type: 'array', compression: true }));
}

export function downloadFile(filename: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
