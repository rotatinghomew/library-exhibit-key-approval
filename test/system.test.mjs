import test from 'node:test';
import assert from 'node:assert/strict';
import {readSource} from '../support/sources.mjs';
import {loadSystem} from '../src/system.mjs';
import {createSoftAuthenticator} from './helpers/softauth.mjs';

// 在种子登记资料上追加测试管理员：oma 代表 brook（全范围），
// pip 代表 ridge 但范围只有 summary，gail 代表 ridge（全范围）。
async function makeSystem() {
  const registration = await readSource('registration');
  const boards = await readSource('boards');
  const oma = createSoftAuthenticator({credentialId: 'webauthn-test-oma'});
  const pip = createSoftAuthenticator({credentialId: 'webauthn-test-pip'});
  const gail = createSoftAuthenticator({credentialId: 'webauthn-test-gail'});
  registration.admins.push(
    {person: 'oma', institution: 'brook', credential_id: oma.credentialId, scope: ['summary', 'credit', 'delegate'], public_key: oma.publicKeyPem},
    {person: 'pip', institution: 'ridge', credential_id: pip.credentialId, scope: ['summary'], public_key: pip.publicKeyPem},
    {person: 'gail', institution: 'ridge', credential_id: gail.credentialId, scope: ['summary', 'credit', 'delegate'], public_key: gail.publicKeyPem},
  );
  const system = await loadSystem({registration, boards});
  return {system, oma, pip, gail};
}

const seedConfirmation = async (system) =>
  system.desk.submitConfirmation({requestId: 'edit-8', assertion: await readSource('assertion')});

test('种子 assertion 签认 edit-8：summary 与 credit 生效，delegate 未生效', async () => {
  const {system} = await makeSystem();
  const decision = await seedConfirmation(system);
  assert.equal(decision.admin, 'ning');
  assert.equal(decision.engagement, 'e58');
  assert.deepEqual(decision.actions, ['summary', 'credit']);

  const ok = system.resource.applyEdit({instructor: 'lei', actions: ['summary'], patch: {summary: '冬季新摘要'}, time: 16});
  assert.equal(ok.ok, true);
  assert.equal(system.board.content.summary, '冬季新摘要');

  const denied = system.resource.applyEdit({instructor: 'lei', actions: ['delegate'], patch: {delegate: 'sam'}, time: 16});
  assert.equal(denied.ok, false);
  assert.deepEqual(denied.missing, ['delegate']);
  assert.deepEqual(system.board.content.maintainers, []);
});

test('只更改出稿显示名称不失去已获准的维护权', async () => {
  const {system} = await makeSystem();
  await seedConfirmation(system);
  assert.equal(system.board.stateAt(13).label, '夜空课');
  assert.equal(system.board.stateAt(16).label, '冬季观星'); // time 14 的变更只改 label
  for (const time of [13, 16]) {
    const verdict = system.resource.applyEdit({instructor: 'lei', actions: ['credit'], patch: {credit: 'lei'}, time});
    assert.equal(verdict.ok, true, `time=${time}`);
  }
});

test('挑战绑定承诺：challenge 指向别的申请或动作子集即拒绝', async () => {
  const {system, gail} = await makeSystem();
  // 签的是 edit-9 的挑战，却提交给 edit-8
  const foreign = gail.signAssertion('desk_challenge-edit-9');
  assert.throws(() => system.desk.submitConfirmation({requestId: 'edit-8', assertion: foreign}), /challenge/);
  // 签的是部分动作的挑战，却声称确认全部动作
  const subsetChallenge = system.desk.challengeForRequest('edit-8', ['summary']);
  const subset = gail.signAssertion(subsetChallenge);
  assert.throws(() => system.desk.submitConfirmation({requestId: 'edit-8', assertion: subset}), /challenge/);
  // origin 与 RP 不符同样拒绝
  const badOrigin = gail.signAssertion('desk_challenge-edit-8', {clientData: {origin: 'https://evil.invalid'}});
  assert.throws(() => system.desk.submitConfirmation({requestId: 'edit-8', assertion: badOrigin}), /origin/);
  const badRp = gail.signAssertion('desk_challenge-edit-8', {rpId: 'other.invalid'});
  assert.throws(() => system.desk.submitConfirmation({requestId: 'edit-8', assertion: badRp}), /RP ID/);
});

