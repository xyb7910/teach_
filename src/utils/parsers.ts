import * as XLSX from 'xlsx';
import {
  FEEDBACK_PERIODS,
  type AnchoredRosterStudent,
  type CompletionRecord,
  type CompletionSource,
  type CourseStatus,
  type CourseStudentWeekSummary,
  type CustomAssessmentRecord,
  type ExamAnalyticsResult,
  type ExamLevelDef,
  type ExamSheetSource,
  type FollowUpStatus,
  type OjMatchedStudent,
  type OjProblemDef,
  type OjRawAccountRecord,
  type OjTrainingSource,
  type ReasonTagDef,
  type StudentExamProfile,
  type StudentOjNote,
  type StudentPeriodFeedback,
  type StudentPersonalProfile,
  type UnifiedBackupPayload,
} from '../types/dashboard';
import {
  aggregateWeeklyStudents,
  computeOjAnalytics,
  followKey,
  getAllWeeks,
  mondayKey,
  QUADRANT_META,
  resolveFollowUpStatus,
  weekRange,
} from './analytics';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function isoDate(d: Date): string {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDateTime(v: unknown): Date | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    // 修正 SheetJS cellDates 在东八区 LMT(+8:05:43) 导致的几十秒偏差（如 23:59:17 退回前一天）
    const shifted = new Date(v.getTime() + 120 * 1000);
    if (v.getHours() === 23 && v.getMinutes() >= 55 && shifted.getDate() !== v.getDate()) {
      return new Date(shifted.getFullYear(), shifted.getMonth(), shifted.getDate(), 0, 0, 0);
    }
    return v;
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // Excel 序列号：按日历年月日时分秒精确还原，完全不受浏览器时区与夏令时影响
    const totalSeconds = Math.round((v - 25569) * 86400);
    const utcDate = new Date(totalSeconds * 1000);
    if (Number.isNaN(utcDate.getTime())) return null;
    return new Date(
      utcDate.getUTCFullYear(),
      utcDate.getUTCMonth(),
      utcDate.getUTCDate(),
      utcDate.getUTCHours(),
      utcDate.getUTCMinutes(),
      utcDate.getUTCSeconds()
    );
  }
  const s = String(v ?? '').trim();
  if (!s) return null;
  // YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD / YYYY年M月D日
  const m = s.match(
    /(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (m) {
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  }
  // Compact YYYYMMDD
  const compact = s.match(/^(20\d{2})(\d{2})(\d{2})$/);
  if (compact) {
    return new Date(+compact[1], +compact[2] - 1, +compact[3]);
  }
  return null;
}

export function toDateString(v: unknown): string {
  const d = parseDateTime(v);
  if (d) return isoDate(d);
  const s = String(v ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
}

/**
 * Reads .xlsx/.xlsm/.xls/.csv safely, with automatic UTF-8 / GB18030 (GBK) detection for Chinese CSV files.
 */
export async function readFileAsWorkbook(file: File, cellDates = false): Promise<XLSX.WorkBook> {
  const lower = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    let text = '';
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      try {
        text = new TextDecoder('gb18030').decode(buf);
      } catch {
        text = new TextDecoder('utf-8').decode(buf);
      }
    }
    text = text.replace(/^\ufeff/, '');
    return XLSX.read(text, { type: 'string', cellDates });
  }
  return XLSX.read(buf, { type: 'array', cellDates });
}

function parseMinutes(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v ?? '').trim();
  const m = s.match(/(-?\d+(?:\.\d+)?)\s*分钟/);
  if (m) return +m[1];
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function parsePercent(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v > 1 ? v / 100 : v;
  const s = String(v ?? '').trim();
  const m = s.match(/(-?\d+(?:\.\d+)?)\s*%/);
  if (m) return +m[1] / 100;
  const n = Number(s);
  if (Number.isFinite(n) && s !== '') return n > 1 ? n / 100 : n;
  return 0;
}

function truthyFlag(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v ?? '').trim().toLowerCase();
  return (
    s === '是' ||
    s === 'true' ||
    s === 'yes' ||
    s === '1' ||
    s === '已完成' ||
    s === '已完课' ||
    s === '完成' ||
    s === '已到课' ||
    s === '出勤' ||
    s === '√' ||
    s === '✓'
  );
}

export function normalizeStudentId(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    return Math.abs(v) >= 1e15 ? v.toFixed(0) : String(Math.trunc(v));
  }
  let s = String(v)
    .replace(/[\ufeff\u200b-\u200d\u2060\u00a0]/g, '')
    .trim()
    .replace(/^'+/, '');
  if (!s) return '';
  // Scientific notation string like "1.02345E+10"
  if (/^\d+(?:\.\d+)?[eE][+-]?\d+$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return Math.round(n).toFixed(0);
  }
  if (/^\d+\.0+$/.test(s)) return s.replace(/\.0+$/, '');
  return s;
}

function isSummaryFooterLabel(s: string): boolean {
  const t = s.trim();
  return /^(合计|总计|小计|平均|均值|汇总|统计|总人数|备注)[:：]?$/.test(t);
}

function normalizeStatus(raw: string, completed: boolean, attended: boolean): CourseStatus {
  const s = raw.trim();
  if (s === '已完课' || s === '到课未完课' || s === '未到课') return s;
  if (s.includes('已完课') || s === '完成' || s === '已完成' || s === '全勤') return '已完课';
  if (s.includes('未到课') || s.includes('缺勤') || s.includes('缺课') || s === '旷课' || s === '请假') return '未到课';
  if (s.includes('到课未完课') || s.includes('未完课') || s.includes('未完成') || s.includes('中途')) return '到课未完课';
  if (s === '已到课' || s === '出勤' || s === '正常') return completed ? '已完课' : '到课未完课';
  return completed ? '已完课' : attended ? '到课未完课' : '未到课';
}

export function normalizeCompletionRecord(raw: Partial<CompletionRecord> & Record<string, unknown>): CompletionRecord | null {
  const name = String(raw.student_name ?? '').replace(/[\ufeff\u200b-\u200d\u2060]/g, '').trim();
  const studentId = normalizeStudentId(raw.student_id);
  if (!name && !studentId) return null;
  if (isSummaryFooterLabel(name) || isSummaryFooterLabel(studentId)) return null;

  const scheduledDate = toDateString(raw.scheduled_date);
  let courseName = String(raw.course_name ?? '').trim();
  let moduleName = String(raw.module ?? '').trim();
  let lessonName = String(raw.lesson ?? '').trim();
  if (!courseName) courseName = [moduleName, lessonName].filter(Boolean).join('-');
  if ((!moduleName || !lessonName) && courseName.includes('-')) {
    const parts = courseName.split('-');
    if (!moduleName) moduleName = parts[0] || '';
    if (!lessonName) lessonName = parts.slice(1).join('-') || '';
  }
  if (!courseName) courseName = '未命名课程';

  const live = parseMinutes(raw.live_minutes);
  const recorded = parseMinutes(raw.recorded_minutes);
  const totalWatch = parseMinutes(raw.total_watch_minutes) || live + recorded;
  const statusRaw = String(raw.course_status ?? '').trim();
  const overallRate = parsePercent(raw.overall_completion_rate);
  const hasExplicitRate =
    raw.overall_completion_rate !== undefined &&
    raw.overall_completion_rate !== null &&
    String(raw.overall_completion_rate).trim() !== '';

  let completed =
    raw.completed === undefined || raw.completed === null || raw.completed === ('' as unknown)
      ? statusRaw
        ? statusRaw.includes('已完课') || statusRaw === '完成' || statusRaw === '已完成'
        : hasExplicitRate && overallRate >= 0.999
      : truthyFlag(raw.completed);
  let attended =
    raw.attended === undefined || raw.attended === null || raw.attended === ('' as unknown)
      ? completed ||
        statusRaw.includes('到课') ||
        live > 0 ||
        recorded > 0 ||
        totalWatch > 0 ||
        (hasExplicitRate && overallRate > 0)
      : truthyFlag(raw.attended);

  const courseStatus = normalizeStatus(statusRaw, completed, attended);
  if (courseStatus === '已完课') {
    completed = true;
    attended = true;
  } else if (courseStatus === '到课未完课') {
    completed = false;
    attended = true;
  } else {
    completed = false;
    attended = false;
  }

  return {
    class_id: String(raw.class_id ?? '').trim() || '未分班',
    student_id: studentId || name,
    student_name: name || studentId,
    course_name: courseName,
    module: moduleName,
    lesson: lessonName,
    scheduled_date: scheduledDate || isoDate(new Date()),
    course_status: courseStatus,
    completed,
    attended,
    missing_parts: String(raw.missing_parts ?? '').trim(),
    attendance_evidence: String(raw.attendance_evidence ?? '').trim(),
    overall_completion_rate: overallRate,
    live_entry: raw.live_entry ? String(raw.live_entry).trim() : '',
    live_minutes: live,
    recorded_minutes: recorded,
    total_watch_minutes: totalWatch,
    incomplete_reason: raw.incomplete_reason ? String(raw.incomplete_reason).trim() : '',
    reason_basis: raw.reason_basis ? String(raw.reason_basis).trim() : '',
    _source_file: raw._source_file ? String(raw._source_file) : '',
  };
}

