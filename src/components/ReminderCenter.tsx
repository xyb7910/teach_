import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  BellOff,
  BellRing,
  Check,
  ChevronDown,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import type { ReminderStore } from '../hooks/useReminders';
import {
  CATEGORY_META,
  REMINDER_TEMPLATES,
  WEEKDAY_CN,
  atClock,
  dayLabel,
  describeRepeat,
  fmtClock,
  fromLocalInput,
  guessCategory,
  parseReminderText,
  relativeText,
  toLocalInput,
  type Reminder,
  type ReminderCategory,
  type ReminderRepeat,
} from '../utils/reminderParse';

export interface ReminderDraft {
  title?: string;
  studentId?: string;
  studentName?: string;
  category?: ReminderCategory;
  note?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  reminders: ReminderStore;
  roster: { student_id: string; student_name: string; class_id?: string }[];
  draft?: ReminderDraft | null;
  onOpenStudent: (id: string) => void;
  showToast: (msg: string) => void;
}

interface FormState {
  id?: string;
  title: string;
  at: string;
  repeat: ReminderRepeat;
  days: number[];
  leadMin: number;
  category: ReminderCategory;
  studentId: string;
  note: string;
}

const MIN = 60_000;

function emptyForm(now: number, draft?: ReminderDraft | null): FormState {
  const base = new Date(now + 30 * MIN);
  base.setSeconds(0, 0);
  base.setMinutes(Math.ceil(base.getMinutes() / 5) * 5);
  return {
    title: draft?.title || '',
    at: toLocalInput(base.getTime()),
    repeat: 'none',
    days: [new Date(now).getDay()],
    leadMin: 0,
    category: draft?.category || (draft?.studentId ? 'follow' : 'other'),
    studentId: draft?.studentId || '',
    note: draft?.note || '',
  };
}

