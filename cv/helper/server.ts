/**
 * The tracking helper: does the heavy work on this computer for the Quadball Reference site
 * open in this computer's browser.
 *
 * It only listens on this machine, and only answers pages from the sites listed below, so
 * another website open in the same browser can't use it.
 */
import { createServer, type IncomingMessage } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { checkRequest, getResult, getTracks, Queue } from './jobs';

const PORT = Number(process.env.PORT) || 4477;
const SITES = new Set([
  'https://ai-studio-applet-webapp-742af.web.app',
  'https://ai-studio-applet-webapp-742af.firebaseapp.com',
  'http://localhost:3000',
  ...(process.env.ALLOW_SITE ? [process.env.ALLOW_SITE] : []),
]);
const queue = new Queue();

// A job file dropped on start.cmd: run it, leave the results beside it, done.
const jobFile = process.argv[2];
if (jobFile) {
  const requests = [JSON.parse(readFileSync(jobFile, 'utf8'))].flat().map(checkRequest);
  await queue.run(requests);
  const results = requests.map(r => getResult(r.videoId)).filter(Boolean), out = jobFile.replace(/(\.json)?$/i, '-results.json');
  if (!results.length) { console.error('Nothing finished, so there are no results to save.'); process.exit(1); }
  writeFileSync(out, JSON.stringify(results, null, 1));
  console.log(`Results saved to ${out}\nLoad that file from the game's page on the site.`);
  process.exit(0);
}

async function body(req: IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const part of req) { text += part; if (text.length > 200_000) throw new Error('Too big'); }
  return JSON.parse(text);
}

createServer(async (req, res) => {
  const origin = req.headers.origin ?? '';
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  // A made-up domain pointed at 127.0.0.1 arrives with its own name in Host.
  if (!SITES.has(origin) || !['localhost', '127.0.0.1'].includes(host)) { res.writeHead(403).end(); return; }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600',
    }).end();
    return;
  }
  const send = (status: number, value: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
  const [, what, id, part] = new URL(req.url ?? '/', 'http://localhost').pathname.split('/');
  try {
    if (req.method === 'GET' && what === 'status') return send(200, { helper: 1, jobs: queue.jobs });
    if (req.method === 'POST' && what === 'jobs') {
      const sent = await body(req);
      return send(200, (Array.isArray(sent) ? sent : [sent]).map(checkRequest).map(r => queue.add(r)));
    }
    if (req.method === 'DELETE' && what === 'jobs' && id) { queue.cancel(id); return send(200, {}); }
    const found = req.method !== 'GET' ? null : what === 'results' ? getResult(id) : what === 'tracks' ? getTracks(id, Number(part)) : null;
    return found ? send(200, found) : send(404, { error: 'Nothing here for that game yet.' });
  } catch (error) {
    return send(400, { error: error instanceof Error ? error.message : 'Bad request' });
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Tracking helper is running. Leave this window open and go back to the site.\n  http://localhost:${PORT}`);
}).on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? 'The helper is already running in another window.' : e.message);
  process.exit(1);
});
