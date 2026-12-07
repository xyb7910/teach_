import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { DEFAULT_COURSE_RISK_WEIGHT } from '../utils/analytics';

interface RiskSettingsDialogProps {
  courseWeight: number;
  onSave: (weight: number) => void;
  onClose: () => void;
}

export function RiskSettingsDialog({ courseWeight, onSave, onClose }: RiskSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [weight, setWeight] = useState(courseWeight);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="risk-settings-title"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl backdrop:bg-slate-900/40"
    >
      <form onSubmit={(event) => {
        event.preventDefault();
        onSave(weight);
      }}>
        <div className="flex items-start justify-between gap-3">
          <h2 id="risk-settings-title" className="text-base font-bold text-slate-900">综合风险设置</h2>
          <button type="button" aria-label="关闭" onClick={onClose} className="rounded-md p-1.5 hover:bg-slate-100">
            <X className="size-4" />
          </button>
        </div>
        <p className="my-3 text-sm text-slate-600">
          综合风险分 = 完课风险 × 完课权重 + OJ 风险 × OJ 权重。两项权重合计 100%。
          未导入 OJ 数据时，按完课风险评分。适用于完课和 OJ 的综合风险。
        </p>
        <div className="my-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <label htmlFor="course-risk-weight" className="text-sm font-semibold text-slate-800">完课权重 {weight}%</label>
          <span className="float-right text-sm text-slate-700">OJ 权重 {100 - weight}%</span>
          <input
            id="course-risk-weight"
            type="range"
            min={0}
            max={100}
            step={1}
            value={weight}
            onChange={(event) => setWeight(event.currentTarget.valueAsNumber)}
            className="mt-3 w-full accent-blue-600"
          />
        </div>
        <p className="text-xs text-slate-600">风险分达到 22、45、70 分时，依次进入中、高、极高风险。</p>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setWeight(DEFAULT_COURSE_RISK_WEIGHT)} className="rounded-md px-2 py-2 text-sm text-blue-700 hover:bg-blue-50">
            恢复默认（55 / 45）
          </button>
          <button type="submit" className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            保存权重
          </button>
        </div>
      </form>
    </dialog>
  );
}
