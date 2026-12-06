/**
 * 到点提醒：数据模型、周期计算与中文自然语言解析
 */

export type ReminderRepeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'custom';
export type ReminderCategory = 'class' | 'follow' | 'oj' | 'exam' | 'other';

export interface Reminder {
  id: string;
  title: string;
  note?: string;
  /** 下一次到点时间（毫秒时间戳） */
  at: number;
  repeat: ReminderRepeat;
  /** repeat 为 weekly / custom 时生效：0=周日 … 6=周六 */
  days?: number[];
  /** 提前提醒分钟数（0 表示仅到点提醒） */
  leadMin: number;
  enabled: boolean;
  category: ReminderCategory;
  studentId?: string;
  studentName?: string;
  createdAt: number;
  /** 已对哪一次 at 做过“提前提醒”，避免重复弹出 */
  preFiredFor?: number;
  snoozeUntil?: number;
  lastFiredAt?: number;
  /** 一次性提醒触发完毕后的时间 */
  doneAt?: number;
  /** 错过（页面关闭期间超时过久）的次数 */
  missedCount?: number;
}

export const CATEGORY_META: Record<
  ReminderCategory,
  { label: string; color: string; soft: string; ring: string }
> = {
  class: { label: '上课', color: '#3f5bf6', soft: '#edf0ff', ring: '#c9d5ff' },
  follow: { label: '跟进', color: '#c27a06', soft: '#fff5e2', ring: '#f4d9a6' },
  oj: { label: 'OJ', color: '#0f9e9a', soft: '#e6f8f7', ring: '#a9e3e0' },
  exam: { label: '考级', color: '#7c4dff', soft: '#f2edff', ring: '#d5c7ff' },
  other: { label: '其他', color: '#69788f', soft: '#f0f3f8', ring: '#d3dcec' },
};

export const REPEAT_LABEL: Record<ReminderRepeat, string> = {
  none: '仅一次',
  daily: '每天',
  weekdays: '工作日',
  weekly: '每周',
  custom: '自定义',
};

