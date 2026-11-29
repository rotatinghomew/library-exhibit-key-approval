import {readSource} from '../support/sources.mjs';
import {loadSystem} from '../src/system.mjs';
import {createSoftAuthenticator} from '../test/helpers/softauth.mjs';

// 端到端走一遍交换契约：签认、部分批准、组合规则、归属变更、迟到确认与新依据。
const registration = await readSource('registration');
const boards = await readSource('boards');

// 演示用的 brook 管理员（真实场景由对方机构登记自己的通行密钥）。
const oma = createSoftAuthenticator({credentialId: 'webauthn-demo-oma'});
registration.admins.push({
  person: 'oma',
  institution: 'brook',
  credential_id: oma.credentialId,
  scope: ['summary', 'credit', 'delegate'],
  public_key: oma.publicKeyPem,
});

const system = await loadSystem({registration, boards});
const show = (title, value) => process.stdout.write(`\n=== ${title} ===\n${JSON.stringify(value, null, 2)}\n`);

// 1. 合作方管理员 ning 的通行密钥签认 edit-8（summary+credit，任用 e58）。
const decision = system.desk.submitConfirmation({requestId: 'edit-8', assertion: await readSource('assertion')});
show('edit-8 的确认决定', decision);

// 2. 显示名改成「冬季观星」后（time 14），维护权不受影响；delegate 未确认仍不可用。
show('time 16 改摘要', system.resource.applyEdit({instructor: 'lei', actions: ['summary'], patch: {summary: '冬季观星新摘要'}, time: 16}));
show('time 16 尝试转出编辑权', system.resource.applyEdit({instructor: 'lei', actions: ['delegate'], patch: {delegate: 'sam'}, time: 16}));

// 3. time 18 课程划给 brook 并登记新任用 e59：旧签认失效。
show('time 19 旧签认改摘要', system.resource.applyEdit({instructor: 'lei', actions: ['summary'], patch: {summary: 'x'}, time: 19}));

// 4. 新任用下的 edit-10 由 brook 管理员 oma 签认，成为新的办理依据。
system.desk.submitConfirmation({requestId: 'edit-10', assertion: oma.signAssertion('desk_challenge-edit-10')});
show('time 19 组合改署名并转出编辑权', system.resource.applyEdit({
  instructor: 'lei',
  actions: ['credit', 'delegate'],
  patch: {credit: 'lei', delegate: 'sam'},
  time: 19,
}));

show('资源所有方视图（time 19）', system.ownerView(19));
show('讲师门户（lei, time 19）', system.portal('lei', 19));
