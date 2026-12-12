import { useEffect, useMemo, useState } from 'react';
import { BellPlus, Copy, FileText, KeyRound, Loader2, Plus, ShieldAlert, Sparkles, Star, UserRound, X } from 'lucide-react';
import type { ReminderDraft } from './ReminderCenter';
import type { MakeupScheduleRequest } from './MakeupScheduleModal';
import { FEEDBACK_PERIODS, FOLLOW_UP_DEFS, type CourseStatus, type FeedbackPeriodId, type FollowUpStatus } from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { feedbackKey, generateStudentFeedback } from '../utils/aiFeedback';
import { exportStudentFeedbacksMarkdown } from '../utils/parsers';
import {
  evaluateStudentRisk,
  followKey,
  mondayKey,
  QUADRANT_META,
  resolveFollowUpStatus,
  RISK_META,
  weekRange,
} from '../utils/analytics';

interface StudentDrawerProps {
  studentId: string | null;
  focusWeek?: string;
  highlightProblemIdx?: number | null;
  store: DashboardStore;
  onClose: () => void;
  onJumpProblem: (problemIdx: number) => void;
  onScheduleReminder?: (draft: ReminderDraft) => void;
  onRequestMakeupSchedule?: (req: MakeupScheduleRequest) => void;
  onOpenAiModal?: () => void;
}

