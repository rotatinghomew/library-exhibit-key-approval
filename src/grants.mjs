// 必须同属一次经确认的任用才能组合使用的权利（exchange.md：
// 组合操作要求 credit 和 delegate 都来自同一次有效任用和确认）。
export const COUPLED_GROUPS = [['credit', 'delegate']];

// 当前仍然有效的决定：未被勘误取代，且决定所据任用与当前登记相符。
// 只改出稿显示名（label）不影响；课程划给另一机构或任用期离开则旧签认失效。
export function effectiveDecisions(board, desk, time) {
  const state = board.stateAt(time);
  return desk.decisions.filter((d) => {
    if (desk.currentDecision(d.requestId) !== d) return false; // 已被勘误取代
    if (d.institution !== state.owner) return false; // 课程已划给另一合作机构
    if (state.engagement !== null && d.engagement !== state.engagement) return false; // 申请所据任用已不是当前任用
    return true;
  });
}

// 某讲师当前每个动作分别被哪些有效决定覆盖。
export function grantsFor(board, desk, instructor, time) {
  const byAction = new Map();
  for (const d of effectiveDecisions(board, desk, time)) {
    if (d.instructor !== instructor) continue;
    for (const action of d.actions) {
      if (!byAction.has(action)) byAction.set(action, []);
      byAction.get(action).push(d);
    }
  }
  return byAction;
}

// 编辑请求到来时的授权判定。actions 中的每个动作都需被有效决定覆盖；
// 涉及组合权利时，这些动作必须同在一次有效确认里，不能把不同决定拼成
// 一个没有任何授权人实际确认过的联合范围。
export function authorize(board, desk, {instructor, actions, time}) {
  if (!Array.isArray(actions) || actions.length === 0) {
    return {ok: false, reason: '没有请求任何操作', missing: []};
  }
  const effective = effectiveDecisions(board, desk, time).filter((d) => d.instructor === instructor);
  const missing = actions.filter((a) => !effective.some((d) => d.actions.includes(a)));
  if (missing.length > 0) {
    return {ok: false, reason: '缺少仍然有效的确认', missing};
  }
  for (const group of COUPLED_GROUPS) {
    const needed = group.filter((g) => actions.includes(g));
    if (needed.length < 2) continue;
    const together = effective.some((d) => needed.every((n) => d.actions.includes(n)));
    if (!together) {
      return {
        ok: false,
        reason: `组合操作 ${needed.join(' + ')} 必须来自同一次有效任用和确认`,
        missing: needed,
      };
    }
  }
  const used = effective.filter((d) => d.actions.some((a) => actions.includes(a)));
  return {ok: true, decisions: used};
}
