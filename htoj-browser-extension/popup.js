import { readTrainingProgress } from './training.js';

const htojHosts = ['htoj.com.cn', 'www.htoj.com.cn'];
const statusText = document.querySelector('#status');
const form = document.querySelector('#transfer');
const trainingSelect = document.querySelector('#training');
const syncButton = document.querySelector('#sync');

function findTraining(tab) {
  if (!tab.url) return null;
  const url = new URL(tab.url);
  const tid = url.searchParams.get('tid');
  if (
    url.protocol !== 'https:' ||
    !htojHosts.includes(url.hostname) ||
    !/\/admin\/training\/status\/?$/.test(url.pathname) ||
    !/^\d{4,24}$/.test(tid ?? '')
  ) return null;
  return { tid, tabId: tab.id, label: tab.title || url.pathname };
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
      const training = trainings.get(tid);
      if (!training?.tabId) throw new Error('请选择题单。');
      let result;
      try {
        [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: training.tabId },
          world: 'MAIN',
          func: readTrainingProgress,
          args: [tid],
        });
      } catch {
        throw new Error('无法读取所选题单页。请确认标签页仍然打开，并刷新扩展后重试。');
      }
      if (!result?.raw) throw new Error(result?.error || '核桃 OJ 页面未返回成绩。');
      const [delivery] = await chrome.scripting.executeScript({
        target: { tabId: dashboard.id },
        func: (origin, requestId, tid, raw) => {
          if (location.origin !== origin) return false;
          const request = document.querySelector('[data-teach-htoj-request]');
          if (request?.getAttribute('data-teach-htoj-request') !== requestId) return false;
          window.postMessage({ type: 'teach:htoj-browser-result', requestId, tid, raw }, origin);
          return true;
        },
        args: [dashboardOrigin, requestId, tid, result.raw],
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
