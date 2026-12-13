import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellPlus,
  CalendarClock,
  Check,
  CheckSquare,
  ExternalLink,
  MessageSquarePlus,
  Plus,
  ShieldAlert,
  Square,
  Star,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  EXAM_PREP_DEFS,
  type ExamFollowLogTag,
  type ExamPrepStatus,
} from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { RISK_META } from '../utils/analytics';
import type { ReminderDraft } from './ReminderCenter';

interface ExamStudentDrawerProps {
  studentId: string | null;
  initialProject?: string;
  store: DashboardStore;
  onClose: () => void;
  onJumpCourseDrawer?: (studentId: string) => void;
  onScheduleReminder?: (draft: ReminderDraft) => void;
}

const LOG_TAGS: ExamFollowLogTag[] = [
  '家长沟通',
  '学员面谈',
  '卡点辅导',
  '模拟复盘',
  '考前提醒',
];

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ExamStudentDrawer({
  studentId,
  initialProject,
  store,
  onClose,
  onJumpCourseDrawer,
  onScheduleReminder,
}: ExamStudentDrawerProps) {
  const student = useMemo(
    () =>
      studentId
        ? store.examAnalytics.students.find((s) => s.student_id === studentId) || null
        : null,
    [studentId, store.examAnalytics.students]
  );

  const [selectedLevelTab, setSelectedLevelTab] = useState<string>('');
  const [onlyAttemptedStuck, setOnlyAttemptedStuck] = useState<boolean>(false);
  const [newTaskText, setNewTaskText] = useState<string>('');
  const [logTag, setLogTag] = useState<ExamFollowLogTag>('学员面谈');
  const [logContent, setLogContent] = useState<string>('');
  const [logNextFollowDate, setLogNextFollowDate] = useState<string>('');

  useEffect(() => {
    if (!studentId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studentId, onClose]);

  useEffect(() => {
    if (!student) return;
    setSelectedLevelTab(initialProject || student.primaryLevel || student.levelProgresses[0]?.levelName || '');
    setLogNextFollowDate('');
    setLogContent('');
    setNewTaskText('');
  }, [student?.student_id, initialProject]);

  if (!studentId || !student) return null;

  const activeLevelProgress =
    student.levelProgresses.find((p) => p.levelName === selectedLevelTab) ||
    student.primaryProgress ||
    student.levelProgresses[0] ||
    null;

  const riskMeta = RISK_META[student.examRiskLevel];
  const prepDef = EXAM_PREP_DEFS.find((d) => d.name === student.prepStatus);
  const existingTaskProblemRefs = new Set(
    student.sprintTasks.map((t) => t.problemRef).filter(Boolean)
  );

  const displayedStuckProblems = activeLevelProgress
    ? activeLevelProgress.stuckProblems.filter((p) =>
        onlyAttemptedStuck ? p.status !== '未提交' : true
      )
    : [];

  const handleAddSprintTask = () => {
    if (!newTaskText.trim()) return;
    store.addStudentSprintTask(
      student.student_id,
      newTaskText.trim(),
      undefined,
      activeLevelProgress?.levelName || student.primaryLevel || undefined
    );
    setNewTaskText('');
  };

  const handleAddLog = () => {
    if (!logContent.trim()) return;
    store.addStudentExamLog(
      student.student_id,
      logTag,
      logContent.trim(),
      logNextFollowDate || undefined
    );
    setLogContent('');
    setLogNextFollowDate('');
    store.showToast(`已记录 ${student.student_name} 的跟进日志`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        aria-label="学员比赛考级单独跟进抽屉"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{student.student_name}</h2>
              <span className="font-mono text-xs text-slate-500">{student.student_id}</span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-medium text-slate-700">{student.class_id}</span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${riskMeta.badge}`}
                title={student.examRiskReasons.join(' · ')}
              >
                <i className={`w-1.5 h-1.5 rounded-full ${riskMeta.dot}`} />
                {student.examRiskLevel} {student.examRiskScore}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>课程完课率 {(student.completion_rate * 100).toFixed(0)}%</span>
              {student.daysUntilExam !== null && (
                <>
                  <span>·</span>
                  <span
                    className={
                      student.daysUntilExam <= 14 && !student.isAttained
                        ? 'font-semibold text-rose-700'
                        : 'text-slate-700 font-medium'
                    }
                  >
                    {student.daysUntilExam >= 0
                      ? `距目标考期 ${student.daysUntilExam} 天`
                      : `考期已过 ${Math.abs(student.daysUntilExam)} 天`}
                  </span>
                </>
              )}
              <span>·</span>
              <span className="text-slate-600">{student.examRiskReasons.join('、')}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onScheduleReminder && (
              <button
                type="button"
                onClick={() =>
                  onScheduleReminder({
                    title: `考级跟进 · ${student.student_name}${student.primaryLevel ? `（${student.primaryLevel}）` : ''}`,
                    studentId: student.student_id,
                    studentName: student.student_name,
                    category: 'exam',
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                title="为该学员设置考前提醒"
              >
                <BellPlus className="w-3.5 h-3.5" />
                定时提醒
              </button>
            )}
            {onJumpCourseDrawer && (
              <button
                type="button"
                onClick={() => onJumpCourseDrawer(student.student_id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-blue-600 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                title="切换查看该生课程完课与 OJ 360° 档案"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                360°档案
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                store.updateStudentOjNote(student.student_id, { focused: !student.focused })
              }
              title={student.focused ? '取消 ★ 重点关注' : '标记 ★ 重点关注（置顶优先展示）'}
              className="p-2 text-slate-400 hover:text-amber-500 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Star
                className={`w-4 h-4 ${student.focused ? 'fill-amber-400 text-amber-500' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭抽屉"
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-xs">
          {/* Section 1: Individual Follow-up Profile */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">单人备考档案与跟进排期</h3>
              <span className="text-[11px] text-slate-400">修改后自动保存至本地</span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">关联多个比赛 / 考级（支持同一学员多线备考）</span>
                <span className="text-[11px] text-slate-400">已关联 {student.allMatchedLevels.length} 项</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {store.allExamLevels.map((lv) => {
                  const profile = store.examProfiles[student.student_id];
                  const manualEnrolled = (profile?.enrolledLevels || []).includes(lv.name);
                  const matched = student.allMatchedLevels.includes(lv.name);
                  const active = manualEnrolled || matched;
                  return (
                    <button
                      key={lv.name}
                      type="button"
                      onClick={() => {
                        store.toggleStudentEnrolledLevel(student.student_id, lv.name);
                        if (!active) setSelectedLevelTab(lv.name);
                      }}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      {lv.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  主备考等级
                  {!student.isPrimaryManual && student.primaryLevel && (
                    <span className="ml-1.5 text-[11px] text-slate-400 font-normal">
                      （当前自动匹配）
                    </span>
                  )}
                </label>
                <select
                  value={student.isPrimaryManual ? student.primaryLevel : ''}
                  onChange={(e) => {
                    store.updateStudentExamProfile(student.student_id, {
                      primaryLevel: e.target.value,
                    });
                    if (e.target.value) setSelectedLevelTab(e.target.value);
                  }}
                  className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-medium focus:bg-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="">
                    自动归属（{student.primaryLevel || '暂未匹配题单'}）
                  </option>
                  {store.allExamLevels.map((lv) => {
                    const matched = student.allMatchedLevels.includes(lv.name);
                    return (
                      <option key={lv.name} value={lv.name}>
                        {lv.name}
                        {matched ? '（已有刷题记录）' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">备考状态</label>
                <select
                  value={student.prepStatus}
                  onChange={(e) =>
                    store.updateStudentExamProfile(student.student_id, {
                      prepStatus: e.target.value as ExamPrepStatus,
                    })
                  }
                  className={`w-full h-9 px-2.5 text-xs rounded-lg border focus:outline-none focus:border-blue-500 ${
                    prepDef?.selectTone || 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  {EXAM_PREP_DEFS.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name} — {d.desc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">目标考期</label>
                <input
                  type="date"
                  value={student.targetExamDate}
                  onChange={(e) =>
                    store.updateStudentExamProfile(student.student_id, {
                      targetExamDate: e.target.value,
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 flex items-center gap-1">
                    下次跟进提醒日
                    {student.followUpUrgency === 'overdue' && (
                      <span className="text-[11px] font-semibold text-rose-600">（已逾期）</span>
                    )}
                    {student.followUpUrgency === 'today' && (
                      <span className="text-[11px] font-semibold text-amber-600">（今日到期）</span>
                    )}
                  </label>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        store.updateStudentExamProfile(student.student_id, {
                          nextFollowUpDate: addDaysIso(3),
                        })
                      }
                      className="text-blue-600 hover:underline cursor-pointer"
                    >
                      +3天
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        store.updateStudentExamProfile(student.student_id, {
                          nextFollowUpDate: addDaysIso(7),
                        })
                      }
                      className="text-blue-600 hover:underline cursor-pointer"
                    >
                      +7天
                    </button>
                    {student.nextFollowUpDate && (
                      <button
                        type="button"
                        onClick={() =>
                          store.updateStudentExamProfile(student.student_id, {
                            nextFollowUpDate: '',
                          })
                        }
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        清除
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="date"
                  value={student.nextFollowUpDate}
                  onChange={(e) =>
                    store.updateStudentExamProfile(student.student_id, {
                      nextFollowUpDate: e.target.value,
                    })
                  }
                  className={`w-full h-9 px-2.5 text-xs font-mono rounded-lg border focus:outline-none focus:border-blue-500 ${
                    student.followUpUrgency === 'overdue'
                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                      : student.followUpUrgency === 'today'
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-slate-50 focus:bg-white border-slate-200 text-slate-800'
                  }`}
                />
              </div>
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* Section 2: Multi-Level Progress & Bottleneck Problems */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-blue-600" />
                各等级题单达标进度与卡点题定位
              </h3>
              {student.levelProgresses.length > 1 && (
                <span className="text-[11px] text-blue-700 font-medium">
                  一人关联 {student.levelProgresses.length} 个考级等级
                </span>
              )}
            </div>

            {student.levelProgresses.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-500">
                该学员目前尚未在已导入的考级题单中出现（按完课表 ID = {student.student_id} 精确匹配）。
                您仍可直接在上方为其指定主备考等级，并在下方维护考前冲刺清单与跟进日志。
              </div>
            ) : (
              <>
                {/* Level switcher tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {student.levelProgresses.map((lp) => {
                    const isActive = lp.levelName === activeLevelProgress?.levelName;
                    const isPrimary = lp.levelName === student.primaryLevel;
                    return (
                      <button
                        key={lp.levelName}
                        type="button"
                        onClick={() => setSelectedLevelTab(lp.levelName)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {lp.levelName}
                        {isPrimary && ' · 主考'}
                        <span className="ml-1.5 font-mono tabular-nums opacity-85">
                          {(lp.acRate * 100).toFixed(0)}%
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeLevelProgress && (
                  <div className="space-y-3">
                    {/* Attainment progress summary */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {activeLevelProgress.levelName}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              activeLevelProgress.isAttained ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {activeLevelProgress.isAttained
                              ? '已达到目标线'
                              : `距达标线还差 ${Math.max(
                                  0,
                                  Math.round(
                                    (activeLevelProgress.targetRate - activeLevelProgress.acRate) *
                                      100
                                  )
                                )}%`}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-slate-700 font-semibold">
                          AC {activeLevelProgress.solved} / {activeLevelProgress.totalProblems} 题（
                          {(activeLevelProgress.acRate * 100).toFixed(1)}%）
                        </span>
                      </div>

                      {/* Progress bar with target marker */}
                      <div className="relative h-2.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            activeLevelProgress.isAttained
                              ? 'bg-emerald-500'
                              : activeLevelProgress.acRate >= activeLevelProgress.targetRate * 0.6
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.min(100, activeLevelProgress.acRate * 100)}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-900"
                          style={{ left: `${Math.min(99, activeLevelProgress.targetRate * 100)}%` }}
                          title={`目标达标线 ${Math.round(activeLevelProgress.targetRate * 100)}%`}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>
                          目标线 {Math.round(activeLevelProgress.targetRate * 100)}% · 覆盖{' '}
                          {activeLevelProgress.sheetCount} 份题单
                          {activeLevelProgress.mockScore !== null &&
                            ` · 模拟考 ${activeLevelProgress.mockScore} 分`}
                        </span>
                        <span className="font-mono tabular-nums">
                          部分分 {activeLevelProgress.partialCount} · 0分尝试{' '}
                          {activeLevelProgress.zeroCount}
                        </span>
                      </div>

                      {activeLevelProgress.weakNotes.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-200 text-amber-800">
                          表格记录薄弱点：{activeLevelProgress.weakNotes.join('；')}
                        </div>
                      )}

                      {activeLevelProgress.cheatCount > 0 && (
                        <div className="p-2 bg-rose-50 border border-rose-200 rounded flex items-center gap-1.5 text-rose-700 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          该等级题单存在 {activeLevelProgress.cheatCount} 处 AI 作弊标记，建议面谈核实真实掌握度。
                        </div>
                      )}
                    </div>

                    {/* Per-sheet breakdown if multiple sheets */}
                    {activeLevelProgress.sheets.length > 1 && (
                      <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {activeLevelProgress.sheets.map((sh) => (
                          <div
                            key={sh.sheetId}
                            className="px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <span className="text-slate-700 font-medium truncate">
                              {sh.sheetName}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 shrink-0">
                              {sh.solved}/{sh.totalProblems}（{(sh.acRate * 100).toFixed(0)}%）
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Stuck Problems (for detailed sheets) */}
                    {activeLevelProgress.stuckProblems.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            未 AC / 卡点题清单（{displayedStuckProblems.length} 题）
                          </span>
                          <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={onlyAttemptedStuck}
                              onChange={(e) => setOnlyAttemptedStuck(e.target.checked)}
                            />
                            仅看已尝试失分题（0分/部分分）
                          </label>
                        </div>

                        <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-52 overflow-y-auto">
                          {displayedStuckProblems.length === 0 ? (
                            <div className="p-3 text-slate-400 text-center">
                              当前筛选下无失分题
                            </div>
                          ) : (
                            displayedStuckProblems.map((p) => {
                              const alreadyAdded = existingTaskProblemRefs.has(p.problemId);
                              return (
                                <div
                                  key={`${p.sheetId}_${p.problemId}`}
                                  className="px-3 py-2 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono font-semibold text-slate-900">
                                        {p.problemId}
                                      </span>
                                      <span
                                        className={`text-[11px] font-semibold ${
                                          p.status === '0分尝试'
                                            ? 'text-rose-700'
                                            : p.status === '部分分'
                                              ? 'text-amber-700'
                                              : 'text-slate-500'
                                        }`}
                                      >
                                        {p.status}
                                        {p.status === '部分分' && p.score !== null
                                          ? ` (${p.score}分)`
                                          : ''}
                                      </span>
                                      {p.isCheat && (
                                        <span className="text-[10px] font-bold text-rose-600">
                                          AI作弊
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      {p.problemTitle !== p.problemId ? p.problemTitle : p.sheetName}
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    disabled={alreadyAdded}
                                    onClick={() => {
                                      store.addStudentSprintTask(
                                        student.student_id,
                                        `攻克 ${p.problemId}${
                                          p.problemTitle !== p.problemId ? `（${p.problemTitle}）` : ''
                                        } [${p.status}]`,
                                        p.problemId,
                                        p.levelName
                                      );
                                      store.showToast(`已将 ${p.problemId} 加入考前冲刺清单`);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                                      alreadyAdded
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-default'
                                        : 'bg-white border-slate-200 text-blue-700 hover:bg-blue-50 hover:border-blue-300'
                                    }`}
                                  >
                                    {alreadyAdded ? (
                                      <>
                                        <Check className="w-3 h-3" />
                                        已在清单
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="w-3 h-3" />
                                        加入冲刺清单
                                      </>
                                    )}
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* Section 3: Pre-Exam Sprint Checklist */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">考前冲刺任务清单</h3>
              <span className="font-mono tabular-nums text-slate-500">
                已完成 {student.sprintDoneCount} / {student.sprintTotalCount} 项
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddSprintTask();
                }}
                placeholder="输入单人冲刺任务，如：完成近 2 套 GESP 真题限时模拟、复盘递推边界..."
                className="flex-1 h-9 px-3 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddSprintTask}
                className="inline-flex items-center gap-1 px-3.5 h-9 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                添加任务
              </button>
            </div>

            {student.sprintTasks.length === 0 ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-400 text-center">
                暂无冲刺任务，可手动输入或从上方卡点题一键加入
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {student.sprintTasks.map((task) => (
                  <div
                    key={task.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70"
                  >
                    <button
                      type="button"
                      onClick={() => store.toggleStudentSprintTask(student.student_id, task.id)}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                    >
                      {task.done ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span
                        className={`truncate ${
                          task.done ? 'line-through text-slate-400' : 'text-slate-800 font-medium'
                        }`}
                      >
                        {task.text}
                      </span>
                      {task.levelRef && (
                        <span className="text-[10px] font-medium text-slate-400 shrink-0">
                          {task.levelRef}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => store.removeStudentSprintTask(student.student_id, task.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                      title="删除任务"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* Section 4: Individual Follow-up Log Timeline */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <MessageSquarePlus className="w-4 h-4 text-blue-600" />
                单独跟进备注日志（{student.followLogs.length} 条）
              </h3>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {LOG_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setLogTag(tag)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                      logTag === tag
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                value={logContent}
                onChange={(e) => setLogContent(e.target.value)}
                placeholder="记录本次沟通结果、学员做题状态、家长反馈或下次复盘要求..."
                className="w-full p-2.5 text-xs bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none resize-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] text-slate-600">
                  <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                  <span>同步更新下次跟进日（可选）：</span>
                  <input
                    type="date"
                    value={logNextFollowDate}
                    onChange={(e) => setLogNextFollowDate(e.target.value)}
                    className="h-7 px-2 font-mono text-[11px] bg-white border border-slate-200 rounded text-slate-700 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={!logContent.trim()}
                  onClick={handleAddLog}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  保存跟进日志
                </button>
              </div>
            </div>

            {student.followLogs.length === 0 ? (
              <div className="p-3 text-center text-slate-400 border border-slate-200 rounded-lg">
                暂无跟进日志记录
              </div>
            ) : (
              <div className="space-y-2">
                {student.followLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 bg-white border border-slate-200 rounded-lg flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-semibold text-blue-700">{log.tag}</span>
                        <span className="text-slate-400 font-mono tabular-nums">
                          {new Date(log.createdAt).toLocaleString('zh-CN', { hour12: false })}
                        </span>
                      </div>
                      <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">
                        {log.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => store.removeStudentExamLog(student.student_id, log.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                      title="删除日志"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {student.followUpUrgency === 'overdue' && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-rose-700 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              提醒：该学员的跟进提醒已逾期，建议完成沟通后在上方顺手更新下次跟进日。
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