export const WEEKDAY_CN = ['日', '一', '二', '三', '四', '五', '六'];

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export function uid(): string {
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** 计算严格晚于 after 的下一次发生时间（保持原时分） */
export function nextOccurrence(r: Pick<Reminder, 'at' | 'repeat' | 'days'>, after: number): number | null {
  if (r.repeat === 'none') return null;
  const base = new Date(r.at);
  const h = base.getHours();
  const m = base.getMinutes();
  const d = new Date(Math.max(after, r.at));
  d.setHours(h, m, 0, 0);
  for (let i = 0; i < 400; i++) {
    const t = d.getTime();
    if (t > after) {
      const wd = d.getDay();
      if (r.repeat === 'daily') return t;
      if (r.repeat === 'weekdays' && wd >= 1 && wd <= 5) return t;
      if (r.repeat === 'weekly' || r.repeat === 'custom') {
        const days = r.days && r.days.length ? r.days : [base.getDay()];
        if (days.includes(wd)) return t;
      }
    }
    d.setDate(d.getDate() + 1);
    d.setHours(h, m, 0, 0);
  }
  return null;
}

export function describeRepeat(r: Pick<Reminder, 'repeat' | 'days' | 'at'>): string {
  if (r.repeat === 'weekly' || r.repeat === 'custom') {
    const days = r.days && r.days.length ? r.days : [new Date(r.at).getDay()];
    const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    return `每周${sorted.map((d) => WEEKDAY_CN[d]).join('、')}`;
  }
  return REPEAT_LABEL[r.repeat];
}

export function pad2(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

export function fmtClock(t: number) {
  const d = new Date(t);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function dayLabel(t: number, now = Date.now()): string {
  const a = new Date(t);
  a.setHours(0, 0, 0, 0);
  const b = new Date(now);
  b.setHours(0, 0, 0, 0);
  const diff = Math.round((a.getTime() - b.getTime()) / DAY);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return `${sameYear ? '' : `${d.getFullYear()}年`}${d.getMonth() + 1}月${d.getDate()}日 周${WEEKDAY_CN[d.getDay()]}`;
}

/** “还有 2 小时 5 分” / “已过 3 分钟” */
export function relativeText(t: number, now = Date.now()): string {
  const diff = t - now;
  const abs = Math.abs(diff);
  let txt: string;
  if (abs < MIN) txt = '不到 1 分钟';
  else if (abs < 60 * MIN) txt = `${Math.round(abs / MIN)} 分钟`;
  else if (abs < DAY) {
    const h = Math.floor(abs / (60 * MIN));
    const m = Math.round((abs % (60 * MIN)) / MIN);
    txt = m ? `${h} 小时 ${m} 分` : `${h} 小时`;
  } else {
    const d = Math.floor(abs / DAY);
    const h = Math.round((abs % DAY) / (60 * MIN));
    txt = h ? `${d} 天 ${h} 小时` : `${d} 天`;
  }
  return diff >= 0 ? `还有 ${txt}` : `已过 ${txt}`;
}

/** datetime-local 输入框需要的值 */
export function toLocalInput(t: number) {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(
    d.getMinutes()
  )}`;
}

export function fromLocalInput(v: string): number | null {
  if (!v) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
}

export function guessCategory(text: string): ReminderCategory {
  if (/考级|比赛|考试|竞赛|模拟|csp|noip|gesp/i.test(text)) return 'exam';
  if (/oj|题单|刷题|ac|提交|训练/i.test(text)) return 'oj';
  if (/跟进|联系|家长|回访|电话|沟通|补课|未完课|未到课/.test(text)) return 'follow';
  if (/上课|开课|课前|课程|直播|课堂|备课/.test(text)) return 'class';
  return 'other';
}

/* ------------------------------------------------------------------ */
/* 中文自然语言解析                                                    */
/* ------------------------------------------------------------------ */

const CN_NUM: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};

function cnToNumber(s: string): number {
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '十') return 10;
  if (s.startsWith('十')) return 10 + (CN_NUM[s[1]] ?? 0);
  if (s.includes('十')) {
    const [a, b] = s.split('十');
    return (CN_NUM[a] ?? 1) * 10 + (b ? CN_NUM[b] ?? 0 : 0);
  }
  return CN_NUM[s] ?? NaN;
}

const WD_MAP: Record<string, number> = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 0 };
const NUM_RE = '(\\d{1,2}|[零〇一二两三四五六七八九十]{1,3})';

export interface ParsedReminder {
  title: string;
  at: number;
  repeat: ReminderRepeat;
  days?: number[];
  category: ReminderCategory;
  studentId?: string;
  studentName?: string;
  /** 解析出的要素描述，用于界面上的“智能识别”提示 */
  hints: string[];
}

export function parseReminderText(
  raw: string,
  roster: { student_id: string; student_name: string }[] = [],
  now = Date.now()
): ParsedReminder | null {
  let text = raw.trim();
  if (!text) return null;
  const hints: string[] = [];
  let repeat: ReminderRepeat = 'none';
  let days: number[] | undefined;
  let dayOffset: number | null = null;
  let targetDate: Date | null = null;
  let hour: number | null = null;
  let minute = 0;
  let relMs: number | null = null;
  let impliedPeriod: string | null = null;

  // 1. 周期
  let m: RegExpMatchArray | null;
  if ((m = text.match(/每(?:个)?(?:周|星期|礼拜)([一二三四五六日天七、,，和及\s]+)/))) {
    const set = Array.from(new Set(m[1].split('').filter((c) => c in WD_MAP).map((c) => WD_MAP[c])));
    if (set.length) {
      days = set;
      repeat = set.length === 1 ? 'weekly' : 'custom';
      hints.push(describeRepeat({ repeat, days, at: now }));
    }
    text = text.replace(m[0], ' ');
  } else if ((m = text.match(/(每个?工作日|工作日)/))) {
    repeat = 'weekdays';
    hints.push('工作日重复');
    text = text.replace(m[0], ' ');
  } else if ((m = text.match(/(每天|每日|天天)/))) {
    repeat = 'daily';
    hints.push('每天重复');
    text = text.replace(m[0], ' ');
  }

  // 2. 相对时间
  if ((m = text.match(new RegExp(`${NUM_RE}\\s*(?:个)?\\s*(分钟|分|小时|钟头|天)(?:之后|以后|后)`)))) {
    const n = cnToNumber(m[1]);
    const unit = m[2];
    if (Number.isFinite(n)) {
      relMs = unit.startsWith('分') ? n * MIN : unit === '天' ? n * DAY : n * 60 * MIN;
      hints.push(`${n}${unit === '分' ? '分钟' : unit}后`);
    }
    text = text.replace(m[0], ' ');
  } else if ((m = text.match(/半(?:个)?小时(?:之后|以后|后)/))) {
    relMs = 30 * MIN;
    hints.push('30分钟后');
    text = text.replace(m[0], ' ');
  }

  // 3. 日期
  if ((m = text.match(/(大后天|后天|明天|明早|明晚|今天|今晚|今早)/))) {
    const k = m[1];
    dayOffset = k === '大后天' ? 3 : k === '后天' ? 2 : k.startsWith('明') ? 1 : 0;
    if (k.endsWith('晚')) impliedPeriod = '晚上';
    if (k.endsWith('早')) impliedPeriod = '早上';
    hints.push(k);
    text = text.replace(m[0], ' ');
  }
  if ((m = text.match(/(下下|下个?|这个?|本)?(?:周|星期|礼拜)([一二三四五六日天])/)) && repeat === 'none') {
    const wd = WD_MAP[m[2]];
    const prefix = m[1] || '';
    const d = new Date(now);
    const cur = d.getDay();
    // 以周一为一周开始计算
    const curIdx = (cur + 6) % 7;
    const tgtIdx = (wd + 6) % 7;
    let diff = tgtIdx - curIdx;
    if (prefix.startsWith('下下')) diff += 14;
    else if (prefix.startsWith('下')) diff += 7;
    else if (!prefix && diff < 0) diff += 7;
    dayOffset = diff;
    hints.push(`${prefix}周${m[2]}`);
    text = text.replace(m[0], ' ');
  }
  if ((m = text.match(/(\d{1,2})\s*(?:月|\/|-)\s*(\d{1,2})\s*(?:日|号)?/))) {
    const mo = Number(m[1]) - 1;
    const da = Number(m[2]);
    if (mo >= 0 && mo < 12 && da >= 1 && da <= 31) {
      const d = new Date(now);
      d.setMonth(mo, da);
      d.setHours(0, 0, 0, 0);
      const today = new Date(now);
      today.setHours(0, 0, 0, 0);
      if (d.getTime() < today.getTime()) d.setFullYear(d.getFullYear() + 1);
      targetDate = d;
      hints.push(`${mo + 1}月${da}日`);
      text = text.replace(m[0], ' ');
    }
  }

  // 4. 时刻
  let period: string | null = impliedPeriod;
  if ((m = text.match(/(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里)/))) {
    period = m[1];
    text = text.replace(m[0], ' ');
  }
  if ((m = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/))) {
    hour = Number(m[1]);
    minute = Number(m[2]);
    text = text.replace(m[0], ' ');
  } else if ((m = text.match(new RegExp(`${NUM_RE}\\s*[点時时](?:\\s*(半|一刻|三刻|${NUM_RE})\\s*分?)?`)))) {
    hour = cnToNumber(m[1]);
    const mm = m[2];
    if (mm === '半') minute = 30;
    else if (mm === '一刻') minute = 15;
    else if (mm === '三刻') minute = 45;
    else if (mm) minute = cnToNumber(mm) || 0;
    text = text.replace(m[0], ' ');
  }
  if (hour !== null && period) {
    if (/下午|傍晚|晚上|夜里/.test(period) && hour < 12) hour += 12;
    if (period === '中午' && hour < 6) hour += 12;
  } else if (hour === null && period) {
    hour = { 凌晨: 6, 早上: 8, 早晨: 8, 上午: 9, 中午: 12, 下午: 15, 傍晚: 18, 晚上: 20, 夜里: 21 }[period] ?? 9;
  }

  const hasDate = dayOffset !== null || targetDate !== null;
  const hasTime = hour !== null;
  if (relMs === null && !hasDate && !hasTime && repeat === 'none') return null;

  // 5. 组装时间
  let at: number;
  if (relMs !== null) {
    at = now + relMs;
  } else {
    const d = targetDate ? new Date(targetDate) : new Date(now);
    if (dayOffset !== null && !targetDate) d.setDate(d.getDate() + dayOffset);
    const h = hour ?? 9;
    if (h > 23 || minute > 59) return null;
    d.setHours(h, minute, 0, 0);
    at = d.getTime();
    if (!hasDate && at <= now && repeat === 'none') at += DAY; // 只说了时刻且已过 → 顺延到明天
    if (repeat !== 'none') {
      const next = nextOccurrence({ at, repeat, days }, now - 1);
      if (next) at = next;
    }
  }
  if (hasTime) hints.push(fmtClock(at));

  // 6. 学员识别
  let studentId: string | undefined;
  let studentName: string | undefined;
  const sortedRoster = [...roster].filter((s) => s.student_name && s.student_name.length >= 2);
  sortedRoster.sort((a, b) => b.student_name.length - a.student_name.length);
  for (const s of sortedRoster) {
    if (raw.includes(s.student_name) || (s.student_id && raw.includes(s.student_id))) {
      studentId = s.student_id;
      studentName = s.student_name;
      hints.push(`关联学员 ${s.student_name}`);
      break;
    }
  }

  // 7. 标题
  let title = text
    .replace(/^(请|帮我|麻烦)?\s*(在)?/, '')
    .replace(/(提醒我|提醒一下|提醒|记得|别忘了|叫我)/g, ' ')
    .replace(/[，,。.！!、]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(要|去|的|在)\s*/, '');
  if (!title) title = studentName ? `跟进 ${studentName}` : '教学提醒';

  const category = guessCategory(raw);
  return { title, at, repeat, days, category, studentId, studentName, hints };
}

/** 常用模板 */
export const REMINDER_TEMPLATES: {
  label: string;
  title: string;
  category: ReminderCategory;
  repeat: ReminderRepeat;
  leadMin: number;
  hint: string;
  build: (now: number) => number;
}[] = [
  {
    label: '课前 10 分钟',
    title: '准备上课：检查课件与直播间',
    category: 'class',
    repeat: 'none',
    leadMin: 10,
    hint: '今晚 19:00 开课',
    build: (now) => atClock(now, 19, 0),
  },
  {
    label: '课后跟进',
    title: '联系本周未完课 / 未到课学员',
    category: 'follow',
    repeat: 'none',
    leadMin: 0,
    hint: '今晚 21:00',
    build: (now) => atClock(now, 21, 0),
  },
  {
    label: 'OJ 题单检查',
    title: '检查 OJ 题单提交与 AC 进度',
    category: 'oj',
    repeat: 'daily',
    leadMin: 0,
    hint: '每天 20:30',
    build: (now) => atClock(now, 20, 30),
  },
  {
    label: '每周导入完课表',
    title: '导入本周课程完课表并复盘',
    category: 'other',
    repeat: 'weekly',
    leadMin: 0,
    hint: '每周一 09:30',
    build: (now) => nextWeekday(now, 1, 9, 30),
  },
];

export function atClock(now: number, h: number, m: number) {
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export function nextWeekday(now: number, wd: number, h: number, m: number) {
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  for (let i = 0; i < 8; i++) {
    if (d.getDay() === wd && d.getTime() > now) return d.getTime();
    d.setDate(d.getDate() + 1);
  }
  return d.getTime();
}
