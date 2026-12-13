const ALLOWED_HTOJ_HOSTS = new Set([
  'htoj.com.cn',
  'www.htoj.com.cn',
  'api.htoj.com.cn',
]);

export interface NormalizedProblem {
  id: string;
  title?: string;
}

export interface NormalizedOjRecord {
  uid: string;
  username: string;
  nickname: string;
  name: string;
  rawTotal: number | null;
  scores: (number | null)[];
  cheats: boolean[];
}

export interface NormalizedTrainingPayload {
  tid: string;
  title: string;
  sourceUrl: string;
  fetchedAt: string;
  problems: NormalizedProblem[];
  records: NormalizedOjRecord[];
}

export interface HtojProxyRequestBody {
  trainingUrlOrTid?: string;
  cookie?: string;
  token?: string;
  customApiUrl?: string;
}

export interface HtojProxyResult {
  statusCode: number;
  body: Record<string, unknown>;
}

export function extractTid(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (/^\d{4,24}$/.test(trimmed)) return trimmed;
  const parsed = validateAllowedUrl(trimmed);
  if (!parsed || parsed.username || parsed.password || parsed.port) return null;
  const tid = parsed.searchParams.get('tid') ?? parsed.searchParams.get('id');
  if (tid !== null) return /^\d{4,24}$/.test(tid) ? tid : null;
  return parsed.pathname.match(/\/(\d{4,24})(?:\/|$)/)?.[1] ?? null;
}

export function trainingStatusUrl(tid: string) {
  return `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`;
}

export function parseTrainingLinks(text: string) {
  const ids = new Set<string>();
  let invalid = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const tid = extractTid(line.trim().replace(/^"([^"]*)"$/, '$1'));
    if (tid) ids.add(tid);
    else invalid++;
  }
  return { ids: [...ids], invalid };
}

function validateAllowedUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_HTOJ_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

function toNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (!s || s === '-' || s === '—' || s === '未提交') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function toBoolCheat(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v > 0;
  const s = String(v ?? '').trim().toLowerCase();
  return s === '是' || s === 'true' || s === 'yes' || s === '1' || s.includes('作弊');
}

