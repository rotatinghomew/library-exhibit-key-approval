import {createHash, generateKeyPairSync, sign as nodeSign} from 'node:crypto';

// 测试用软认证器：自带 ES256 密钥对，公钥可登记进 registry，私钥不出测试进程。
export function createSoftAuthenticator({
  credentialId,
  rpId = 'exhibit.invalid',
  origin = 'https://exhibit.invalid',
}) {
  const {privateKey, publicKey} = generateKeyPairSync('ec', {namedCurve: 'P-256'});
  const publicKeyPem = publicKey.export({type: 'spki', format: 'pem'});
  let counter = 0;

  return {
    credentialId,
    publicKeyPem,
    // 对挑战文本签名，产出与交换样本同形的 assertion。overrides 用于构造异常场景。
    signAssertion(challenge, overrides = {}) {
      counter += 1;
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: Buffer.from(challenge, 'utf8').toString('base64url'),
          origin,
          crossOrigin: false,
          ...(overrides.clientData ?? {}),
        }),
        'utf8',
      );
      const authenticatorData = Buffer.concat([
        createHash('sha256')
          .update(overrides.rpId ?? rpId)
          .digest(),
        Buffer.from([overrides.flags ?? 0x05]),
        Buffer.alloc(4),
      ]);
      authenticatorData.writeUInt32BE(overrides.signCount ?? counter, 33);
      const signed = Buffer.concat([
        authenticatorData,
        createHash('sha256').update(clientDataJSON).digest(),
      ]);
      return {
        id: credentialId,
        type: 'public-key',
        clientDataJSON: clientDataJSON.toString('base64url'),
        authenticatorData: authenticatorData.toString('base64url'),
        signature: nodeSign('sha256', signed, privateKey).toString('base64url'),
      };
    },
  };
}
