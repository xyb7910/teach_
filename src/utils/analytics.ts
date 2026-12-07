import type {
  AnchoredRosterStudent,
  CompletionRecord,
  CourseStatus,
  CourseStudentWeekSummary,
  FollowUpStatus,
  OjClassStats,
  OjDeltaEvent,
  OjMatchedStudent,
  OjOutOfRosterAccount,
  OjProblemStats,
  OjTrainingSource,
  QuadrantId,
  RiskLevel,
  StudentOjNote,
  StudentRiskInfo,
} from '../types/dashboard';
import { isoDate, normalizeStudentId } from './parsers';

export function escapeHtml(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[ch] || ch;
  });
}

export function mondayKey(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return isoDate(d);
}

export function md(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function weekRange(key: string): { full: string; short: string } {
  if (!key) return { full: '—', short: '—' };
  const d = new Date(`${key}T12:00:00`);
  if (Number.isNaN(d.getTime())) return { full: key, short: key };
  const e = new Date(d);
  e.setDate(d.getDate() + 6);
  return {
    full: `${isoDate(d)} ~ ${isoDate(e)}`,
    short: `${md(key)}–${md(isoDate(e))}`,
  };
}

export function followKey(classId: string, studentId: string, weekKey: string): string {
  return `${classId}|${studentId}|${weekKey}`;
}

export function resolveFollowUpStatus(
  weeklyStatus: CourseStatus,
  saved?: FollowUpStatus
): FollowUpStatus {
  if (weeklyStatus === '已完课') {
    return saved && saved !== '待跟进' ? saved : '无需跟进';
  }
  return saved && saved !== '无需跟进' ? saved : '待跟进';
}

function isCompletedAfterMakeup(record: CompletionRecord, followUps: Record<string, FollowUpStatus>): boolean {
  return record.course_status === '已完课' ||
    followUps[followKey(record.class_id, record.student_id, mondayKey(record.scheduled_date))] === '已补课完成';
}

export function dedupeCompletionRecords(list: CompletionRecord[]): CompletionRecord[] {
  const seen = new Set<string>();
  const out: CompletionRecord[] = [];
  for (const r of list) {
    const k = `${r.class_id}|${r.student_id}|${r.course_name}|${r.scheduled_date}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

export function getAllWeeks(records: CompletionRecord[]): string[] {
  const set = new Set<string>();
  records.forEach((r) => {
    const wk = mondayKey(r.scheduled_date);
    if (wk) set.add(wk);
  });
  return Array.from(set).sort();
}

export function getAllClasses(records: CompletionRecord[]): string[] {
  const set = new Set<string>();
  records.forEach((r) => {
    if (r.class_id) set.add(r.class_id);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
}

export function aggregateWeeklyStudents(
  records: CompletionRecord[],
  weekKey: string,
  followUps: Record<string, FollowUpStatus>,
  reasons: Record<string, string>,
  reasonTags: Record<string, string[]>,
  followMeta: Record<string, string>
): CourseStudentWeekSummary[] {
  const weekRecs = records.filter((r) => mondayKey(r.scheduled_date) === weekKey);
  const byStudent = new Map<string, CompletionRecord[]>();
  for (const r of weekRecs) {
    const k = `${r.class_id}|${r.student_id}`;
    if (!byStudent.has(k)) byStudent.set(k, []);
    byStudent.get(k)!.push(r);
  }

  const out: CourseStudentWeekSummary[] = [];
  byStudent.forEach((rows) => {
    const first = rows[0];
    const expected = rows.length;
    const completed = rows.filter((r) => isCompletedAfterMakeup(r, followUps)).length;
    const attended = rows.filter((r) => r.course_status !== '未到课').length;
    let weeklyStatus: CourseStatus = '未到课';
    if (completed === expected && expected > 0) weeklyStatus = '已完课';
    else if (attended > 0) weeklyStatus = '到课未完课';

    const key = followKey(first.class_id, first.student_id, weekKey);
    const missingCourses = rows
      .filter((r) => !isCompletedAfterMakeup(r, followUps))
      .map((r) => r.course_name)
      .join('、');
    const missingParts = Array.from(
      new Set(
        rows
          .filter((r) => !isCompletedAfterMakeup(r, followUps))
          .map((r) => r.missing_parts)
          .filter(Boolean)
          .flatMap((s) => s.split('、'))
      )
    ).join('、');
    const evidence = Array.from(new Set(rows.map((r) => r.attendance_evidence).filter(Boolean))).join('；');
    const incompleteReasonText = Array.from(
      new Set(rows.map((r) => r.incomplete_reason).filter((x): x is string => Boolean(x)))
    ).join('；');

    out.push({
      key,
      week_key: weekKey,
      class_id: first.class_id,
      student_id: first.student_id,
      student_name: first.student_name,
      weekly_status: weeklyStatus,
      expected_courses: expected,
      completed_courses: completed,
      attended_courses: attended,
      weekly_completion_rate: expected > 0 ? completed / expected : 0,
      overall_completion_rate: first.overall_completion_rate || (expected > 0 ? completed / expected : 0),
      missing_courses: missingCourses,
      missing_parts: missingParts,
      attendance_evidence: evidence,
      incomplete_reason_text: incompleteReasonText,
      live_minutes: rows.reduce((a, r) => a + (r.live_minutes || 0), 0),
      recorded_minutes: rows.reduce((a, r) => a + (r.recorded_minutes || 0), 0),
      total_watch_minutes: rows.reduce((a, r) => a + (r.total_watch_minutes || 0), 0),
      follow_up_status: resolveFollowUpStatus(weeklyStatus, followUps[key]),
      reason_tags: reasonTags[key] || [],
      course_remark: reasons[key] || '',
      updated_at: followMeta[key] || '',
      rows,
    });
  });

  const statusOrder: Record<CourseStatus, number> = { 未到课: 0, 到课未完课: 1, 已完课: 2 };
  return out.sort(
    (a, b) =>
      statusOrder[a.weekly_status] - statusOrder[b.weekly_status] ||
      a.class_id.localeCompare(b.class_id, 'zh-CN', { numeric: true }) ||
      a.student_id.localeCompare(b.student_id, 'zh-CN', { numeric: true })
  );
}

/**
 * STRICT ANCHOR RULE: Builds unique student roster strictly from completion table IDs.
 * Every OJ metric, chart, and matrix only counts students in this roster.
 */
export function buildAnchoredRoster(
  records: CompletionRecord[],
  followUps: Record<string, FollowUpStatus> = {}
): AnchoredRosterStudent[] {
  const byId = new Map<string, CompletionRecord[]>();
  for (const r of records) {
    const sid = normalizeStudentId(r.student_id);
    if (!sid) continue;
    if (!byId.has(sid)) byId.set(sid, []);
    byId.get(sid)!.push(r);
  }

  const out: AnchoredRosterStudent[] = [];
  byId.forEach((list, sid) => {
    const sorted = list.slice().sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date));
    const latest = sorted[0];
    const total = list.length;
    const completed = list.filter((r) => isCompletedAfterMakeup(r, followUps)).length;
    const attended = list.filter((r) => r.course_status !== '未到课').length;
    const absent = list.filter((r) => r.course_status === '未到课').length;
    const latestWeek = mondayKey(latest.scheduled_date);
    const latestWeekRecs = list.filter((r) => mondayKey(r.scheduled_date) === latestWeek);
    let latestStatus: CourseStatus = '未到课';
    if (latestWeekRecs.every((r) => isCompletedAfterMakeup(r, followUps))) latestStatus = '已完课';
    else if (latestWeekRecs.some((r) => r.course_status !== '未到课')) latestStatus = '到课未完课';

    out.push({
      student_id: sid,
      student_name: latest.student_name,
      class_id: latest.class_id,
      total_courses: total,
      completed_courses: completed,
      attended_courses: attended,
      absent_courses: absent,
      completion_rate: total > 0 ? completed / total : 0,
      latest_status: latestStatus,
      latest_week: latestWeek,
      records: sorted,
    });
  });

  return out.sort(
    (a, b) =>
      a.class_id.localeCompare(b.class_id, 'zh-CN', { numeric: true }) ||
      a.student_id.localeCompare(b.student_id, 'zh-CN', { numeric: true })
  );
}

export const QUADRANT_COMPLETION_THRESHOLD = 0.75;
export const QUADRANT_AC_THRESHOLD = 0.5;

export function classifyQuadrant(
  completionRate: number,
  acRate: number,
  compThreshold = QUADRANT_COMPLETION_THRESHOLD,
  acThreshold = QUADRANT_AC_THRESHOLD
): QuadrantId {
  const highComp = completionRate >= compThreshold;
  const highAc = acRate >= acThreshold;
  if (highComp && highAc) return 'Q1';
  if (highComp && !highAc) return 'Q2';
  if (!highComp && highAc) return 'Q3';
  return 'Q4';
}

export const QUADRANT_META: Record<
  QuadrantId,
  { label: string; short: string; desc: string; color: string; bg: string }
> = {
  Q1: {
    label: '双优领跑',
    short: '高完课 · 高刷题',
    desc: '听课与刷题同步扎实，保持节奏并可拓展提高题',
    color: '#16A34A',
    bg: '#F0FDF4',
  },
  Q2: {
    label: '听课扎实 · 刷题滞后',
    short: '高完课 · 低刷题',
    desc: '按时上课但练习量偏低，重点督促提交题单',
    color: '#D97706',
    bg: '#FFFBEB',
  },
  Q3: {
    label: '缺课但自主刷题',
    short: '低完课 · 高刷题',
    desc: '自主刷题能力强，需提醒补看录播或确认调课',
    color: '#2563EB',
    bg: '#EFF6FF',
  },
  Q4: {
    label: '双重预警 · 优先跟进',
    short: '低完课 · 低刷题',
    desc: '完课与 OJ 练习均落后，建议优先联系家长/学员',
    color: '#DC2626',
    bg: '#FEF2F2',
  },
};

export const RISK_META: Record<
  RiskLevel,
  { label: RiskLevel; color: string; badge: string; dot: string; order: number }
> = {
  极高风险: {
    label: '极高风险',
    color: '#BE123C',
    badge: 'bg-rose-100 text-rose-800 border-rose-300',
    dot: 'bg-rose-600',
    order: 4,
  },
  高风险: {
    label: '高风险',
    color: '#C2410C',
    badge: 'bg-orange-100 text-orange-800 border-orange-300',
    dot: 'bg-orange-500',
    order: 3,
  },
  中风险: {
    label: '中风险',
    color: '#B45309',
    badge: 'bg-amber-100 text-amber-800 border-amber-300',
    dot: 'bg-amber-500',
    order: 2,
  },
  低风险: {
    label: '低风险',
    color: '#047857',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    dot: 'bg-emerald-500',
    order: 1,
  },
};

export const DEFAULT_COURSE_RISK_WEIGHT = 55;

export function normalizeCourseRiskWeight(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
    ? value
    : DEFAULT_COURSE_RISK_WEIGHT;
}

export interface RiskEvalInput {
  courseStatus: CourseStatus;
  completionRate: number;
  hasOjData: boolean;
  ojMatched?: boolean;
  ojAttempt?: number;
  ojAcRate?: number;
  ojCheatCount?: number;
}

/**
 * Evaluates a student's composite academic risk (0-100) from both
 * Course Completion and OJ Training, weighted by their configured shares.
 */
export function evaluateStudentRisk(
  input: RiskEvalInput,
  courseWeight = DEFAULT_COURSE_RISK_WEIGHT
): StudentRiskInfo {
  const reasons: string[] = [];
  let courseScore = 0;

  if (input.courseStatus === '未到课') {
    courseScore += 32;
    reasons.push('课程未到课');
  } else if (input.courseStatus === '到课未完课') {
    courseScore += 18;
    reasons.push('到课未完课');
  }

  const compRate = Math.max(0, Math.min(1, input.completionRate));
  courseScore += Math.round((1 - compRate) * 23);
  if (compRate < 0.75) {
    reasons.push(`总体完课率 ${(compRate * 100).toFixed(0)}%`);
  }

  let totalScore = 0;
  if (input.hasOjData) {
    if (courseWeight === 0) reasons.length = 0;
    const includeOjReasons = courseWeight < 100;
    let ojScore = 0;
    if (!input.ojMatched) {
      ojScore += 32;
      if (includeOjReasons) reasons.push('无 OJ 训练记录');
    } else if ((input.ojAttempt ?? 0) === 0) {
      ojScore += 28;
      if (includeOjReasons) reasons.push('OJ 零提交');
    } else {
      const acRate = Math.max(0, Math.min(1, input.ojAcRate ?? 0));
      ojScore += Math.round((1 - acRate) * 26);
      if (includeOjReasons && acRate < 0.5) {
        reasons.push(`OJ AC率 ${(acRate * 100).toFixed(0)}%`);
      }
    }
    const cheats = input.ojCheatCount ?? 0;
    if (cheats > 0) {
      ojScore += Math.min(18, cheats * 12);
      if (includeOjReasons) reasons.push(`AI 作弊标记 ${cheats} 处`);
    }
    const courseContribution = courseWeight * (courseScore / 55);
    const ojContribution = (100 - courseWeight) * (Math.min(45, ojScore) / 45);
    totalScore = Math.round(courseContribution + ojContribution);
  } else {
    totalScore = Math.min(100, Math.round((courseScore / 55) * 100));
  }

  let risk_level: RiskLevel = '低风险';
  if (totalScore >= 70) risk_level = '极高风险';
  else if (totalScore >= 45) risk_level = '高风险';
  else if (totalScore >= 22) risk_level = '中风险';

  if (!reasons.length) {
    if (!input.hasOjData || courseWeight === 100) reasons.push('完课情况正常');
    else if (courseWeight === 0) reasons.push('OJ 训练情况正常');
    else reasons.push('完课与 OJ 训练均正常');
  }

  return {
    risk_level,
    risk_score: totalScore,
    risk_reasons: reasons,
  };
}

export interface OjAnalyticsResult {
  students: OjMatchedStudent[];
  problems: OjProblemStats[];
  classes: OjClassStats[];
  outOfRosterAccounts: OjOutOfRosterAccount[];
  meta: {
    rosterCount: number;
    matchedCount: number;
    unmatchedCount: number;
    multiAccountStudents: number;
    attemptedStudents: number;
    zeroAttemptStudents: number;
    problemCount: number;
    totalChecks: number;
    cheatCount: number;
    avgSolvedAll: number;
    avgSolvedMatched: number;
    avgAcRateAll: number;
    avgTotalAll: number;
    outOfRosterCount: number;
  };
}

export function computeOjAnalytics(
  roster: AnchoredRosterStudent[],
  source: OjTrainingSource | null,
  ojNotes: Record<string, StudentOjNote>,
  compThreshold = QUADRANT_COMPLETION_THRESHOLD,
  acThreshold = QUADRANT_AC_THRESHOLD,
  courseRiskWeight = DEFAULT_COURSE_RISK_WEIGHT
): OjAnalyticsResult {
  const problemsDef = source?.problems || [];
  const rawRecords = source?.records || [];
  const pCount = problemsDef.length;

  const byUid = new Map<string, typeof rawRecords>();
  rawRecords.forEach((r) => {
    const uid = normalizeStudentId(r.uid);
    if (!uid) return;
    if (!byUid.has(uid)) byUid.set(uid, []);
    byUid.get(uid)!.push(r);
  });

  const rosterIdSet = new Set(roster.map((s) => s.student_id));
  const outOfRosterAccounts: OjOutOfRosterAccount[] = [];
  rawRecords.forEach((r) => {
    const uid = normalizeStudentId(r.uid);
    if (!uid || rosterIdSet.has(uid)) return;
    const solved = r.scores.filter((v) => v !== null && v >= 100).length;
    const total = r.scores.reduce<number>((a, v) => a + (v ?? 0), 0);
    const cheat_count = r.cheats.filter(Boolean).length;
    outOfRosterAccounts.push({
      uid,
      username: r.username,
      nickname: r.nickname,
      name: r.name,
      solved,
      total,
      cheat_count,
    });
  });

  const hasOjData = pCount > 0;
  const students: OjMatchedStudent[] = roster.map((rs) => {
    const matchedRows = byUid.get(rs.student_id) || [];
    const note = ojNotes[rs.student_id];

    if (!matchedRows.length) {
      const risk = evaluateStudentRisk({
        courseStatus: rs.latest_status,
        completionRate: rs.completion_rate,
        hasOjData,
        ojMatched: false,
      }, courseRiskWeight);
      return {
        student_id: rs.student_id,
        student_name: rs.student_name,
        class_id: rs.class_id,
        completion_rate: rs.completion_rate,
        latest_course_status: rs.latest_status,
        match_type: '无OJ记录',
        accounts: [],
        primary_uid: '',
        primary_username: '',
        scores: new Array(pCount).fill(null),
        cheats: new Array(pCount).fill(false),
        total: 0,
        solved: 0,
        partial: 0,
        zero: 0,
        none: pCount,
        attempt: 0,
        cheat_count: 0,
        ac_rate: 0,
        quadrant: classifyQuadrant(rs.completion_rate, 0, compThreshold, acThreshold),
        risk_level: risk.risk_level,
        risk_score: risk.risk_score,
        risk_reasons: risk.risk_reasons,
        oj_remark: note?.remark || '',
        focused: Boolean(note?.focused),
      };
    }

    const bestScores: (number | null)[] = new Array(pCount).fill(null);
    const mergedCheats: boolean[] = new Array(pCount).fill(false);

    const accounts = matchedRows.map((r) => {
      r.scores.forEach((sc, idx) => {
        if (idx < pCount && sc !== null && (bestScores[idx] === null || sc > bestScores[idx]!)) {
          bestScores[idx] = sc;
        }
      });
      r.cheats.forEach((ch, idx) => {
        if (idx < pCount && ch) mergedCheats[idx] = true;
      });
      const ac = r.scores.filter((v) => v !== null && v >= 100).length;
      const attempt = r.scores.filter((v) => v !== null).length;
      const total = r.scores.reduce<number>((a, v) => a + (v ?? 0), 0);
      return {
        uid: r.uid,
        username: r.username,
        nickname: r.nickname,
        name: r.name,
        ac,
        attempt,
        total,
        cheat_count: r.cheats.filter(Boolean).length,
      };
    });

    accounts.sort((a, b) => b.total - a.total);
    const primary = accounts[0];

    const solved = bestScores.filter((v) => v !== null && v >= 100).length;
    const partial = bestScores.filter((v) => v !== null && v > 0 && v < 100).length;
    const zero = bestScores.filter((v) => v !== null && v === 0).length;
    const none = bestScores.filter((v) => v === null).length;
    const attempt = solved + partial + zero;
    const total = bestScores.reduce<number>((a, v) => a + (v ?? 0), 0);
    const cheat_count = mergedCheats.filter(Boolean).length;
    const ac_rate = pCount > 0 ? solved / pCount : 0;

    const risk = evaluateStudentRisk({
      courseStatus: rs.latest_status,
      completionRate: rs.completion_rate,
      hasOjData,
      ojMatched: true,
      ojAttempt: attempt,
      ojAcRate: ac_rate,
      ojCheatCount: cheat_count,
    }, courseRiskWeight);

    return {
      student_id: rs.student_id,
      student_name: rs.student_name,
      class_id: rs.class_id,
      completion_rate: rs.completion_rate,
      latest_course_status: rs.latest_status,
      match_type: matchedRows.length > 1 ? '学生ID+多账号' : '学生ID',
      accounts,
      primary_uid: primary.uid,
      primary_username: primary.username || primary.nickname || primary.name,
      scores: bestScores,
      cheats: mergedCheats,
      total,
      solved,
      partial,
      zero,
      none,
      attempt,
      cheat_count,
      ac_rate,
      quadrant: classifyQuadrant(rs.completion_rate, ac_rate, compThreshold, acThreshold),
      risk_level: risk.risk_level,
      risk_score: risk.risk_score,
      risk_reasons: risk.risk_reasons,
      oj_remark: note?.remark || '',
      focused: Boolean(note?.focused),
    };
  });

  const rosterCount = students.length;
  const matchedStudents = students.filter((s) => s.match_type !== '无OJ记录');
  const attemptedStudents = students.filter((s) => s.attempt > 0);
  const multiAccountStudents = students.filter((s) => s.match_type === '学生ID+多账号').length;
  const cheatCount = students.reduce((a, s) => a + s.cheat_count, 0);

  // Per-problem stats (strictly over anchored roster!)
  const problems: OjProblemStats[] = problemsDef.map((p, idx) => {
    let ac = 0;
    let partial = 0;
    let zero = 0;
    let none = 0;
    let cheat = 0;
    let sumScore = 0;
    for (const s of students) {
      const sc = s.scores[idx];
      if (sc === null) none++;
      else {
        sumScore += sc;
        if (sc >= 100) ac++;
        else if (sc > 0) partial++;
        else zero++;
      }
      if (s.cheats[idx]) cheat++;
    }
    const attempt = ac + partial + zero;
    const acRate = rosterCount > 0 ? ac / rosterCount : 0;
    const attemptRate = rosterCount > 0 ? attempt / rosterCount : 0;
    const passOnAttempt = attempt > 0 ? ac / attempt : 0;
    // Bottleneck index: high when many students try the problem OR fail to AC it
    const stuckCount = partial + zero;
    const bottleneckScore =
      rosterCount > 0
        ? Math.round(((stuckCount / rosterCount) * 0.65 + (1 - acRate) * (attempt > 0 ? 0.35 : 0.15)) * 100)
        : 0;

    return {
      index: idx + 1,
      id: p.id,
      title: p.title || p.id,
      ac,
      partial,
      zero,
      none,
      attempt,
      cheat,
      ac_rate: acRate,
      attempt_rate: attemptRate,
      pass_on_attempt_rate: passOnAttempt,
      bottleneck_score: bottleneckScore,
      avg_score: attempt > 0 ? sumScore / attempt : 0,
    };
  });

  // Per-class multi-dimensional comparison
  const classMap = new Map<string, OjMatchedStudent[]>();
  students.forEach((s) => {
    if (!classMap.has(s.class_id)) classMap.set(s.class_id, []);
    classMap.get(s.class_id)!.push(s);
  });

  const classes: OjClassStats[] = Array.from(classMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'zh-CN', { numeric: true }))
    .map(([class_id, list]) => {
      const n = list.length;
      const matched = list.filter((s) => s.match_type !== '无OJ记录');
      const attempted = list.filter((s) => s.attempt > 0);
      return {
        class_id,
        roster_count: n,
        matched_count: matched.length,
        unmatched_count: n - matched.length,
        attempted_count: attempted.length,
        avg_completion_rate: n > 0 ? list.reduce((a, s) => a + s.completion_rate, 0) / n : 0,
        match_rate: n > 0 ? matched.length / n : 0,
        attempt_rate: n > 0 ? attempted.length / n : 0,
        avg_solved: n > 0 ? list.reduce((a, s) => a + s.solved, 0) / n : 0,
        avg_ac_rate: n > 0 ? list.reduce((a, s) => a + s.ac_rate, 0) / n : 0,
        avg_total: n > 0 ? list.reduce((a, s) => a + s.total, 0) / n : 0,
        cheat_count: list.reduce((a, s) => a + s.cheat_count, 0),
      };
    });

  return {
    students,
    problems,
    classes,
    outOfRosterAccounts,
    meta: {
      rosterCount,
      matchedCount: matchedStudents.length,
      unmatchedCount: rosterCount - matchedStudents.length,
      multiAccountStudents,
      attemptedStudents: attemptedStudents.length,
      zeroAttemptStudents: rosterCount - attemptedStudents.length,
      problemCount: pCount,
      totalChecks: matchedStudents.length * pCount,
      cheatCount,
      avgSolvedAll: rosterCount > 0 ? students.reduce((a, s) => a + s.solved, 0) / rosterCount : 0,
      avgSolvedMatched:
        matchedStudents.length > 0
          ? matchedStudents.reduce((a, s) => a + s.solved, 0) / matchedStudents.length
          : 0,
      avgAcRateAll: rosterCount > 0 ? students.reduce((a, s) => a + s.ac_rate, 0) / rosterCount : 0,
      avgTotalAll: rosterCount > 0 ? students.reduce((a, s) => a + s.total, 0) / rosterCount : 0,
      outOfRosterCount: outOfRosterAccounts.length,
    },
  };
}

export function computeOjDeltas(
  prev: OjMatchedStudent[],
  next: OjMatchedStudent[],
  problems: { id: string }[]
): OjDeltaEvent[] {
  const prevMap = new Map(prev.map((s) => [s.student_id, s]));
  const events: OjDeltaEvent[] = [];
  const now = new Date().toISOString();

  for (const ns of next) {
    const ps = prevMap.get(ns.student_id);
    if (!ps) continue;
    ns.scores.forEach((nScore, idx) => {
      if (nScore === null) return;
      const pScore = ps.scores[idx] ?? null;
      if (pScore === null || nScore > pScore) {
        events.push({
          id: `${ns.student_id}_${idx}_${Date.now()}`,
          timestamp: now,
          student_id: ns.student_id,
          student_name: ns.student_name,
          class_id: ns.class_id,
          problem_id: problems[idx]?.id || `T${idx + 1}`,
          prev_score: pScore,
          next_score: nScore,
          became_ac: nScore >= 100 && (pScore === null || pScore < 100),
        });
      }
    });
  }
  return events;
}
