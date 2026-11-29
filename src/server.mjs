import {createServer} from 'node:http';
import {loadSystem} from './system.mjs';

// 数字展板维护权签认的 HTTP 接口。单课程展板，资料来自 data/ 交换文件。
const system = await loadSystem();
const {board, desk, resource} = system;

const json = (res, status, value) => {
  res.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  res.end(JSON.stringify(value, null, 2) + '\n');
};

const readBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

const known = ['DeskError', 'BoardError', 'WebAuthnError'];
const handle = (fn) => async (req, res, params) => {
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    json(res, 200, await fn(body, params, req.url ? new URL(req.url, 'http://localhost') : null));
  } catch (error) {
    const status = known.includes(error.name) ? 400 : 500;
    json(res, status, {error: error.name, reason: error.message});
  }
};

const routes = [
  // 当前登记状态与已启用的课程内容
  ['GET', /^\/state$/, () => ({state: board.stateAt(), content: board.content})],
  // 提交维护授权申请：{id, engagement, actions}
  ['POST', /^\/requests$/, (body) => board.addRequest(body)],
  ['GET', /^\/requests$/, () => [...board.requests.values()]],
  // 为确认生成挑战：/requests/edit-8/challenge 或 ?actions=summary
  ['GET', /^\/requests\/(?<id>[^/]+)\/challenge$/, (_body, {id}, url) => ({
    challenge: desk.challengeForRequest(id, url.searchParams.get('actions')?.split(',')),
  })],
  // 提交 WebAuthn 签认：{actions?, assertion}
  ['POST', /^\/requests\/(?<id>[^/]+)\/confirmations$/, (body, {id}) =>
    desk.submitConfirmation({requestId: id, actions: body.actions, assertion: body.assertion})],
  // 资源端编辑：{instructor, actions, patch?, time?}
  ['POST', /^\/edits$/, (body) => resource.applyEdit(body)],
  // 资源所有方：当时确认的内容与真正启用的范围
  ['GET', /^\/authorization$/, (_body, _params, url) =>
    system.ownerView(url.searchParams.has('time') ? Number(url.searchParams.get('time')) : undefined)],
  // 讲师登录入口：还能做哪些操作、哪部分需要当前维护负责人另行签认
  ['GET', /^\/portal\/(?<instructor>[^/]+)$/, (_body, {instructor}, url) =>
    system.portal(instructor, url.searchParams.has('time') ? Number(url.searchParams.get('time')) : undefined)],
];

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  for (const [method, pattern, fn] of routes) {
    const match = method === req.method && pattern.exec(path);
    if (match) return handle(fn)(req, res, match.groups ?? {});
  }
  json(res, 404, {error: 'NotFound', reason: path});
});

const port = Number(process.env.PORT ?? 8080);
server.listen(port, () => {
  process.stdout.write(`展板维护权签认服务已启动：http://localhost:${port}\n`);
});
