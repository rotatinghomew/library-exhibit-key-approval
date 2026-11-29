# 交换契约

`registration` 中的机构登记范围独立于课程显示名称。engagement 单独标识一次讲师任用。WebAuthn 样本的 RP ID 为 exhibit.invalid，origin 为 https://exhibit.invalid；采用 ES256 和 base64url。clientDataJSON 保存原始 UTF-8 字节，authenticatorData 和签名也是原始二进制的编码。样本为一次登记公钥后的 assertion，认证器私钥不进仓库。
`boards` 除了课程信息，还含多项申请与后续资源事实。summary、credit、delegate 是资源端分别识别的动作。资料中的组合操作要求 credit 和 delegate 都来自同一次有效任用和确认。label 为出稿显示名称，owner 才是实际机构。
