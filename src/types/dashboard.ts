export type CourseStatus = '已完课' | '到课未完课' | '未到课';

export type FollowUpStatus =
  | '待跟进'
  | '已联系'
  | '原因已确认'
  | '已安排补课'
  | '已补课完成'
  | '暂停跟进'
  | '无需跟进';

export interface FollowUpDef {
  name: FollowUpStatus;
  color: string;
  soft: string;
  desc: string;
}

export const FOLLOW_UP_DEFS: FollowUpDef[] = [
  { name: '待跟进', color: '#DC2626', soft: '#FEF2F2', desc: '尚未处理' },
  { name: '已联系', color: '#2563EB', soft: '#EFF6FF', desc: '已联系家长或学员' },
  { name: '原因已确认', color: '#D97706', soft: '#FFFBEB', desc: '已确认未完课原因' },
  { name: '已安排补课', color: '#7C3AED', soft: '#F5F3FF', desc: '已约定补课时间' },
  { name: '已补课完成', color: '#16A34A', soft: '#F0FDF4', desc: '已完成补课闭环' },
  { name: '暂停跟进', color: '#475569', soft: '#F1F5F9', desc: '暂不继续跟进' },
  { name: '无需跟进', color: '#059669', soft: '#ECFDF5', desc: '已完课自动标记' },
];

export interface ReasonTagDef {
  name: string;
  color: string;
  soft: string;
  builtin: boolean;
}

export const BUILTIN_REASON_TAGS: ReasonTagDef[] = [
  { name: '请假/调课', color: '#B45309', soft: '#FFFBEB', builtin: true },
  { name: '未进入直播', color: '#DC2626', soft: '#FEF2F2', builtin: true },
  { name: '中途退出', color: '#EA580C', soft: '#FFF7ED', builtin: true },
  { name: '环节未完成', color: '#7C3AED', soft: '#F5F3FF', builtin: true },
  { name: '设备/网络', color: '#2563EB', soft: '#EFF6FF', builtin: true },
  { name: '家长原因', color: '#0F766E', soft: '#F0FDFA', builtin: true },
  { name: '学员遗忘', color: '#BE185D', soft: '#FDF2F8', builtin: true },
  { name: '其他', color: '#475569', soft: '#F1F5F9', builtin: true },
];

export const CUSTOM_TAG_PALETTE = [
  { color: '#0F766E', soft: '#F0FDFA' },
  { color: '#B45309', soft: '#FFFBEB' },
  { color: '#BE123C', soft: '#FFF1F2' },
  { color: '#1D4ED8', soft: '#EFF6FF' },
  { color: '#6D28D9', soft: '#F5F3FF' },
  { color: '#047857', soft: '#ECFDF5' },
];

export interface CompletionRecord {
  class_id: string;
  student_id: string;
  student_name: string;
  course_name: string;
  module: string;
  lesson: string;
  scheduled_date: string;
  course_status: CourseStatus;
  completed: boolean;
  attended: boolean;
  missing_parts: string;
  attendance_evidence: string;
  overall_completion_rate: number;
  live_entry: string;
  live_minutes: number;
  recorded_minutes: number;
  total_watch_minutes: number;
  incomplete_reason?: string;
  reason_basis?: string;
  _source_file?: string;
}

export interface CompletionSource {
  id: string;
  name: string;
  fileName: string;
  importedAt: string;
  records: CompletionRecord[];
}

export interface CourseStudentWeekSummary {
  key: string; // class_id|student_id|week_key
  week_key: string;
  class_id: string;
  student_id: string;
  student_name: string;
  weekly_status: CourseStatus;
  expected_courses: number;
  completed_courses: number;
  attended_courses: number;
  weekly_completion_rate: number;
  overall_completion_rate: number;
  missing_courses: string;
  missing_parts: string;
  attendance_evidence: string;
  incomplete_reason_text: string;
  live_minutes: number;
  recorded_minutes: number;
  total_watch_minutes: number;
  follow_up_status: FollowUpStatus;
  reason_tags: string[];
  course_remark: string;
  updated_at: string;
  rows: CompletionRecord[];
}