test('部分批准：单次批准没包完，已确认且可独立执行的操作生效', async () => {
  const {system, pip} = await makeSystem();
  system.board.addRequest({id: 'edit-11', engagement: 'e58', actions: ['summary', 'credit', 'delegate']});
  const challenge = system.desk.challengeForRequest('edit-11', ['summary']);
  const decision = system.desk.submitConfirmation({
    requestId: 'edit-11',
    actions: ['summary'],
    assertion: pip.signAssertion(challenge),
  });
  assert.deepEqual(decision.actions, ['summary']);
  assert.equal(system.resource.applyEdit({instructor: 'lei', actions: ['summary'], patch: {summary: 'x'}, time: 16}).ok, true);
  const denied = system.resource.applyEdit({instructor: 'lei', actions: ['credit'], patch: {credit: 'x'}, time: 16});
  assert.equal(denied.ok, false);
});

test('组合权利：credit 与 delegate 必须同属一次有效确认，不能拼合不同决定', async () => {
  const {system, gail} = await makeSystem();
  await seedConfirmation(system); // edit-8：summary+credit（一次确认）
  system.desk.submitConfirmation({requestId: 'edit-9', assertion: gail.signAssertion('desk_challenge-edit-9')}); // delegate（另一次确认）

  // 两个动作各自都有有效决定，但没有任何一次确认同时覆盖它们
  const combined = system.resource.applyEdit({
    instructor: 'lei',
    actions: ['credit', 'delegate'],
    patch: {credit: 'lei', delegate: 'sam'},
    time: 16,
  });
  assert.equal(combined.ok, false);
  assert.match(combined.reason, /同一次有效任用和确认/);

  // 另一申请把两者放进同一次确认，可以作为新的办理依据
  system.board.addRequest({id: 'edit-12', engagement: 'e58', actions: ['credit', 'delegate']});
  system.desk.submitConfirmation({requestId: 'edit-12', assertion: gail.signAssertion('desk_challenge-edit-12')});
  const together = system.resource.applyEdit({
    instructor: 'lei',
    actions: ['credit', 'delegate'],
    patch: {credit: 'lei', delegate: 'sam'},
    time: 16,
  });
  assert.equal(together.ok, true);
  assert.deepEqual(system.board.content.maintainers, ['sam']);
});

test('课程划给另一机构后旧签认失效，迟到的旧确认也不归入新任用', async () => {
  const {system, gail} = await makeSystem();
  await seedConfirmation(system);
  // time 18：owner 改为 brook，目录登记新任用 e59
  const denied = system.resource.applyEdit({instructor: 'lei', actions: ['summary'], patch: {summary: 'y'}, time: 19});
  assert.equal(denied.ok, false);

  // 旧申请 edit-9（e58）此刻才发来确认：密码学上合法，记录在 e58 名下，但不生效
  const late = system.desk.submitConfirmation({requestId: 'edit-9', assertion: gail.signAssertion('desk_challenge-edit-9')});
  assert.equal(late.engagement, 'e58');
  const view = system.ownerView(19);
  const statuses = Object.fromEntries(view.confirmed.map((d) => [d.requestId, d.status]));
  assert.deepEqual(statuses, {'edit-8': 'lapsed-owner', 'edit-9': 'lapsed-owner'});
  assert.deepEqual(view.enabled, {}); // 没有任何授权真正启用

  // 双方各自判定：讲师门户显示全部不可用，需 brook 的维护负责人另行签认
  const portal = system.portal('lei', 19);
  assert.deepEqual(portal.available, {summary: false, credit: false, delegate: false});
  assert.ok(portal.needsConfirmation.every((n) => n.institution === 'brook'));
  assert.ok(portal.needsConfirmation.every((n) => n.confirmers.includes('oma')));
  assert.ok(portal.history.every((d) => d.engagement === 'e58' && d.status.startsWith('lapsed')));
});