export function normalizeHtojJson(
  raw: unknown,
  tid: string,
  sourceUrl: string
): NormalizedTrainingPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const data = (root.data && typeof root.data === 'object' ? root.data : root) as Record<
    string,
    unknown
  >;

  const title = String(
    data.title ||
      data.name ||
      (data.training &&
        typeof data.training === 'object' &&
        (data.training as Record<string, unknown>).title) ||
      `核桃OJ 题单 #${tid}`
  );

  const rawProblems = (
    Array.isArray(data.problems)
      ? data.problems
      : Array.isArray(data.problemList)
        ? data.problemList
        : Array.isArray(data.pids)
          ? data.pids
          : Array.isArray(data.pdocs)
            ? data.pdocs
            : null
  ) as unknown[] | null;

  const rawRows = (
    Array.isArray(data.records)
      ? data.records
      : Array.isArray(data.rows)
        ? data.rows
        : Array.isArray(data.list)
          ? data.list
          : Array.isArray(data.students)
            ? data.students
            : Array.isArray(data.users)
              ? data.users
              : Array.isArray(data.ranklist)
                ? data.ranklist
                : Array.isArray(data.statusList)
                  ? data.statusList
                  : Array.isArray(raw)
                    ? raw
                    : null
  ) as Record<string, unknown>[] | null;

  if (!rawRows || rawRows.length === 0) return null;

  const problems: NormalizedProblem[] = [];
  const problemKeyToIndex = new Map<string, number>();

  if (rawProblems && rawProblems.length > 0) {
    rawProblems.forEach((p, idx) => {
      if (typeof p === 'string' || typeof p === 'number') {
        const id = String(p);
        problems.push({ id });
        problemKeyToIndex.set(id, idx);
      } else if (p && typeof p === 'object') {
        const po = p as Record<string, unknown>;
        const id = String(po.pid || po.code || po.problemId || po.id || po.docId || `P${idx + 1}`);
        const pTitle = po.title || po.name ? String(po.title || po.name) : undefined;
        problems.push({ id, title: pTitle });
        problemKeyToIndex.set(id, idx);
        if (po.docId != null) problemKeyToIndex.set(String(po.docId), idx);
        if (po.id != null) problemKeyToIndex.set(String(po.id), idx);
        if (po.pid != null) problemKeyToIndex.set(String(po.pid), idx);
      }
    });
  } else {
    const sample = rawRows[0];
    const details = (sample.details || sample.problemScores || sample.scoreMap || sample.statusMap) as
      | Record<string, unknown>
      | undefined;
    if (details && typeof details === 'object' && !Array.isArray(details)) {
      Object.keys(details).forEach((k, idx) => {
        problems.push({ id: k });
        problemKeyToIndex.set(k, idx);
      });
    } else if (Array.isArray(sample.scores)) {
      (sample.scores as unknown[]).forEach((_, idx) => {
        const id = `T${idx + 1}`;
        problems.push({ id });
        problemKeyToIndex.set(id, idx);
      });
    }
  }

  if (problems.length === 0) return null;

  const records: NormalizedOjRecord[] = [];
  for (const row of rawRows) {
    if (!row || typeof row !== 'object') continue;
    const userObj = (row.user && typeof row.user === 'object' ? row.user : {}) as Record<
      string,
      unknown
    >;
    const uid = String(
      row.uid ??
        row.userId ??
        row.user_id ??
        row.studentId ??
        row.student_id ??
        row.ojId ??
        row.id ??
        userObj.uid ??
        userObj.id ??
        ''
    ).trim();
    const username = String(row.username ?? row.uname ?? userObj.uname ?? userObj.username ?? '').trim();
    const nickname = String(row.nickname ?? row.nick ?? userObj.nickname ?? '').trim();
    const name = String(
      row.name ?? row.realName ?? row.displayName ?? userObj.realName ?? nickname ?? username
    ).trim();
    if (!uid && !username && !name) continue;

    const scores: (number | null)[] = new Array(problems.length).fill(null);
    const cheats: boolean[] = new Array(problems.length).fill(false);

    if (Array.isArray(row.scores)) {
      (row.scores as unknown[]).forEach((val, idx) => {
        if (idx < scores.length) scores[idx] = toNumberOrNull(val);
      });
      if (Array.isArray(row.cheats)) {
        (row.cheats as unknown[]).forEach((val, idx) => {
          if (idx < cheats.length) cheats[idx] = toBoolCheat(val);
        });
      }
    } else {
      const detailMap = (row.details ||
        row.problemScores ||
        row.scoreMap ||
        row.statusMap ||
        row.submissions) as Record<string, unknown> | unknown[] | undefined;
      if (Array.isArray(detailMap)) {
        detailMap.forEach((item, idx) => {
          if (!item || typeof item !== 'object') {
            if (idx < scores.length) scores[idx] = toNumberOrNull(item);
            return;
          }
          const io = item as Record<string, unknown>;
          const key = String(io.pid ?? io.problemId ?? io.docId ?? io.id ?? '');
          const pIdx = key && problemKeyToIndex.has(key) ? problemKeyToIndex.get(key)! : idx;
          if (pIdx >= 0 && pIdx < scores.length) {
            const st = io.status;
            const sc = toNumberOrNull(io.score);
            if (sc !== null) {
              scores[pIdx] = sc;
            } else if (
              st === 1 ||
              st === 'AC' ||
              st === 'Accepted' ||
              io.accepted === true ||
              io.passed === true
            ) {
              scores[pIdx] = 100;
            } else if (st !== undefined && st !== null && st !== 0 && st !== 'UNATTEMPTED') {
              scores[pIdx] = 0;
            }
            if (io.aiCheat !== undefined || io.cheat !== undefined || io.isCheat !== undefined) {
              cheats[pIdx] = toBoolCheat(io.aiCheat ?? io.cheat ?? io.isCheat);
            }
          }
        });
      } else if (detailMap && typeof detailMap === 'object') {
        Object.entries(detailMap).forEach(([k, v]) => {
          const pIdx = problemKeyToIndex.get(k);
          if (pIdx === undefined) return;
          if (v && typeof v === 'object') {
            const vo = v as Record<string, unknown>;
            const sc = toNumberOrNull(vo.score);
            if (sc !== null) scores[pIdx] = sc;
            else if (vo.status === 1 || vo.status === 'AC' || vo.accepted === true) scores[pIdx] = 100;
            else if (vo.status !== undefined && vo.status !== null) scores[pIdx] = 0;
            cheats[pIdx] = toBoolCheat(vo.aiCheat ?? vo.cheat ?? vo.isCheat);
          } else {
            scores[pIdx] = toNumberOrNull(v);
          }
        });
      }
    }

    const rawTotal = toNumberOrNull(row.total ?? row.totalScore ?? row.score);
    records.push({
      uid,
      username,
      nickname,
      name,
      rawTotal,
      scores,
      cheats,
    });
  }

  if (records.length === 0) return null;

  return {
    tid,
    title,
    sourceUrl,
    fetchedAt: new Date().toISOString(),
    problems,
    records,
  };
}

