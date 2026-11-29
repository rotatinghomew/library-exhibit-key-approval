import {KNOWN_ACTIONS} from './board.mjs';
import {effectiveDecisions, grantsFor} from './grants.mjs';

// 决定在当前登记下的状态：enabled 真正启用；superseded 被勘误取代；
// lapsed-owner 课程已划给另一机构；lapsed-engagement 申请所据任用已不是当前任用。
export function decisionStatus(board, desk, decision, time) {
  const state = board.stateAt(time);
  if (desk.currentDecision(decision.requestId) !== decision) return 'superseded';
  if (decision.institution !== state.owner) return 'lapsed-owner';
  if (state.engagement !== null && decision.engagement !== state.engagement) {
    return 'lapsed-engagement';
  }
  return 'enabled';
}

// 资源所有方视图：当时确认的内容（含被取代、已失效的）与真正启用的范围。
export function ownerView({board, desk, time}) {
  const state = board.stateAt(time);
  const confirmed = desk.decisions.map((d) => ({...d, status: decisionStatus(board, desk, d, time)}));
  const enabled = {};
  for (const d of effectiveDecisions(board, desk, time)) {
    enabled[d.instructor] ??= [];
    enabled[d.instructor].push(...d.actions);
  }
  for (const instructor of Object.keys(enabled)) {
    enabled[instructor] = [...new Set(enabled[instructor])].sort();
  }
  return {course: board.id, state, content: board.content, confirmed, enabled};
}

// 讲师登录入口视图：还能做哪些操作；哪部分需要当前维护负责人另行签认；
// 历史确认各自因何保留或失效，旧反馈不会被归在新任用上。
export function instructorPortal({registry, board, desk, instructor, time}) {
  const state = board.stateAt(time);
  const grants = grantsFor(board, desk, instructor, time);

  const available = {};
  for (const action of KNOWN_ACTIONS) available[action] = grants.has(action);

  const needsConfirmation = KNOWN_ACTIONS.filter((a) => !grants.has(a)).map((action) => {
    const confirmers = registry.confirmersFor(state.owner, action).map((a) => a.person);
    return {
      action,
      institution: state.owner,
      confirmers,
      note:
        confirmers.length === 0
          ? `机构 ${state.owner} 尚未登记范围覆盖 ${action} 的维护负责人`
          : `需要 ${state.owner} 的维护负责人另行签认`,
    };
  });

  const history = desk.decisions
    .filter((d) => d.instructor === instructor)
    .map((d) => ({...d, status: decisionStatus(board, desk, d, time)}));

  return {instructor, course: board.id, state, available, needsConfirmation, history};
}
