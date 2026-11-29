# 数字展板维护权签认

展板维护人与合作方审核操作的本地交换资料，以及按[交换契约](exchange.md)实现的签认与授权系统。

## 在本机读取资料

使用 Node.js 22 和 npm。没有第三方依赖。

```sh
npm ci --offline --no-audit
npm run sources
npm test
```

`npm run sources` 列出合成交换资料，后接文件名可查看完整内容。资料字段的含义见 [交换契约](exchange.md)。

## 运行系统

```sh
npm test     # 全部场景测试（含交换资料校验）
npm run demo # 端到端演示：签认、组合规则、归属变更、迟到确认
npm start    # HTTP 服务，默认 8080 端口，PORT 环境变量可改
```

## 结构

- `src/webauthn.mjs` — 校验 WebAuthn assertion：challenge、origin、RP ID 哈希、UP/UV 标志位、签名。
- `src/registry.mjs` — 登记资料：参与人、公钥、机构范围（institution）与资源类别（scope 动作）。
- `src/board.mjs` — 展板事实：课程、维护授权申请、后续资源事实；`stateAt(time)` 给出当时的当前登记。
- `src/desk.mjs` — 签认台：生成挑战、接收确认、记录决定。挑战绑定申请号与动作子集
  （全覆盖为 `desk_challenge-<申请号>`，部分批准追加子集摘要），同一次签认不能挪作他用。
- `src/grants.mjs` — 有效决定与授权判定：只改出稿显示名不影响权利；课程划走或任用期离开则旧签认失效；
  credit 与 delegate 等组合权利必须同属一次有效确认，不同决定不能拼成联合范围。
- `src/resource.mjs` — 资源端：编辑请求到来时看当前登记，判定通过才启用授权、落实改动。
- `src/views.mjs` — 资源所有方视图（当时确认的内容与真正启用的范围）与讲师门户
  （还能做哪些操作、哪部分需要当前维护负责人另行签认）。
- `src/server.mjs` — HTTP 接口；`src/system.mjs` — 模块组合入口。

## 行为要点

- 申请覆盖多个可独立批准的操作；单次批准没包完时，已确认且可独立执行的操作先生效。
- 确认是事实记录：目录登记新任用后迟到的旧确认仍被记录在原任用名下（不归入新任用），
  但是否生效由资源端在使用时按当前登记判定，双方可各自查询保留哪些授权。
- 审核后的现场勘误以新的确认取代同一申请的旧决定，原确认内容保留可查。
- 签名计数器防重放；签认人必须属于申请机构且登记范围覆盖所确认的动作。

## HTTP 接口

- `POST /requests` — 提交维护授权申请 `{id, engagement, actions}`。
- `GET /requests/:id/challenge?actions=…` — 为确认生成挑战（缺省覆盖申请全部动作）。
- `POST /requests/:id/confirmations` — 提交签认 `{actions?, assertion}`。
- `POST /edits` — 资源端编辑 `{instructor, actions, patch?, time?}`。
- `GET /authorization?time=…` — 资源所有方视图。
- `GET /portal/:instructor?time=…` — 讲师门户。
- `GET /state`、`GET /requests` — 当前登记状态与申请列表。
