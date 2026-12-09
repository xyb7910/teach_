import { useEffect, useMemo, useState } from 'react';
import { BellPlus, Plus, ShieldAlert, Star, X } from 'lucide-react';
import type { ReminderDraft } from './ReminderCenter';
import type { MakeupScheduleRequest } from './MakeupScheduleModal';
import { FOLLOW_UP_DEFS, type CourseStatus, type FollowUpStatus } from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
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
}: StudentDrawerProps) {
  const [newTagInput, setNewTagInput] = useState('');
  const [showAddTag, setShowAddTag] = useState(false);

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
              <label className="block text-xs font-medium text-slate-600 mb-1.5">未完课大原因标签（可多选）</label>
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
        </div>
      </aside>
    </div>
  );
}