export interface AnchoredRosterStudent {
  student_id: string;
  student_name: string;
  class_id: string;
  total_courses: number;
  completed_courses: number;
  attended_courses: number;
  absent_courses: number;
  completion_rate: number;
  latest_status: CourseStatus;
  latest_week: string;
  records: CompletionRecord[];
}

export interface OjProblemDef {
  id: string;
  title?: string;
}

export interface OjRawAccountRecord {
  uid: string;
  username: string;
  nickname: string;
  name: string;
  rawTotal: number | null;
  scores: (number | null)[];
  cheats: boolean[];
}

export interface OjTrainingSource {
  id: string;
  name: string;
  tid?: string;
  sourceUrl?: string;
  origin: 'live' | 'excel' | 'json' | 'sample';
  updatedAt: string;
  problems: OjProblemDef[];
  records: OjRawAccountRecord[];
}

export type OjMatchType = '学生ID' | '学生ID+多账号' | '无OJ记录';

export type QuadrantId = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type RiskLevel = '极高风险' | '高风险' | '中风险' | '低风险';

export interface RiskWeightConfig {
  absentWeight: number;
  partialWeight: number;
  completionRateWeight: number;
  ojUnmatchedWeight: number;
  ojZeroAttemptWeight: number;
  ojAcRateWeight: number;
  ojCheatWeight: number;
  ojMaxCap: number;
  highCriticalThreshold: number;
  highThreshold: number;
  mediumThreshold: number;
}

export const DEFAULT_RISK_WEIGHTS: RiskWeightConfig = {
  absentWeight: 32,
  partialWeight: 18,
  completionRateWeight: 23,
  ojUnmatchedWeight: 32,
  ojZeroAttemptWeight: 28,
  ojAcRateWeight: 26,
  ojCheatWeight: 12,
  ojMaxCap: 45,
  highCriticalThreshold: 70,
  highThreshold: 45,
  mediumThreshold: 22,
};

export interface StudentRiskInfo {
  risk_level: RiskLevel;
  risk_score: number;
  risk_reasons: string[];
}

export interface OjMatchedStudent {
  student_id: string;
  student_name: string;
  class_id: string;
  completion_rate: number;
  latest_course_status: CourseStatus;
  match_type: OjMatchType;
  accounts: {
    uid: string;
    username: string;
    nickname: string;
    name: string;
    ac: number;
    attempt: number;
    total: number;
    cheat_count: number;
  }[];
  primary_uid: string;
  primary_username: string;
  scores: (number | null)[];
  cheats: boolean[];
  total: number;
  solved: number;
  partial: number;
  zero: number;
  none: number;
  attempt: number;
  cheat_count: number;
  ac_rate: number;
  quadrant: QuadrantId;
  risk_level: RiskLevel;
  risk_score: number;
  risk_reasons: string[];
  oj_remark: string;
  focused: boolean;
}

export interface OjProblemStats {
  index: number;
  id: string;
  title: string;
  ac: number;
  partial: number;
  zero: number;
  none: number;
  attempt: number;
  cheat: number;
  ac_rate: number; // AC / anchored roster count
  attempt_rate: number;
  pass_on_attempt_rate: number; // AC / attempt
  bottleneck_score: number; // Attempted but failed ratio weighted by volume
  avg_score: number;
}

export interface OjClassStats {
  class_id: string;
  roster_count: number;
  matched_count: number;
  unmatched_count: number;
  attempted_count: number;
  avg_completion_rate: number;
  match_rate: number;
  attempt_rate: number;
  avg_solved: number;
  avg_ac_rate: number;
  avg_total: number;
  cheat_count: number;
}