function tryExtractEmbeddedJsonFromHtml(html: string): unknown | null {
  const patterns = [
    /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i,
    /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});/,
    /window\.UiContext\s*=\s*(\{[\s\S]*?\});/,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) {
      try {
        return JSON.parse(m[1]);
      } catch {
        // ignore malformed script snippet
      }
    }
  }
  return null;
}

export async function fetchHtojTrainingStatus(rawBody: unknown): Promise<HtojProxyResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as HtojProxyRequestBody;

  const tid = extractTid(body.trainingUrlOrTid || '');
  if (!tid) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        code: 'invalid_tid',
        message: '请输入有效的核桃OJ 题单链接或纯数字 tid（例如 22527066382336）。',
      },
    };
  }

  const progressPath = '/api/code-community/api/admin/training/get-training-progress';
  const custom = typeof body.customApiUrl === 'string' ? body.customApiUrl.trim() : '';
  const endpoint = validateAllowedUrl(custom || `https://api.htoj.com.cn${progressPath}`);
  if (!endpoint) {
    return { statusCode: 400, body: { ok: false, code: 'disallowed_host', message: '请使用核桃 OJ 官方 HTTPS 接口地址。' } };
  }
  const isProgress = endpoint.pathname === progressPath;
  if (isProgress) {
    endpoint.searchParams.set('tid', tid);
    endpoint.searchParams.set('keyword', '');
    endpoint.searchParams.set('limit', '100');
  }

  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Referer: `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`,
    Origin: 'https://htoj.com.cn',
  };

  const rawCookie = typeof body.cookie === 'string' ? body.cookie.trim() : '';
  const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
  if (rawCookie) {
    headers['Cookie'] = rawCookie;
  }
  if (isProgress) {
    headers['Hetao-Oj-Zone'] = 'cpp';
    if (rawToken) headers.Authorization = rawToken;
  } else if (rawToken) {
    headers['Authorization'] = rawToken.toLowerCase().startsWith('bearer ')
      ? rawToken
      : `Bearer ${rawToken}`;
    headers['X-Token'] = rawToken.replace(/^bearer\s+/i, '');
  }

  const sourceUrl = headers.Referer;
  const url = endpoint.origin + endpoint.pathname;
  const rows = new Map<string, Record<string, unknown>>();
  const problems = new Map<string, NormalizedProblem>();
  let expected: number | undefined;
  const deadline = AbortSignal.timeout(25000);
  for (let page = 1; ; page++) {
    if (isProgress) endpoint.searchParams.set('currentPage', String(page));
    let status = 0;
    let contentType = '';
    function fail(note: string, auth = false, forbidden = false): HtojProxyResult {
      return {
        statusCode: forbidden ? 403 : auth ? 401 : 502,
        body: {
          ok: false, code: forbidden ? 'permission_denied' : auth ? 'auth_required' : 'upstream_unavailable',
          message: note, attempts: auth || forbidden ? [] : [{ url, status, contentType, note }],
        },
      };
    }
    const login = rawToken || rawCookie
      ? '核桃 OJ 未接受代理的登录信息。请使用浏览器扩展同步，或更新代理授权。'
      : '代理没有登录信息，无法沿用其他标签页的登录状态。请使用浏览器扩展同步。';
    const denied = '核桃 OJ 拒绝访问该题单，请先确认当前账号能在题单成绩页查看成绩。';
    try {
      const response = await fetch(endpoint.toString(), {
        method: 'GET', headers, redirect: 'manual', signal: deadline,
      });
      status = response.status;
      contentType = response.headers.get('content-type') || '';
      if (status === 403) return fail(denied, false, true);
      if ([401, 301, 302, 303, 307, 308].includes(status)) return fail(login, true);
      if (!response.ok) return fail(`核桃 OJ 第 ${page} 页请求失败（HTTP ${status}）。`);
      const text = await response.text();
      const html = text.trimStart().startsWith('<');
      const json = html ? tryExtractEmbeddedJsonFromHtml(text) : JSON.parse(text);
      if (html && !json) return fail('接口返回了网页。' + login, isProgress);
      const code = String(json?.errCode ?? json?.errcode ?? json?.code ?? json?.status);
      const message = json?.errMsg ?? json?.errmsg ?? json?.message ?? json?.msg ?? '';
      if (code === '403' || /权限|forbidden/i.test(message)) return fail(denied, false, true);
      if (code === '401' || /登录|unauthorized/i.test(message)) {
        return fail(login, true);
      }
      if (isProgress && (json?.errCode ?? json?.errcode) != null && code !== '0') {
        return fail('核桃 OJ 返回业务错误，请在题单成绩页确认访问状态。');
      }
      const data = json?.data ?? json;
      if (!isProgress) {
        const payload = normalizeHtojJson(json, tid, sourceUrl);
        return payload ? { statusCode: 200, body: { ok: true, endpoint: url, payload } }
          : fail('自定义接口未返回可识别的题单成绩。');
      }

      const total = Number(data?.total);
      if (data?.total == null || !Number.isSafeInteger(total) || total < 0 || !Array.isArray(data.records)) {
        return fail(`无法识别核桃 OJ 第 ${page} 页成绩。请尝试使用浏览器扩展同步。`);
      }
      expected ??= total;
      if (expected !== total) return fail('同步期间成绩总数发生变化，请重新拉取。');
      if (!total) return fail('这份题单暂无学员成绩。');
      const before = rows.size;
      for (const row of data.records) {
        const uid = String(row?.userId ?? row?.uid ?? '').trim();
        const key = String(row?.uid ?? '').trim() || uid;
        if (!uid || !Array.isArray(row.problemStatusList)) return fail('学员逐题成绩格式异常。');
        if (rows.has(key)) continue;
        const details = [];
        for (const problem of row.problemStatusList) {
          const id = String(problem?.problemId ?? problem?.problemNo ?? '').trim();
          if (!id) return fail('逐题成绩缺少题目编号。');
          if (!problems.has(id)) problems.set(id, { id, title: String(problem.title ?? id) });
          const score = toNumberOrNull(problem.score);
          details.push({ problemId: id, score: score !== null && score >= 0 ? score : null,
            cheat: toBoolCheat(problem.cheatTag) });
        }
        rows.set(key, { uid, username: row.username, nickname: row.nickname,
          name: row.realName ?? row.name, total: row.totalScore, details });
      }
      if (rows.size === before || rows.size > total) return fail(`成绩不完整（${rows.size}/${total}），请重新拉取。`);
      if (rows.size < total) continue;
      const payload = normalizeHtojJson({
        title: data.title, problems: [...problems.values()], records: [...rows.values()],
      }, tid, sourceUrl);
      if (!payload) return fail('这份题单暂无逐题成绩。');
      return { statusCode: 200, body: { ok: true, endpoint: url, payload } };
    } catch (error) {
      if (deadline.aborted) return fail('核桃 OJ 请求超时，请使用浏览器扩展同步。');
      return fail(error instanceof SyntaxError ? '核桃 OJ 响应格式异常。' : `核桃 OJ 第 ${page} 页网络连接失败。`);
    }
  }
}
