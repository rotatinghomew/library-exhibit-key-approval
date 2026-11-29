import {createHash, verify as nodeVerify} from 'node:crypto';

export class WebAuthnError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'WebAuthnError';
  }
}

const bytes = (value) => (Buffer.isBuffer(value) ? value : Buffer.from(value, 'base64url'));

// clientDataJSON 中的 challenge 是原始挑战字节的 base64url 编码（见 exchange.md）。
export const encodeChallenge = (challenge) =>
  (Buffer.isBuffer(challenge) ? challenge : Buffer.from(challenge, 'utf8')).toString('base64url');

// 校验一次 WebAuthn assertion。expectedChallenge 为原始挑战文本；
// origin、RP ID 哈希、UP/UV 标志位与签名全部核对，任一不符即拒绝。
export function verifyAssertion({
  publicKey,
  assertion,
  expectedChallenge,
  expectedOrigin,
  rpId,
  requireUserVerification = true,
}) {
  const clientDataBytes = bytes(assertion.clientDataJSON);
  const authenticatorData = bytes(assertion.authenticatorData);
  const signature = bytes(assertion.signature);

  let clientData;
  try {
    clientData = JSON.parse(clientDataBytes.toString('utf8'));
  } catch {
    throw new WebAuthnError('clientDataJSON 不是有效 JSON');
  }
  if (clientData.type !== 'webauthn.get') {
    throw new WebAuthnError(`客户端类型应为 webauthn.get，实际为 ${clientData.type}`);
  }
  if (clientData.challenge !== encodeChallenge(expectedChallenge)) {
    throw new WebAuthnError('challenge 与本次承诺不符');
  }
  const origins = Array.isArray(expectedOrigin) ? expectedOrigin : [expectedOrigin];
  if (!origins.includes(clientData.origin)) {
    throw new WebAuthnError(`origin 与登记不符：${clientData.origin}`);
  }
  if (authenticatorData.length < 37) {
    throw new WebAuthnError('authenticatorData 过短');
  }
  const rpIdHash = createHash('sha256').update(rpId).digest();
  if (!authenticatorData.subarray(0, 32).equals(rpIdHash)) {
    throw new WebAuthnError('RP ID 哈希不符');
  }
  const flags = authenticatorData[32];
  if ((flags & 0x01) === 0) throw new WebAuthnError('缺少用户在场标志 UP');
  if (requireUserVerification && (flags & 0x04) === 0) {
    throw new WebAuthnError('缺少用户验证标志 UV');
  }
  const signCount = authenticatorData.readUInt32BE(33);
  const signed = Buffer.concat([authenticatorData, createHash('sha256').update(clientDataBytes).digest()]);
  if (!nodeVerify('sha256', signed, publicKey, signature)) {
    throw new WebAuthnError('签名验证失败');
  }
  return {clientData, signCount};
}