const INTERMEDIATE_ALIASES: Record<string, string[]> = {
  class_id: ['班级', '班级名称', '所在班级', '班号', '班级id', '班型', 'class', 'class_id', 'classid'],
  student_id: [
    '学生id',
    '学员id',
    '学号',
    '学生编号',
    '学员编号',
    'student_id',
    'studentid',
    '用户id',
    'user_id',
    'userid',
    'ojid',
    'oj_id',
    'uid',
    '核桃id',
    'id',
  ],
  student_name: ['学生姓名', '学员姓名', '姓名', '学生', '学员', 'student_name', 'studentname', 'name'],
  course_name: ['课程名称', '课程名', '课程', '讲次名称', 'course', 'course_name'],
  scheduled_date: ['课程日期', '上课日期', '上课时间', '开课日期', '排课日期', '日期', 'scheduled_date', 'date'],
  course_status: [
    '课程状态',
    '完课状态',
    '本周状态',
    '最近完课状态',
    '到课状态',
    '出勤状态',
    '考勤状态',
    '完课情况',
    '完成状态',
    '完成情况',
    '状态',
    'course_status',
  ],
  completed: ['完课标记', '是否完课', '是否完成', 'completed', '完课'],
  attended: ['到课标记', '是否到课', '是否出勤', 'attended', '到课'],
  missing_parts: ['缺失环节', '未完成环节', 'missing_parts'],
  attendance_evidence: ['到课判定证据', 'attendance_evidence', '证据'],
  overall_completion_rate: ['个人总体完课率', '总体完课率', '本周完课率', '完课率', 'overall_completion_rate'],
  live_entry: ['直播进入时间', 'live_entry', '进入时间'],
  live_minutes: ['直播分钟', 'live_minutes', '直播时长', '直播观看时长'],
  recorded_minutes: ['录播分钟', 'recorded_minutes', '录播时长', '录播观看时长'],
  total_watch_minutes: ['观看总时长', '总观看分钟', 'total_watch_minutes', '总观看时长'],
  module: ['模块', '专题', 'module'],
  lesson: ['课次', '讲次', 'lesson', '课节'],
  incomplete_reason: ['未完成原因', 'incomplete_reason'],
  reason_basis: ['原因依据', 'reason_basis'],
};

function normKey(v: unknown): string {
  return String(v ?? '')
    .replace(/[\ufeff\u200b-\u200d\u2060\u00a0]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function normKeyLoose(v: unknown): string {
  return normKey(v).replace(/[（()）【[\]】:：\-_/]/g, '');
}

function findCol(header: string[], aliases: string[]): number {
  const norm = header.map(normKey);
  for (const a of aliases) {
    const idx = norm.indexOf(normKey(a));
    if (idx >= 0) return idx;
  }
  const loose = header.map(normKeyLoose);
  for (const a of aliases) {
    const k = normKeyLoose(a);
    const idx = loose.indexOf(k);
    if (idx >= 0) return idx;
  }
  for (const a of aliases) {
    const k = normKeyLoose(a);
    if (k.length < 2) continue;
    // Avoid short generic English aliases like 'id' matching unrelated words
    if (/^[a-z]+$/.test(k) && k.length <= 2) continue;
    const idx = loose.findIndex((h) => h.includes(k));
    if (idx >= 0) return idx;
  }
  return -1;
}

function parseIntermediateRows(rows: unknown[][], fileName: string, sheetName = ''): CompletionRecord[] | null {
  if (!Array.isArray(rows) || !rows.length) return null;
  let headerIndex = -1;
  let cols: Record<string, number> | null = null;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] || []).map((x) => (x == null ? '' : String(x)));
    // Skip raw multi-header sub-header rows that have repeated '环节完成状态' columns
    const partStatusCols = h.filter((x) => normKey(x).includes('环节完成状态')).length;
    if (partStatusCols >= 2) return null;

    const sidCol = findCol(h, INTERMEDIATE_ALIASES.student_id);
    const nameCol = findCol(h, INTERMEDIATE_ALIASES.student_name);
    const courseCol = findCol(h, INTERMEDIATE_ALIASES.course_name);
    const moduleCol = findCol(h, INTERMEDIATE_ALIASES.module);
    const statusCol = findCol(h, INTERMEDIATE_ALIASES.course_status);
    const dateCol = findCol(h, INTERMEDIATE_ALIASES.scheduled_date);
    const completedCol = findCol(h, INTERMEDIATE_ALIASES.completed);
    const attendedCol = findCol(h, INTERMEDIATE_ALIASES.attended);
    const rateCol = findCol(h, INTERMEDIATE_ALIASES.overall_completion_rate);
    const classCol = findCol(h, INTERMEDIATE_ALIASES.class_id);

    const hasStudentKey = sidCol >= 0 || nameCol >= 0;
    const hasCompletionSignal =
      courseCol >= 0 ||
      moduleCol >= 0 ||
      statusCol >= 0 ||
      dateCol >= 0 ||
      completedCol >= 0 ||
      attendedCol >= 0 ||
      rateCol >= 0 ||
      (sidCol >= 0 && nameCol >= 0 && classCol >= 0);

    if (hasStudentKey && hasCompletionSignal) {
      headerIndex = i;
      cols = {};
      Object.entries(INTERMEDIATE_ALIASES).forEach(([k, aliases]) => {
        cols![k] = findCol(h, aliases);
      });
      break;
    }
  }
  if (headerIndex < 0 || !cols) return null;

  const fallbackClass = sheetName && !/^(sheet\d*|中间数据|课程明细|完课原始课程明细|完课跟进明细|记录)$/i.test(sheetName)
    ? classIdFrom(fileName, sheetName)
    : '';

  const out: CompletionRecord[] = [];
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const get = (k: string) => {
      const idx = cols![k];
      return idx >= 0 && idx < row.length ? row[idx] : '';
    };
    const rawClass = String(get('class_id') ?? '').trim();
    const rec = normalizeCompletionRecord({
      class_id: rawClass || fallbackClass,
      student_id: normalizeStudentId(get('student_id')),
      student_name: String(get('student_name') ?? '').trim(),
      course_name: String(get('course_name') ?? '').trim(),
      module: String(get('module') ?? '').trim(),
      lesson: String(get('lesson') ?? '').trim(),
      scheduled_date: toDateString(get('scheduled_date')),
      course_status: String(get('course_status') ?? '').trim() as CourseStatus,
      completed: get('completed') as boolean,
      attended: get('attended') as boolean,
      missing_parts: String(get('missing_parts') ?? '').trim(),
      attendance_evidence: String(get('attendance_evidence') ?? '').trim(),
      overall_completion_rate: get('overall_completion_rate') as number,
      live_entry: String(get('live_entry') ?? '').trim(),
      live_minutes: get('live_minutes') as number,
      recorded_minutes: get('recorded_minutes') as number,
      total_watch_minutes: get('total_watch_minutes') as number,
      incomplete_reason: String(get('incomplete_reason') ?? '').trim(),
      reason_basis: String(get('reason_basis') ?? '').trim(),
      _source_file: fileName,
    });
    if (rec) out.push(rec);
  }
  return out.length ? out : null;
}

function getWsCell(ws: XLSX.WorkSheet, r: number, c: number): unknown {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cell = ws[addr];
  return cell ? cell.v : '';
}

function getMergedWsCell(ws: XLSX.WorkSheet, r: number, c: number): unknown {
  const direct = getWsCell(ws, r, c);
  if (direct !== '' && direct !== undefined && direct !== null) return direct;
  const merges = ws['!merges'] || [];
  for (const m of merges) {
    if (r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c) {
      return getWsCell(ws, m.s.r, m.s.c);
    }
  }
  return '';
}

function classIdFrom(fileName: string, sheetName: string): string {
  const m1 = sheetName.match(/([A-Za-z+]*\d{3,6})/);
  if (m1) return m1[1];
  const m2 = fileName.match(/([A-Za-z+]*\d{3,6})/);
  if (m2) return m2[1];
  return sheetName || fileName.replace(/\.[^.]+$/, '') || '未分班';
}

