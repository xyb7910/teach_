import * as XLSX from 'xlsx';
import {
  PRESET_EXAM_LEVELS,
  type AnchoredRosterStudent,
  type ExamAnalyticsResult,
  type ExamLevelDef,
  type ExamLevelStats,
  type ExamOutOfRosterAccount,
  type ExamPrepStatus,
  type ExamSheetSource,
  type ExamStuckProblem,
  type ExamSummaryRecord,
  type OjProblemDef,
  type OjRawAccountRecord,
  type RiskLevel,
  type StudentExamLevelProgress,
  type StudentExamProfile,
  type StudentExamSummary,
  type StudentOjNote,
} from '../types/dashboard';
import { isoDate, normalizeStudentId, parseOjExcelFile, readFileAsWorkbook } from './parsers';

export const DEFAULT_EMPTY_EXAM_PROFILE: StudentExamProfile = {
  primaryLevel: '',
  targetExamDate: '',
  nextFollowUpDate: '',
  sprintTasks: [],
  followLogs: [],
  updatedAt: '',
};

/**
 * Guesses the best matching exam level name from a filename or sheet title.
 */
export function guessExamLevelFromName(rawName: string, allLevels: ExamLevelDef[]): string {
  const s = rawName.toUpperCase().replace(/\s+/g, '');
  // GESP 1-8 (supports Arabic or Chinese numerals)
  const cnMap: Record<string, string> = {
    一: '1',
    二: '2',
    三: '3',
    四: '4',
    五: '5',
    六: '6',
    七: '7',
    八: '8',
  };
  const gespMatch = s.match(/GESP[^\d一二三四五六七八]*([1-8一二三四五六七八])/);
  if (gespMatch) {
    const num = cnMap[gespMatch[1]] || gespMatch[1];
    const target = `GESP ${num}级`;
    if (allLevels.some((l) => l.name === target)) return target;
  }
  const simpleLevel = s.match(/([1-8一二三四五六七八])级/);
  if (simpleLevel) {
    const num = cnMap[simpleLevel[1]] || simpleLevel[1];
    const target = `GESP ${num}级`;
    if (allLevels.some((l) => l.name === target)) return target;
  }
  if (s.includes('CSP-S') || s.includes('CSPS') || s.includes('提高组')) {
    if (allLevels.some((l) => l.name === 'CSP-S')) return 'CSP-S';
  }
  if (s.includes('CSP-J') || s.includes('CSPJ') || s.includes('普及组') || s.includes('入门组')) {
    if (allLevels.some((l) => l.name === 'CSP-J')) return 'CSP-J';
  }
  if (s.includes('蓝桥')) {
    if (allLevels.some((l) => l.name === '蓝桥杯青少组')) return '蓝桥杯青少组';
  }
  // Exact match against any custom level
  for (const lv of allLevels) {
    if (s.includes(lv.name.toUpperCase().replace(/\s+/g, ''))) {
      return lv.name;
    }
  }
  return allLevels[2]?.name || PRESET_EXAM_LEVELS[2].name; // default GESP 3级
}

function cleanStr(v: unknown): string {
  return v == null ? '' : String(v).trim();
}

function parseMaybeNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim().replace(/%$/, '');
  if (!s || s === '-' || s === '—' || s === '无' || s === '未交') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseRateValue(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const raw = String(v).trim();
  const isPct = raw.endsWith('%');
  const n = parseMaybeNumber(raw);
  if (n === null) return null;
  if (isPct || n > 1) return Math.max(0, Math.min(1, n / 100));
  return Math.max(0, Math.min(1, n));
}

const SUMMARY_ALIASES = {
  uid: ['学生id', '学生编号', '学员id', '学号', 'uid', 'id', 'student_id', 'studentid', '核桃id', '用户id'],
  name: ['学生姓名', '学员姓名', '姓名', 'name', '昵称', '用户名'],
  solved: ['已AC题数', 'ac题数', '通过题数', '已做题数', '完成题数', '已完题数', 'ac', 'solved', '刷题数', '做题数'],
  totalProblems: ['题单总题数', '总题数', '题目总数', '题单题数', '应做题数', 'total_problems', 'totalproblems', '题目数'],
  score: ['总分', '得分', '成绩', '分数', 'score', 'total'],
  passRate: ['通过率', '正确率', 'ac率', '完成率', '达标率', 'pass_rate', 'ac_rate', 'rate'],
  mockScore: ['最近模拟分', '模拟考成绩', '模拟分', '模拟成绩', '模考分', '模考成绩', 'mock_score'],
  weakNote: ['薄弱点备注', '薄弱知识点', '卡点题', '薄弱点', '错题', '备注', '说明', 'weak_note', 'remark'],
};