export function StudentDrawer({
  studentId,
  focusWeek,
  highlightProblemIdx,
  store,
  onClose,
  onJumpProblem,
  onScheduleReminder,
  onRequestMakeupSchedule,
  onOpenAiModal,
}: StudentDrawerProps) {
  const [newTagInput, setNewTagInput] = useState('');
  const [showAddTag, setShowAddTag] = useState(false);
  const [fbPeriod, setFbPeriod] = useState<FeedbackPeriodId>('regular');
  const [fbLoading, setFbLoading] = useState(false);
  const [fbError, setFbError] = useState('');
  const [fbRefine, setFbRefine] = useState('');

  useEffect(() => {
    if (!studentId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studentId, onClose]);

  const rosterStudent = useMemo(
    () => (studentId ? store.anchoredRoster.find((s) => s.student_id === studentId) || null : null),
    [studentId, store.anchoredRoster]
  );

  const ojStudent = useMemo(
    () => (studentId ? store.ojAnalytics.students.find((s) => s.student_id === studentId) || null : null),
    [studentId, store.ojAnalytics.students]
  );

  if (!studentId || !rosterStudent) return null;

  const targetWeek = focusWeek || rosterStudent.latest_week;
  const fKey = followKey(rosterStudent.class_id, rosterStudent.student_id, targetWeek);
  const weekRecords = rosterStudent.records.filter((r) => mondayKey(r.scheduled_date) === targetWeek);
  const targetWeekStatus: CourseStatus = weekRecords.length
    ? weekRecords.every((r) => r.course_status === '已完课')
      ? '已完课'
      : weekRecords.some((r) => r.course_status !== '未到课')
        ? '到课未完课'
        : '未到课'
    : rosterStudent.latest_status;
  const currentFollowUp: FollowUpStatus = resolveFollowUpStatus(targetWeekStatus, store.followUps[fKey]);
  const currentReasonTags = store.reasonTags[fKey] || [];
  const currentCourseRemark = store.reasons[fKey] || '';
  const currentOjNote = store.ojNotes[rosterStudent.student_id] || { remark: '', focused: false, updatedAt: '' };
  const qInfo = ojStudent ? QUADRANT_META[ojStudent.quadrant] : null;
  const problems = store.ojAnalytics.problems;
  const riskInfo = evaluateStudentRisk(
    {
      courseStatus: targetWeekStatus,
      completionRate: rosterStudent.completion_rate,
      hasOjData: problems.length > 0,
      ojMatched: ojStudent ? ojStudent.match_type !== '无OJ记录' : false,
      ojAttempt: ojStudent?.attempt ?? 0,
      ojAcRate: ojStudent?.ac_rate ?? 0,
      ojCheatCount: ojStudent?.cheat_count ?? 0,
    },
    store.riskWeights
  );
  const riskMeta = RISK_META[riskInfo.risk_level];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35" onClick={onClose}>
      <aside
        className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        aria-label="学员360度详情抽屉"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{rosterStudent.student_name}</h2>
              <span className="font-mono text-xs text-slate-500">{rosterStudent.student_id}</span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-medium text-slate-700">{rosterStudent.class_id}</span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${riskMeta.badge}`}
                title={riskInfo.risk_reasons.join(' · ')}
              >
                <i className={`w-1.5 h-1.5 rounded-full ${riskMeta.dot}`} />
                {riskInfo.risk_level} {riskInfo.risk_score}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>总体完课率 {(rosterStudent.completion_rate * 100).toFixed(1)}%</span>
              {ojStudent && (
                <>
                  <span>·</span>
                  <span>
                    OJ AC {ojStudent.solved}/{problems.length} 题
                  </span>
                  {qInfo && (
                    <>
                      <span>·</span>
                      <span className="font-semibold" style={{ color: qInfo.color }}>
                        {qInfo.label}
                      </span>
                    </>
                  )}
                </>
              )}
              <span>·</span>
              <span className="text-slate-600">{riskInfo.risk_reasons.join('、')}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onScheduleReminder && (
              <button
                type="button"
                onClick={() =>
                  onScheduleReminder({
                    title: `跟进 ${rosterStudent.student_name}（${targetWeekStatus}）`,
                    studentId: rosterStudent.student_id,
                    studentName: rosterStudent.student_name,
                    category: 'follow',
                    note: currentCourseRemark || undefined,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                title="为该学员设置到点提醒"
              >
                <BellPlus className="w-3.5 h-3.5" />
                定时提醒
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                store.updateStudentOjNote(rosterStudent.student_id, { focused: !currentOjNote.focused })
              }
              title={currentOjNote.focused ? '取消重点关注' : '标记重点关注'}
              className="p-2 text-slate-400 hover:text-amber-500 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Star className={`w-4 h-4 ${currentOjNote.focused ? 'fill-amber-400 text-amber-500' : ''}`} />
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Course Completion Follow-up & Remark */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                课程完课跟进（周次 {weekRange(targetWeek).full}）
              </h3>
              <span className="text-xs text-slate-500">
                历史已完课 {rosterStudent.completed_courses} / {rosterStudent.total_courses} 节
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">跟进状态</label>
                <select
                  value={currentFollowUp}
                  onChange={(e) => {
                    const next = e.target.value as FollowUpStatus;
                    if (next === '已安排补课' && currentFollowUp !== '已安排补课' && onRequestMakeupSchedule) {
                      onRequestMakeupSchedule({
                        fKey,
                        studentId: rosterStudent.student_id,
                        studentName: rosterStudent.student_name,
                        classId: rosterStudent.class_id,
                        weekKey: targetWeek,
                        existingRemark: currentCourseRemark,
                      });
                      return;
                    }
                    store.setCourseFollowUp(fKey, next);
                  }}
                  className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
                >
                  {FOLLOW_UP_DEFS.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name}（{f.desc}）
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">该周完课状态</label>
                <div className="h-9 px-3 flex items-center text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-800">
                  {targetWeekStatus}
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-medium text-slate-600">未完课大原因标签（可多选）</label>
                {(() => {
                  const pin = store.pinnedStudentReasons[rosterStudent.student_id];
                  const isPinned = Boolean(pin?.enabled);
                  return (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isPinned}
                        onChange={(e) =>
                          store.toggleStudentPinnedReason(
                            rosterStudent.student_id,
                            e.target.checked,
                            currentReasonTags,
                            currentCourseRemark
                          )
                        }
                        className="rounded border-blue-300 text-blue-600"
                      />
                      <span>设为长期固定原因（跨周自动保留）</span>
                    </label>
                  );
                })()}
              </div>

              {store.pinnedStudentReasons[rosterStudent.student_id]?.enabled && (() => {
                const pin = store.pinnedStudentReasons[rosterStudent.student_id];
                return (
                  <div className="mb-2.5 p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 space-y-2 text-xs">
                    <div className="font-semibold text-blue-900">
                      长期固定原因配置（所有周次及新导入周次将自动保留以下标签与说明）：
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {store.allReasonTags.map((t) => {
                        const on = pin.tags.includes(t.name);
                        return (
                          <button
                            key={t.name}
                            type="button"
                            onClick={() =>
                              store.updateStudentPinnedReason(rosterStudent.student_id, {
                                tags: on ? pin.tags.filter((x) => x !== t.name) : [...pin.tags, t.name],
                              })
                            }
                            className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${
                              on
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                            }`}
                          >
                            {t.name}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={pin.remark}
                      onChange={(e) =>
                        store.updateStudentPinnedReason(rosterStudent.student_id, { remark: e.target.value })
                      }
                      placeholder="填写长期固定备注（如：周六晚学校晚自习固定请假，周日看回放）"
                      className="w-full h-8 px-2.5 bg-white border border-blue-200 rounded-md focus:outline-none focus:border-blue-500"
                    />
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-1.5">
                {store.allReasonTags.map((t) => {
                  const selected = currentReasonTags.includes(t.name);
                  return (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => store.toggleCourseReasonTag(fKey, t.name)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
                {showAddTag ? (
                  <form
                    className="inline-flex items-center gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const name = newTagInput.trim();
                      if (name) {
                        store.addCustomReasonTag(name);
                        if (!currentReasonTags.includes(name)) {
                          store.toggleCourseReasonTag(fKey, name);
                        }
                        setNewTagInput('');
                        setShowAddTag(false);
                      }
                    }}
                  >
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      placeholder="新原因标签"
                      maxLength={14}
                      autoFocus
                      className="px-2 py-1 text-xs border border-blue-400 rounded-md focus:outline-none w-24"
                    />
                    <button
                      type="submit"
                      className="px-2 py-1 text-xs font-medium text-white bg-blue-600 rounded-md cursor-pointer"
                    >
                      添加
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddTag(false);
                        setNewTagInput('');
                      }}
                      className="px-1.5 py-1 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      取消
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAddTag(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-dashed border-blue-300 rounded-md hover:bg-blue-100 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    自定义原因
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">课程完课备注（自动保存）</label>
              <textarea
                rows={2}
                value={currentCourseRemark}
                onChange={(e) => store.setCourseRemark(fKey, e.target.value)}
                placeholder="填写补课计划、请假原因、家长沟通情况..."
                className="w-full p-2.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none resize-none"
              />
            </div>

            {/* Historical course list */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                历次课程完课记录（{rosterStudent.records.length} 节）
              </div>
              <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto text-xs">
                {rosterStudent.records.map((r, idx) => (
                  <div key={`${r.course_name}_${r.scheduled_date}_${idx}`} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{r.course_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {r.scheduled_date} · 周次 {mondayKey(r.scheduled_date)} · 观看 {r.total_watch_minutes} 分钟
                        {r.missing_parts && ` · 缺：${r.missing_parts}`}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 font-semibold ${
                        r.course_status === '已完课'
                          ? 'text-emerald-700'
                          : r.course_status === '到课未完课'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {r.course_status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* OJ Training Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">OJ 训练画像与逐题明细</h3>
              {ojStudent && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  总分 {ojStudent.total} · AC {ojStudent.solved} · 部分分 {ojStudent.partial} · 0分 {ojStudent.zero}
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">OJ 训练备注（自动保存）</label>
              <textarea
                rows={2}
                value={currentOjNote.remark}
                onChange={(e) =>
                  store.updateStudentOjNote(rosterStudent.student_id, { remark: e.target.value })
                }
                placeholder="记录该学员刷题薄弱知识点、卡点题辅导情况或 AI 作弊核验结果..."
                className="w-full p-2.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none resize-none"
              />
            </div>

            {!ojStudent || !problems.length ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                当前尚未加载 OJ 题单数据。
              </div>
            ) : ojStudent.match_type === '无OJ记录' ? (
              <div className="p-4 bg-rose-50/60 border border-rose-200 rounded-lg text-xs text-rose-700">
                该学员在当前 OJ 题单中无匹配记录（按学生 ID = {rosterStudent.student_id} 精确匹配）。
              </div>
            ) : (
              <>
                {ojStudent.cheat_count > 0 && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-xs text-rose-700 font-medium">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    该学员在本题单触发 {ojStudent.cheat_count} 处 AI 作弊标记，已在下方红色边框标出。
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {problems.map((p, idx) => {
                    const sc = ojStudent.scores[idx];
                    const isCheat = ojStudent.cheats[idx];
                    const isHighlighted = highlightProblemIdx === idx;
                    let tone = 'bg-slate-50 border-slate-200 text-slate-500';
                    if (sc !== null) {
                      if (sc >= 100) tone = 'bg-emerald-50 border-emerald-200 text-emerald-800';
                      else if (sc > 0) tone = 'bg-amber-50 border-amber-200 text-amber-800';
                      else tone = 'bg-rose-50 border-rose-200 text-rose-800';
                    }
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onJumpProblem(idx)}
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${tone} ${
                          isCheat ? 'ring-2 ring-rose-600' : ''
                        } ${isHighlighted ? 'ring-2 ring-blue-600' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-semibold text-xs">{p.id}</span>
                          <span className="font-mono tabular-nums font-bold text-xs">
                            {sc === null ? '未交' : sc >= 100 ? 'AC' : `${sc}分`}
                          </span>
                        </div>
                        {p.title !== p.id && (
                          <div className="mt-1 text-[11px] opacity-80 truncate">{p.title}</div>
                        )}
                        {isCheat && (
                          <div className="mt-1 text-[10px] font-bold text-rose-600">AI 作弊标记</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {store.extensionsEnabled && (
            <>
              <hr className="border-slate-200" />

              {/* Personal Profile Section */}
              <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <UserRound className="w-4 h-4 text-blue-600" />
                学生个人背景档案（自动保存）
              </h3>
              <span className="text-[11px] text-slate-400">支持在数据管理中批量 Excel 导入</span>
            </div>

            {(() => {
              const prof = store.studentProfiles[rosterStudent.student_id] || {
                studentId: rosterStudent.student_id,
                updatedAt: '',
              };
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">学校与年级</label>
                    <input
                      type="text"
                      value={prof.schoolGrade || ''}
                      onChange={(e) => store.upsertStudentProfile(rosterStudent.student_id, { schoolGrade: e.target.value })}
                      placeholder="如：人大附中 · 初二"
                      className="w-full h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">省份</label>
                    <input
                      type="text"
                      value={prof.province || ''}
                      onChange={(e) => store.upsertStudentProfile(rosterStudent.student_id, { province: e.target.value })}
                      placeholder="如：北京 / 浙江"
                      className="w-full h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">在校 / 平时成绩</label>
                    <input
                      type="text"
                      value={prof.academicScore || ''}
                      onChange={(e) => store.upsertStudentProfile(rosterStudent.student_id, { academicScore: e.target.value })}
                      placeholder="如：数学95 / 年级前10%"
                      className="w-full h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">之前考级情况</label>
                    <input
                      type="text"
                      value={prof.pastExamHistory || ''}
                      onChange={(e) => store.upsertStudentProfile(rosterStudent.student_id, { pastExamHistory: e.target.value })}
                      placeholder="如：GESP 3级 88分通过"
                      className="w-full h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">信奥赛获奖情况</label>
                    <input
                      type="text"
                      value={prof.noiAwards || ''}
                      onChange={(e) => store.upsertStudentProfile(rosterStudent.student_id, { noiAwards: e.target.value })}
                      placeholder="如：CSP-J 一等奖 / 蓝桥杯省一"
                      className="w-full h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">最近学习难度</label>
                    <input
                      type="text"
                      value={prof.recentDifficulty || ''}
                      onChange={(e) => store.upsertStudentProfile(rosterStudent.student_id, { recentDifficulty: e.target.value })}
                      placeholder="如：进阶偏难，需放缓节奏"
                      className="w-full h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">学习内容重点强调</label>
                    <input
                      type="text"
                      value={prof.focusContent || ''}
                      onChange={(e) => store.upsertStudentProfile(rosterStudent.student_id, { focusContent: e.target.value })}
                      placeholder="如：循环嵌套与二分查找边界"
                      className="w-full h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg focus:outline-none"
                    />
                  </div>
                </div>
              );
            })()}
          </section>

          <hr className="border-slate-200" />

          {/* AI Multi-period Feedback Section */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-600" />
                AI 多时期学习反馈建议
              </h3>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={store.aiConfig.teacherName || ''}
                  onChange={(e) => store.setAiConfig({ teacherName: e.target.value })}
                  placeholder="老师姓名(如 陈老师)"
                  maxLength={12}
                  className="w-28 h-7 px-2 text-[11px] bg-slate-50 focus:bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
                />
                {onOpenAiModal && (
                  <button
                    type="button"
                    onClick={onOpenAiModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    {store.aiConfig.apiKey ? '已配置 Key' : '配置 Key'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FEEDBACK_PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setFbPeriod(p.id);
                    setFbError('');
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer ${
                    fbPeriod === p.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {(() => {
              const curFb = store.studentFeedbacks[feedbackKey(rosterStudent.student_id, fbPeriod)];
              const examStudent =
                store.examAnalytics.students.find((s) => s.student_id === rosterStudent.student_id) || null;
              const studentAssessments = store.customAssessments.filter(
                (a) => a.studentId === rosterStudent.student_id
              );
              const runGen = async (refine?: string) => {
                setFbLoading(true);
                setFbError('');
                try {
                  const res = await generateStudentFeedback({
                    student: rosterStudent,
                    ojStudent,
                    examStudent,
                    personalProfile: store.studentProfiles[rosterStudent.student_id] || null,
                    assessments: studentAssessments,
                    dimensions: store.feedbackDimensions,
                    provincePolicies: store.provincePolicies,
                    courseRemark: currentCourseRemark,
                    reasonTags: currentReasonTags,
                    period: fbPeriod,
                    config: store.aiConfig,
                    existingContent: refine ? curFb?.content : undefined,
                    refineInstruction: refine,
                  });
                  store.saveStudentFeedback(rosterStudent.student_id, fbPeriod, res.content, res.generatedBy);
                  store.showToast(
                    `${refine ? '已优化' : '已生成'} ${rosterStudent.student_name} 的学习反馈（${
                      res.generatedBy === 'ai' ? 'AI' : '本地智能模板'
                    }）`
                  );
                } catch (err) {
                  setFbError(err instanceof Error ? err.message : '生成失败');
                } finally {
                  setFbLoading(false);
                }
              };

              return (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={fbLoading}
                      onClick={() => runGen()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      {fbLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {curFb ? '重新生成建议' : '一键生成建议'}
                    </button>
                    {curFb?.content && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(curFb.content);
                            store.showToast('已复制到剪贴板');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          复制
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            exportStudentFeedbacksMarkdown(
                              [rosterStudent],
                              store.studentProfiles,
                              store.studentFeedbacks,
                              `${rosterStudent.student_name}_学习反馈.md`
                            );
                            store.showToast('已导出个人学习反馈 Markdown');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          导出报告
                        </button>
                      </>
                    )}
                  </div>

                  {fbError && (
                    <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {fbError}
                    </div>
                  )}

                  <textarea
                    rows={6}
                    value={curFb?.content || ''}
                    onChange={(e) =>
                      store.saveStudentFeedback(rosterStudent.student_id, fbPeriod, e.target.value, 'manual')
                    }
                    placeholder="点击「一键生成建议」自动结合学校年级、省份、成绩、考级获奖、完课及OJ表现生成反馈，也可直接手动编辑..."
                    className="w-full p-2.5 text-xs leading-relaxed bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none resize-y"
                  />

                  {curFb?.content && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {['更温和鼓励（发给家长）', '更严谨具体（列训练计划）'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={fbLoading}
                          onClick={() => runGen(preset)}
                          className="px-2 py-1 text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                      <div className="flex items-center gap-1 flex-1 min-w-[180px]">
                        <input
                          type="text"
                          value={fbRefine}
                          onChange={(e) => setFbRefine(e.target.value)}
                          placeholder="自定义优化要求..."
                          className="flex-1 h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
                        />
                        <button
                          type="button"
                          disabled={!fbRefine.trim() || fbLoading}
                          onClick={() => {
                            runGen(fbRefine.trim());
                            setFbRefine('');
                          }}
                          className="px-2.5 h-7 text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 disabled:opacity-40 rounded-md cursor-pointer"
                        >
                          优化
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
