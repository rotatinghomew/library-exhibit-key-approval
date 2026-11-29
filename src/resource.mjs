import {authorize} from './grants.mjs';

// 资源端：编辑请求到来时看当前登记做授权判定，判定通过才启用授权、落实改动。
export function createResourceServer({board, desk}) {
  const audit = [];

  function applyEdit({instructor, actions, patch = {}, time}) {
    const verdict = authorize(board, desk, {instructor, actions, time});
    if (!verdict.ok) {
      audit.push({outcome: 'denied', instructor, actions: [...actions], reason: verdict.reason});
      return verdict;
    }
    if (actions.includes('summary') && patch.summary !== undefined) {
      board.content.summary = patch.summary;
    }
    if (actions.includes('credit') && patch.credit !== undefined) {
      board.content.credit = patch.credit;
    }
    if (actions.includes('delegate') && patch.delegate !== undefined) {
      if (!board.content.maintainers.includes(patch.delegate)) {
        board.content.maintainers.push(patch.delegate);
      }
    }
    audit.push({
      outcome: 'applied',
      instructor,
      actions: [...actions],
      decisions: verdict.decisions.map((d) => d.seq),
    });
    return verdict;
  }

  return {applyEdit, audit};
}