function findHeaderCol(headers: string[], aliases: string[]): number {
  const norm = headers.map((h) => h.toLowerCase().replace(/[\s_()（）]/g, ''));
  for (const a of aliases) {
    const key = a.toLowerCase().replace(/[\s_()（）]/g, '');
    const exact = norm.findIndex((h) => h === key);
    if (exact >= 0) return exact;
  }
  for (const a of aliases) {
    const key = a.toLowerCase().replace(/[\s_()（）]/g, '');
    const partial = norm.findIndex((h) => h.includes(key));
    if (partial >= 0) return partial;
  }
  return -1;
}

/**
 * Auto-detects and parses either:
 * 1) HTOJ per-problem Excel (*得分 / ai作弊 columns) -> mode: 'detailed'
 * 2) Generic exam progress summary Excel/CSV -> mode: 'summary'
 */
// A roster can contain several rows for the same ID, one per competition.
export async function parseExamSources(file: File, fallback: string, levels: ExamLevelDef[]) {
  const book = await readFileAsWorkbook(file);
  const sheet = book.Sheets[book.SheetNames.includes('成绩表') ? '成绩表' : book.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  const isProject = (cell: unknown) => /^(比赛[／/]考级名称|比赛或考级名称|比赛名称|比赛项目|考级名称|竞赛项目|项目名称|考级等级)$/.test(cleanStr(cell));
  const header = rows.slice(0, 10).findIndex(row => row.some(isProject));
  const target = (name: string) => levels.find(l => l.name === name)?.targetRate ?? 0.8;
  if (header < 0) return [await parseExamSheetFile(file, fallback, target(fallback))];

  const column = rows[header].findIndex(isProject);
  const groups = new Map<string, unknown[][]>();
  for (const [offset, row] of rows.slice(header + 1).entries()) {
    if (!row.some(c => cleanStr(c))) continue;
    const label = cleanStr(row[column]);
    if (!label) throw new Error(`第 ${header + offset + 2} 行缺少比赛项目，请补全后导入。`);
    const key = label.replace(/\s/g, '').toLowerCase();
    const name = levels.find(l => l.name.replace(/\s/g, '').toLowerCase() === key)?.name || label;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(row);
  }
  if (!groups.size) throw new Error('未找到比赛数据行。');
  const result: ExamSheetSource[] = [];
  for (const [name, records] of groups) {
    const subset = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(subset, XLSX.utils.aoa_to_sheet([...rows.slice(0, header + 1), ...records]), '成绩表');
    const part = new File([XLSX.write(subset, {type:'array', bookType:'xlsx'})], file.name.replace(/\.[^.]+$/, '.xlsx'));
    result.push(await parseExamSheetFile(part, name, target(name)));
  }
  return result;
}

export async function parseExamSheetFile(
  file: File,
  levelName: string,
  targetRate = 0.8
): Promise<ExamSheetSource> {
  // First try HTOJ per-problem detailed format
  try {
    const ojSrc = await parseOjExcelFile(file);
    if (ojSrc.problems.length > 0 && ojSrc.records.length > 0) {
      return {
        id: `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        levelName,
        name: file.name.replace(/\.(xlsx?|xlsm|csv)$/i, ''),
        mode: 'detailed',
        origin: 'excel',
        targetRate,
        updatedAt: new Date().toISOString(),
        problems: ojSrc.problems,
        detailedRecords: ojSrc.records,
        summaryRecords: [],
      };
    }
  } catch {
    // Fall through to generic summary parser
  }

  // Fallback: generic exam progress summary Excel/CSV (supports UTF-8 & GBK CSV)
  const wb = await readFileAsWorkbook(file, false);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (rows.length < 2) {
    throw new Error('表格行数不足，未找到有效的考级数据');
  }

  // Locate header row within first 10 rows
  let headerRowIdx = -1;
  let uidCol = -1;
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const headers = (rows[r] || []).map((c) => cleanStr(c));
    const idx = findHeaderCol(headers, SUMMARY_ALIASES.uid);
    if (idx >= 0) {
      headerRowIdx = r;
      uidCol = idx;
      break;
    }
  }
  if (headerRowIdx < 0 || uidCol < 0) {
    throw new Error('未能识别学生 ID 列（请确认包含“学生ID / 学号 / UID”列，或核桃 OJ 逐题得分列）');
  }

  const headers = (rows[headerRowIdx] || []).map((c) => cleanStr(c));
  const nameCol = findHeaderCol(headers, SUMMARY_ALIASES.name);
  const solvedCol = findHeaderCol(headers, SUMMARY_ALIASES.solved);
  const totalCol = findHeaderCol(headers, SUMMARY_ALIASES.totalProblems);
  const scoreCol = findHeaderCol(headers, SUMMARY_ALIASES.score);
  const rateCol = findHeaderCol(headers, SUMMARY_ALIASES.passRate);
  const mockCol = findHeaderCol(headers, SUMMARY_ALIASES.mockScore);
  const weakCol = findHeaderCol(headers, SUMMARY_ALIASES.weakNote);

  const summaryRecords: ExamSummaryRecord[] = [];
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const uid = normalizeStudentId(row[uidCol]);
    if (!uid || /^(合计|总计|小计|平均|汇总|统计)/.test(uid)) continue;
    const solved = Math.max(0, Math.round(parseMaybeNumber(solvedCol >= 0 ? row[solvedCol] : null) ?? 0));
    const totalProblemsRaw = parseMaybeNumber(totalCol >= 0 ? row[totalCol] : null);
    const passRateRaw = parseRateValue(rateCol >= 0 ? row[rateCol] : null);
    const score = parseMaybeNumber(scoreCol >= 0 ? row[scoreCol] : null);
    const mockScore = parseMaybeNumber(mockCol >= 0 ? row[mockCol] : null);
    const weakNote = weakCol >= 0 ? cleanStr(row[weakCol]) : '';

    let totalProblems = totalProblemsRaw !== null ? Math.max(0, Math.round(totalProblemsRaw)) : 0;
    if (totalProblems === 0 && solved > 0 && passRateRaw && passRateRaw > 0) {
      totalProblems = Math.max(solved, Math.round(solved / passRateRaw));
    }
    const passRate =
      passRateRaw !== null
        ? passRateRaw
        : totalProblems > 0
          ? Math.min(1, solved / totalProblems)
          : score !== null && score <= 100
            ? Math.max(0, Math.min(1, score / 100))
            : null;

    summaryRecords.push({
      uid,
      name: nameCol >= 0 ? cleanStr(row[nameCol]) : '',
      solved,
      totalProblems,
      score,
      passRate,
      mockScore,
      weakNote,
    });
  }

  if (!summaryRecords.length) {
    throw new Error('未解析到有效的学员考级进度记录');
  }

  return {
    id: `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    levelName,
    name: file.name.replace(/\.(xlsx?|xlsm|csv)$/i, ''),
    mode: 'summary',
    origin: 'excel',
    targetRate,
    updatedAt: new Date().toISOString(),
    problems: [],
    detailedRecords: [],
    summaryRecords,
  };
}

function diffDaysFromToday(dateStr: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

/**
 * Computes multi-level exam analytics strictly anchored on completion-table student IDs.
 */
export function computeExamAnalytics(
  roster: AnchoredRosterStudent[],
  examSheets: ExamSheetSource[],
  examProfiles: Record<string, StudentExamProfile>,
  ojNotes: Record<string, StudentOjNote>,
  allLevels: ExamLevelDef[]
): ExamAnalyticsResult {
  const rosterIdSet = new Set(roster.map((s) => s.student_id));
  const levelDefMap = new Map(allLevels.map((l) => [l.name, l]));

  // Index each sheet's records by normalized UID + collect out-of-roster audit accounts
  const outOfRosterAccounts: ExamOutOfRosterAccount[] = [];
  const sheetDetailedByUid = new Map<string, Map<string, OjRawAccountRecord[]>>();
  const sheetSummaryByUid = new Map<string, Map<string, ExamSummaryRecord>>();

  for (const sheet of examSheets) {
    if (sheet.mode === 'detailed') {
      const m = new Map<string, OjRawAccountRecord[]>();
      for (const rec of sheet.detailedRecords) {
        const uid = normalizeStudentId(rec.uid);
        if (!uid) continue;
        if (!rosterIdSet.has(uid)) {
          outOfRosterAccounts.push({
            sheetName: sheet.name,
            levelName: sheet.levelName,
            uid,
            name: rec.name || rec.nickname || rec.username,
            solved: rec.scores.filter((v) => v !== null && v >= 100).length,
            totalProblems: sheet.problems.length,
          });
          continue;
        }
        if (!m.has(uid)) m.set(uid, []);
        m.get(uid)!.push(rec);
      }
      sheetDetailedByUid.set(sheet.id, m);
    } else {
      const m = new Map<string, ExamSummaryRecord>();
      for (const rec of sheet.summaryRecords) {
        const uid = normalizeStudentId(rec.uid);
        if (!uid) continue;
        if (!rosterIdSet.has(uid)) {
          outOfRosterAccounts.push({
            sheetName: sheet.name,
            levelName: sheet.levelName,
            uid,
            name: rec.name,
            solved: rec.solved,
            totalProblems: rec.totalProblems,
          });
          continue;
        }
        m.set(uid, rec);
      }
      sheetSummaryByUid.set(sheet.id, m);
    }
  }

  // Group sheets by levelName
  const sheetsByLevel = new Map<string, ExamSheetSource[]>();
  for (const sheet of examSheets) {
    if (!sheetsByLevel.has(sheet.levelName)) sheetsByLevel.set(sheet.levelName, []);
    sheetsByLevel.get(sheet.levelName)!.push(sheet);
  }

  const students: StudentExamSummary[] = roster.map((rs) => {
    const profile = examProfiles[rs.student_id] || DEFAULT_EMPTY_EXAM_PROFILE;
    const focused = Boolean(ojNotes[rs.student_id]?.focused);

    // Compute progress across every level where this student appears OR is manually assigned
    const levelProgresses: StudentExamLevelProgress[] = [];

    const candidateLevels = new Set<string>();
    sheetsByLevel.forEach((sheets, lvName) => {
      const hasAny = sheets.some((sh) =>
        sh.mode === 'detailed'
          ? (sheetDetailedByUid.get(sh.id)?.get(rs.student_id)?.length ?? 0) > 0
          : Boolean(sheetSummaryByUid.get(sh.id)?.get(rs.student_id))
      );
      if (hasAny) candidateLevels.add(lvName);
    });
    if (profile.primaryLevel) {
      candidateLevels.add(profile.primaryLevel);
    }
    if (Array.isArray(profile.enrolledLevels)) {
      profile.enrolledLevels.forEach((lv) => {
        if (lv) candidateLevels.add(lv);
      });
    }

    candidateLevels.forEach((lvName) => {
      const sheets = sheetsByLevel.get(lvName) || [];
      const targetRate = (sheets.length === 1 ? sheets[0].targetRate : levelDefMap.get(lvName)?.targetRate) ?? sheets[0]?.targetRate ?? 0.8;

      let solved = 0;
      let totalProblems = 0;
      let totalScore = 0;
      let partialCount = 0;
      let zeroCount = 0;
      let cheatCount = 0;
      let mockScore: number | null = null;
      const weakNotes: string[] = [];
      const stuckProblems: ExamStuckProblem[] = [];
      const sheetBreakdown: StudentExamLevelProgress['sheets'] = [];
      let hasDetailed = false;
      let hasSummary = false;
      let summaryRateSum = 0;
      let summaryRateCount = 0;

      for (const sh of sheets) {
        if (sh.mode === 'detailed') {
          const rows = sheetDetailedByUid.get(sh.id)?.get(rs.student_id) || [];
          if (!rows.length) continue;
          hasDetailed = true;
          const pCount = sh.problems.length;
          totalProblems += pCount;

          const bestScores: (number | null)[] = new Array(pCount).fill(null);
          const mergedCheats: boolean[] = new Array(pCount).fill(false);
          for (const r of rows) {
            r.scores.forEach((sc, idx) => {
              if (idx < pCount && sc !== null && (bestScores[idx] === null || sc > bestScores[idx]!)) {
                bestScores[idx] = sc;
              }
            });
            r.cheats.forEach((ch, idx) => {
              if (idx < pCount && ch) mergedCheats[idx] = true;
            });
          }

          let shSolved = 0;
          let shScore = 0;
          sh.problems.forEach((p, idx) => {
            const sc = bestScores[idx];
            const isCheat = mergedCheats[idx];
            if (isCheat) cheatCount++;
            if (sc === null) {
              stuckProblems.push({
                sheetId: sh.id,
                sheetName: sh.name,
                levelName: lvName,
                problemId: p.id,
                problemTitle: p.title || p.id,
                score: null,
                status: '未提交',
                isCheat,
              });
            } else {
              shScore += sc;
              if (sc >= 100) {
                shSolved++;
              } else if (sc > 0) {
                partialCount++;
                stuckProblems.push({
                  sheetId: sh.id,
                  sheetName: sh.name,
                  levelName: lvName,
                  problemId: p.id,
                  problemTitle: p.title || p.id,
                  score: sc,
                  status: '部分分',
                  isCheat,
                });
              } else {
                zeroCount++;
                stuckProblems.push({
                  sheetId: sh.id,
                  sheetName: sh.name,
                  levelName: lvName,
                  problemId: p.id,
                  problemTitle: p.title || p.id,
                  score: 0,
                  status: '0分尝试',
                  isCheat,
                });
              }
            }
          });

          solved += shSolved;
          totalScore += shScore;
          sheetBreakdown.push({
            sheetId: sh.id,
            sheetName: sh.name,
            mode: 'detailed',
            solved: shSolved,
            totalProblems: pCount,
            acRate: pCount > 0 ? shSolved / pCount : 0,
            score: shScore,
          });
        } else {
          const rec = sheetSummaryByUid.get(sh.id)?.get(rs.student_id);
          if (rec) {
            hasSummary = true;
            solved += rec.solved;
            totalProblems += rec.totalProblems;
            totalScore += rec.score ?? 0;
            if (rec.mockScore !== null) mockScore = rec.mockScore;
            if (rec.weakNote) weakNotes.push(rec.weakNote);
            if (rec.passRate !== null) {
              summaryRateSum += rec.passRate;
              summaryRateCount++;
            }
            sheetBreakdown.push({
              sheetId: sh.id,
              sheetName: sh.name,
              mode: 'summary',
              solved: rec.solved,
              totalProblems: rec.totalProblems,
              acRate: rec.passRate ?? (rec.totalProblems > 0 ? rec.solved / rec.totalProblems : 0),
              score: rec.score ?? 0,
            });
          }
        }
      }

      const acRate =
        totalProblems > 0
          ? Math.min(1, solved / totalProblems)
          : summaryRateCount > 0
            ? summaryRateSum / summaryRateCount
            : 0;

      // Sort stuck problems: 0分尝试 & 部分分 first (tried and failed), then 未提交
      const stuckOrder: Record<ExamStuckProblem['status'], number> = {
        '0分尝试': 0,
        部分分: 1,
        未提交: 2,
      };
      stuckProblems.sort((a, b) => stuckOrder[a.status] - stuckOrder[b.status]);

      levelProgresses.push({
        levelName: lvName,
        sheetCount: sheetBreakdown.length,
        mode: hasDetailed && hasSummary ? 'mixed' : hasDetailed ? 'detailed' : 'summary',
        solved,
        totalProblems,
        acRate,
        targetRate,
        isAttained: acRate >= targetRate && (totalProblems > 0 || summaryRateCount > 0),
        totalScore,
        partialCount,
        zeroCount,
        cheatCount,
        mockScore,
        weakNotes,
        stuckProblems,
        sheets: sheetBreakdown,
      });
    });

    // Order levelProgresses by preset level ordering then alphabetically
    const presetOrder = new Map(allLevels.map((l, idx) => [l.name, idx]));
    levelProgresses.sort((a, b) => {
      const oa = presetOrder.get(a.levelName) ?? 999;
      const ob = presetOrder.get(b.levelName) ?? 999;
      return oa - ob || a.levelName.localeCompare(b.levelName, 'zh-CN', { numeric: true });
    });

    const allMatchedLevels = levelProgresses.map((p) => p.levelName);
    const isPrimaryManual = Boolean(profile.primaryLevel);
    const primaryLevel =
      profile.primaryLevel ||
      (levelProgresses.length > 0 ? levelProgresses[levelProgresses.length - 1].levelName : '');
    const primaryProgress = levelProgresses.find((p) => p.levelName === primaryLevel) || null;

    const acRate = primaryProgress?.acRate ?? 0;
    const targetRate =
      primaryProgress?.targetRate ?? levelDefMap.get(primaryLevel)?.targetRate ?? 0.8;
    const isAttained = Boolean(primaryProgress?.isAttained);
    const solved = primaryProgress?.solved ?? 0;
    const totalProblems = primaryProgress?.totalProblems ?? 0;
    const cheatCount = levelProgresses.reduce((a, p) => a + p.cheatCount, 0);
    const stuckProblems = primaryProgress?.stuckProblems || [];

    const daysUntilExam = diffDaysFromToday(profile.targetExamDate);
    const daysUntilFollowUp = diffDaysFromToday(profile.nextFollowUpDate);
    let followUpUrgency: StudentExamSummary['followUpUrgency'] = 'none';
    if (daysUntilFollowUp !== null) {
      if (daysUntilFollowUp < 0) followUpUrgency = 'overdue';
      else if (daysUntilFollowUp === 0) followUpUrgency = 'today';
      else followUpUrgency = 'upcoming';
    }

    // Auto-derive default prepStatus if teacher hasn't set one
    let prepStatus: ExamPrepStatus = profile.prepStatus || '未启动备考';
    if (!profile.prepStatus) {
      if (!primaryLevel && !allMatchedLevels.length) {
        prepStatus = '未启动备考';
      } else if (isAttained) {
        prepStatus = '模拟达标';
      } else if (daysUntilExam !== null && daysUntilExam <= 14 && acRate < targetRate) {
        prepStatus = '待重点干预';
      } else if (acRate >= 0.45) {
        prepStatus = '冲刺刷题中';
      } else if (solved > 0) {
        prepStatus = '基础巩固中';
      } else {
        prepStatus = '未启动备考';
      }
    }

    // Compute Exam Risk Score (0-100) for clear prioritization
    const riskReasons: string[] = [];
    let riskScore = 0;

    if (prepStatus === '已过级/完赛') {
      riskScore = 0;
      riskReasons.push('已过级/完赛');
    } else {
      if (followUpUrgency === 'overdue') {
        riskScore += 28;
        riskReasons.push(`跟进已逾期 ${Math.abs(daysUntilFollowUp!)} 天`);
      } else if (followUpUrgency === 'today') {
        riskScore += 18;
        riskReasons.push('今日到期需跟进');
      }

      if (prepStatus === '待重点干预') {
        riskScore += 24;
        riskReasons.push('已标记待重点干预');
      }

      if (primaryLevel) {
        if (!primaryProgress || (primaryProgress.totalProblems > 0 && primaryProgress.solved === 0)) {
          riskScore += 28;
          riskReasons.push(`${primaryLevel} 尚未开始刷题`);
        } else if (acRate < targetRate) {
          const gap = targetRate - acRate;
          riskScore += Math.round(Math.min(34, (gap / targetRate) * 34));
          riskReasons.push(`${primaryLevel} 达标率 ${(acRate * 100).toFixed(0)}%（目标 ${(targetRate * 100).toFixed(0)}%）`);
        }
      } else if (examSheets.length > 0) {
        riskScore += 14;
        riskReasons.push('尚未分配考级等级');
      }

      if (daysUntilExam !== null && daysUntilExam >= 0 && daysUntilExam <= 14 && !isAttained) {
        riskScore += 22;
        riskReasons.push(`距考仅剩 ${daysUntilExam} 天且未达标`);
      } else if (daysUntilExam !== null && daysUntilExam > 14 && daysUntilExam <= 30 && acRate < targetRate * 0.6) {
        riskScore += 12;
        riskReasons.push(`考前 ${daysUntilExam} 天进度偏慢`);
      }

      if (cheatCount > 0) {
        riskScore += 18;
        riskReasons.push(`考级题单 AI 作弊 ${cheatCount} 处`);
      }

      if (rs.completion_rate < 0.7) {
        riskScore += 10;
        riskReasons.push(`课程完课率 ${(rs.completion_rate * 100).toFixed(0)}%`);
      }

      riskScore = Math.min(100, riskScore);
      if (!riskReasons.length) {
        riskReasons.push(isAttained ? '备考进度已达标，节奏良好' : '备考状态正常');
      }
    }

    let examRiskLevel: RiskLevel = '低风险';
    if (riskScore >= 70) examRiskLevel = '极高风险';
    else if (riskScore >= 45) examRiskLevel = '高风险';
    else if (riskScore >= 22) examRiskLevel = '中风险';

    const sprintTasks = profile.sprintTasks || [];
    const followLogs = profile.followLogs || [];

    return {
      student_id: rs.student_id,
      student_name: rs.student_name,
      class_id: rs.class_id,
      completion_rate: rs.completion_rate,
      latest_course_status: rs.latest_status,
      focused,
      primaryLevel,
      isPrimaryManual,
      allMatchedLevels,
      levelProgresses,
      primaryProgress,
      prepStatus,
      targetExamDate: profile.targetExamDate,
      daysUntilExam,
      nextFollowUpDate: profile.nextFollowUpDate,
      followUpUrgency,
      sprintTasks,
      sprintDoneCount: sprintTasks.filter((t) => t.done).length,
      sprintTotalCount: sprintTasks.length,
      followLogs,
      latestLog: followLogs[0] || null,
      acRate,
      targetRate,
      isAttained,
      solved,
      totalProblems,
      cheatCount,
      stuckProblems,
      examRiskLevel,
      examRiskScore: riskScore,
      examRiskReasons: riskReasons,
    };
  });

  // Sort students: 🌟 starred ALWAYS first -> examRiskScore desc -> followUp overdue -> class & id
  students.sort((a, b) => {
    if (a.focused !== b.focused) return a.focused ? -1 : 1;
    if (a.examRiskScore !== b.examRiskScore) return b.examRiskScore - a.examRiskScore;
    return (
      a.class_id.localeCompare(b.class_id, 'zh-CN', { numeric: true }) ||
      a.student_id.localeCompare(b.student_id, 'zh-CN', { numeric: true })
    );
  });

  // Build per-level comparison & bottleneck problem stats
  const activeLevelNames = new Set<string>();
  examSheets.forEach((sh) => activeLevelNames.add(sh.levelName));
  students.forEach((s) => {
    s.allMatchedLevels.forEach(name => activeLevelNames.add(name));
  });

  const presetOrder = new Map(allLevels.map((l, idx) => [l.name, idx]));
  const sortedLevelNames = Array.from(activeLevelNames).sort((a, b) => {
    const oa = presetOrder.get(a) ?? 999;
    const ob = presetOrder.get(b) ?? 999;
    return oa - ob || a.localeCompare(b, 'zh-CN', { numeric: true });
  });

  const levelStats: ExamLevelStats[] = sortedLevelNames.map((lvName) => {
    const sheets = sheetsByLevel.get(lvName) || [];
    const targetRate = (sheets.length === 1 ? sheets[0].targetRate : levelDefMap.get(lvName)?.targetRate) ?? sheets[0]?.targetRate ?? 0.8;
    const members = students.filter(
      (s) => s.primaryLevel === lvName || s.allMatchedLevels.includes(lvName)
    );
    const primaryMembers = students.filter((s) => s.primaryLevel === lvName);
    const memberProgresses = members
      .map((s) => s.levelProgresses.find((p) => p.levelName === lvName))
      .filter((p): p is StudentExamLevelProgress => Boolean(p));

    const attainedCount = memberProgresses.filter((p) => p.isAttained).length;
    const avgAcRate = memberProgresses.length
      ? memberProgresses.reduce((a, p) => a + p.acRate, 0) / memberProgresses.length
      : 0;

    // Problem bottlenecks across detailed sheets of this level
    const problemBottlenecks: ExamLevelStats['problemBottlenecks'] = [];
    const memberIds = new Set(members.map((m) => m.student_id));
    for (const sh of sheets) {
      if (sh.mode !== 'detailed') continue;
      const byUid = sheetDetailedByUid.get(sh.id) || new Map();
      const participants = [...memberIds].filter(id => byUid.has(id));
      const denom = participants.length || 1;
      sh.problems.forEach((p: OjProblemDef, idx: number) => {
        let ac = 0;
        let partial = 0;
        let zero = 0;
        let none = 0;
        participants.forEach((sid) => {
          const rows = byUid.get(sid) || [];
          let best: number | null = null;
          for (const r of rows) {
            const sc = r.scores[idx];
            if (sc !== null && (best === null || sc > best)) best = sc;
          }
          if (best === null) none++;
          else if (best >= 100) ac++;
          else if (best > 0) partial++;
          else zero++;
        });
        problemBottlenecks.push({
          sheetName: sh.name,
          problemId: p.id,
          problemTitle: p.title || p.id,
          ac,
          partial,
          zero,
          none,
          rosterCount: participants.length,
          acRate: participants.length > 0 ? ac / denom : 0,
          stuckCount: partial + zero,
        });
      });
    }

    problemBottlenecks.sort((a, b) => a.acRate - b.acRate || b.stuckCount - a.stuckCount);

    return {
      levelName: lvName,
      sheetCount: sheets.length,
      assignedCount: members.length,
      primaryCount: primaryMembers.length,
      attainedCount,
      attainmentRate: members.length > 0 ? attainedCount / members.length : 0,
      avgAcRate,
      targetRate,
      overdueFollowCount: members.filter(
        (m) => m.followUpUrgency === 'overdue' || m.followUpUrgency === 'today'
      ).length,
      urgentRiskCount: members.filter(
        (m) => m.examRiskLevel === '极高风险' || m.examRiskLevel === '高风险'
      ).length,
      problemBottlenecks,
    };
  });

  const enrolledStudents = students.filter((s) => Boolean(s.primaryLevel));
  const attainedCount = enrolledStudents.filter((s) => s.isAttained).length;
  const highRiskCount = students.filter(
    (s) => s.examRiskLevel === '极高风险' || s.examRiskLevel === '高风险'
  ).length;
  const overdueOrTodayFollowCount = students.filter(
    (s) => s.followUpUrgency === 'overdue' || s.followUpUrgency === 'today'
  ).length;
  const totalSprintTasks = students.reduce((a, s) => a + s.sprintTotalCount, 0);
  const doneSprintTasks = students.reduce((a, s) => a + s.sprintDoneCount, 0);

  return {
    students,
    levelStats,
    outOfRosterAccounts,
    meta: {
      rosterCount: students.length,
      enrolledCount: enrolledStudents.length,
      attainedCount,
      attainmentRate: enrolledStudents.length > 0 ? attainedCount / enrolledStudents.length : 0,
      highRiskCount,
      overdueOrTodayFollowCount,
      totalSprintTasks,
      doneSprintTasks,
      sprintCompletionRate: totalSprintTasks > 0 ? doneSprintTasks / totalSprintTasks : 0,
      sheetCount: examSheets.length,
      activeLevelCount: levelStats.length,
      outOfRosterCount: outOfRosterAccounts.length,
    },
  };
}

export function computeExamScope(
  roster: AnchoredRosterStudent[], sheets: ExamSheetSource[],
  profiles: Record<string, StudentExamProfile>, notes: Record<string, StudentOjNote>,
  levels: ExamLevelDef[], project: string, sourceId = ''
) {
  const sources = sheets.filter(sh => sh.levelName === project && (!sourceId || sh.id === sourceId));
  const ids = new Set<string>();
  for (const sh of sources) {
    const rows = sh.mode === 'detailed' ? sh.detailedRecords : sh.summaryRecords;
    for (const row of rows) ids.add(normalizeStudentId(row.uid));
  }
  const scopedProfiles: Record<string, StudentExamProfile> = {};
  const members = roster.filter(({student_id: id}) => {
    const profile = profiles[id] || DEFAULT_EMPTY_EXAM_PROFILE;
    const enrolled = profile.primaryLevel === project || profile.enrolledLevels?.includes(project);
    if (!ids.has(id) && (sourceId || !enrolled)) return false;
    // Compute progress and risk in this project without changing the saved primary enrollment.
    scopedProfiles[id] = {...profile, primaryLevel: project, enrolledLevels: []};
    return true;
  });
  return computeExamAnalytics(members, sources, scopedProfiles, notes, levels);
}

export function exportExamXlsx(analytics: ExamAnalyticsResult, project = ''): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: 单人备考总览
  const overviewRows = analytics.students.map((s) => ({
    重点关注: s.focused ? '★ 重点关注' : '否',
    备考风险等级: s.examRiskLevel,
    备考风险分: s.examRiskScore,
    风险依据: s.examRiskReasons.join('、'),
    班级: s.class_id,
    学生ID: s.student_id,
    姓名: s.student_name,
    [project ? '统计项目' : '主备考等级']: s.primaryLevel || '未分配',
    全部关联等级: s.allMatchedLevels.join('、') || '—',
    备考状态: s.prepStatus,
    目标考期: s.targetExamDate || '—',
    距考天数: s.daysUntilExam !== null ? `${s.daysUntilExam}天` : '—',
    下次跟进日期: s.nextFollowUpDate || '—',
    跟进提醒状态:
      s.followUpUrgency === 'overdue'
        ? '已逾期'
        : s.followUpUrgency === 'today'
          ? '今日到期'
          : s.followUpUrgency === 'upcoming'
            ? '待跟进'
            : '未设置',
    [project ? '项目AC题数' : '主等级AC题数']: s.solved,
    [project ? '项目总题数' : '主等级总题数']: s.totalProblems,
    [project ? '项目达标率' : '主等级达标率']: `${(s.acRate * 100).toFixed(1)}%`,
    是否达标: s.isAttained ? '已达标' : '未达标',
    冲刺清单进度: s.sprintTotalCount > 0 ? `${s.sprintDoneCount}/${s.sprintTotalCount}` : '暂无',
    卡点题示例: s.stuckProblems
      .slice(0, 5)
      .map((p) => `${p.problemId}(${p.status})`)
      .join('、'),
    最新跟进记录: s.latestLog
      ? `[${s.latestLog.tag}] ${s.latestLog.content}`
      : '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(overviewRows.length ? overviewRows : [{ 提示: '暂无备考数据' }]),
    '比赛考级单人备考台账'
  );

  // Sheet 2: 按等级汇总对比
  const levelRows = analytics.levelStats.map((lv) => ({
    考级等级: lv.levelName,
    导入题单数: lv.sheetCount,
    覆盖学员数: lv.assignedCount,
    ...(project ? {} : {主备考人数: lv.primaryCount}),
    目标达标线: `${(lv.targetRate * 100).toFixed(0)}%`,
    已达标人数: lv.attainedCount,
    达标率: `${(lv.attainmentRate * 100).toFixed(1)}%`,
    平均刷题率: `${(lv.avgAcRate * 100).toFixed(1)}%`,
    高风险人数: lv.urgentRiskCount,
    逾期或今日跟进数: lv.overdueFollowCount,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(levelRows.length ? levelRows : [{ 提示: '暂无等级数据' }]),
    '各等级达标汇总'
  );

  // Sheet 3: 单人跟进日志与冲刺清单
  const logRows: Record<string, string>[] = [];
  analytics.students.forEach((s) => {
    s.followLogs.forEach((log) => {
      logRows.push({
        班级: s.class_id,
        学生ID: s.student_id,
        姓名: s.student_name,
        [project ? '统计项目' : '主备考等级']: s.primaryLevel || '未分配',
        记录类型: '跟进日志',
        标签或状态: log.tag,
        内容: log.content,
        时间: new Date(log.createdAt).toLocaleString('zh-CN', { hour12: false }),
      });
    });
    s.sprintTasks.forEach((task) => {
      logRows.push({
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
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(logRows.length ? logRows : [{ 提示: '暂无跟进日志或冲刺清单' }]),
    '跟进日志与冲刺清单'
  );

  XLSX.writeFile(wb, `比赛考级训练与单人跟进_${isoDate(new Date())}.xlsx`);
}
