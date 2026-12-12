import { AlarmClock, Calendar, Clock3 } from 'lucide-react';
import { WEEKDAY_CN, dayLabel, fmtClock, pad2, relativeText } from '../utils/reminderParse';

interface Props {
  /** 毫秒时间戳 */
  value: number;
  onChange: (nextTs: number) => void;
}

const MIN = 60_000;

const GOLDEN_SLOTS = [
  '08:30',
  '09:30',
  '10:30',
  '14:00',
  '16:00',
  '18:30',
  '19:00',
  '19:30',
  '20:30',
  '21:00',
];

function dateStrOf(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function addDaysKeepingClock(baseTs: number, targetDayOffsetFromToday: number): number {
  const cur = new Date(baseTs);
  const target = new Date();
  target.setDate(target.getDate() + targetDayOffsetFromToday);
  target.setHours(cur.getHours(), cur.getMinutes(), 0, 0);
  return target.getTime();
}

function weekendDayOffset(targetWd: 6 | 0): number {
  const todayWd = new Date().getDay();
  let diff = targetWd - todayWd;
  if (diff < 0) diff += 7;
  return diff;
}

export function TimePickerPanel({ value, onChange }: Props) {
  const d = new Date(value);
  const hour = d.getHours();
  const minute = d.getMinutes();
  const dateStr = dateStrOf(value);
  const curClock = `${pad2(hour)}:${pad2(minute)}`;
  const now = Date.now();

  const applyDateStr = (str: string) => {
    if (!str) return;
    const [y, m, da] = str.split('-').map(Number);
    if (!y || !m || !da) return;
    const next = new Date(value);
    next.setFullYear(y, m - 1, da);
    next.setSeconds(0, 0);
    onChange(next.getTime());
  };

  const applyClock = (h: number, m: number) => {
    const next = new Date(value);
    next.setHours(Math.max(0, Math.min(23, h)), Math.max(0, Math.min(59, m)), 0, 0);
    onChange(next.getTime());
  };

  const todayStr = dateStrOf(now);
  const tomorrowStr = dateStrOf(addDaysKeepingClock(value, 1));
  const afterTomorrowStr = dateStrOf(addDaysKeepingClock(value, 2));
  const satOffset = weekendDayOffset(6);
  const sunOffset = weekendDayOffset(0);
  const satStr = dateStrOf(addDaysKeepingClock(value, satOffset));
  const sunStr = dateStrOf(addDaysKeepingClock(value, sunOffset));

  const dayChips = [
    { label: '今天', str: todayStr, offset: 0 },
    { label: '明天', str: tomorrowStr, offset: 1 },
    { label: '后天', str: afterTomorrowStr, offset: 2 },
    { label: '本周六', str: satStr, offset: satOffset },
    { label: '本周日', str: sunStr, offset: sunOffset },
  ];

  const isPast = value <= now;

  return (
    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
      {/* 1. 相对倒计时快捷设定 */}
      <div>
        <div className="text-[10.5px] font-bold text-slate-500 mb-1.5 flex items-center gap-1">
          <AlarmClock className="w-3 h-3 text-blue-600" />
          快速倒计时
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: '5分钟后', mins: 5 },
            { label: '15分钟后', mins: 15 },
            { label: '30分钟后', mins: 30 },
            { label: '1小时后', mins: 60 },
            { label: '2小时后', mins: 120 },
          ].map((q) => (
            <button
              key={q.mins}
              type="button"
              onClick={() => {
                const t = new Date(Date.now() + q.mins * MIN);
                t.setSeconds(0, 0);
                onChange(t.getTime());
              }}
              className="px-2.5 py-1 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer transition-colors"
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. 日期选择 */}
      <div>
        <div className="text-[10.5px] font-bold text-slate-500 mb-1.5 flex items-center gap-1">
          <Calendar className="w-3 h-3 text-blue-600" />
          选择日期
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {dayChips.map((c) => {
            const active = dateStr === c.str;
            return (
              <button
                key={c.label}
                type="button"
                onClick={() => onChange(addDaysKeepingClock(value, c.offset))}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border cursor-pointer transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                }`}
              >
                {c.label}
              </button>
            );
          })}
          <input
            type="date"
            value={dateStr}
            onChange={(e) => applyDateStr(e.target.value)}
            className="h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* 3. 黄金教学时段 + 精确时分 */}
      <div>
        <div className="text-[10.5px] font-bold text-slate-500 mb-1.5 flex items-center gap-1">
          <Clock3 className="w-3 h-3 text-blue-600" />
          选择时刻（常用教学时段 / 自定义时分）
        </div>
        <div className="grid grid-cols-5 gap-1.5 mb-2">
          {GOLDEN_SLOTS.map((slot) => {
            const active = curClock === slot;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => {
                  const [hh, mm] = slot.split(':').map(Number);
                  applyClock(hh, mm);
                }}
                className={`py-1 text-[11px] font-mono font-bold rounded-lg border cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-blue-600'
                }`}
              >
                {slot}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
          <span className="text-[11px] font-semibold text-slate-500">精确调整：</span>
          <select
            value={hour}
            onChange={(e) => applyClock(Number(e.target.value), minute)}
            aria-label="小时"
            className="h-7 px-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {pad2(h)} 时
              </option>
            ))}
          </select>
          <span className="font-bold text-slate-400">:</span>
          <select
            value={minute}
            onChange={(e) => applyClock(hour, Number(e.target.value))}
            aria-label="分钟"
            className="h-7 px-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
          >
            {Array.from({ length: 60 }, (_, m) => (
              <option key={m} value={m}>
                {pad2(m)} 分
              </option>
            ))}
          </select>

          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChange(value + 15 * MIN)}
              className="px-2 py-0.5 text-[10.5px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
            >
              +15分
            </button>
            <button
              type="button"
              onClick={() => onChange(value + 60 * MIN)}
              className="px-2 py-0.5 text-[10.5px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
            >
              +1时
            </button>
          </div>
        </div>
      </div>

      {/* 4. 实时预览 */}
      <div
        className={`px-3 py-2 rounded-lg text-[11.5px] font-semibold flex items-center justify-between gap-2 ${
          isPast ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-blue-50 text-blue-800 border border-blue-200'
        }`}
      >
        <span>
          {dayLabel(value)}（周{WEEKDAY_CN[d.getDay()]}）{fmtClock(value)}
        </span>
        <span className="font-mono text-[11px]">
          {isPast ? '该时间已过，请选择未来时间' : relativeText(value, now)}
        </span>
      </div>
    </div>
  );
}
