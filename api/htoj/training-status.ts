import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchHtojTrainingStatus } from '../../lib/htojProxy.js';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (data: unknown) => void;
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: VercelRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return {};
      }
    }
    return req.body;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  const MAX_BYTES = 4 * 1024 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BYTES) {
      throw new Error('payload_too_large');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { ok: false, code: 'method_not_allowed', message: '仅支持 POST 请求。' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const result = await fetchHtojTrainingStatus(body);
    sendJson(res, result.statusCode, result.body);
  } catch (err) {
    if (err instanceof Error && err.message === 'payload_too_large') {
      sendJson(res, 413, { ok: false, code: 'payload_too_large', message: '请求体过大。' });
      return;
    }
    sendJson(res, 400, { ok: false, code: 'invalid_json', message: '请求参数格式无效。' });
  }
}