test('新任用下的申请经当前机构签认后成为新的办理依据', async () => {
  const {system, oma, gail} = await makeSystem();
  await seedConfirmation(system);
  // 未登记的通行密钥直接拒绝
  const stranger = createSoftAuthenticator({credentialId: 'webauthn-stranger'});
  assert.throws(
    () => system.desk.submitConfirmation({requestId: 'edit-10', assertion: stranger.signAssertion('desk_challenge-edit-10')}),
    /未在登记资料/,
  );
  // edit-10 所据任用 e59 属于 brook，ridge 的管理员不能代表签认
  assert.throws(
    () => system.desk.submitConfirmation({requestId: 'edit-10', assertion: gail.signAssertion('desk_challenge-edit-10')}),
    /不能代表申请机构/,
  );
  // brook 管理员 oma 签认 edit-10（summary+credit+delegate 一次确认）
  const decision = system.desk.submitConfirmation({
    requestId: 'edit-10',
    assertion: oma.signAssertion('desk_challenge-edit-10'),
  });
  assert.equal(decision.engagement, 'e59');
  const combined = system.resource.applyEdit({
    instructor: 'lei',
    actions: ['credit', 'delegate'],
    patch: {credit: 'lei', delegate: 'sam'},
    time: 19,
  });
  assert.equal(combined.ok, true);
  const portal = system.portal('lei', 19);
  assert.deepEqual(portal.available, {summary: true, credit: true, delegate: true});
});

test('登记范围与机构范围：范围外动作与他人机构都不能签认', async () => {
  const {system, pip, oma} = await makeSystem();
  // pip 的登记范围只有 summary，不能确认 delegate
  assert.throws(
    () => system.desk.submitConfirmation({requestId: 'edit-9', assertion: pip.signAssertion('desk_challenge-edit-9')}),
    /登记范围不含动作 delegate/,
  );
  // oma 属于 brook，不能代表 ridge 的申请签认
  assert.throws(
    () => system.desk.submitConfirmation({requestId: 'edit-8', assertion: oma.signAssertion('desk_challenge-edit-8')}),
    /不能代表申请机构/,
  );
});

test('重放与计数器：同一 assertion 不能提交两次', async () => {
  const {system, gail} = await makeSystem();
  const assertion = gail.signAssertion('desk_challenge-edit-9');
  system.desk.submitConfirmation({requestId: 'edit-9', assertion});
  assert.throws(() => system.desk.submitConfirmation({requestId: 'edit-9', assertion}), /重放/);
  // 种子 assertion（计数器 1）同样只能提交一次
  const {system: fresh} = await makeSystem();
  await seedConfirmation(fresh);
  await assert.rejects(seedConfirmation(fresh), /重放/);
});

test('审核后的现场勘误：新的确认取代旧决定，原确认内容仍可查', async () => {
  const {system, gail} = await makeSystem();
  await seedConfirmation(system); // edit-8 原确认：summary+credit
  // 勘误：把 edit-8 的确认范围更正为仅 summary
  const errata = system.desk.submitConfirmation({
    requestId: 'edit-8',
    actions: ['summary'],
    assertion: gail.signAssertion(system.desk.challengeForRequest('edit-8', ['summary'])),
  });
  assert.deepEqual(errata.actions, ['summary']);
  // credit 不再生效，summary 仍生效
  assert.equal(system.resource.applyEdit({instructor: 'lei', actions: ['credit'], patch: {credit: 'x'}, time: 16}).ok, false);
  assert.equal(system.resource.applyEdit({instructor: 'lei', actions: ['summary'], patch: {summary: 'x'}, time: 16}).ok, true);
  // 资源所有方仍能查到当时确认的内容与当前状态
  const view = system.ownerView(16);
  const edit8 = view.confirmed.filter((d) => d.requestId === 'edit-8');
  assert.deepEqual(edit8.map((d) => d.status), ['superseded', 'enabled']);
  assert.deepEqual(view.enabled, {lei: ['summary']});
});

test('资源所有方视图与讲师门户在显示名变更前后一致可用', async () => {
  const {system} = await makeSystem();
  await seedConfirmation(system);
  const before = system.ownerView(13);
  const after = system.ownerView(16);
  assert.deepEqual(before.enabled, {lei: ['credit', 'summary']});
  assert.deepEqual(after.enabled, {lei: ['credit', 'summary']});
  assert.equal(before.state.label, '夜空课');
  assert.equal(after.state.label, '冬季观星');
  const portal = system.portal('lei', 16);
  assert.deepEqual(portal.available, {summary: true, credit: true, delegate: false});
  const need = portal.needsConfirmation.find((n) => n.action === 'delegate');
  assert.deepEqual(need.confirmers.sort(), ['gail', 'ning']); // ridge 范围内可签认 delegate 的维护负责人
});