function parseRawMultiHeaderSheet(
  fileName: string,
  sheetName: string,
  ws: XLSX.WorkSheet
): CompletionRecord[] {
  const ref = ws?.['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);

  // Locate the sub-header row containing '环节完成状态' or '直播进入时间'
  let subHeaderRow = -1;
  for (let r = 1; r <= Math.min(6, range.e.r); r++) {
    let signal = 0;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const text = String(getMergedWsCell(ws, r, c) || '').trim();
      if (text === '环节完成状态' || text === '直播进入时间' || text === '直播观看时长') {
        signal++;
      }
    }
    if (signal >= 2) {
      subHeaderRow = r;
      break;
    }
  }
  if (subHeaderRow < 0) return [];

  const partRow = Math.max(0, subHeaderRow - 1);
  const lessonRow = Math.max(0, subHeaderRow - 2);
  const moduleRow = Math.max(0, subHeaderRow - 3);
  const dataStartRow = subHeaderRow + 1;

  // Locate basic student columns from subHeaderRow (or merged cells spanning it)
  const subHeaders: string[] = [];
  for (let c = 0; c <= range.e.c; c++) {
    subHeaders.push(String(getMergedWsCell(ws, subHeaderRow, c) || '').trim());
  }

  let firstLessonSignalCol = range.e.c + 1;
  for (let c = 0; c <= range.e.c; c++) {
    const h = subHeaders[c];
    if (h === '环节完成状态' || h === '直播进入时间' || h === '直播观看时长' || h === '观看总时长') {
      firstLessonSignalCol = c;
      break;
    }
  }
  if (firstLessonSignalCol > range.e.c) return [];

  // A lesson block can start several columns before '直播进入时间'/'环节完成状态' (e.g. '学习时长', '消息总数', etc.)
  let firstLessonCol = firstLessonSignalCol;
  const lessonSignalMerge = (ws['!merges'] || []).find(
    (m) =>
      m.s.r === lessonRow &&
      m.e.r === lessonRow &&
      m.s.c <= firstLessonSignalCol &&
      m.e.c >= firstLessonSignalCol,
  );
  if (lessonSignalMerge) {
    firstLessonCol = lessonSignalMerge.s.c;
  } else {
    const signalLessonLabel = String(getMergedWsCell(ws, lessonRow, firstLessonSignalCol) || '').trim();
    while (firstLessonCol > 0 && signalLessonLabel) {
      const prevLessonLabel = String(getMergedWsCell(ws, lessonRow, firstLessonCol - 1) || '').trim();
      if (prevLessonLabel === signalLessonLabel && prevLessonLabel !== subHeaders[firstLessonCol - 1]) {
        firstLessonCol--;
      } else {
        break;
      }
    }
  }

  const infoHeaders = subHeaders.slice(0, firstLessonCol);
  const idCol = (() => {
    const idx = findCol(infoHeaders, INTERMEDIATE_ALIASES.student_id);
    return idx >= 0 ? idx : 0;
  })();
  const nameCol = (() => {
    const idx = findCol(infoHeaders, INTERMEDIATE_ALIASES.student_name);
    return idx >= 0 ? idx : 1;
  })();
  const classCol = findCol(infoHeaders, INTERMEDIATE_ALIASES.class_id);
  const overallCol = (() => {
    const idx = findCol(infoHeaders, INTERMEDIATE_ALIASES.overall_completion_rate);
    return idx >= 0 ? idx : Math.min(5, Math.max(0, firstLessonCol - 1));
  })();

  const defaultClassId = classIdFrom(fileName, sheetName);
  const blocks: {
    start: number;
    end: number;
    module: string;
    lesson: string;
    liveCol: number | null;
    statusCols: { part: string; col: number }[];
    scheduled_date: string;
  }[] = [];

  for (const m of ws['!merges'] || []) {
    if (m.s.r === lessonRow && m.e.r === lessonRow && m.s.c >= firstLessonCol) {
      blocks.push({
        start: m.s.c,
        end: m.e.c,
        module: String(getMergedWsCell(ws, moduleRow, m.s.c) || '').trim(),
        lesson: String(getWsCell(ws, lessonRow, m.s.c) || '').trim(),
        liveCol: null,
        statusCols: [],
        scheduled_date: '',
      });
    }
  }

  // Fallback if lesson headers are not merged horizontally: group consecutive columns sharing the same lesson label
  if (!blocks.length) {
    let curStart = firstLessonCol;
    let curLesson = String(getMergedWsCell(ws, lessonRow, firstLessonCol) || '').trim();
    for (let c = firstLessonCol + 1; c <= range.e.c + 1; c++) {
      const nextLesson = c <= range.e.c ? String(getMergedWsCell(ws, lessonRow, c) || '').trim() : '';
      if (c > range.e.c || (nextLesson && nextLesson !== curLesson)) {
        blocks.push({
          start: curStart,
          end: c - 1,
          module: String(getMergedWsCell(ws, moduleRow, curStart) || '').trim(),
          lesson: curLesson || `第${blocks.length + 1}讲`,
          liveCol: null,
          statusCols: [],
          scheduled_date: '',
        });
        curStart = c;
        curLesson = nextLesson;
      }
    }
  }

  blocks.sort((a, b) => a.start - b.start);
  if (!blocks.length) return [];

  for (const b of blocks) {
    for (let c = b.start; c <= b.end; c++) {
      const h4 = String(getMergedWsCell(ws, subHeaderRow, c) || '').trim();
      if (h4 === '直播进入时间' && b.liveCol == null) b.liveCol = c;
      if (h4 === '环节完成状态') {
        b.statusCols.push({ part: String(getMergedWsCell(ws, partRow, c) || '').trim(), col: c });
      }
    }
    const counts: Record<string, number> = {};
    if (b.liveCol != null) {
      for (let r = dataStartRow; r <= range.e.r; r++) {
        const d = parseDateTime(getWsCell(ws, r, b.liveCol));
        if (d) {
          const k = isoDate(d);
          counts[k] = (counts[k] || 0) + 1;
        }
      }
    }
    const topDate = Object.entries(counts).sort((a, b2) => b2[1] - a[1])[0]?.[0] || '';
    b.scheduled_date = topDate || isoDate(new Date());
  }

  const out: CompletionRecord[] = [];
  for (let r = dataStartRow; r <= range.e.r; r++) {
    const student_name = String(getWsCell(ws, r, nameCol) || '').trim();
    const rawId = normalizeStudentId(getWsCell(ws, r, idCol));
    if (!student_name && !rawId) continue;
    if (isSummaryFooterLabel(student_name) || isSummaryFooterLabel(rawId)) continue;

    const student_id = rawId || student_name;
    const class_id =
      classCol >= 0 ? String(getWsCell(ws, r, classCol) || '').trim() || defaultClassId : defaultClassId;
    const overall = parsePercent(getWsCell(ws, r, overallCol));

    for (const b of blocks) {
      const find = (h: string) => {
        for (let c = b.start; c <= b.end; c++) {
          if (String(getMergedWsCell(ws, subHeaderRow, c) || '').trim() === h) return c;
        }
        return null;
      };
      const get = (h: string) => {
        const c = find(h);
        return c == null ? '' : getWsCell(ws, r, c);
      };
      const liveEntry = b.liveCol != null ? parseDateTime(getWsCell(ws, r, b.liveCol)) : null;
      const live = parseMinutes(get('直播观看时长'));
      const rec = parseMinutes(get('录播观看时长'));
      const total = parseMinutes(get('观看总时长')) || live + rec;
      const parts = b.statusCols.map((x) => ({
        part: x.part,
        status: String(getWsCell(ws, r, x.col) || '未完成').trim(),
      }));
      const missing = parts.filter((x) => x.status !== '已完成').map((x) => x.part);
      const completed = parts.length > 0 && missing.length === 0;
      const attended = !!liveEntry || live > 0 || rec > 0 || total > 0;
      const evidence: string[] = [];
      if (liveEntry) evidence.push('有直播进入时间');
      if (live > 0) evidence.push(`直播${live}分钟`);
      if (rec > 0) evidence.push(`录播${rec}分钟`);
      if (!attended && !completed) evidence.push('无直播进入时间且观看时长为0');

      out.push({
        class_id,
        student_id,
        student_name: student_name || student_id,
        overall_completion_rate: overall,
        module: b.module,
        lesson: b.lesson,
        course_name: [b.module, b.lesson].filter(Boolean).join('-') || '课程',
        scheduled_date: b.scheduled_date,
        completed,
        attended,
        course_status: completed ? '已完课' : attended ? '到课未完课' : '未到课',
        missing_parts: missing.join('、'),
        attendance_evidence: evidence.join('；'),
        live_entry: liveEntry && b.liveCol != null ? String(getWsCell(ws, r, b.liveCol)) : '',
        live_minutes: live,
        recorded_minutes: rec,
        total_watch_minutes: total,
        _source_file: fileName,
      });
    }
  }
  return out;
}

function parseRawMultiHeaderCompletionWorkbook(fileName: string, wb: XLSX.WorkBook): CompletionRecord[] {
  const out: CompletionRecord[] = [];
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    out.push(...parseRawMultiHeaderSheet(fileName, sheetName, ws));
  }
  return out;
}

export interface ParsedCompletionImport {
  sources: CompletionSource[];
  backupMeta?: {
    reasons?: Record<string, string>;
    followUps?: Record<string, FollowUpStatus>;
    followMeta?: Record<string, string>;
    reasonTags?: Record<string, string[]>;
    customTags?: ReasonTagDef[];
    ojSources?: OjTrainingSource[];
    activeOjSourceId?: string;
    ojNotes?: Record<string, StudentOjNote>;
    customExamLevels?: ExamLevelDef[];
    examSheets?: ExamSheetSource[];
    examProfiles?: Record<string, StudentExamProfile>;
  };
}

