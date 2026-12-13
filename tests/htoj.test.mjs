import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchHtojTrainingStatus, normalizeHtojJson } from '../lib/htojProxy.ts';

const config = { trainingUrlOrTid: 'https://htoj.com.cn/cpp/admin/training/status?tid=12345' };
const row = { userId: '001', uid: 7, totalScore: 0, problemStatusList: [
  { problemId: 'B', score: 0, cheatTag: 1 }, { problemId: 'A', score: -1 }
] };

test('official endpoint uses original authorization and aligns scores across overlapping pages', async t => {
  const second = { userId: 22, uid: 8, problemStatusList: [
    { problemNo: 'A', score: 100 }, { problemId: 'C', score: 40 }
  ] };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([new URL(url), options]);
    return Response.json({ errCode: 0, data: { total: 2, records: calls.length === 1 ? [row] : [row, second] } });
  });
  const result = await fetchHtojTrainingStatus({ ...config, token: 'test-value' });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(calls.map(([u]) => u.searchParams.get('currentPage')), ['1','2']);
  const [url, options] = calls[0];
  assert.equal(url.origin + url.pathname, 'https://api.htoj.com.cn/api/code-community/api/admin/training/get-training-progress');
  assert.equal(url.searchParams.get('tid'), '12345');
  assert.equal(url.searchParams.get('limit'), '100');
  assert.equal(options.headers.Authorization, 'test-value');
  assert.equal(options.headers['Hetao-Oj-Zone'], 'cpp');
  const { records } = result.body.payload;
  assert.equal(records[0].uid, '001');
  assert.deepEqual(records[0].cheats, [true,false,false]);
  assert.deepEqual(records.map(r => r.scores), [[0,null,null],[null,100,40]]);
});

for (const [name, response, status] of [
  ['login required', {errCode:401, errMsg:'请您先登录！', data:null}, 401],
  ['repeated page', {total:2, records:[row]}, 502],
  ['missing scores', {total:1, records:[{uid:7}]}, 502],
  ['empty', {total:0, records:[]}, 502],
]) {
  test(name + ' never replaces existing scores', async t => {
    const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(response));
    const result = await fetchHtojTrainingStatus(config);
    assert.equal(result.statusCode, status);
    assert.equal(result.body.payload, undefined);
    assert.ok(mock.mock.callCount() <= 2);
  });
}

test('extension payload and custom endpoint retain scores and flags', async t => {
  const raw = { problems:[{id:'P1'}], records:[{uid:'22',scores:[90],cheats:[true]}] };
  const expected = normalizeHtojJson(raw, '12345', config.trainingUrlOrTid);
  t.mock.method(globalThis, 'fetch', async () => Response.json(raw));
  const result = await fetchHtojTrainingStatus({...config, customApiUrl:'https://htoj.com.cn/custom'});
  assert.deepEqual(result.body.payload.records, expected.records);
  assert.deepEqual(expected.records[0].scores,[90]);
  assert.deepEqual(expected.records[0].cheats,[true]);
});

test('distinguish rejected login from missing permission even when HTTP is 200', async t => {
  for (const errCode of [401, 403]) {
    const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ errCode, data: null }));
    const {statusCode, body} = await fetchHtojTrainingStatus({...config, token: 'expired'});
    assert.equal(statusCode, errCode);
    assert.equal(body.code, errCode === 401 ? 'auth_required' : 'permission_denied');
    assert.deepEqual(body.attempts, []);
    mock.mock.restore();
  }
});

test('custom training links retain large IDs and deduplicate file rows', async () => {
  const { parseTrainingLinks, extractTid } = await import('../lib/htojProxy.ts');
  const id = '123456789012345678901234';
  assert.deepEqual(parseTrainingLinks([
    '\uFEFF"' + id + '"',
    'https://htoj.com.cn/cpp/admin/training/status?tid=' + id,
    'https://www.htoj.com.cn/cpp/training/5678',
    'https://htoj.com.cn/cpp/training?id=6789',
    'https://htoj.com.cn.example.org/?tid=6789',
    'abc', ''
  ].join('\r\n')), { ids:[id, '5678', '6789'], invalid:2 });
  for (const bad of ['123', id+'1', 'javascript:alert(1)?tid=5678', 'http://htoj.com.cn/?tid=5678', 'https://htoj.com.cn/?tid=5678x']) {
    assert.equal(extractTid(bad), null);
  }
});
