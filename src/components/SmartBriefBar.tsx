import { useMemo } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  ArrowRight,
  BellPlus,
  Flame,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { DashboardStore } from '../hooks/useDashboardStore';
import type { ReminderStore } from '../hooks/useReminders';
import type { ActivePage } from './TopNav';
import type { ReminderDraft } from './ReminderCenter';
import { evaluateStudentRisk, followKey, resolveFollowUpStatus } from '../utils/analytics';
import { atClock, dayLabel, fmtClock, relativeText } from '../utils/reminderParse';

interface Props {
  store: DashboardStore;
  reminders: ReminderStore;
  activePage: ActivePage;
  onChangePage: (page: ActivePage) => void;
  onOpenReminders: (draft?: ReminderDraft) => void;
  onOpenStudent: (studentId: string) => void;
  onOpenLiveSync: () => void;
}

export function SmartBriefBar({
  store,
  reminders,
  activePage,
  onChangePage,
  onOpenReminders,
  onOpenStudent,
  onOpenLiveSync,
}: Props) {
  const insights = useMemo(() => {
    const roster = store.anchoredRoster;
    if (!roster.length) return null;

    const ojMap = new Map(store.ojAnalytics.students.map((s) => [s.student_id, s]));
    const hasOj = store.ojAnalytics.problems.length > 0;

    let absentPending = 0;
    let partialPending = 0;
    let highRiskStudents: { id: string; name: string; score: number }[] = [];

    for (const s of roster) {
      const fKey = followKey(s.class_id, s.student_id, s.latest_week);
      const fu = resolveFollowUpStatus(s.latest_status, store.followUps[fKey]);
      if (fu === '待跟进') {
        if (s.latest_status === '未到课') absentPending++;
        else if (s.latest_status === '到课未完课') partialPending++;
      }
      const oj = ojMap.get(s.student_id);
      const risk = evaluateStudentRisk(
        {
          courseStatus: s.latest_status,
          completionRate: s.completion_rate,
          hasOjData: hasOj,
          ojMatched: oj ? oj.match_type !== '无OJ记录' : false,
          ojAttempt: oj?.attempt ?? 0,
          ojAcRate: oj?.ac_rate ?? 0,
          ojCheatCount: oj?.cheat_count ?? 0,
        },
        store.riskWeights
      );
      if (risk.risk_level === '极高风险' || risk.risk_level === '高风险') {
        highRiskStudents.push({ id: s.student_id, name: s.student_name, score: risk.risk_score });
      }
    }
    highRiskStudents.sort((a, b) => b.score - a.score);

    const zeroAc = hasOj
      ? store.ojAnalytics.students.filter((s) => s.match_type === '无OJ记录' || s.solved === 0).length
      : 0;

    const cheatCount = hasOj
      ? store.ojAnalytics.students.filter((s) => s.cheat_count > 0).length
      : 0;

    const examLag = store.examAnalytics.students.filter(
      (s) => s.prepStatus === '待重点干预' || s.prepStatus === '冲刺刷题中'
    ).length;

    return {
      rosterCount: roster.length,
      absentPending,
      partialPending,
      needFollowTotal: absentPending + partialPending,
      highRiskStudents,
      zeroAc,
      cheatCount,
      examLag,
      hasOj,
      hasExam: store.examSheets.length > 0,
    };
  }, [
    store.anchoredRoster,
    store.followUps,
    store.ojAnalytics.students,
    store.ojAnalytics.problems.length,
    store.riskWeights,
    store.examAnalytics.students,
    store.examSheets.length,
  ]);

  if (!insights) return null;

  const hour = new Date(reminders.now).getHours();
  const greeting = hour < 11 ? '早安' : hour < 14 ? '午安' : hour < 18 ? '下午好' : '晚上好';

  const quickFollowReminder = () => {
    const at = atClock(Date.now(), hour < 19 ? 20 : 9, 30);
    reminders.addReminder({
      title: `跟进本周待处理学员（未到课 ${insights.absentPending} 人 / 未完课 ${insights.partialPending} 人）`,
      at,
      repeat: 'none',
      leadMin: 5,
      category: 'follow',
    });
    store.showToast(`已设到点提醒：${dayLabel(at)} ${fmtClock(at)} 跟进待处理学员`);
  };

  return (
    <div className="no-print max-w-[1440px] mx-auto px-6 pt-4">
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 bg-white/85 backdrop-blur-md border border-slate-200 rounded-2xl shadow-[0_2px_12px_rgba(16,24,40,0.04)] text-[11.5px]">
        <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900 mr-1">
          <span className="w-5 h-5 rounded-md grid place-items-center bg-blue-50 text-blue-600">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          {greeting} · 智能教研洞察
        </span>

        {/* 1. 待跟进完课 */}
        {insights.needFollowTotal > 0 ? (
          <button
            type="button"
            onClick={() => onChangePage('completion')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-bold transition-colors cursor-pointer ${
              activePage === 'completion'
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-white border-slate-200 text-slate-700 hover:border-rose-300 hover:text-rose-700'
            }`}
          >
            <i className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            待跟进 <b className="tabular-nums">{insights.needFollowTotal}</b> 人
            <span className="text-[10.5px] font-medium opacity-80">
              （缺勤 {insights.absentPending} / 未完课 {insights.partialPending}）
            </span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
            <i className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            本周异常学员已全部跟进
          </span>
        )}

        {/* 2. 高风险重点学员直达 */}
        {insights.highRiskStudents.length > 0 && (
          <button
            type="button"
            onClick={() => onOpenStudent(insights.highRiskStudents[0].id)}
            title="点击打开风险最高学员的 360° 画像抽屉"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold hover:border-amber-400 transition-colors cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5 text-amber-600" />
            高风险预警 <b className="tabular-nums">{insights.highRiskStudents.length}</b> 人
            <span className="text-[10.5px] font-medium">
              · 首要关注 {insights.highRiskStudents[0].name}
            </span>
            <ArrowRight className="w-3 h-3 opacity-70" />
          </button>
        )}

        {/* 3. OJ 零题或查重 */}
        {insights.hasOj && (insights.zeroAc > 0 || insights.cheatCount > 0) && (
          <button
            type="button"
            onClick={() => onChangePage('oj')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 font-bold hover:border-blue-300 hover:text-blue-600 transition-colors cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-cyan-600" />
            OJ 0 题 <b className="tabular-nums">{insights.zeroAc}</b> 人
            {insights.cheatCount > 0 && (
              <span className="text-rose-600">· 疑似查重 {insights.cheatCount}</span>
            )}
          </button>
        )}

        {/* 4. 考级滞后/冲刺 */}
        {insights.hasExam && insights.examLag > 0 && (
          <button
            type="button"
            onClick={() => onChangePage('exam')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 font-bold hover:border-violet-300 hover:text-violet-700 transition-colors cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-violet-600" />
            考级重点关注 <b className="tabular-nums">{insights.examLag}</b> 人
          </button>
        )}

        {/* 右侧：一键定时跟进 & 实时同步状态 */}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {reminders.nextUp ? (
            <button
              type="button"
              onClick={() => onOpenReminders()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-bold hover:bg-blue-100 transition-colors cursor-pointer"
            >
              <AlarmClock className="w-3.5 h-3.5" />
              <span className="max-w-[190px] truncate">{reminders.nextUp.r.title}</span>
              <span className="tabular-nums opacity-80">({relativeText(reminders.nextUp.when, reminders.now)})</span>
            </button>
          ) : insights.needFollowTotal > 0 ? (
            <button
              type="button"
              onClick={quickFollowReminder}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-bold hover:bg-blue-100 transition-colors cursor-pointer"
            >
              <BellPlus className="w-3.5 h-3.5" />
              一键设今晚跟进提醒
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenReminders({ title: '' })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-600 font-bold transition-colors cursor-pointer"
            >
              <BellPlus className="w-3.5 h-3.5" />
              新建到点提醒
            </button>
          )}

          {store.syncStatus.isPollingActive && (
            <button
              type="button"
              onClick={onOpenLiveSync}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold cursor-pointer"
              title="核桃OJ 自动轮询同步运行中"
            >
              <RefreshCw className={`w-3 h-3 ${store.syncStatus.syncing ? 'animate-spin' : ''}`} />
              OJ 实时同步中
            </button>
          )}
          {store.syncStatus.lastError && (
            <button
              type="button"
              onClick={onOpenLiveSync}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10.5px] font-bold cursor-pointer"
            >
              <AlertTriangle className="w-3 h-3" />
              同步异常
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