export interface OjOutOfRosterAccount {
  uid: string;
  username: string;
  nickname: string;
  name: string;
  solved: number;
  total: number;
  cheat_count: number;
}

export interface OjDeltaEvent {
  id: string;
  timestamp: string;
  student_id: string;
  student_name: string;
  class_id: string;
  problem_id: string;
  prev_score: number | null;
  next_score: number;
  became_ac: boolean;
}

export interface StudentOjNote {
  remark: string;
  focused: boolean;
  updatedAt: string;
}

export interface LiveSyncConfig {
  trainingUrl: string;
  tid: string;
  customApiUrl: string;
  cookie: string;
  token: string;
  rememberCredentials: boolean;
  pollIntervalSec: 0 | 30 | 60 | 300;
}

/* ============================================================================
 * Sub-page 3: Competition & Grading Exam Training Tracker (比赛考级题单追踪)
 * ========================================================================== */

export type ExamPrepStatus =
  | '未启动备考'
  | '基础巩固中'
  | '冲刺刷题中'
  | '模拟达标'
  | '待重点干预'
  | '已过级/完赛';

export interface ExamPrepDef {
  name: ExamPrepStatus;
  color: string;
  selectTone: string;
  desc: string;
}

export const EXAM_PREP_DEFS: ExamPrepDef[] = [
  { name: '待重点干预', color: '#DC2626', selectTone: 'bg-rose-50 border-rose-200 text-rose-700 font-medium', desc: '进度明显落后或临考预警' },
  { name: '冲刺刷题中', color: '#D97706', selectTone: 'bg-amber-50 border-amber-200 text-amber-700 font-medium', desc: '正在冲刺真题与卡点题' },
  { name: '基础巩固中', color: '#2563EB', selectTone: 'bg-blue-50 border-blue-200 text-blue-700 font-medium', desc: '按等级计划稳步推进' },
  { name: '模拟达标', color: '#059669', selectTone: 'bg-emerald-50 border-emerald-200 text-emerald-700 font-medium', desc: '刷题率已达标，保持手感' },
  { name: '已过级/完赛', color: '#16A34A', selectTone: 'bg-emerald-50/80 border-emerald-200 text-emerald-700 font-medium', desc: '已完成本轮考级或比赛' },
  { name: '未启动备考', color: '#64748B', selectTone: 'bg-slate-100 border-slate-300 text-slate-600 font-medium', desc: '尚未开始刷题或未分配' },
];

export interface ExamLevelDef {
  name: string;
  category: 'GESP' | 'CSP' | '竞赛' | '自定义';
  targetRate: number; // default 0.8 (80%)
  builtin: boolean;
}

export const PRESET_EXAM_LEVELS: ExamLevelDef[] = [
  { name: 'GESP 1级', category: 'GESP', targetRate: 0.8, builtin: true },
  { name: 'GESP 2级', category: 'GESP', targetRate: 0.8, builtin: true },
  { name: 'GESP 3级', category: 'GESP', targetRate: 0.8, builtin: true },
  { name: 'GESP 4级', category: 'GESP', targetRate: 0.8, builtin: true },
  { name: 'GESP 5级', category: 'GESP', targetRate: 0.75, builtin: true },
  { name: 'GESP 6级', category: 'GESP', targetRate: 0.75, builtin: true },
  { name: 'GESP 7级', category: 'GESP', targetRate: 0.7, builtin: true },
  { name: 'GESP 8级', category: 'GESP', targetRate: 0.7, builtin: true },
  { name: 'CSP-J', category: 'CSP', targetRate: 0.75, builtin: true },
  { name: 'CSP-S', category: 'CSP', targetRate: 0.65, builtin: true },
  { name: '蓝桥杯青少组', category: '竞赛', targetRate: 0.75, builtin: true },
];

export interface ExamSummaryRecord {
  uid: string;
  name: string;
  solved: number;
  totalProblems: number;
  score: number | null;
  passRate: number | null; // 0..1
  mockScore: number | null;
  weakNote: string;
}