export async function parseCompletionFile(file: File): Promise<ParsedCompletionImport> {
  const lower = file.name.toLowerCase();
  const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });

  if (lower.endsWith('.json')) {
    const obj = JSON.parse(await file.text()) as Record<string, unknown>;
    const sources: CompletionSource[] = [];

    // Unified v5 backup or original v4 backup
    const rawSources = (obj.completionSources || obj.sources) as CompletionSource[] | undefined;
    if (Array.isArray(rawSources) && rawSources.length) {
      rawSources.forEach((s, i) => {
        const recs = (s.records || [])
          .map((r) => normalizeCompletionRecord(r as unknown as Record<string, unknown>))
          .filter((x): x is CompletionRecord => Boolean(x));
        if (recs.length) {
          sources.push({
            id: s.id || `src_${Date.now()}_${i}`,
            name: s.name || s.fileName || `备份数据源 ${i + 1}`,
            fileName: s.fileName || file.name,
            importedAt: s.importedAt || nowStr,
            records: recs,
          });
        }
      });
    } else {
      const rawRecs = Array.isArray(obj) ? obj : (obj.records as unknown[]);
      if (Array.isArray(rawRecs) && rawRecs.length) {
        const recs = rawRecs
          .map((r) => normalizeCompletionRecord(r as Record<string, unknown>))
          .filter((x): x is CompletionRecord => Boolean(x));
        if (recs.length) {
          sources.push({
            id: `src_${Date.now()}`,
            name: file.name.replace(/\.[^.]+$/, ''),
            fileName: file.name,
            importedAt: nowStr,
            records: recs,
          });
        }
      }
    }

    if (!sources.length && !Array.isArray(obj.ojSources) && !Array.isArray(obj.examSheets)) {
      throw new Error('JSON 文件中未识别到有效的完课记录或备份数据');
    }

    return {
      sources,
      backupMeta: {
        reasons: obj.reasons as Record<string, string> | undefined,
        followUps: obj.followUps as Record<string, FollowUpStatus> | undefined,
        followMeta: obj.followMeta as Record<string, string> | undefined,
        reasonTags: obj.reasonTags as Record<string, string[]> | undefined,
        customTags: obj.customTags as ReasonTagDef[] | undefined,
        ojSources: obj.ojSources as OjTrainingSource[] | undefined,
        activeOjSourceId: obj.activeOjSourceId as string | undefined,
        ojNotes: obj.ojNotes as Record<string, StudentOjNote> | undefined,
        customExamLevels: obj.customExamLevels as ExamLevelDef[] | undefined,
        examSheets: obj.examSheets as ExamSheetSource[] | undefined,
        examProfiles: obj.examProfiles as Record<string, StudentExamProfile> | undefined,
      },
    };
  }

  const wb = await readFileAsWorkbook(file, false);

  // If this is a multi-sheet export from our own dashboard, prefer the single canonical course detail sheet
  const canonicalNames = ['完课原始课程明细', '中间数据', '课程明细', '完课跟进明细'];
  const canonicalHit = canonicalNames.find((n) => wb.SheetNames.includes(n));

  let parsedRecords: CompletionRecord[] = [];
  if (canonicalHit) {
    const ws = wb.Sheets[canonicalHit];
    if (ws && ws['!ref']) {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: null,
        raw: true,
        blankrows: false,
      });
      const parsed = parseIntermediateRows(rows, file.name, canonicalHit);
      if (parsed && parsed.length) parsedRecords.push(...parsed);
    }
  }

  // Try raw multi-header completion sheets first (so multi-header workbooks aren't misread as flat sheets)
  if (!parsedRecords.length && !lower.endsWith('.csv')) {
    parsedRecords = parseRawMultiHeaderCompletionWorkbook(file.name, wb);
  }

  // Otherwise parse flat/intermediate completion sheets
  if (!parsedRecords.length) {
    const sheetOrder = wb.SheetNames.slice().sort((a, b) => {
      const rank = (n: string) => (n === '中间数据' || n === '课程明细' ? 0 : n === '记录' ? 1 : 2);
      return rank(a) - rank(b);
    });
    for (const name of sheetOrder) {
      // Skip non-completion auxiliary sheets when re-importing workbooks
      if (/^(总览汇总|OJ|表外|比赛考级|考级跟进)/i.test(name)) continue;
      const ws = wb.Sheets[name];
      if (!ws || !ws['!ref']) continue;
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: null,
        raw: true,
        blankrows: false,
      });
      const parsed = parseIntermediateRows(rows, file.name, name);
      if (parsed && parsed.length) parsedRecords.push(...parsed);
    }
  }

  if (!parsedRecords.length) {
    throw new Error(
      `未在「${file.name}」中识别到完课记录（请确认包含「学生ID/学号/姓名」与「课程/完课状态/日期/完课率」列，或标准原始完课表结构）`
    );
  }

  return {
    sources: [
      {
        id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        importedAt: nowStr,
        records: parsedRecords,
      },
    ],
  };
}

const OJ_ALIASES = {
  uid: [
    'ojid',
    'oj id',
    'oj_id',
    '用户id',
    'userid',
    'user_id',
    '学号',
    '学生id',
    '学员id',
    '学生编号',
    '学员编号',
    '核桃id',
    'studentid',
    'student_id',
    'uid',
    'id',
  ],
  username: ['用户名', 'username', '账号', 'oj用户名', 'uname'],
  nickname: ['昵称', 'nickname', 'oj昵称'],
  name: ['姓名', '真实姓名', '学生姓名', '学员姓名', 'name'],
  total: ['题单总分', '总分', 'total', 'totalscore'],
};

