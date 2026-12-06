import { AlarmClock, BellRing, Check, Clock3, UserRound, X } from 'lucide-react';
import type { ActiveAlert, ReminderStore } from '../hooks/useReminders';
import { CATEGORY_META, fmtClock, relativeText } from '../utils/reminderParse';

interface Props {
  reminders: ReminderStore;
  onOpenStudent: (studentId: string) => void;
}

const KIND_TEXT: Record<ActiveAlert['kind'], string> = {
  due: '到点提醒',
  pre: '即将开始',
  late: '错过的提醒',
  snooze: '稍后提醒',
};

export function ReminderAlerts({ reminders, onOpenStudent }: Props) {
  const { alerts } = reminders;
  if (!alerts.length) return null;

  return (
    <div
      className="no-print fixed top-[70px] right-4 z-[70] w-[min(380px,calc(100vw-2rem))] flex flex-col gap-2.5"
      role="alert"
      aria-live="assertive"
    >
      {alerts.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={reminders.dismissAll}
            className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 bg-white/90 backdrop-blur border border-slate-200 rounded-full shadow-sm hover:text-slate-900 cursor-pointer"
          >
            全部知道了（{alerts.length}）
          </button>
        </div>
      )}
      {alerts.map((a) => {
        const cat = CATEGORY_META[a.category];
        const isPre = a.kind === 'pre';
        return (
          <div
            key={a.key}
            className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl shadow-[0_20px_60px_rgba(16,24,40,0.22)] animate-pop-in"
          >
            <div
              className="absolute left-0 top-0 bottom-0 w-1"
              style={{ background: isPre ? '#c27a06' : a.kind === 'late' ? '#dc4052' : cat.color }}
            />
            <div className="pl-4 pr-3 pt-3 pb-3">
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
                  style={{ background: cat.soft, color: cat.color }}
                >
                  {isPre ? <AlarmClock className="w-5 h-5" /> : <BellRing className="w-5 h-5 animate-ring" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-bold">
                    <span style={{ color: isPre ? '#c27a06' : a.kind === 'late' ? '#dc4052' : cat.color }}>
                      {KIND_TEXT[a.kind]}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className="px-1.5 py-[1px] rounded-full"
                      style={{ background: cat.soft, color: cat.color }}
                    >
                      {cat.label}
                    </span>
                    <span className="ml-auto inline-flex items-center gap-1 text-slate-400 font-semibold tabular-nums">
                      <Clock3 className="w-3 h-3" />
                      {fmtClock(a.dueAt)}
                    </span>
                  </div>
                  <div className="mt-1 text-[14px] font-extrabold text-slate-900 leading-snug break-words">{a.title}</div>
                  <div className="mt-0.5 text-[11.5px] text-slate-500">
                    {isPre
                      ? `将于 ${fmtClock(a.dueAt)} 到点（${relativeText(a.dueAt, reminders.now)}）`
                      : a.kind === 'late'
                        ? `原定 ${fmtClock(a.dueAt)}，${relativeText(a.dueAt, reminders.now)}`
                        : '现在就是约定的时间'}
                  </div>
                  {a.note && <div className="mt-1.5 text-[11.5px] text-slate-600 bg-slate-50 rounded-lg px-2 py-1.5">{a.note}</div>}
                  {a.studentId && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenStudent(a.studentId!);
                        reminders.dismissAlert(a.key);
                      }}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      <UserRound className="w-3.5 h-3.5" />
                      查看学员 {a.studentName || a.studentId}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="关闭"
                  onClick={() => reminders.dismissAlert(a.key)}
                  className="p-1 -mr-1 -mt-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-3 flex items-center gap-1.5">
                <span className="text-[10.5px] text-slate-400 mr-0.5">稍后</span>
                {[5, 10, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => reminders.snoozeAlert(a.key, m)}
                    className="px-2 py-1 text-[11px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md tabular-nums cursor-pointer"
                  >
                    {m}分
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => reminders.completeAlert(a.key)}
                  className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 text-[11.5px] font-bold text-white bg-blue-600 rounded-lg cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {isPre ? '知道了' : '完成'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