export interface ExamSheetSource {
  id: string;
  levelName: string;
  name: string;
  mode: 'detailed' | 'summary';
  origin: 'excel' | 'live' | 'snapshot' | 'sample';
  tid?: string;
  sourceUrl?: string;
  targetRate: number; // 0..1
  updatedAt: string;
  problems: OjProblemDef[]; // populated when mode === 'detailed'
  detailedRecords: OjRawAccountRecord[]; // populated when mode === 'detailed'
  summaryRecords: ExamSummaryRecord[]; // populated when mode === 'summary'
}

export interface ExamSprintTask {
  id: string;
  text: string;
  done: boolean;
  problemRef?: string;
  levelRef?: string;
  createdAt: string;
}

export type ExamFollowLogTag = '家长沟通' | '学员面谈' | '卡点辅导' | '模拟复盘' | '考前提醒';

export interface ExamFollowLog {
  id: string;
  createdAt: string;
  tag: ExamFollowLogTag;
  content: string;
}

export interface StudentExamProfile {
  primaryLevel: string; // '' means auto-detect from matched sheets
  enrolledLevels?: string[]; // extra manually enrolled competition/exam levels
  prepStatus?: ExamPrepStatus;
  targetExamDate: string; // YYYY-MM-DD or ''
  nextFollowUpDate: string; // YYYY-MM-DD or ''
  sprintTasks: ExamSprintTask[];
  followLogs: ExamFollowLog[];
  updatedAt: string;
}

export interface ExamStuckProblem {
  sheetId: string;
  sheetName: string;
  levelName: string;
  problemId: string;
  problemTitle: string;
  score: number | null; // 0, partial (1-99), or null (unsubmitted)
  status: '0分尝试' | '部分分' | '未提交';
  isCheat: boolean;
}

export interface StudentExamLevelProgress {
  levelName: string;
  sheetCount: number;
  mode: 'detailed' | 'summary' | 'mixed';
  solved: number;
  totalProblems: number;
  acRate: number; // 0..1
  targetRate: number;
  isAttained: boolean;
  totalScore: number;
  partialCount: number;
  zeroCount: number;
  cheatCount: number;
  mockScore: number | null;
  weakNotes: string[];
  stuckProblems: ExamStuckProblem[];
  sheets: {
    sheetId: string;
    sheetName: string;
    mode: 'detailed' | 'summary';
    solved: number;
    totalProblems: number;
    acRate: number;
    score: number;
  }[];
}

export interface StudentExamSummary {
  student_id: string;
  student_name: string;
  class_id: string;
  completion_rate: number;
  latest_course_status: CourseStatus;
  focused: boolean;
  primaryLevel: string; // resolved display level or '' if unassigned
  isPrimaryManual: boolean;
  allMatchedLevels: string[];
  levelProgresses: StudentExamLevelProgress[];
  primaryProgress: StudentExamLevelProgress | null;
  prepStatus: ExamPrepStatus;
  targetExamDate: string;
  daysUntilExam: number | null;
  nextFollowUpDate: string;
  followUpUrgency: 'overdue' | 'today' | 'upcoming' | 'none';
  sprintTasks: ExamSprintTask[];
  sprintDoneCount: number;
  sprintTotalCount: number;
  followLogs: ExamFollowLog[];
  latestLog: ExamFollowLog | null;
  acRate: number; // primary level AC rate (0..1)
  targetRate: number;
  isAttained: boolean;
  solved: number;
  totalProblems: number;
  cheatCount: number;
  stuckProblems: ExamStuckProblem[];
  examRiskLevel: RiskLevel;
  examRiskScore: number;
  examRiskReasons: string[];
}