function parseOjScore(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (!s || s === '-' || s === '—' || s === '未提交' || s === '未交') return null;
  const upper = s.toUpperCase();
  if (upper === 'AC' || s === '通过' || s === '满分' || s === '√' || s === '✓') return 100;
  if (/^(WA|TLE|MLE|RE|CE|OLE|UKE)$/.test(upper)) return 0;
  const numMatch = s.match(/^(-?\d+(?:\.\d+)?)\s*分?$/);
  if (numMatch) {
    const n = Number(numMatch[1]);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseOjCheat(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v > 0;
  const s = String(v ?? '').trim().toLowerCase();
  return s === '是' || s === 'true' || s === 'yes' || s === '1' || s.includes('作弊');
}

function extractScoreProblemId(cellText: string, parentText: string): string | null {
  const hs = cellText.trim();
  if (!hs) return null;
  const norm = normKeyLoose(hs);
  if (norm === '题单总分' || norm === '总分' || norm === '总得分' || norm === '总成绩') return null;

  // Case 1: explicit score column like "P1001得分", "T1 分数", "P1001(得分)"
  const suffixMatch = hs.match(/^(.*?)\s*[（(]?(得分|分数|成绩)[)）]?$/);
  if (suffixMatch) {
    const inlinePid = suffixMatch[1].trim();
    if (inlinePid) return inlinePid;
    // Case 2: two-row merged HTOJ header (row above has problem ID, current row literally says "得分")
    const p = parentText.trim();
    if (p && !/^(总分|题单总分|排名|序号|班级|姓名|用户名|昵称|学生|学员)/.test(p)) {
      return p;
    }
  }
  return null;
}

export async function parseOjExcelFile(file: File): Promise<OjTrainingSource> {
  const wb = await readFileAsWorkbook(file, false);
  const sheetName = wb.SheetNames.includes('成绩表') ? '成绩表' : wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error('OJ 表格中没有可读工作表');

  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: null,
    raw: true,
    blankrows: false,
  });
  if (!rows.length) throw new Error('OJ 表格为空');

  // Helper to resolve merged parent header cell when scanning 2-row HTOJ headers
  const parentHeaderAt = (rowIdx: number, colIdx: number): string => {
    if (rowIdx <= 0) return '';
    const v = getMergedWsCell(ws, rowIdx - 1, colIdx);
    return v == null ? '' : String(v).trim();
  };

  let headerIndex = -1;
  let header: string[] = [];
  let probDefs: { id: string; scoreCol: number; cheatCol: number }[] = [];

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] || []).map((x) => (x == null ? '' : String(x)));
    const hasId = findCol(h, OJ_ALIASES.uid) >= 0;
    if (!hasId) continue;

    // Strategy A: Explicit *得分 / *分数 / *成绩 or 2-row merged header
    const found: { id: string; scoreCol: number; cheatCol: number }[] = [];
    for (let c = 0; c < h.length; c++) {
      const pid = extractScoreProblemId(h[c], parentHeaderAt(i, c));
      if (!pid) continue;
      let cheatCol = -1;
      for (let j = c + 1; j <= c + 2 && j < h.length; j++) {
        if (String(h[j] || '').includes('作弊')) {
          cheatCol = j;
          break;
        }
      }
      found.push({ id: pid, scoreCol: c, cheatCol });
    }
    if (found.length > 0) {
      headerIndex = i;
      header = h;
      probDefs = found;
      break;
    }

    // Strategy B: Direct problem-code columns (e.g. P1001, T1, B2001, 第1题, 题目1)
    const directFound: { id: string; scoreCol: number; cheatCol: number }[] = [];
    const reservedCols = new Set(
      [
        findCol(h, OJ_ALIASES.uid),
        findCol(h, OJ_ALIASES.username),
        findCol(h, OJ_ALIASES.nickname),
        findCol(h, OJ_ALIASES.name),
        findCol(h, OJ_ALIASES.total),
      ].filter((x) => x >= 0)
    );
    for (let c = 0; c < h.length; c++) {
      if (reservedCols.has(c)) continue;
      const hs = h[c].trim();
      if (!hs || hs.includes('作弊')) continue;
      if (/^P\d+\s+\S+/i.test(hs) || /^([A-Za-z]{1,4}[-_]?\d{1,6}|第\d+题|题目?\d+|[A-Z])$/.test(hs)) {
        let cheatCol = -1;
        if (c + 1 < h.length && String(h[c + 1] || '').includes('作弊')) cheatCol = c + 1;
        directFound.push({ id: hs, scoreCol: c, cheatCol });
      }
    }
    if (directFound.length >= 2) {
      headerIndex = i;
      header = h;
      probDefs = directFound;
      break;
    }
  }

  if (headerIndex < 0 || !probDefs.length) {
    throw new Error('OJ 表格未找到表头（需要「OJ ID / 学生ID / 用户ID」与「*得分」或题号列）');
  }

  const uidCol = findCol(header, OJ_ALIASES.uid);
  const userCol = findCol(header, OJ_ALIASES.username);
  const nickCol = findCol(header, OJ_ALIASES.nickname);
  const nameCol = findCol(header, OJ_ALIASES.name);
  const totalCol = findCol(header, OJ_ALIASES.total);

  const records: OjRawAccountRecord[] = [];
  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const uid = uidCol >= 0 ? normalizeStudentId(row[uidCol]) : '';
    const username = userCol >= 0 ? String(row[userCol] ?? '').trim() : '';
    const nickname = nickCol >= 0 ? String(row[nickCol] ?? '').trim() : '';
    const name = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';
    if (!uid && !username && !name) continue;
    if (isSummaryFooterLabel(uid) || isSummaryFooterLabel(name)) continue;
    records.push({
      uid,
      username,
      nickname,
      name,
      rawTotal: totalCol >= 0 ? parseOjScore(row[totalCol]) : null,
      scores: probDefs.map((p) => parseOjScore(row[p.scoreCol])),
      cheats: probDefs.map((p) => (p.cheatCol >= 0 ? parseOjCheat(row[p.cheatCol]) : false)),
    });
  }

  const problems: OjProblemDef[] = probDefs.map((p) => ({ id: p.id }));
  const tidMatch = file.name.match(/(\d{8,20})/);

  return {
    id: `oj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: file.name.replace(/\.[^.]+$/, ''),
    tid: tidMatch ? tidMatch[1] : undefined,
    origin: 'excel',
    updatedAt: new Date().toISOString(),
    problems,
    records,
  };
}

export function parseOjPastedJson(rawText: string, name: string, tid?: string): OjTrainingSource {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const data = (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed) as Record<string, unknown>;
  const rawProblems = (data.problems || data.problemList || data.pids || []) as unknown[];
  const rawRows = (
    data.records || data.rows || data.list || data.students || data.users || data.ranklist || (Array.isArray(parsed) ? parsed : [])
  ) as Record<string, unknown>[];

  if (!Array.isArray(rawRows) || !rawRows.length) {
    throw new Error('JSON 中未找到学员成绩列表（records / rows / list / users）');
  }

  const problems: OjProblemDef[] = [];
  const keyToIdx = new Map<string, number>();

  if (Array.isArray(rawProblems) && rawProblems.length) {
    rawProblems.forEach((p, idx) => {
      if (typeof p === 'string' || typeof p === 'number') {
        problems.push({ id: String(p) });
        keyToIdx.set(String(p), idx);
      } else if (p && typeof p === 'object') {
        const po = p as Record<string, unknown>;
        const id = String(po.pid || po.code || po.problemId || po.id || `T${idx + 1}`);
        problems.push({ id, title: po.title ? String(po.title) : undefined });
        keyToIdx.set(id, idx);
        if (po.id != null) keyToIdx.set(String(po.id), idx);
      }
    });
  } else {
    const sample = rawRows[0];
    if (Array.isArray(sample.scores)) {
      sample.scores.forEach((_, idx) => {
        const id = `T${idx + 1}`;
        problems.push({ id });
        keyToIdx.set(id, idx);
      });
    } else if (sample.details && typeof sample.details === 'object') {
      Object.keys(sample.details as Record<string, unknown>).forEach((k, idx) => {
        problems.push({ id: k });
        keyToIdx.set(k, idx);
      });
    }
  }

  if (!problems.length) {
    throw new Error('JSON 中未识别到题目列表');
  }

  const records: OjRawAccountRecord[] = rawRows
    .map((row) => {
      const uid = normalizeStudentId(row.uid ?? row.userId ?? row.user_id ?? row.studentId ?? row.student_id ?? row.id);
      const username = String(row.username ?? row.uname ?? '').trim();
      const nickname = String(row.nickname ?? '').trim();
      const realName = String(row.name ?? row.realName ?? nickname ?? username).trim();
      const scores: (number | null)[] = new Array(problems.length).fill(null);
      const cheats: boolean[] = new Array(problems.length).fill(false);

      if (Array.isArray(row.scores)) {
        (row.scores as unknown[]).forEach((v, i) => {
          if (i < scores.length) scores[i] = parseOjScore(v);
        });
        if (Array.isArray(row.cheats)) {
          (row.cheats as unknown[]).forEach((v, i) => {
            if (i < cheats.length) cheats[i] = parseOjCheat(v);
          });
        }
      } else if (row.details && typeof row.details === 'object') {
        Object.entries(row.details as Record<string, unknown>).forEach(([k, v]) => {
          const idx = keyToIdx.get(k);
          if (idx === undefined) return;
          if (v && typeof v === 'object') {
            const vo = v as Record<string, unknown>;
            scores[idx] = parseOjScore(vo.score ?? (vo.accepted ? 100 : null));
            cheats[idx] = parseOjCheat(vo.aiCheat ?? vo.cheat);
          } else {
            scores[idx] = parseOjScore(v);
          }
        });
      }

      return {
        uid,
        username,
        nickname,
        name: realName,
        rawTotal: parseOjScore(row.total ?? row.rawTotal),
        scores,
        cheats,
      };
    })
    .filter((r) => r.uid || r.username || r.name);

  return {
    id: `oj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || (tid ? `核桃OJ 题单 #${tid}` : '粘贴导入题单'),
    tid,
    sourceUrl: tid ? `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}` : undefined,
    origin: 'json',
    updatedAt: new Date().toISOString(),
    problems,
    records,
  };
}

