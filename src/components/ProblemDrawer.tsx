import { useEffect } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import type { DashboardStore } from '../hooks/useDashboardStore';

interface ProblemDrawerProps {
  problemIdx: number | null;
  store: DashboardStore;
  onClose: () => void;
  onJumpStudent: (studentId: string) => void;
}

export function ProblemDrawer({ problemIdx, store, onClose, onJumpStudent }: ProblemDrawerProps) {
  useEffect(() => {
    if (problemIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [problemIdx, onClose]);

  if (problemIdx === null) return null;
  const prob = store.ojAnalytics.problems[problemIdx];
  if (!prob) return null;

  const students = store.ojAnalytics.students;
  const acList = students.filter((s) => (s.scores[problemIdx] ?? -1) >= 100);
  const stuckList = students.filter((s) => {
    const sc = s.scores[problemIdx];
    return sc !== null && sc < 100;
  });
  const noneList = students.filter((s) => s.scores[problemIdx] === null);
  const cheatList = students.filter((s) => s.cheats[problemIdx]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35" onClick={onClose}>
      <aside
        className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        aria-label="题目完成情况抽屉"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-bold text-slate-900">{prob.id}</span>
              {prob.title !== prob.id && <span className="text-base font-semibold text-slate-800">{prob.title}</span>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span>AC 率 {(prob.ac_rate * 100).toFixed(1)}%</span>
              <span>·</span>
              <span>卡点指数 {prob.bottleneck_score}</span>
              <span>·</span>
              <span>已提交均分 {prob.avg_score.toFixed(0)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭题目详情"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs">
          {/* Summary counts */}
          <div className="grid grid-cols-4 gap-3 text-center">
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
              <div className="text-emerald-700 font-medium">已 AC</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700">{acList.length}</div>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <div className="text-amber-700 font-medium">卡点未过</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-700">{stuckList.length}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-600 font-medium">未提交</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-700">{noneList.length}</div>
            </div>
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
              <div className="text-rose-700 font-medium">AI 作弊</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-700">{cheatList.length}</div>
            </div>
          </div>

          {cheatList.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-semibold text-rose-700 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                AI 作弊标记学员（{cheatList.length}）
              </h3>
              <div className="flex flex-wrap gap-2">
                {cheatList.map((s) => (
                  <button
                    key={s.student_id}
                    type="button"
                    onClick={() => onJumpStudent(s.student_id)}
                    className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md text-rose-800 font-medium cursor-pointer"
                  >
                    {s.student_name} · {s.class_id} ({s.scores[problemIdx]}分)
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="font-semibold text-amber-700">尝试未通过 / 卡点学员（{stuckList.length}）</h3>
            {stuckList.length === 0 ? (
              <div className="text-slate-400">暂无卡点学员</div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {stuckList.map((s) => (
                  <button
                    key={s.student_id}
                    type="button"
                    onClick={() => onJumpStudent(s.student_id)}
                    className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <span>
                      <strong className="text-slate-900">{s.student_name}</strong>
                      <span className="ml-2 font-mono text-slate-500">{s.student_id}</span>
                      <span className="ml-2 text-slate-400">· {s.class_id}</span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-amber-700">
                      {s.scores[problemIdx]} 分
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold text-emerald-700">已 AC 学员（{acList.length}）</h3>
            {acList.length === 0 ? (
              <div className="text-slate-400">暂无 AC 学员</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {acList.map((s) => (
                  <button
                    key={s.student_id}
                    type="button"
                    onClick={() => onJumpStudent(s.student_id)}
                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md text-emerald-800 font-medium cursor-pointer"
                  >
                    {s.student_name} ({s.class_id})
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold text-slate-700">尚未提交学员（{noneList.length}）</h3>
            {noneList.length === 0 ? (
              <div className="text-slate-400">全员已提交本题</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {noneList.map((s) => (
                  <button
                    key={s.student_id}
                    type="button"
                    onClick={() => onJumpStudent(s.student_id)}
                    className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-slate-700 cursor-pointer"
                  >
                    {s.student_name} ({s.class_id})
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