export interface ExamLevelStats {
  levelName: string;
  sheetCount: number;
  assignedCount: number; // students whose primaryLevel === levelName OR matched this level
  primaryCount: number;
  attainedCount: number;
  attainmentRate: number;
  avgAcRate: number;
  targetRate: number;
  overdueFollowCount: number;
  urgentRiskCount: number;
  problemBottlenecks: {
    sheetName: string;
    problemId: string;
    problemTitle: string;
    ac: number;
    partial: number;
    zero: number;
    none: number;
    rosterCount: number;
    acRate: number;
    stuckCount: number;
  }[];
}

export interface ExamOutOfRosterAccount {
  sheetName: string;
  levelName: string;
  uid: string;
  name: string;
  solved: number;
  totalProblems: number;
}

export interface ExamAnalyticsResult {
  students: StudentExamSummary[];
  levelStats: ExamLevelStats[];
  outOfRosterAccounts: ExamOutOfRosterAccount[];
  meta: {
    rosterCount: number;
    enrolledCount: number;
    attainedCount: number;
    attainmentRate: number;
    highRiskCount: number;
    overdueOrTodayFollowCount: number;
    totalSprintTasks: number;
    doneSprintTasks: number;
    sprintCompletionRate: number;
    sheetCount: number;
    activeLevelCount: number;
    outOfRosterCount: number;
  };
}

export interface StudentPersonalProfile {
  studentId: string;
  schoolGrade?: string;
  province?: string;
  academicScore?: string;
  pastExamHistory?: string;
  noiAwards?: string;
  recentDifficulty?: string;
  focusContent?: string;
  updatedAt: string;
}

export interface CustomAssessmentRecord {
  id: string;
  studentId: string;
  assessmentName: string;
  date?: string;
  score?: string;
  difficulty?: string;
  keyTopics?: string;
  comment?: string;
  importedAt: string;
}

export interface FeedbackDimensionDef {
  id: string;
  name: string;
  guide: string;
  enabled: boolean;
  builtin: boolean;
}

export const DEFAULT_FEEDBACK_DIMENSIONS: FeedbackDimensionDef[] = [
  {
    id: 'dim_status',
    name: '课程完课与刷题表现',
    guide: '结合近期完课率、出勤/补课状态、OJ刷题量与自定义考核得分进行客观评价',
    enabled: true,
    builtin: true,
  },
  {
    id: 'dim_difficulty',
    name: '最近学习难度',
    guide: '评估当前课程与题目难度是否匹配学生水平（如基础巩固/稳步进阶/挑战较高），给出节奏调整建议',
    enabled: true,
    builtin: true,
  },
  {
    id: 'dim_focus',
    name: '学习内容重点强调',
    guide: '明确指出近期必须重点攻克的核心知识点、易错边界、卡点题型及可落地的练习动作',
    enabled: true,
    builtin: true,
  },
  {
    id: 'dim_exam_next',
    name: '后续考级比赛建议',
    guide: '结合历史考级、信奥获奖与当前达标率，规划下一步 GESP / CSP-J/S / 蓝桥杯等目标等级与时间节点',
    enabled: true,
    builtin: true,
  },
  {
    id: 'dim_local_policy',
    name: '当地的政策与升学参考',
    guide: '结合学生所在省份的中考科技特长生、CSP-J/S 认证、白名单赛事及强基/综合评价政策给出针对性建议',
    enabled: true,
    builtin: true,
  },
];