export function exportCompletionXlsx(rows: CourseStudentWeekSummary[], weekKey: string) {
  const data = rows.map((x) => ({
    周次: weekKey ? weekRange(weekKey).full : '',
    班级: x.class_id,
    学生ID: x.student_id,
    学生姓名: x.student_name,
    完课状态: x.weekly_status,
    跟进状态: x.follow_up_status,
    大原因标签: x.reason_tags.join('、'),
    完课备注: x.course_remark,
    更新时间: x.updated_at ? new Date(x.updated_at).toLocaleString('zh-CN', { hour12: false }) : '',
    应完课程数: x.expected_courses,
    已完课程数: x.completed_courses,
    本周完课率: `${(x.weekly_completion_rate * 100).toFixed(1)}%`,
    缺失课程: x.missing_courses,
    缺失环节: x.missing_parts,
    直播分钟: x.live_minutes,
    录播分钟: x.recorded_minutes,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '完课跟进明细');
  XLSX.writeFile(wb, `课程完课分析_${weekKey || isoDate(new Date())}.xlsx`);
}

export function exportOjXlsx(students: OjMatchedStudent[], problems: OjProblemDef[], sourceName: string) {
  const data = students.map((s) => {
    const row: Record<string, string | number> = {
      重点关注: s.focused ? '★ 重点关注' : '否',
      综合风险等级: s.risk_level,
      风险评分: s.risk_score,
      风险依据: s.risk_reasons.join('、'),
      班级: s.class_id,
      学生ID: s.student_id,
      姓名: s.student_name,
      完课率: `${(s.completion_rate * 100).toFixed(1)}%`,
      最新完课状态: s.latest_course_status,
      OJ匹配状态: s.match_type,
      OJ用户名: s.primary_username || '',
      AC题数: s.solved,
      总题数: problems.length,
      AC率: `${(s.ac_rate * 100).toFixed(1)}%`,
      总分: s.total,
      部分分题数: s.partial,
      零分题数: s.zero,
      未提交题数: s.none,
      AI作弊标记数: s.cheat_count,
      象限归属: s.quadrant,
      OJ训练备注: s.oj_remark || '',
    };
    problems.forEach((p, idx) => {
      const sc = s.scores[idx];
      row[p.id] = sc === null ? '未交' : sc;
    });
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'OJ训练分析(完课ID口径)');
  XLSX.writeFile(wb, `OJ训练分析_${sourceName.slice(0, 20)}_${isoDate(new Date())}.xlsx`);
}

export function exportUnifiedBackupJson(payload: UnifiedBackupPayload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `教学数据看板完整备份_${isoDate(new Date())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}

export interface ExportAllDataInput {
  allCompletionRecords: CompletionRecord[];
  anchoredRoster: AnchoredRosterStudent[];
  followUps: Record<string, FollowUpStatus>;
  reasons: Record<string, string>;
  reasonTags: Record<string, string[]>;
  followMeta: Record<string, string>;
  ojSources: OjTrainingSource[];
  activeOjSource: OjTrainingSource | null;
  ojNotes: Record<string, StudentOjNote>;
  examAnalytics?: ExamAnalyticsResult;
}

function safeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, '_').trim().slice(0, 28) || 'Sheet';
  let name = cleaned;
  let idx = 2;
  while (used.has(name)) {
    name = `${cleaned.slice(0, 25)}_${idx}`;
    idx++;
  }
  used.add(name);
  return name;
}

export function exportAllDataXlsx(input: ExportAllDataInput): void {
  const {
    allCompletionRecords,
    anchoredRoster,
    followUps,
    reasons,
    reasonTags,
    followMeta,
    ojSources,
    activeOjSource,
    ojNotes,
  } = input;

  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const weeks = getAllWeeks(allCompletionRecords);
  const activeAnalytics = computeOjAnalytics(anchoredRoster, activeOjSource, ojNotes);
  const ojByStudentId = new Map(activeAnalytics.students.map((s) => [s.student_id, s]));

  // Sheet 1: 总览汇总
  const summaryRows: (string | number)[][] = [
    ['教学数据看板 · 全量数据导出汇总'],
    ['导出时间', new Date().toLocaleString('zh-CN', { hour12: false })],
    ['统计口径', '严格以完课表格中的学生 ID 为唯一基准'],
    ['完课表基准学员数', anchoredRoster.length],
    ['完课原始记录总数', allCompletionRecords.length],
    ['覆盖周次数', weeks.length],
    ['已导入 OJ 题单数', ojSources.length],
    ['当前主 OJ 题单', activeOjSource ? `${activeOjSource.name}（${activeOjSource.problems.length} 题）` : '暂无'],
    ['OJ 已匹配学员数', activeAnalytics.meta.matchedCount],
    ['全班基准人均 AC', Number(activeAnalytics.meta.avgSolvedAll.toFixed(2))],
    ['AI 作弊标记数', activeAnalytics.meta.cheatCount],
    ['已排除表外 OJ 账号数', activeAnalytics.meta.outOfRosterCount],
    [],
    ['班级综合对比'],
    ['班级', '基准学员数', '总完课率', 'OJ匹配人数', 'OJ匹配率', '刷题参与率', '基准人均AC', '平均总分', 'AI作弊数'],
    ...activeAnalytics.classes.map((c) => [
      c.class_id,
      c.roster_count,
      `${(c.avg_completion_rate * 100).toFixed(1)}%`,
      c.matched_count,
      `${(c.match_rate * 100).toFixed(1)}%`,
      `${(c.attempt_rate * 100).toFixed(1)}%`,
      Number(c.avg_solved.toFixed(2)),
      Math.round(c.avg_total),
      c.cheat_count,
    ]),
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, safeSheetName('总览汇总', usedNames));

  // Sheet 2: 学员 360° 全量汇总（按 🌟重点关注 → 综合风险等级由高到低排序）
  const student360Rows = anchoredRoster
    .map((rs) => {
      const oj = ojByStudentId.get(rs.student_id);
      const fKey = followKey(rs.class_id, rs.student_id, rs.latest_week);
      const note = ojNotes[rs.student_id];
      const focused = Boolean(note?.focused);
      const riskScore = oj ? oj.risk_score : 0;
      return {
        _focused: focused ? 1 : 0,
        _riskScore: riskScore,
        row: {
          重点关注: focused ? '★ 重点关注' : '否',
          综合风险等级: oj ? oj.risk_level : '低风险',
          风险评分: riskScore,
          风险依据: oj ? oj.risk_reasons.join('、') : '',
          班级: rs.class_id,
          学生ID: rs.student_id,
          姓名: rs.student_name,
          累计应完课程数: rs.total_courses,
          累计已完课程数: rs.completed_courses,
          累计未到课数: rs.absent_courses,
          个人总体完课率: `${(rs.completion_rate * 100).toFixed(1)}%`,
          最近周次: rs.latest_week ? weekRange(rs.latest_week).full : '',
          最近完课状态: rs.latest_status,
          最近跟进状态: resolveFollowUpStatus(rs.latest_status, followUps[fKey]),
          最近大原因标签: (reasonTags[fKey] || []).join('、'),
          最近课程备注: reasons[fKey] || '',
          OJ匹配状态: oj ? oj.match_type : '未导入OJ',
          OJ用户名: oj ? oj.primary_username : '',
          OJ_AC题数: oj ? oj.solved : 0,
          OJ总题数: activeAnalytics.meta.problemCount,
          OJ_AC率: oj ? `${(oj.ac_rate * 100).toFixed(1)}%` : '0.0%',
          OJ总分: oj ? oj.total : 0,
          AI作弊数: oj ? oj.cheat_count : 0,
          四象限归属: oj ? QUADRANT_META[oj.quadrant].label : '',
          OJ训练备注: note?.remark || '',
        },
      };
    })
    .sort((a, b) => b._focused - a._focused || b._riskScore - a._riskScore)
    .map((x) => x.row);
  const ws360 = XLSX.utils.json_to_sheet(
    student360Rows.length ? student360Rows : [{ 提示: '暂无完课学员数据' }]
  );
  XLSX.utils.book_append_sheet(wb, ws360, safeSheetName('学员360全量汇总', usedNames));

  // Sheet 3: 完课周次跟进全量（所有周次）
  const allWeeklyRows: Record<string, string | number>[] = [];
  weeks.forEach((wk) => {
    const list = aggregateWeeklyStudents(
      allCompletionRecords,
      wk,
      followUps,
      reasons,
      reasonTags,
      followMeta
    );
    list.forEach((x) => {
      allWeeklyRows.push({
        周次: weekRange(wk).full,
        班级: x.class_id,
        学生ID: x.student_id,
        学生姓名: x.student_name,
        本周状态: x.weekly_status,
        跟进状态: x.follow_up_status,
        大原因标签: x.reason_tags.join('、'),
        完课备注: x.course_remark,
        更新时间: x.updated_at ? new Date(x.updated_at).toLocaleString('zh-CN', { hour12: false }) : '',
        应完课程数: x.expected_courses,
        已完课程数: x.completed_courses,
        本周完课率: `${(x.weekly_completion_rate * 100).toFixed(1)}%`,
        缺失课程: x.missing_courses,
        缺失环节: x.missing_parts,
        直播分钟: x.live_minutes,
        录播分钟: x.recorded_minutes,
        总观看分钟: x.total_watch_minutes,
      });
    });
  });
  const wsWeekly = XLSX.utils.json_to_sheet(
    allWeeklyRows.length ? allWeeklyRows : [{ 提示: '暂无周次跟进数据' }]
  );
  XLSX.utils.book_append_sheet(wb, wsWeekly, safeSheetName('完课周次跟进全量', usedNames));

  // Sheet 4: 完课原始课程明细
  const rawCourseRows = allCompletionRecords.map((r) => ({
    周次: mondayKey(r.scheduled_date) ? weekRange(mondayKey(r.scheduled_date)).full : '',
    课程日期: r.scheduled_date,
    班级: r.class_id,
    学生ID: r.student_id,
    学生姓名: r.student_name,
    模块: r.module,
    课次: r.lesson,
    课程名称: r.course_name,
    完课状态: r.course_status,
    直播进入时间: r.live_entry,
    直播分钟: r.live_minutes,
    录播分钟: r.recorded_minutes,
    总观看分钟: r.total_watch_minutes,
    缺失环节: r.missing_parts,
    到课判定证据: r.attendance_evidence,
    来源文件: r._source_file || '',
  }));
  const wsRaw = XLSX.utils.json_to_sheet(
    rawCourseRows.length ? rawCourseRows : [{ 提示: '暂无课程原始明细' }]
  );
  XLSX.utils.book_append_sheet(wb, wsRaw, safeSheetName('完课原始课程明细', usedNames));

  // Sheet 5+: 每个已导入 OJ 题单的逐题成绩（严格完课表 ID 口径）
  ojSources.forEach((src, sIdx) => {
    const analytics = src.id === activeOjSource?.id ? activeAnalytics : computeOjAnalytics(anchoredRoster, src, ojNotes);
    const ojRows = analytics.students.map((s) => {
      const row: Record<string, string | number> = {
        班级: s.class_id,
        学生ID: s.student_id,
        姓名: s.student_name,
        完课率: `${(s.completion_rate * 100).toFixed(1)}%`,
        OJ匹配状态: s.match_type,
        OJ用户名: s.primary_username,
        AC题数: s.solved,
        总题数: src.problems.length,
        AC率: `${(s.ac_rate * 100).toFixed(1)}%`,
        总分: s.total,
        部分分: s.partial,
        零分: s.zero,
        未提交: s.none,
        AI作弊数: s.cheat_count,
        四象限: QUADRANT_META[s.quadrant].label,
        重点关注: s.focused ? '是' : '否',
        OJ训练备注: s.oj_remark,
      };
      src.problems.forEach((p, pIdx) => {
        const sc = s.scores[pIdx];
        const ch = s.cheats[pIdx];
        row[p.id] = sc === null ? '未交' : ch ? `${sc}(作弊)` : sc;
      });
      return row;
    });
    const sheetTitle = ojSources.length === 1 ? 'OJ全量逐题成绩' : `OJ题单${sIdx + 1}_${src.name}`;
    const wsOj = XLSX.utils.json_to_sheet(ojRows.length ? ojRows : [{ 提示: '暂无匹配记录' }]);
    XLSX.utils.book_append_sheet(wb, wsOj, safeSheetName(sheetTitle, usedNames));
  });

  // Sheet: OJ 题目卡点统计（当前主题单）
  if (activeAnalytics.problems.length) {
    const probRows = activeAnalytics.problems.map((p) => ({
      题序: p.index,
      题号: p.id,
      标题: p.title,
      基准人数: activeAnalytics.meta.rosterCount,
      AC人数: p.ac,
      AC率: `${(p.ac_rate * 100).toFixed(1)}%`,
      部分分人数: p.partial,
      零分尝试人数: p.zero,
      未提交人数: p.none,
      卡点指数: p.bottleneck_score,
      已提交均分: Number(p.avg_score.toFixed(1)),
      AI作弊数: p.cheat,
    }));
    const wsProb = XLSX.utils.json_to_sheet(probRows);
    XLSX.utils.book_append_sheet(wb, wsProb, safeSheetName('OJ题目卡点统计', usedNames));
  }

  // Sheet: 表外 OJ 账号审计
  if (activeAnalytics.outOfRosterAccounts.length) {
    const auditRows = activeAnalytics.outOfRosterAccounts.map((a) => ({
      OJ_ID: a.uid,
      用户名: a.username,
      昵称: a.nickname,
      姓名: a.name,
      AC题数: a.solved,
      总分: a.total,
      AI作弊数: a.cheat_count,
      口径说明: '不在完课表学员ID名单内，已从主统计中剔除',
    }));
    const wsAudit = XLSX.utils.json_to_sheet(auditRows);
    XLSX.utils.book_append_sheet(wb, wsAudit, safeSheetName('OJ表外账号审计', usedNames));
  }

  // Sheet: 比赛考级单人备考台账 & 跟进冲刺记录
  const examAnalytics = input.examAnalytics;
  if (examAnalytics && examAnalytics.students.length > 0 && examAnalytics.meta.sheetCount > 0) {
    const examRows = examAnalytics.students.map((s) => ({
      重点关注: s.focused ? '★ 重点关注' : '否',
      备考风险等级: s.examRiskLevel,
      备考风险分: s.examRiskScore,
      风险依据: s.examRiskReasons.join('、'),
      班级: s.class_id,
      学生ID: s.student_id,
      姓名: s.student_name,
      主备考等级: s.primaryLevel || '未分配',
      全部关联等级: s.allMatchedLevels.join('、') || '—',
      备考状态: s.prepStatus,
      目标考期: s.targetExamDate || '—',
      距考天数: s.daysUntilExam !== null ? `${s.daysUntilExam}天` : '—',
      下次跟进日期: s.nextFollowUpDate || '—',
      主等级AC题数: s.solved,
      主等级总题数: s.totalProblems,
      主等级达标率: `${(s.acRate * 100).toFixed(1)}%`,
      是否达标: s.isAttained ? '已达标' : '未达标',
      冲刺清单进度: s.sprintTotalCount > 0 ? `${s.sprintDoneCount}/${s.sprintTotalCount}` : '暂无',
      最新跟进记录: s.latestLog ? `[${s.latestLog.tag}] ${s.latestLog.content}` : '',
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(examRows),
      safeSheetName('比赛考级单人备考台账', usedNames)
    );

    const examLogsAndTasks: Record<string, string>[] = [];
    examAnalytics.students.forEach((s) => {
      s.followLogs.forEach((log) => {
        examLogsAndTasks.push({
          班级: s.class_id,
          学生ID: s.student_id,
          姓名: s.student_name,
          主备考等级: s.primaryLevel || '未分配',
          记录类型: '跟进日志',
          标签或状态: log.tag,
          内容: log.content,
          时间: new Date(log.createdAt).toLocaleString('zh-CN', { hour12: false }),
        });
      });
      s.sprintTasks.forEach((task) => {
        examLogsAndTasks.push({
          班级: s.class_id,
          学生ID: s.student_id,
          姓名: s.student_name,
          主备考等级: task.levelRef || s.primaryLevel || '未分配',
          记录类型: '考前冲刺清单',
          标签或状态: task.done ? '已完成' : '待完成',
          内容: task.text,
          时间: new Date(task.createdAt).toLocaleString('zh-CN', { hour12: false }),
        });
      });
    });
    if (examLogsAndTasks.length) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(examLogsAndTasks),
        safeSheetName('考级跟进日志与冲刺清单', usedNames)
      );
    }
  }

  XLSX.writeFile(wb, `教学数据看板_全量数据_${isoDate(new Date())}.xlsx`);
}

/**
 * 下载比赛考级 Excel 模板（支持汇总成绩表 & 逐题明细表，含同一学生多比赛示例）
 */
export function downloadExamTemplateXlsx(
  mode: 'summary' | 'detailed',
  roster: { student_id: string; student_name: string }[] = []
): void {
  const wb = XLSX.utils.book_new();
  const s1 = roster[0] || { student_id: '20250001', student_name: '张小明' };
  const s2 = roster[1] || { student_id: '20250002', student_name: '李华' };

  if (mode === 'summary') {
    const rows = [
      {
        学生ID: s1.student_id,
        姓名: s1.student_name,
        '比赛/考级名称': 'GESP 3级',
        已AC题数: 16,
        题单总题数: 20,
        总分: 1600,
        '通过率(%)': 80,
        最近模拟分: 86,
        薄弱点备注: '递推与模拟边界易错',
      },
      {
        学生ID: s1.student_id,
        姓名: s1.student_name,
        '比赛/考级名称': 'CSP-J',
        已AC题数: 9,
        题单总题数: 15,
        总分: 950,
        '通过率(%)': 60,
        最近模拟分: 74,
        薄弱点备注: '同一学生可填多行，支持多比赛追踪',
      },
      {
        学生ID: s2.student_id,
        姓名: s2.student_name,
        '比赛/考级名称': 'GESP 3级',
        已AC题数: 12,
        题单总题数: 20,
        总分: 1250,
        '通过率(%)': 60,
        最近模拟分: 72,
        薄弱点备注: '字符串处理需巩固',
      },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), '考级汇总模板');

    const guide = [
      { 字段名: '学生ID', 说明: '必填，需与课程完课表中的学生ID一致' },
      { 字段名: '姓名', 说明: '选填，辅助核对' },
      { 字段名: '比赛/考级名称', 说明: '如 GESP 3级、CSP-J；上传时如未选等级或单文件含多比赛，可按此列识别；同一学生可对应多行不同比赛' },
      { 字段名: '已AC题数 / 题单总题数', 说明: '用于计算刷题进度达标率' },
      { 字段名: '最近模拟分 / 薄弱点备注', 说明: '选填，将自动同步至学员备考档案' },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(guide), '填写说明');
    XLSX.writeFile(wb, `比赛考级_汇总导入模板_${isoDate(new Date())}.xlsx`);
    return;
  }

  const detailedRows = [
    {
      学生ID: s1.student_id,
      姓名: s1.student_name,
      '比赛/考级名称': 'CSP-J',
      'P1 购物优惠': 100,
      'P2 序列统计': 100,
      'P3 路径规划': 60,
      'P4 树上DP': 0,
    },
    {
      学生ID: s2.student_id,
      姓名: s2.student_name,
      '比赛/考级名称': 'CSP-J',
      'P1 购物优惠': 100,
      'P2 序列统计': 40,
      'P3 路径规划': 0,
      'P4 树上DP': '',
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailedRows), '逐题得分模板');
  XLSX.writeFile(wb, `比赛考级_逐题明细模板_${isoDate(new Date())}.xlsx`);
}

/**
 * 下载学生个人档案 Excel 模板（学校年级、省份、成绩、之前考级情况、信奥赛获奖情况）
 */
export function downloadStudentProfileTemplateXlsx(
  roster: { student_id: string; student_name: string; class_id?: string }[] = []
): void {
  const wb = XLSX.utils.book_new();
  const sampleRows =
    roster.length > 0
      ? roster.slice(0, 15).map((s, idx) => ({
          学生ID: s.student_id,
          姓名: s.student_name,
          班级: s.class_id || '',
          学校年级: idx === 0 ? '人大附中 · 初二' : '',
          省份: idx === 0 ? '北京' : '',
          在校成绩: idx === 0 ? '数学96 / 年级前10%' : '',
          之前考级情况: idx === 0 ? 'GESP 3级 88分通过' : '',
          信奥赛获奖情况: idx === 0 ? 'CSP-J 一等奖 / 蓝桥杯省一' : '',
        }))
      : [
          {
            学生ID: '20250001',
            姓名: '张小明',
            班级: '进阶A班',
            学校年级: '人大附中 · 初二',
            省份: '北京',
            在校成绩: '数学96 / 年级前10%',
            之前考级情况: 'GESP 3级 88分通过',
            信奥赛获奖情况: 'CSP-J 一等奖 / 蓝桥杯省一',
          },
        ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleRows), '学生个人信息');
  XLSX.writeFile(wb, `学生个人信息导入模板_${isoDate(new Date())}.xlsx`);
}

/**
 * 解析学生个人信息 Excel / CSV
 */
export async function parseStudentProfilesExcel(file: File): Promise<StudentPersonalProfile[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error('未在文件中找到有效工作表');
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (!rows.length) throw new Error('表格为空，请先填写学员个人信息');

  const pick = (row: Record<string, unknown>, patterns: RegExp[]): string => {
    for (const key of Object.keys(row)) {
      const k = key.trim();
      if (patterns.some((p) => p.test(k))) {
        const val = String(row[key] ?? '').trim();
        if (val) return val;
      }
    }
    return '';
  };

  const out: StudentPersonalProfile[] = [];
  const now = new Date().toISOString();

  for (const row of rows) {
    const rawId = pick(row, [/^(学生|学员)?\s*id$/i, /学号/, /uid/i]);
    const studentId = normalizeStudentId(rawId);
    if (!studentId) continue;

    let schoolGrade = pick(row, [/学校.*年级/, /学校年级/, /就读学校/]);
    if (!schoolGrade) {
      const school = pick(row, [/^学校$/]);
      const grade = pick(row, [/^年级$/]);
      schoolGrade = [school, grade].filter(Boolean).join(' · ');
    }
    const province = pick(row, [/省份/, /省市/, /地区/]);
    const academicScore = pick(row, [/在校成绩/, /文化课成绩/, /平时成绩/, /^成绩$/]);
    const pastExamHistory = pick(row, [/之前.*考级/, /历史考级/, /考级情况/, /考级/]);
    const noiAwards = pick(row, [/信奥.*获奖/, /信奥赛/, /竞赛获奖/, /获奖情况/, /奖项/]);

    out.push({
      studentId,
      schoolGrade: schoolGrade || undefined,
      province: province || undefined,
      academicScore: academicScore || undefined,
      pastExamHistory: pastExamHistory || undefined,
      noiAwards: noiAwards || undefined,
      updatedAt: now,
    });
  }

  if (!out.length) {
    throw new Error('未能识别到有效的「学生ID」列，请对照模板表头检查后重试');
  }
  return out;
}

/**
 * 批量导出学员不同时期学习反馈建议（Excel）
 */
export function exportStudentFeedbacksXlsx(
  roster: AnchoredRosterStudent[],
  studentProfiles: Record<string, StudentPersonalProfile>,
  studentFeedbacks: Record<string, StudentPeriodFeedback>
): void {
  const wb = XLSX.utils.book_new();
  const rows: Record<string, unknown>[] = [];
  const periodLabelMap = Object.fromEntries(FEEDBACK_PERIODS.map((p) => [p.id, p.label]));

  roster.forEach((s) => {
    const prof = studentProfiles[s.student_id];
    const items = Object.values(studentFeedbacks).filter((f) => f.studentId === s.student_id);
    if (!items.length) return;
    items.forEach((fb) => {
      rows.push({
        班级: s.class_id,
        学生ID: s.student_id,
        姓名: s.student_name,
        学校年级: prof?.schoolGrade || '',
        省份: prof?.province || '',
        在校成绩: prof?.academicScore || '',
        之前考级情况: prof?.pastExamHistory || '',
        信奥赛获奖情况: prof?.noiAwards || '',
        反馈时期: periodLabelMap[fb.period] || fb.period,
        来源: fb.generatedBy === 'ai' ? 'AI生成' : fb.generatedBy === 'local' ? '智能模板' : '人工编辑',
        学习反馈建议: fb.content,
        更新时间: new Date(fb.updatedAt).toLocaleString('zh-CN', { hour12: false }),
      });
    });
  });

  if (!rows.length) {
    rows.push({ 提示: '暂无已生成的学习反馈记录，请先在学员详情或 AI 反馈中心生成建议' });
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), '学习反馈汇总');
  XLSX.writeFile(wb, `学员多时期学习反馈报告_${isoDate(new Date())}.xlsx`);
}

/**
 * 导出单人或全班学习反馈建议为 Markdown 文档
 */
export function exportStudentFeedbacksMarkdown(
  students: AnchoredRosterStudent[],
  studentProfiles: Record<string, StudentPersonalProfile>,
  studentFeedbacks: Record<string, StudentPeriodFeedback>,
  fileName?: string
): void {
  const periodLabelMap = Object.fromEntries(FEEDBACK_PERIODS.map((p) => [p.id, p.label]));
  const lines: string[] = [
    `# 学员个性化学习反馈报告`,
    `> 导出时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    '',
  ];

  students.forEach((s) => {
    const prof = studentProfiles[s.student_id];
    const fbs = Object.values(studentFeedbacks).filter((f) => f.studentId === s.student_id);
    if (!fbs.length) return;
    lines.push(`## ${s.student_name}（${s.class_id} · ${s.student_id}）`);
    if (prof) {
      const meta = [
        prof.schoolGrade && `学校年级：${prof.schoolGrade}`,
        prof.province && `省份：${prof.province}`,
        prof.academicScore && `在校成绩：${prof.academicScore}`,
        prof.pastExamHistory && `之前考级：${prof.pastExamHistory}`,
        prof.noiAwards && `信奥赛获奖：${prof.noiAwards}`,
      ].filter(Boolean);
      if (meta.length) lines.push(`- **个人档案**：${meta.join(' ｜ ')}`);
    }
    lines.push(`- **近期课程完课率**：${(s.completion_rate * 100).toFixed(1)}%（最近：${s.latest_status}）`);
    lines.push('');
    fbs.forEach((fb) => {
      lines.push(`### ${periodLabelMap[fb.period] || fb.period}`);
      lines.push(fb.content.trim());
      lines.push('');
    });
    lines.push('---', '');
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || `学员学习反馈_${isoDate(new Date())}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * 下载自定义考核成绩导入模板
 */
export function downloadCustomAssessmentTemplateXlsx(
  roster: { student_id: string; student_name: string }[] = []
): void {
  const wb = XLSX.utils.book_new();
  const s1 = roster[0] || { student_id: '20250001', student_name: '张小明' };
  const s2 = roster[1] || { student_id: '20250002', student_name: '李华' };
  const rows = [
    {
      学生ID: s1.student_id,
      姓名: s1.student_name,
      考核名称: '阶段模拟测试一',
      考核日期: isoDate(new Date()),
      '得分/等级': '88分',
      学习难度: '进阶偏难',
      重点知识点: '递归、二分查找、前缀和',
      考核评语: '思路清晰，边界条件处理偶有遗漏',
    },
    {
      学生ID: s2.student_id,
      姓名: s2.student_name,
      考核名称: '阶段模拟测试一',
      考核日期: isoDate(new Date()),
      '得分/等级': '72分',
      学习难度: '适中',
      重点知识点: '循环嵌套、数组模拟',
      考核评语: '基础语法扎实，需加强读题与调试速度',
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), '自定义考核模板');
  XLSX.writeFile(wb, `自定义考核记录导入模板_${isoDate(new Date())}.xlsx`);
}

/**
 * 解析自定义考核 Excel / CSV
 */
export async function parseCustomAssessmentsExcel(file: File): Promise<CustomAssessmentRecord[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error('未在文件中找到有效工作表');
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (!rows.length) throw new Error('考核表格为空');

  const pick = (row: Record<string, unknown>, patterns: RegExp[]): string => {
    for (const key of Object.keys(row)) {
      const k = key.trim();
      if (patterns.some((p) => p.test(k))) {
        const val = String(row[key] ?? '').trim();
        if (val) return val;
      }
    }
    return '';
  };

  const out: CustomAssessmentRecord[] = [];
  const now = new Date().toISOString();

  rows.forEach((row, idx) => {
    const rawId = pick(row, [/^(学生|学员)?\s*id$/i, /学号/, /uid/i]);
    const studentId = normalizeStudentId(rawId);
    if (!studentId) return;

    const assessmentName =
      pick(row, [/考核名称/, /考试名称/, /测试名称/, /测验/, /^名称$/]) ||
      file.name.replace(/\.(xlsx|xls|csv)$/i, '');
    const date = pick(row, [/日期/, /时间/]);
    const score = pick(row, [/得分/, /成绩/, /分数/, /等级/]);
    const difficulty = pick(row, [/难度/, /学习难度/]);
    const keyTopics = pick(row, [/知识点/, /重点/, /考察内容/, /内容/]);
    const comment = pick(row, [/评语/, /备注/, /评价/, /反馈/]);

    out.push({
      id: `ca_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      studentId,
      assessmentName,
      date: date || undefined,
      score: score || undefined,
      difficulty: difficulty || undefined,
      keyTopics: keyTopics || undefined,
      comment: comment || undefined,
      importedAt: now,
    });
  });

  if (!out.length) {
    throw new Error('未能识别到有效的「学生ID」列，请对照模板表头检查后重试');
  }
  return out;
}

