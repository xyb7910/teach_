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

function extractTid(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (/^\d{4,24}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_HTOJ_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    const tid = parsed.searchParams.get('tid') || parsed.searchParams.get('id') || '';
    if (/^\d{4,24}$/.test(tid)) return tid;
    const pathMatch = parsed.pathname.match(/(\d{6,24})/);
    if (pathMatch) return pathMatch[1];
  } catch {
    const match = trimmed.match(/tid=(\d{4,24})/);
    if (match) return match[1];
  }
  return null;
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

  const candidateUrls: string[] = [];
  if (body.customApiUrl && body.customApiUrl.trim()) {
    const validated = validateAllowedUrl(body.customApiUrl.trim());
    if (!validated) {
      return {
        statusCode: 400,
        body: {
          ok: false,
          code: 'disallowed_host',
          message: '自定义接口地址仅允许使用 https://htoj.com.cn 或 https://api.htoj.com.cn 域名。',
        },
      };
    }
    candidateUrls.push(validated.toString());
  } else {
    candidateUrls.push(
      `https://api.htoj.com.cn/cpp/admin/training/status?tid=${tid}`,
      `https://htoj.com.cn/api/cpp/admin/training/status?tid=${tid}`,
      `https://api.htoj.com.cn/api/cpp/admin/training/status?tid=${tid}`,
      `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`
    );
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
  if (rawToken) {
    headers['Authorization'] = rawToken.toLowerCase().startsWith('bearer ')
      ? rawToken
      : `Bearer ${rawToken}`;
    headers['X-Token'] = rawToken.replace(/^bearer\s+/i, '');
  }

  const attempts: { url: string; status: number; contentType: string; note: string }[] = [];

  for (const targetUrl of candidateUrls) {
    const checked = validateAllowedUrl(targetUrl);
    if (!checked) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const upstream = await fetch(checked.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);

      const contentType = upstream.headers.get('content-type') || '';
      const status = upstream.status;

      if (status === 401 || status === 403 || status === 302 || status === 301) {
        attempts.push({ url: checked.toString(), status, contentType, note: '需要管理员登录态或权限不足' });
        continue;
      }

      const text = await upstream.text();
      if (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
        try {
          const json = JSON.parse(text);
          const codeVal = json && typeof json === 'object' ? (json.code ?? json.status) : undefined;
          if (
            codeVal === 401 ||
            codeVal === 403 ||
            /未登录|login|unauthorized/i.test(String(json?.message || json?.msg || ''))
          ) {
            attempts.push({
              url: checked.toString(),
              status,
              contentType,
              note: String(json?.message || json?.msg || '核桃OJ 返回未登录状态'),
            });
            continue;
          }
          const normalized = normalizeHtojJson(
            json,
            tid,
            `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`
          );
          if (normalized) {
            return {
              statusCode: 200,
              body: { ok: true, endpoint: checked.toString(), payload: normalized },
            };
          }
          attempts.push({
            url: checked.toString(),
            status,
            contentType,
            note: '已收到 JSON 响应，但字段结构与题单成绩格式不匹配（可自定义抓包接口地址或直接粘贴 JSON）',
          });
        } catch {
          attempts.push({ url: checked.toString(), status, contentType, note: '响应 JSON 解析失败' });
        }
      } else if (contentType.includes('text/html') && status >= 200 && status < 300) {
        const embedded = tryExtractEmbeddedJsonFromHtml(text);
        if (embedded) {
          const normalized = normalizeHtojJson(
            embedded,
            tid,
            `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`
          );
          if (normalized) {
            return {
              statusCode: 200,
              body: { ok: true, endpoint: checked.toString(), payload: normalized },
            };
          }
        }
        attempts.push({
          url: checked.toString(),
          status,
          contentType,
          note: '页面返回前端 SPA 外壳 HTML（数据由登录后异步接口加载），请在同步配置中填写浏览器 F12 看到的真实 JSON 接口地址与 Cookie',
        });
      } else {
        attempts.push({ url: checked.toString(), status, contentType, note: `HTTP ${status}` });
      }
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error && err.name === 'AbortError' ? '请求超时（9秒）' : '网络连接失败';
      attempts.push({ url: checked.toString(), status: 0, contentType: '', note: msg });
    }
  }

  const needsAuth = attempts.some(
    (a) => a.status === 401 || a.status === 403 || a.status === 302 || a.note.includes('未登录')
  );
  return {
    statusCode: needsAuth ? 401 : 502,
    body: {
      ok: false,
      code: needsAuth ? 'auth_required' : 'upstream_unavailable',
      message: needsAuth
        ? '核桃OJ 管理后台要求有效的管理员登录态（Cookie 或 Token），请在配置中粘贴登录后请求头再试，或直接上传核桃OJ 导出的成绩 Excel 表。'
        : '未能直接解析该题单的实时接口数据。若核桃OJ 管理页通过独立 API 加载数据，请在配置中填入浏览器 Network 面板中的题单 JSON 接口地址与 Cookie，或使用 Excel / JSON 粘贴导入。',
      attempts,
    },
  };
}