export const DEFAULT_PROVINCE_POLICIES: Record<string, string> = {
  北京: '北京海淀/西城等区重点中学普遍关注信息学特长生，CSP-J/S 一等奖及 NOIP 奖项在“1+3”培养、校额到校及科技特长生招生中认可度极高；建议小学高年级完成 GESP 4-5 级并冲刺 CSP-J 一等。',
  上海: '上海名额分配综合评价与“四校八大”科技特长生重视编程与算法素养，CSP-J/S 成绩及白名单赛事（蓝桥杯等）是重要能力佐证，建议初一前夯实 CSP-J 一等水平。',
  浙江: '浙江信息学氛围浓厚，杭州/宁波等地重高保送及科技特长生对 CSP-J/S 一等、NOIP 省一要求较高；建议紧跟校内/机构进阶节奏，注重高频模拟赛与代码一次过率。',
  江苏: '江苏南京、苏州、无锡等地重点高中科技特长生与创新班高度认可 CSP-J/S 及 NOIP 获奖，GESP 3-4 级可用于衔接高阶算法组，建议初二前冲击 CSP-S 奖项。',
  广东: '广东广深地区重点中学（如华附、省实、深中等）在自主招生与科技特长生选拔中看重 CSP-J/S 与 NOIP 成绩，建议尽早通过 GESP 考级以赛促学并积累复赛经验。',
  四川: '成都“四七九”等重点高中设有信息学竞赛班与科技特长生通道，CSP-J/S 复赛一等奖是核心敲门砖，建议提前系统训练动态规划、图论与数据结构。',
  湖南: '湖南长沙四大名校信奥梯队建设成熟，科技特长生与拔尖人才选拔注重 CSP-S 及 NOIP 高分表现，建议保持高强度刷题与周赛复盘。',
  山东: '山东济南、青岛等地重点高中重视信息学奥赛与强基计划衔接，CSP-J/S 与全国白名单赛事获奖记录在综合素质评价中具有明显优势。',
};

export type FeedbackPeriodId = 'regular' | 'pre_exam' | 'post_exam' | 'term_summary';

export const FEEDBACK_PERIODS: { id: FeedbackPeriodId; label: string; desc: string }[] = [
  { id: 'regular', label: '平时课后阶段', desc: '聚焦近期完课、课堂习惯与 OJ 刷题节奏' },
  { id: 'pre_exam', label: '赛前冲刺阶段', desc: '结合考级/信奥目标，指出卡点题与冲刺策略' },
  { id: 'post_exam', label: '考后复盘阶段', desc: '总结考试得失、知识盲区与下一阶段规划' },
  { id: 'term_summary', label: '学期综合评估', desc: '结合文化课背景、考级获奖与长期成长建议' },
];

export interface AiFeedbackConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  teacherName?: string;
  customPrompt?: string;
  rememberKey: boolean;
}

export interface StudentPeriodFeedback {
  studentId: string;
  period: FeedbackPeriodId;
  content: string;
  generatedBy: 'ai' | 'local' | 'manual';
  updatedAt: string;
}

export interface PinnedStudentReason {
  studentId: string;
  tags: string[];
  remark: string;
  enabled: boolean;
  updatedAt: string;
}

export interface UnifiedBackupPayload {
  version: number;
  exportedAt: string;
  completionSources: CompletionSource[];
  reasons: Record<string, string>;
  followUps: Record<string, FollowUpStatus>;
  followMeta: Record<string, string>;
  reasonTags: Record<string, string[]>;
  pinnedStudentReasons?: Record<string, PinnedStudentReason>;
  customTags: ReasonTagDef[];
  hiddenBuiltinTags?: string[];
  riskWeights?: RiskWeightConfig;
  ojSources: OjTrainingSource[];
  activeOjSourceId: string;
  ojNotes: Record<string, StudentOjNote>;
  customExamLevels?: ExamLevelDef[];
  examSheets?: ExamSheetSource[];
  examProfiles?: Record<string, StudentExamProfile>;
  studentProfiles?: Record<string, StudentPersonalProfile>;
  studentFeedbacks?: Record<string, StudentPeriodFeedback>;
  customAssessments?: CustomAssessmentRecord[];
  feedbackDimensions?: FeedbackDimensionDef[];
  provincePolicies?: Record<string, string>;
  liveSyncConfig?: Partial<LiveSyncConfig>;
}

export const DEFAULT_HTOJ_TID = '22527066382336';
export const DEFAULT_HTOJ_URL = `https://htoj.com.cn/cpp/admin/training/status?tid=${DEFAULT_HTOJ_TID}`;
