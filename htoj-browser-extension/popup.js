const htojHosts = ['htoj.com.cn', 'www.htoj.com.cn', 'api.htoj.com.cn'];
const statusText = document.querySelector('#status');
const form = document.querySelector('#transfer');
const trainingSelect = document.querySelector('#training');
const syncButton = document.querySelector('#sync');

function findTraining(tab) {
  if (!tab.url) return null;
  const url = new URL(tab.url);
  const tid = url.searchParams.get('tid');
  if (url.protocol !== 'https:' || !htojHosts.includes(url.hostname) || !/^\d{4,24}$/.test(tid ?? '')) {
    return null;
  }
  return { tid, label: tab.title || url.pathname };
}

async function fetchTraining(tid) {
  const endpoints = [
    'https://api.htoj.com.cn/cpp/admin/training/status',
    'https://htoj.com.cn/api/cpp/admin/training/status',
    'https://api.htoj.com.cn/api/cpp/admin/training/status',
    'https://htoj.com.cn/cpp/admin/training/status',
  ];
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(`${endpoint}?tid=${tid}`, {
        credentials: 'include',
        redirect: 'error',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3500),
      });
      if (!response.ok) continue;
      const raw = await response.json();
      if (/(?:未登录|登录过期|unauthorized)/i.test(String(raw?.message || raw?.msg || ''))) continue;
      const data = raw?.data ?? raw;
      const hasRows = Array.isArray(data) && data.length > 0 ||
        ['records', 'rows', 'list', 'students', 'users', 'ranklist', 'statusList']
          .some((key) => Array.isArray(data?.[key]) && data[key].length > 0);
      if (hasRows) return raw;
    } catch {
      // A failed host or non-JSON response may still have an alternate official endpoint.
    }
  }
  throw new Error('未拉取到题单成绩。请确认核桃 OJ 已登录，且当前账号有权查看题单成绩。');
}

async function initialize() {
  const [dashboard] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!dashboard?.id || !dashboard.url) throw new Error('请先切回教学看板。');

  const [probe] = await chrome.scripting.executeScript({
    target: { tabId: dashboard.id },
    func: () => {
      const request = document.querySelector('[data-teach-htoj-request]');
      return request?.getAttribute('data-teach-htoj-request') || null;
    },
  });
  const requestId = probe.result;
  if (!requestId) throw new Error('请在教学看板点击「使用当前浏览器登录」后，再打开此扩展。');

  const tabs = await chrome.tabs.query({ url: htojHosts.map((host) => `https://${host}/*`) });
  const trainings = new Map(tabs.map(findTraining).filter(Boolean).map((training) => [training.tid, training]));
  if (!trainings.size) throw new Error('请在同一浏览器打开已登录的核桃 OJ 题单成绩页。');
  for (const training of trainings.values()) {
    trainingSelect.add(new Option(`${training.label} · ${training.tid}`, training.tid));
  }

  const dashboardOrigin = new URL(dashboard.url).origin;
  statusText.textContent = `同步到 ${dashboardOrigin}`;
  form.hidden = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    syncButton.disabled = true;
    statusText.textContent = '正在使用当前登录状态拉取成绩…';
    try {
      const tid = trainingSelect.value;
      if (!trainings.has(tid)) throw new Error('请选择题单。');
      const raw = await fetchTraining(tid);
      const [delivery] = await chrome.scripting.executeScript({
        target: { tabId: dashboard.id },
        func: (origin, requestId, tid, raw) => {
          if (location.origin !== origin) return false;
          const request = document.querySelector('[data-teach-htoj-request]');
          if (request?.getAttribute('data-teach-htoj-request') !== requestId) return false;
          window.postMessage({ type: 'teach:htoj-browser-result', requestId, tid, raw }, origin);
          return true;
        },
        args: [dashboardOrigin, requestId, tid, raw],
      });
      if (!delivery.result) throw new Error('看板的同步请求已结束。请重新发起同步。');
      statusText.textContent = '成绩已交给看板处理，请返回看板查看结果。';
      form.hidden = true;
    } catch (error) {
      statusText.textContent = error.message;
      syncButton.disabled = false;
    }
  });
}

initialize().catch((error) => {
  statusText.textContent = error.message;
});
