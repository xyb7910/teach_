// Chrome runs this function inside the selected HTOJ page.
export async function readTrainingProgress(tid) {
  const allowedHosts = ['htoj.com.cn', 'www.htoj.com.cn'];
  if (
    location.protocol !== 'https:' ||
    !allowedHosts.includes(location.hostname) ||
    !/\/admin\/training\/status\/?$/.test(location.pathname) ||
    new URLSearchParams(location.search).get('tid') !== tid
  ) return { error: '题单标签页已切换，请重新选择题单成绩页。' };

  const entry = Array.from(document.querySelectorAll('script[type="module"][src]')).find((script) => {
    const url = new URL(script.src);
    return url.protocol === 'https:' && (
      (url.origin === location.origin && /^\/_nuxt\/[^/]+\.js$/.test(url.pathname)) ||
      (url.hostname === 'fedmarketing.htcdn-a.com' &&
        /^\/fe-oj-monorepo-hetao\/_nuxt\/[^/]+\.js$/.test(url.pathname))
    );
  });
  if (!entry) return { error: '未找到核桃 OJ 的页面客户端。请刷新题单成绩页后重试。' };

  let module;
  try {
    module = await import(entry.src);
  } catch {
    return { error: '核桃 OJ 页面客户端加载失败。请检查题单页是否正常显示。' };
  }
  // Find the site's request client by its methods because the bundle's export aliases change.
  const client = Object.values(module).find((value) =>
    value && typeof value === 'object' &&
    typeof value.get === 'function' &&
    typeof value.request === 'function' &&
    typeof value.getCommonHeaders === 'function'
  );
  if (!client) return { error: '核桃 OJ 更新了页面客户端，暂时无法自动同步。可从题单页导出成绩 Excel 后导入。' };

  const progressPath = '/api/code-community/api/admin/training/get-training-progress';
  // Match the largest page size offered by HTOJ's score page.
  const pageSize = 100;
  const problemsById = new Map();
  const recordsByKey = new Map();
  let expectedTotal;
  let currentPage = 1;
  do {
    let page;
    try {
      page = await client.get(progressPath, {
        query: { tid, keyword: '', currentPage, limit: pageSize },
        signal: AbortSignal.timeout(10000),
        retry: 0,
      });
    } catch (error) {
      const code = String(error?.statusCode ?? error?.status ?? error?.errCode ?? error?.errcode ?? '');
      const message = [error?.errMsg, error?.errmsg, error?.data?.errMsg, error?.data?.errmsg, error?.message].join(' ');
      if (code === '401' || /未登录|登录过期|unauthenticated|unauthorized/i.test(message)) {
        return { error: '核桃 OJ 登录已失效。请在题单页重新登录后再同步。' };
      }
      if (code === '403' || /权限|forbidden/i.test(message)) {
        return { error: '核桃 OJ 拒绝读取这份题单成绩。请在题单页确认当前账号的查看权限。' };
      }
      const codeLabel = /^\d{3,8}$/.test(code) ? `（错误码 ${code}）` : '';
      return { error: `核桃 OJ 成绩接口第 ${currentPage} 页请求失败${codeLabel}，已有成绩未更新。` };
    }

    const total = Number(page?.total);
    if (!Array.isArray(page?.records) || page.total == null || !Number.isSafeInteger(total) || total < 0) {
      return { error: `核桃 OJ 第 ${currentPage} 页返回了无法识别的成绩格式。` };
    }
    expectedTotal ??= total;
    if (total !== expectedTotal) {
      return { error: '同步期间成绩总数发生变化，请重新拉取。' };
    }

    const previousCount = recordsByKey.size;
    for (const row of page.records) {
      const uid = String(row?.userId ?? row?.uid ?? '').trim();
      if (!uid || !Array.isArray(row?.problemStatusList)) {
        return { error: `核桃 OJ 第 ${currentPage} 页的学员或逐题记录格式有变化。` };
      }
      // HTOJ keys table rows by uid and displays userId as the student ID.
      const rowKey = String(row.uid ?? '').trim() || uid;
      if (recordsByKey.has(rowKey)) continue;

      const byProblem = new Map();
      for (const problem of row.problemStatusList) {
        const id = String(problem?.problemId ?? problem?.problemNo ?? '').trim();
        if (!id) return { error: `核桃 OJ 第 ${currentPage} 页有题目缺少编号。` };
        if (!problemsById.has(id)) problemsById.set(id, { id, title: String(problem.title ?? id) });
        const score = problem.score == null || problem.score === '' ? NaN : Number(problem.score);
        byProblem.set(id, {
          score: Number.isFinite(score) && score >= 0 ? score : null,
          cheat: problem.cheatTag === 1 || problem.cheatTag === '1' || problem.cheatTag === true,
        });
      }
      recordsByKey.set(rowKey, {
        uid,
        username: String(row.username ?? ''),
        nickname: String(row.nickname ?? ''),
        name: String(row.realName ?? row.name ?? ''),
        total: row.totalScore ?? null,
        byProblem,
      });
    }
    if (recordsByKey.size === previousCount && recordsByKey.size < expectedTotal) {
      return {
        error: `核桃 OJ 第 ${currentPage} 页没有新增成绩，只能读取 ${recordsByKey.size} / ${expectedTotal} 条。已有成绩未更新，可用题单页的「导出实时题单完成情况」下载 Excel 后导入。`,
      };
    }
    currentPage++;
  } while (recordsByKey.size < expectedTotal);

  if (recordsByKey.size !== expectedTotal) return { error: '实际拉取条数和核桃 OJ 显示的总数不一致，请重试。' };
  if (!recordsByKey.size) return { error: '这份题单暂无学员成绩。' };
  if (!problemsById.size) return { error: '这份题单暂无逐题成绩。' };

  const problems = [...problemsById.values()];
  const records = [...recordsByKey.values()].map(({ byProblem, ...student }) => ({
    ...student,
    scores: problems.map(({ id }) => byProblem.get(id)?.score ?? null),
    cheats: problems.map(({ id }) => byProblem.get(id)?.cheat ?? false),
  }));
  return { raw: { problems, records } };
}
