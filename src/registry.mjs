// 登记资料：参与人（管理员、讲师）、公钥、机构范围（institution）与资源类别（scope 中的动作）。
// 机构登记范围独立于课程显示名称（见 exchange.md）。
export function createRegistry(registration) {
  const admins = registration.admins.map((a) => ({...a, scope: [...a.scope]}));
  const byCredential = new Map(admins.map((a) => [a.credential_id, a]));
  const engagements = new Map(registration.engagements.map((e) => [e.id, {...e}]));

  return {
    relyingParty: registration.relying_party,
    origin: registration.origin,
    admins,

    adminByCredential: (credentialId) => byCredential.get(credentialId) ?? null,
    engagement: (id) => engagements.get(id) ?? null,
    engagementsOf: (instructor) => [...engagements.values()].filter((e) => e.instructor === instructor),

    // 某机构中登记范围覆盖某动作、有权代表机构签认的人（当前维护负责人候选）。
    confirmersFor(institution, action) {
      return admins.filter((a) => a.institution === institution && a.scope.includes(action));
    },
  };
}
