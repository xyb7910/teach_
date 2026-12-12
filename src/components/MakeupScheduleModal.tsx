import { useEffect, useRef, useState } from 'react';
import { BellRing, CalendarClock, Check, X } from 'lucide-react';
import { TimePickerPanel } from './TimePickerPanel';

export interface MakeupScheduleRequest {
  fKey: string;
  studentId: string;
  studentName: string;
  classId: string;
  weekKey?: string;
  existingRemark?: string;
}

interface Props {
  request: MakeupScheduleRequest | null;
  onClose: () => void;
  onConfirm: (payload: { at: number; leadMin: number; note: string }) => void;
}

const MIN = 60_000;

function defaultMakeupTime(): number {
  const d = new Date(Date.now() + 60 * MIN);
  d.setMinutes(0, 0, 0);
  if (d.getHours() < 9) d.setHours(19, 0, 0, 0);
  return d.getTime();
}

export function MakeupScheduleModal({ request, onClose, onConfirm }: Props) {
  const [at, setAt] = useState<number>(() => defaultMakeupTime());
  const [leadMin, setLeadMin] = useState(10);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!request) return;
    setAt(defaultMakeupTime());
    setLeadMin(10);
    setNote('');
    setError('');
  }, [request?.fKey, request?.studentId]);

  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [Boolean(request)]);

  if (!request) return null;

  const handleSubmit = () => {
    if (!at || at <= Date.now()) {
      setError('补课时间必须是未来的时间，请重新选择');
      return;
    }
    onConfirm({ at, leadMin, note: note.trim() });
  };

  return (
    <div
      className="no-print fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[480px] bg-white border border-slate-200 rounded-2xl shadow-[0_24px_70px_rgba(16,24,40,0.24)] overflow-hidden flex flex-col max-h-[92vh] animate-pop-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="设定补课时间并启动提醒"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-gradient-to-r from-[#eef2ff] to-[#f7f9fd]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 grid place-items-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-[15px] font-extrabold text-slate-900">设定补课时间并启动提醒</h3>
              <p className="text-[11.5px] text-slate-500 mt-0.5">
                学员 <b className="text-slate-800">{request.studentName}</b>（{request.classId}）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="取消"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-white/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11.5px] text-amber-800 flex items-center gap-2">
            <BellRing className="w-4 h-4 text-amber-600 shrink-0" />
            <span>标记为「已安排补课」必须设定具体补课时间，确认后将自动开启到点提醒。</span>
          </div>

          <TimePickerPanel
            value={at}
            onChange={(nextTs) => {
              setAt(nextTs);
              setError('');
            }}
          />

          <div>
            <label className="block text-[11.5px] font-bold text-slate-700 mb-1.5">提前提醒</label>
            <div className="grid grid-cols-4 gap-1.5">
              {[0, 5, 10, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLeadMin(m)}
                  className={`py-1.5 text-[11.5px] font-bold rounded-lg border cursor-pointer ${
                    leadMin === m
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                  }`}
                >
                  {m === 0 ? '准点' : `提前${m}分`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11.5px] font-bold text-slate-700 mb-1.5">补课备注（可选）</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：补第3讲循环结构 + 核桃OJ订正"
              className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-300 rounded-xl outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          {error && (
            <div className="text-[11.5px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-[12px] font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            取消（暂不改状态）
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-bold text-white bg-blue-600 rounded-xl shadow-[0_4px_14px_rgba(63,91,246,0.28)] cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            确认并启动提醒
          </button>
        </div>
      </div>
    </div>
  );
}