export function ReminderCenter({ open, onClose, reminders, roster, draft, onOpenStudent, showToast }: Props) {
  const [quick, setQuick] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(Date.now()));
  const [showDone, setShowDone] = useState(false);
  const quickRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (draft) {
      setForm(emptyForm(Date.now(), draft));
      setFormOpen(true);
      setQuick(draft.studentName ? `明天 9:00 联系 ${draft.studentName} ` : '');
    }
    const id = window.setTimeout(() => quickRef.current?.focus(), 80);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, draft, onClose]);

  const parsed = useMemo(() => parseReminderText(quick, roster, reminders.now), [quick, roster, reminders.now]);

  const groups = useMemo(() => {
    const out: { label: string; items: Reminder[] }[] = [];
    const map = new Map<string, Reminder[]>();
    reminders.upcoming.forEach(({ r, when }) => {
      const label = dayLabel(when, reminders.now);
      if (!map.has(label)) {
        map.set(label, []);
        out.push({ label, items: map.get(label)! });
      }
      map.get(label)!.push(r);
    });
    return out;
  }, [reminders.upcoming, reminders.now]);

  const paused = reminders.reminders.filter((r) => !r.enabled && !r.doneAt);
  const done = reminders.reminders.filter((r) => r.doneAt).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

  if (!open) return null;

  const studentOf = (id: string) => roster.find((s) => s.student_id === id);

  const createFromQuick = () => {
    if (!parsed) {
      // 无法识别时间：把文字带入详细表单
      setForm((f) => ({ ...f, title: quick.trim() || f.title, category: guessCategory(quick) }));
      setFormOpen(true);
      return;
    }
    reminders.addReminder({
      title: parsed.title,
      at: parsed.at,
      repeat: parsed.repeat,
      days: parsed.days,
      leadMin: parsed.category === 'class' ? 10 : 0,
      category: parsed.category,
      studentId: parsed.studentId,
      studentName: parsed.studentName,
    });
    showToast(`已创建提醒：${dayLabel(parsed.at, reminders.now)} ${fmtClock(parsed.at)} · ${parsed.title}`);
    setQuick('');
  };

  const saveForm = () => {
    const at = fromLocalInput(form.at);
    if (!form.title.trim()) {
      showToast('请填写提醒内容');
      return;
    }
    if (!at) {
      showToast('请选择提醒时间');
      return;
    }
    if (form.repeat === 'none' && at <= Date.now() && !form.id) {
      showToast('提醒时间已过去，请选择一个未来的时间');
      return;
    }
    const stu = form.studentId ? studentOf(form.studentId) : undefined;
    const payload = {
      title: form.title.trim(),
      at,
      repeat: form.repeat,
      days: form.repeat === 'custom' || form.repeat === 'weekly' ? (form.days.length ? form.days : [new Date(at).getDay()]) : undefined,
      leadMin: form.leadMin,
      category: form.category,
      studentId: stu?.student_id,
      studentName: stu?.student_name,
      note: form.note.trim() || undefined,
    };
    if (form.id) {
      reminders.updateReminder(form.id, { ...payload, enabled: true });
      showToast('提醒已更新');
    } else {
      reminders.addReminder(payload);
      showToast(`已创建提醒：${dayLabel(at, reminders.now)} ${fmtClock(at)}`);
    }
    setForm(emptyForm(Date.now()));
    setFormOpen(false);
  };

  const editReminder = (r: Reminder) => {
    setForm({
      id: r.id,
      title: r.title,
      at: toLocalInput(r.at),
      repeat: r.repeat,
      days: r.days && r.days.length ? r.days : [new Date(r.at).getDay()],
      leadMin: r.leadMin,
      category: r.category,
      studentId: r.studentId || '',
      note: r.note || '',
    });
    setFormOpen(true);
  };

  const setAtQuick = (t: number) => setForm((f) => ({ ...f, at: toLocalInput(t) }));

  const perm = reminders.permission;

  return (
    <div className="no-print fixed inset-0 z-[60] flex justify-end bg-slate-900/30 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        className="w-full max-w-[460px] h-full bg-[#f7f9fd] border-l border-slate-200 shadow-[var(--shadow-pop)] flex flex-col animate-fade-up"
        onClick={(e) => e.stopPropagation()}
        aria-label="到点提醒中心"
      >
        {/* Header */}
        <div className="relative overflow-hidden px-5 pt-5 pb-4 text-white bg-[linear-gradient(118deg,#111a3d_0%,#1d2f80_55%,#0d6070_100%)]">
          <div className="absolute -right-20 -top-28 w-72 h-72 rounded-full bg-[radial-gradient(circle,rgba(90,215,255,0.32),transparent_66%)]" />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <div className="text-[10.5px] tracking-[0.2em] font-extrabold text-[#8fe6df]">SMART REMINDER</div>
              <h2 className="mt-1 text-[20px] font-extrabold">到点提醒</h2>
              <p className="mt-1 text-[11.5px] text-[#c3d0ee]">
                待提醒 <b className="text-white">{reminders.upcoming.length}</b> 条 · 今天{' '}
                <b className="text-white">{reminders.todayCount}</b> 条
                {reminders.nextUp && (
                  <>
                    {' '}
                    · 下一条 <b className="text-white">{fmtClock(reminders.nextUp.when)}</b>（
                    {relativeText(reminders.nextUp.when, reminders.now)}）
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 一句话智能创建 */}
          <div className="relative mt-4">
            <div className="flex items-center gap-2 bg-white rounded-xl pl-3 pr-1.5 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
              <Wand2 className="w-4 h-4 text-blue-600 shrink-0" />
              <input
                ref={quickRef}
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) createFromQuick();
                }}
                placeholder="一句话创建：明天上午9点联系家长 / 30分钟后检查OJ"
                className="flex-1 min-w-0 bg-transparent text-[12.5px] text-slate-900 placeholder:text-slate-400 outline-none py-1"
              />
              <button
                type="button"
                onClick={createFromQuick}
                disabled={!quick.trim()}
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 text-[11.5px] font-bold text-white bg-blue-600 rounded-lg disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                创建
              </button>
            </div>
            {quick.trim() && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                {parsed ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#8fe6df]" />
                    <span className="text-[#c3d0ee]">智能识别：</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/20 font-bold">
                      {dayLabel(parsed.at, reminders.now)} {fmtClock(parsed.at)}
                    </span>
                    {parsed.repeat !== 'none' && (
                      <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/20">{describeRepeat(parsed)}</span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/20">
                      {CATEGORY_META[parsed.category].label}
                    </span>
                    {parsed.studentName && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-300/40">
                        学员 {parsed.studentName}
                      </span>
                    )}
                    <span className="text-[#c3d0ee] truncate max-w-full">「{parsed.title}」</span>
                  </>
                ) : (
                  <span className="text-[#c3d0ee]">未识别到时间，按回车将打开详细设置</span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* 通知设置 */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => reminders.setSettings((s) => ({ ...s, sound: !s.sound }))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold rounded-lg border cursor-pointer ${
                reminders.settings.sound
                  ? 'bg-blue-50 border-blue-200 text-blue-600'
                  : 'bg-white border-slate-200 text-slate-500'
              }`}
            >
              {reminders.settings.sound ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              提示音{reminders.settings.sound ? '开' : '关'}
            </button>
            {perm === 'granted' ? (
              <button
                type="button"
                onClick={() => reminders.setSettings((s) => ({ ...s, desktop: !s.desktop }))}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold rounded-lg border cursor-pointer ${
                  reminders.settings.desktop
                    ? 'bg-blue-50 border-blue-200 text-blue-600'
                    : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                {reminders.settings.desktop ? <BellRing className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                桌面通知{reminders.settings.desktop ? '开' : '关'}
              </button>
            ) : perm === 'unsupported' ? (
              <span className="text-[11px] text-slate-400">当前浏览器不支持桌面通知</span>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  const p = await reminders.requestPermission();
                  showToast(p === 'granted' ? '桌面通知已开启，切到其他窗口也能收到提醒' : '浏览器拒绝了通知权限，可在地址栏左侧手动开启');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold rounded-lg border border-amber-200 bg-amber-50 text-amber-700 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                {perm === 'denied' ? '通知被拦截（点此重试）' : '开启桌面通知'}
              </button>
            )}
            <button
              type="button"
              onClick={reminders.testAlert}
              className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 cursor-pointer"
            >
              <AlarmClock className="w-3.5 h-3.5" />
              测试提醒效果
            </button>
          </div>

          {/* 模板 */}
          <div>
            <div className="mb-2 text-[11px] font-bold text-slate-500">常用模板 · 一键添加</div>
            <div className="grid grid-cols-2 gap-2">
              {REMINDER_TEMPLATES.map((t) => {
                const cat = CATEGORY_META[t.category];
                return (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => {
                      const at = t.build(Date.now());
                      reminders.addReminder({
                        title: t.title,
                        at,
                        repeat: t.repeat,
                        days: t.repeat === 'weekly' ? [new Date(at).getDay()] : undefined,
                        leadMin: t.leadMin,
                        category: t.category,
                      });
                      showToast(`已添加：${t.label}（${dayLabel(at)} ${fmtClock(at)}）`);
                    }}
                    className="text-left p-2.5 bg-white border border-slate-200 rounded-xl hover:border-blue-300 hover:-translate-y-px transition-all cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <i className="w-1.5 h-1.5 rounded-full" style={{ background: cat.color }} />
                      <span className="text-[12px] font-bold text-slate-900">{t.label}</span>
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-slate-500">{t.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 详细表单 */}
          <div className="bg-white border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => {
                if (formOpen && form.id) setForm(emptyForm(Date.now()));
                setFormOpen((v) => !v);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-[12px] font-bold text-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                {form.id ? <Pencil className="w-3.5 h-3.5 text-blue-600" /> : <Plus className="w-3.5 h-3.5 text-blue-600" />}
                {form.id ? '编辑提醒' : '自定义提醒（时间 / 重复 / 提前量 / 关联学员）'}
              </span>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${formOpen ? 'rotate-180' : ''}`} />
            </button>
            {formOpen && (
              <div className="px-3.5 pb-3.5 space-y-3 border-t border-slate-100 pt-3">
                <input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="提醒内容，例如：联系未完课学员家长"
                  className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-100"
                />
                <div>
                  <input
                    type="datetime-local"
                    value={form.at}
                    onChange={(e) => setForm((f) => ({ ...f, at: e.target.value }))}
                    className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500 focus:bg-white"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      { l: '+15 分钟', t: () => Date.now() + 15 * MIN },
                      { l: '+1 小时', t: () => Date.now() + 60 * MIN },
                      { l: '今晚 19:00', t: () => atClock(Date.now(), 19, 0) },
                      { l: '今晚 21:00', t: () => atClock(Date.now(), 21, 0) },
                      {
                        l: '明早 9:00',
                        t: () => {
                          const d = new Date();
                          d.setDate(d.getDate() + 1);
                          d.setHours(9, 0, 0, 0);
                          return d.getTime();
                        },
                      },
                    ].map((p) => (
                      <button
                        key={p.l}
                        type="button"
                        onClick={() => setAtQuick(p.t())}
                        className="px-2 py-1 text-[10.5px] font-bold text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 rounded-md cursor-pointer"
                      >
                        {p.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] font-bold text-slate-500">
                    重复
                    <select
                      value={form.repeat}
                      onChange={(e) => setForm((f) => ({ ...f, repeat: e.target.value as ReminderRepeat }))}
                      className="mt-1 w-full px-2.5 py-2 text-[12px] font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500"
                    >
                      <option value="none">仅一次</option>
                      <option value="daily">每天</option>
                      <option value="weekdays">工作日（周一至周五）</option>
                      <option value="custom">每周指定几天</option>
                    </select>
                  </label>
                  <label className="text-[11px] font-bold text-slate-500">
                    提前提醒
                    <select
                      value={form.leadMin}
                      onChange={(e) => setForm((f) => ({ ...f, leadMin: Number(e.target.value) }))}
                      className="mt-1 w-full px-2.5 py-2 text-[12px] font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500"
                    >
                      {[0, 5, 10, 15, 30, 60].map((m) => (
                        <option key={m} value={m}>
                          {m === 0 ? '仅到点提醒' : `提前 ${m} 分钟`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {(form.repeat === 'custom' || form.repeat === 'weekly') && (
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                      const on = form.days.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              days: on ? f.days.filter((x) => x !== d) : [...f.days, d],
                            }))
                          }
                          className={`flex-1 py-1.5 text-[11.5px] font-bold rounded-lg border cursor-pointer ${
                            on ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          {WEEKDAY_CN[d]}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(CATEGORY_META) as ReminderCategory[]).map((c) => {
                    const meta = CATEGORY_META[c];
                    const on = form.category === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, category: c }))}
                        className="px-2.5 py-1 text-[11px] font-bold rounded-full border cursor-pointer"
                        style={
                          on
                            ? { background: meta.soft, borderColor: meta.ring, color: meta.color }
                            : { background: '#fff', borderColor: '#e2e8f2', color: '#6c7a93' }
                        }
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
                <label className="block text-[11px] font-bold text-slate-500">
                  关联学员（可选，提醒弹出时可一键打开学员详情）
                  <select
                    value={form.studentId}
                    onChange={(e) => setForm((f) => ({ ...f, studentId: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-2 text-[12px] font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500"
                  >
                    <option value="">不关联</option>
                    {roster.map((s) => (
                      <option key={s.student_id} value={s.student_id}>
                        {s.student_name} · {s.student_id}
                        {s.class_id ? ` · ${s.class_id}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <textarea
                  value={form.note}
                  onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                  rows={2}
                  placeholder="备注（可选）"
                  className="w-full px-3 py-2 text-[12px] bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500 focus:bg-white resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm(emptyForm(Date.now()));
                      setFormOpen(false);
                    }}
                    className="px-3 py-1.5 text-[12px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={saveForm}
                    className="inline-flex items-center gap-1 px-4 py-1.5 text-[12px] font-bold text-white bg-blue-600 rounded-lg cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {form.id ? '保存修改' : '创建提醒'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 列表 */}
          {groups.length === 0 && paused.length === 0 ? (
            <div className="py-10 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl grid place-items-center bg-blue-50 text-blue-600">
                <AlarmClock className="w-6 h-6" />
              </div>
              <div className="mt-3 text-[13px] font-bold text-slate-800">还没有待提醒事项</div>
              <div className="mt-1 text-[11.5px] text-slate-500">在上方输入一句话，或选择模板，到点会自动弹窗 + 响铃提醒</div>
            </div>
          ) : (
            groups.map((g) => (
              <section key={g.label}>
                <div className="mb-1.5 flex items-center gap-2 text-[11px] font-extrabold text-slate-500">
                  {g.label}
                  <span className="flex-1 h-px bg-slate-200" />
                  <span className="tabular-nums font-bold text-slate-400">{g.items.length}</span>
                </div>
                <div className="space-y-2">
                  {g.items.map((r) => (
                    <ReminderRow
                      key={r.id}
                      r={r}
                      now={reminders.now}
                      onEdit={() => editReminder(r)}
                      onToggle={() => reminders.updateReminder(r.id, { enabled: !r.enabled })}
                      onDelete={() => reminders.removeReminder(r.id)}
                      onOpenStudent={onOpenStudent}
                    />
                  ))}
                </div>
              </section>
            ))
          )}

          {paused.length > 0 && (
            <section>
              <div className="mb-1.5 flex items-center gap-2 text-[11px] font-extrabold text-slate-500">
                已暂停
                <span className="flex-1 h-px bg-slate-200" />
              </div>
              <div className="space-y-2">
                {paused.map((r) => (
                  <ReminderRow
                    key={r.id}
                    r={r}
                    now={reminders.now}
                    onEdit={() => editReminder(r)}
                    onToggle={() => {
                      let at = r.at;
                      if (at <= Date.now() && r.repeat === 'none') at = Date.now() + 15 * MIN;
                      reminders.updateReminder(r.id, { enabled: true, at });
                    }}
                    onDelete={() => reminders.removeReminder(r.id)}
                    onOpenStudent={onOpenStudent}
                  />
                ))}
              </div>
            </section>
          )}

          {done.length > 0 && (
            <section>
              <button
                type="button"
                onClick={() => setShowDone((v) => !v)}
                className="w-full mb-1.5 flex items-center gap-2 text-[11px] font-extrabold text-slate-400 cursor-pointer"
              >
                已完成 / 已提醒（{done.length}）
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDone ? 'rotate-180' : ''}`} />
                <span className="flex-1 h-px bg-slate-200" />
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    reminders.clearDone();
                  }}
                  className="text-slate-400 hover:text-rose-500"
                >
                  清空
                </span>
              </button>
              {showDone && (
                <div className="space-y-1.5">
                  {done.slice(0, 30).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center gap-2 px-3 py-2 bg-white/70 border border-slate-200 rounded-lg text-[11.5px] text-slate-500"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span className="flex-1 truncate line-through decoration-slate-300">{r.title}</span>
                      <span className="tabular-nums text-slate-400">
                        {dayLabel(r.doneAt!, reminders.now)} {fmtClock(r.doneAt!)}
                      </span>
                      <button
                        type="button"
                        aria-label="删除"
                        onClick={() => reminders.removeReminder(r.id)}
                        className="p-1 text-slate-300 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 bg-white text-[10.5px] text-slate-400 leading-relaxed">
          提醒保存在本机浏览器。保持本页面打开（可在后台标签页）即可准时提醒；页面关闭期间错过的提醒会在下次打开时补发（6 小时内）。
        </div>
      </aside>
    </div>
  );
}

function ReminderRow({
  r,
  now,
  onEdit,
  onToggle,
  onDelete,
  onOpenStudent,
}: {
  r: Reminder;
  now: number;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onOpenStudent: (id: string) => void;
}) {
  const cat = CATEGORY_META[r.category];
  const when = r.snoozeUntil && r.snoozeUntil < r.at ? r.snoozeUntil : r.at;
  const soon = r.enabled && when - now < 30 * MIN;
  return (
    <div
      className={`group relative flex items-stretch gap-3 p-3 bg-white border rounded-xl transition-all ${
        r.enabled ? 'border-slate-200 hover:border-blue-200 hover:shadow-sm' : 'border-dashed border-slate-300 opacity-60'
      } ${soon ? 'ring-1 ring-amber-200 border-amber-200' : ''}`}
    >
      <div className="w-[54px] shrink-0 text-center">
        <div className="text-[17px] font-extrabold tabular-nums text-slate-900 leading-tight">{fmtClock(when)}</div>
        <div className={`mt-0.5 text-[9.5px] font-bold ${soon ? 'text-amber-600' : 'text-slate-400'}`}>
          {r.enabled ? relativeText(when, now).replace('还有 ', '') : '已暂停'}
        </div>
      </div>
      <div className="w-px bg-slate-100" />
      <div className="flex-1 min-w-0">
        <div className="text-[12.5px] font-bold text-slate-900 leading-snug break-words">{r.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] font-bold">
          <span className="px-1.5 py-[1px] rounded-full" style={{ background: cat.soft, color: cat.color }}>
            {cat.label}
          </span>
          {r.repeat !== 'none' && (
            <span className="px-1.5 py-[1px] rounded-full bg-slate-100 text-slate-600">{describeRepeat(r)}</span>
          )}
          {r.leadMin > 0 && (
            <span className="px-1.5 py-[1px] rounded-full bg-amber-50 text-amber-700">提前 {r.leadMin} 分</span>
          )}
          {r.snoozeUntil && <span className="px-1.5 py-[1px] rounded-full bg-violet-50 text-violet-600">稍后提醒中</span>}
          {r.studentId && (
            <button
              type="button"
              onClick={() => onOpenStudent(r.studentId!)}
              className="px-1.5 py-[1px] rounded-full bg-emerald-50 text-emerald-700 hover:underline cursor-pointer"
            >
              {r.studentName || r.studentId}
            </button>
          )}
          {!!r.missedCount && <span className="px-1.5 py-[1px] rounded-full bg-rose-50 text-rose-600">错过 {r.missedCount} 次</span>}
        </div>
        {r.note && <div className="mt-1 text-[11px] text-slate-500 line-clamp-2">{r.note}</div>}
      </div>
      <div className="flex flex-col gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={onToggle}
          title={r.enabled ? '暂停' : '恢复'}
          className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
        >
          {r.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={onEdit}
          title="编辑"
          className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          title="删除"
          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
