# 数字展板维护权签认

展板维护人与合作方审核操作的本地交换资料。

## 在本机读取资料

使用 Node.js 22 和 npm。没有第三方依赖。

```sh
npm ci --offline --no-audit
npm run sources
npm test
```

`npm run sources` 列出合成交换资料，后接文件名可查看完整内容。资料字段的含义见 [交换契约](exchange.md)。
