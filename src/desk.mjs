import {createHash} from 'node:crypto';
import {verifyAssertion} from './webauthn.mjs';

export class DeskError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'DeskError';
  }
}

// 承诺内容必须让审核人看清：挑战绑定申请号与本次确认的动作子集。
// 覆盖申请全部动作时用短形式 desk_challenge-<申请号>（与交换样本一致）；
// 部分批准时追加动作子集摘要，同一次签认之后不能被挪用到其他动作或对象。
export function challengeFor(request, actions) {
  const full =
    request.actions.length === actions.length && request.actions.every((a) => actions.includes(a));
  if (full) return `desk_challenge-${request.id}`;
  const digest = createHash('sha256')
    .update(JSON.stringify([...actions].sort()))
    .digest('base64url');
  return `desk_challenge-${request.id}-${digest}`;
}

// 签认台：生成挑战、接收确认、记录决定。确认是事实记录，是否生效由资源端在使用时判定。
export function createDesk({registry, board}) {
  const decisions = [];
  const counters = new Map(); // credentialId -> 已见的最大签名计数器
  let seq = 0;

  function normalizeActions(request, actions) {
    const confirmed = actions ?? [...request.actions];
    if (confirmed.length === 0) throw new DeskError('确认范围为空');
    for (const action of confirmed) {
      if (!request.actions.includes(action)) {
        throw new DeskError(`确认范围超出申请：${action} 不在 ${request.id} 中`);
      }
    }
    if (new Set(confirmed).size !== confirmed.length) throw new DeskError('确认范围有重复动作');
    return confirmed;
  }

  // 为一次确认生成挑战：actions 缺省表示确认申请的全部动作。
  function challengeForRequest(requestId, actions) {
    const request = board.request(requestId);
    if (!request) throw new DeskError(`未知申请 ${requestId}`);
    return challengeFor(request, normalizeActions(request, actions));
  }

  // 提交一次 WebAuthn 签认。返回记录的决定；签认不合法时抛 DeskError/WebAuthnError。
  function submitConfirmation({requestId, actions, assertion}) {
    const request = board.request(requestId);
    if (!request) throw new DeskError(`未知申请 ${requestId}`);
    const confirmed = normalizeActions(request, actions);
    const challenge = challengeFor(request, confirmed);

    const admin = registry.adminByCredential(assertion.id);
    if (!admin) throw new DeskError('通行密钥未在登记资料中');

    const {signCount} = verifyAssertion({
      publicKey: admin.public_key,
      assertion,
      expectedChallenge: challenge,
      expectedOrigin: registry.origin,
      rpId: registry.relyingParty,
    });

    // 必须由有权代表申请机构的人签认，且其登记范围（资源类别）覆盖所确认的每个动作。
    if (admin.institution !== request.institution) {
      throw new DeskError(`签认人 ${admin.person} 不能代表申请机构 ${request.institution}`);
    }
    for (const action of confirmed) {
      if (!admin.scope.includes(action)) {
        throw new DeskError(`签认人 ${admin.person} 的登记范围不含动作 ${action}`);
      }
    }

    const previous = counters.get(assertion.id) ?? 0;
    if (signCount !== 0 && previous !== 0 && signCount <= previous) {
      throw new DeskError('签名计数器未递增，疑似重放');
    }
    counters.set(assertion.id, Math.max(previous, signCount));

    const decision = {
      seq: ++seq,
      requestId,
      engagement: request.engagement,
      instructor: request.instructor,
      institution: request.institution,
      actions: confirmed,
      admin: admin.person,
      credentialId: assertion.id,
      signCount,
      challenge,
    };
    decisions.push(decision);
    return decision;
  }

  // 同一申请的最新一次确认；被勘误取代的旧确认仍保留在 decisions 中供审计。
  function currentDecision(requestId) {
    for (let i = decisions.length - 1; i >= 0; i -= 1) {
      if (decisions[i].requestId === requestId) return decisions[i];
    }
    return null;
  }

  return {decisions, submitConfirmation, challengeForRequest, currentDecision};
}
