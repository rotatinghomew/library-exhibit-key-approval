// 资源端分别识别的动作（见 exchange.md）：
// summary 修改公开摘要，credit 更改课程署名，delegate 把编辑权转给另一位讲师。
export const KNOWN_ACTIONS = ['summary', 'credit', 'delegate'];

export class BoardError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'BoardError';
  }
}

// 展板：课程事实、维护授权申请（requests）与后续资源事实（changes）。
// owner 是真正归属机构，label 只是出稿显示名称；engagement 单独标识一次讲师任用。
export function createBoard(data, registry) {
  const requests = new Map();
  const changes = [...(data.changes ?? [])].sort((a, b) => a.time - b.time);
  // 授权启用后实际改动的课程内容。
  const content = {summary: '', credit: null, maintainers: []};

  function addRequest({id, engagement, actions}) {
    if (requests.has(id)) throw new BoardError(`申请 ${id} 已存在`);
    const e = registry.engagement(engagement);
    if (!e) throw new BoardError(`任用 ${engagement} 未在登记资料中`);
    if (!Array.isArray(actions) || actions.length === 0) {
      throw new BoardError('申请至少要覆盖一个操作');
    }
    for (const action of actions) {
      if (!KNOWN_ACTIONS.includes(action)) throw new BoardError(`资源端不识别动作 ${action}`);
    }
    if (new Set(actions).size !== actions.length) throw new BoardError('申请内动作重复');
    // 申请所据任用在提交时固定，之后不因显示名或归属变化而改写。
    const request = {
      id,
      engagement,
      actions: [...actions],
      instructor: e.instructor,
      institution: e.institution,
    };
    requests.set(id, request);
    return request;
  }

  for (const r of data.requests ?? []) addRequest(r);

  // 资源端在编辑请求到来时看当前登记：owner / 当前任用 / 出稿显示名都是随时间推进的事实。
  function stateAt(time = Infinity) {
    const state = {owner: data.owner, label: data.label, engagement: null};
    for (const change of changes) {
      if (change.time > time) break;
      if (change.owner !== undefined) state.owner = change.owner;
      if (change.label !== undefined) state.label = change.label;
      if (change.engagement !== undefined) state.engagement = change.engagement;
    }
    return state;
  }

  return {
    id: data.course,
    content,
    requests,
    changes,
    addRequest,
    stateAt,
    request: (id) => requests.get(id) ?? null,
  };
}
