# Changelog

本仓库是 [liudapeng0311/dsh-raccoon-work](https://github.com/liudapeng0311/dsh-raccoon-work) 的 fork。
上游基线为 `0.1.2`（2026-09-18，commit `1615e3f`）。

**改动原则**：只补 DSH 内核适配（0.2.x / 0.3.x），不碰业务逻辑。上游的协议实现、令牌轮转/写回、识图判定、
倍率与促销计算、推理档位探测判定一律保持原样——这些是上游 README 里花了大量篇幅论证过的部分，
没有实测依据就不该动。

---

## [0.3.1] — 2026-12-17

0.3.0 实测后的三处修补。

### 改动

- **凭据路径兜底**：`desktopAuthCandidatesFor` 在未设置 `RACCOON_AUTH_FILE` / `BOX_AGENT_CONFIG_DIR` 时，
  除 `~/.box-agent/config/auth.json` 外再兜底 `~/.office-raccoon/agent/config/auth.json`
  （新版桌面端目录，与 `client-identity` 探测的 `%APPDATA%/office-raccoon` 同源）。
  修复正常启动（没有 `BOX_AGENT_CONFIG_DIR`）时设置卡片显示「未登录」的问题。
- **推理等级探测返回体**：`RaccoonProbeService.probe()` 成功时返回 `{ ok: true, validation, efforts }`；
  `/probe` 的 `probe` 动作返回 `{ ok: true, state: 'ok', validation, efforts }`，与
  `RaccoonProbeControl` 的期望一致。此前 host 只回 `{ ok: true }`，输入框「推理等级」检测每次都落进
  「检测未完成 · 点击重试」（设置卡片里的同一操作只查 HTTP 状态，所以看似正常）。
- **思考强度手动开关**：新增插件配置 `reasoningModelIds`（模型 id 列表，`"*"` 表示全部）与
  `reasoningEfforts`（默认 `low / medium / high / xhigh / max`，`off` 永不提供）。网关不校验
  `reasoning_effort`，默认探测仍如实给出「不可校验」并不给下拉；把模型写进 `reasoningModelIds` 后，
  DSH 模型选择器会出现「推理等级」，请求会带对应的 `reasoning_effort`。

### 验证

`tsc` host + client 0 错误；`vitest` 199/199；`tsdown` 构建通过；桌面端真实重启后心跳
`pluginVersion: 0.3.1`、实时目录刷新正常。

---

## [0.3.0] — 2026-12-17

适配 DSH 0.3.0 内核（最新预发布为 `0.3.0-rc.3`，2026-12-16）：旧的范围只到 `<0.3`，
会被 0.3.0 的兼容性校验拒绝；插件在 0.3.0 的 `ResolvedPiAiProviderProfile`、客户端插槽与
设置命名空间上也有需要跟进的接口变化。

### 改动

**1. `package.json` — 兼容范围、依赖世代与清单**

- 所有 `@deepseek-ai/dsh-*` peer 的并集追加 `>=0.3.0-rc.1 <0.4.0-0`（保留 0.2.x 分支）。
  兼容性校验用 `includePrerelease` 判定，`<0.4.0-0` 才能把 0.3.x 的预发布内核一起覆盖。
- `engines.node` 对齐 DSH 0.3.0 的要求：`^24.22.3 || >=26.13.1`。
- `react` peer 放宽为 `^18.2.0 || ^19.3.1`（0.3.0 客户端运行在 React 19 上；0.2.x 线仍是 18）。
  `cordis` / `schemastery` / `pi-ai` 的 peer 下限保持兼容旧线。
- `devDependencies` 升到 `0.3.0-rc.3` 世代：cordis `~4.2.1`、schemastery `~3.20.1`、pi-ai `1.9.0`、
  react `^19.3.1`、`@types/react ~19.3.1`；移除 0.3.0 已删除的
  `@deepseek-ai/dsh-client-ui-settings-plugins`，补 `@deepseek-ai/dsh-client-ui-settings`。
- `dsh.client.inject`：`dsh-client-ui-settings-plugins` → `dsh-client-ui-settings`。
- 版本号 `0.2.6` → `0.3.0`；`package-lock.json` 重新生成。

**2. `src/adapter.ts` — 0.3.0 的 `ResolvedPiAiProviderProfile`**

- 新必填字段补齐（与 `dsh-llm-pi-ai` 的默认值一致）：`maxRequestImages: 50`、
  `imageOffloadCountQuantum: 10`、`requestImageBudgetCount: 20`。
- 0.3.0 把解析后 profile 的逐图字节上限改名为内部的 `maxImageBytes`（配置名 `requestImageMaxBytes`
  由 `resolveProfiles()` 映射，本插件的手工 profile 绕过它），因此两个名字都写、都等于 1 MiB：
  0.3.0 读 `maxImageBytes`，0.2.x 读 `requestImageMaxBytes`，互不影响。

**3. `src/client/index.tsx`、`src/client/RaccoonPluginCard.tsx` — 卡片改为 `settings.section`**

- DSH 0.2.2-rc.3 已删除 `settings.plugins.tab`（与「设置 → 内置插件」页），0.3.0 的升级指南
  给出的替代是 `settings.section` 设置页或插件页的 `plugins.*.config`。卡片现在注册为
  `settings.section` 条目（`id` = 变体 id，`label` = 变体显示名，`inject` 提供 `t` 与 `variant`）：
  设置导航里出现「商汤小浣熊」页，插件页里模块匹配的 bundle/row 也会挂出该页。
- 删除旧的无类型桥接与 `SETTINGS_TAB_SLOT` 常量，改为类型化的 `slots.inject`/`slots.register`；
  卡片根元素由 `<li>` 改为 `<div>`（`settings.section` 渲染在普通容器里，不是列表）。
- 类型导入迁到 `<包名>/client` 约定：`@deepseek-ai/dsh-client-ui-settings/client`、
  `@deepseek-ai/dsh-client-ui-slots/client`，`declare module` 也改为 `/client` 路径（0.3.0 推荐写法）。
- composer 的探测控件注册保持不变（`conversation.input.right` 仍在，`inject(sessionId)` 契约未变）。

**4. `src/index.ts` — 设置命名空间对齐 Loader 入口 id**

- `settingsNs` 原先写死为旧 0.1.x 的 `raccoon`，而 0.2 起 DSH 的设置命名空间就是 Loader 入口 id
  （本插件 patch 插入的行 id 是 `llm-raccoon`）。0.3.0 的模型设置页按命名空间把 provider 行关联到
  配置表单，错位会让 `raccoon` 行找不到表单。现在优先取 `ctx.fiber.entry.options.id`，兜底
  `llm-raccoon`（`RACCOON_SETTINGS_NS` 同步改值）。
- `settings.configure({ auto: true })` 按 0.3.0 的写法在 `ctx.inject(['settings'])` 子上下文里
  显式传入所属 fiber：`settingsCtx.effect(() => settingsCtx.settings.configure({ auto: true }, ctx.fiber))`。

**5. 测试**

- 新增 `tests/client-registration.spec.ts`（4 个用例）：断言注册的是 `settings.section` 而非已删除的
  `settings.plugins.tab`，条目 id/label/inject 正确，探测控件与本地化命名空间照常注册。
- `tests/plugin-card.spec.ts` 为 React 19 补 `IS_REACT_ACT_ENVIRONMENT`，消除 `act()` 环境告警。

**6. 凭据路径兜底与推理等级探测返回体（实测后补充）**

- 凭据查找：`desktopAuthCandidatesFor` 在未设置 `RACCOON_AUTH_FILE` / `BOX_AGENT_CONFIG_DIR` 时，
  除默认的 `~/.box-agent/config/auth.json` 外再兜底 `~/.office-raccoon/agent/config/auth.json`
  （新版商汤小浣熊桌面端使用的目录，和 `client-identity` 探测的 `%APPDATA%/office-raccoon` 同源）。
  修复正常启动（没有 agent 环境里的 `BOX_AGENT_CONFIG_DIR`）时设置卡片显示「未登录」的问题。
- 推理等级探测：`RaccoonProbeService.probe()` 成功时改为返回 `{ ok: true, validation, efforts }`，
  `/probe` 路由的 `probe` 动作返回 `{ ok: true, state: 'ok', validation, efforts }`，
  与 `RaccoonProbeControl` 的期望一致。此前 host 只回 `{ ok: true }`，输入框里的「推理等级」检测
  每次都会落进「检测未完成 · 点击重试」，而设置卡片里的同一操作因为只检查 HTTP 状态所以看似正常。
- 新增 `tests/probe-service.spec.ts`（2 个用例）钉住返回体；`tests/auth.spec.ts` 更新为断言两个候选路径。

### 验证

| 项 | 结果 |
|---|---|
| `tsc`（host） | ✅ 0 错误（对 0.3.0-rc.3 类型） |
| `tsc`（client） | ✅ 0 错误 |
| `vitest` | ✅ **198 / 198 通过**（12 个原有文件 + 新增的 client-registration、probe-service） |
| `tsdown` 构建 | ✅ 通过（目标 node24.22.3） |
| 兼容性校验范围 | ✅ `semver.satisfies('0.3.0-rc.3', peers, {includePrerelease:true})` 全部满足 |
| 真实 DSH `0.3.0-rc.3` 装载 | ✅ 隔离 `DSH_HOME` 的 Web profile：插件注册（心跳 `pluginVersion: 0.3.0`）、拉取实时模型目录、`/plugins/dsh-raccoon-connect/status` 经 Cookie 认证返回 200（账号 / 积分 / 模型） |
| 客户端入口 | ✅ `__DSH_BOOT__` 含 `dsh-raccoon-connect`（带新 `inject` 列表），内核可正常提供 bundle；页面内实际渲染未逐一验证（本机浏览器自动化不可用） |
| 0.2.x 线 | ⚠️ 本次未在 0.2.x 上重跑；范围与代码路径按兼容方式保留（上一版 0.2.6 已验证） |

---

## [0.2.6] — 2026-11-27

账号级风控（`200108`）不再被当成模型限流：归为**不可重试**的终端错误，避免重试风暴加深封禁。

### 问题

2026-11-27 实测：`code: 200108`「系统检测到当前账号存在异常调用，模型调用功能已暂时受限」
随 HTTP 429 返回。0.2.5 只按状态码归为 `soft_rate`，导致：

1. 内核按可重试错误处理，在账号已被风控时继续重试，只会加重；
2. 0.2.5 新增的「换用其他模型」提示对账号级封禁是误导——限制了整个账号，换模型无效。

### 改动

- 新增错误分类 `account_blocked`，在 `soft_rate` 之前判定：`200108` 业务码或
  「账号存在异常调用 / 模型调用功能已暂时受限」等短语优先命中。
- `classifyUpstreamError` 现在也读取嵌套在 `error` 对象里的业务码（真实 200108 响应就是这种结构）。
- `KIND_STATUS.account_blocked = 400`：pi-ai 对 400 不重试。
- 账号封禁**不携带 `Retry-After`**（即使上游发了也不透传），避免被当作重试依据。
- 消息改为明确指引：等待恢复，或按「头像 → 问题反馈」申诉；不再提「换模型」。

### 验证

| 项 | 结果 |
|---|---|
| `tsc`（host + client） | ✅ 0 错误 |
| `vitest` | ✅ 192 / 192 通过（新增 5 个用例） |
| `tsdown` 构建 | ✅ 通过 |

新增用例覆盖：真实嵌套结构的 200108 判定、顶层码与短语判定、普通模型限流不被误判、
`chatStream` 对账号封禁不返回 `retryAfterMs` 且提示正确、shim 暴露为 400 且无 `Retry-After`。

---

## [0.2.5] — 2026-11-15

限流（429 `user_model_rate_limited`）不再盲目重试：透传上游的等待时间，并在没有提示时明确告知
「同模型重试无用」。

### 问题

2026-11-02 的一次实测：切到 `glm-5-3-flash` 后提问，上游返回 429，DSH 按内核策略重试 5 次
（退避 2/2/3/5/9 秒），**23 秒内 6 次请求全部被限流**，最后才报错。

- 限流是网关按「用户 × 模型」算的，同模型重试在限流窗口内没有任何机会；
- 上游若返回 `Retry-After`，旧代码把它丢掉了，调用方只能盲等；
- 插件此前只如实上报 `soft_rate`，没有任何提示说明「换模型才有用」。

### 改动

- `RaccoonUpstreamFailure` 新增 `retryAfterMs`，由新增的 `parseRetryAfterMs()` 解析上游
  `Retry-After`（支持 delta-seconds 与 HTTP-date 两种形式）。
- shim 在 429 响应上回写 `Retry-After`（秒，向上取整），让调用方的退避有据可依。
- 上游没给 `Retry-After` 时，错误消息前置一句中文提示：等待后重试，或换用其他模型；
  同模型重试通常不会解除限流。提示只加在 `soft_rate` 上，其他错误分类不受影响。

### 验证

| 项 | 结果 |
|---|---|
| `tsc`（host + client） | ✅ 0 错误 |
| `vitest` | ✅ 187 / 187 通过（新增 8 个用例） |
| `tsdown` 构建 | ✅ 通过 |

新增用例覆盖：delta-seconds 与 HTTP-date 两种 `Retry-After` 形式、缺失/非法值返回 undefined、
`retryAfterMs` 透传、无提示时的中文说明、其他错误分类不附带该提示、shim 上有/无 `Retry-After`
的两种响应头行为。

---

## [0.2.4] — 2026-10-29

流式请求增加「首字超时」：网关迟迟不响应时不再无限等待。正常请求的行为没有任何变化。

### 问题

`chatStream` 之前给 `request()` 传的是 `timeoutMs: 0`，也就是流式调用**永不超时**。
非流式调用本来就有 20 秒超时，只有流式这条路径没有。

实测（2026-10-29，本机到小浣熊网关）：首字节中位数约 1–2 秒，但晚间高峰期出现过
**单轮 60 秒以上没有任何响应**的情况——这段等待既不报错也不结束，用户只能看着光标转。

### 改动

- `RaccoonUpstreamOptions` 新增 `streamFirstByteTimeoutMs`，默认 `60_000`。
- 计时只覆盖「请求发出 → 收到响应头」这一段：`request()` 在 `fetch` resolve 后立刻
  `clearTimeout`，因此**已经开始回应的流不会被截断**，慢而正常的回答不受影响。
- 超时后按 `kind: 'server'`、`status: 0` 上报，与传输层故障同一分类，pi-ai 会当作可重试错误。

### 验证

| 项 | 结果 |
|---|---|
| `tsc`（host + client） | ✅ 0 错误 |
| `vitest` | ✅ 179 / 179 通过（新增 2 个用例） |
| `tsdown` 构建 | ✅ 通过 |
| 真实网关流式复测 | ✅ 正常出流，未误触发 |

新增用例：响应头永不返回时按可重试的服务端故障上报；响应头已到达的慢流不被误杀。

---

## [0.2.3] — 2026-10-24

纯文档修正：README 里的版本对应表写着错误的依赖范围。代码无改动。

### 问题

`README.md` 与 `README.en.md` 的「版本对应」表格把 `0.2.x` 的核心要求写成
`>=0.2.1-rc.1 <0.3`，而 `package.json` 实际用的是**逐个列出的预发布分支**：

```
>=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0 || … || >=0.2.9-rc.1 <0.3
```

两者不是同一个东西。按 node-semver 规则，带预发布标签的版本只有在范围里存在
「`major.minor.patch` 元组相同、且自身也带预发布标签」的比较符时才会被接受，
所以 `>=0.2.1-rc.1 <0.3` **匹配不到 `0.2.2` 及以后的预发布内核**——这恰好是 0.2.1
修掉的那件事，但文档当时没跟着改，等于把修好的坑又写回了说明书。

### 改了什么

- 表格里的范围改成「各预发布线的显式并集」，并加脚注解释为什么不能写成 `<0.3`
- 中英两份 README 同步修改

> 发新版本是必要的：npm 上的 README 是**发布时的快照**，不发版本刷不掉。

---

## [0.2.2] — 2026-10-24

修一个**让新模型永远显示不出来**的截断 bug。上游新增模型后，插件仍然只显示 5 个
兜底名册里的模型，卡片上唯一的线索是 `[object Object]`。

### 根因

`src/upstream.ts` 的 `textOf()` 把响应体截断到 4096 字符：

```ts
return (await response.text()).slice(0, 4096)
```

这个上限在 `model_catalog` 文档还小于 4 KiB 时无害。但该文档是**按账号变化的**，
会随模型数量增长。上游把目录扩到 10 个模型（其中 7 个 `visible: true`）后，
响应变成 **5650 字节 / 5140 字符**，于是：

1. `slice(0, 4096)` 把 JSON 从中间切断
2. `JSON.parse` 抛 `Unterminated string at position 4096`
3. `envelope()` 判定为失败（`kind: 'client'`）
4. `fetchCatalog` 捕获后回退到 `FALLBACK_CATALOG`（只有 5 个模型）
5. 卡片显示 `catalog.source: fallback`，错误信息是 `[object Object]`

实测对照：

| | 结果 |
|---|---|
| `slice(0, 4096)` 后解析 | ❌ 失败 |
| 完整 5140 字符解析 | ✅ `code=0`，10 个模型 |

### 改了什么

**1. `textOf()` 不再截断** —— 它的返回值是 `JSON.parse` 的输入，不该有长度上限。
长度限制只应出现在**展示**错误消息的地方（`failure`、错误里的 `slice(0, 512)`）。

**2. 错误信息不再变成 `[object Object]`** —— `RaccoonUpstreamClient.failure()` 抛出的是
普通对象 `{ ok: false, status, kind, message }` 而不是 `Error`，原来 `String(error)`
把所有上游失败都压成了 `[object Object]`，正是它让这个 bug 隐身了两天。
新增 `errorMessage()` 优先读对象里的 `kind` / `status` / `message`。

**3. 新增回归测试** —— `tests/upstream.spec.ts` 里构造一个 >4096 字符的合法目录文档，
断言能解析出全部 12 个模型。测试总数 176 → 177。

> 这个 bug 不影响登录态与计费：诊断时账号 `signed-in`、余额 2306 积分均正常，
> 上游接口直连返回 200 / `code: 0`。

---

## [0.2.1] — 2026-10-18

修一个**会静默挡住未来内核**的依赖范围问题。0.2.0 的 `>=0.2.1-rc.1 <0.3` 看起来是宽范围，
实际上**匹配不到 0.2.2 及以后的预发布内核**。

### 根因

node-semver 的规则：一个带预发布标签的版本，只有在范围里**存在一个与自己
`major.minor.patch` 元组完全相同、且自身也带预发布标签的比较符**时，才可能被范围接受。

`>=0.2.1-rc.1 <0.3` 的两个比较符是：

| 比较符 | 元组 | 带预发布？ |
|---|---|---|
| `>=0.2.1-rc.1` | `0.2.1` | ✅ |
| `<0.3` | `0.3.0` | ❌ |

所以只有 `0.2.1-*` 的预发布能过；`0.2.2-rc.1`、`0.2.3-rc.1` 全都**被静默排除**，
用户会撞上 `ERESOLVE`，只能手工申请版本豁免——这正是 0.2.0 想避免的那种麻烦。

### 改了什么

`peerDependencies` 的 7 个 `@deepseek-ai/dsh-*` 全部改为**显式列出各 patch 元组的预发布分支**：

```
>=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0 || ... || >=0.2.9-rc.1 <0.3
```

实测覆盖（semver 7.8.5）：

| 内核版本 | 0.2.0 | 0.2.1 |
|---|---|---|
| `0.2.1-rc.2`（当前） | ✅ | ✅ |
| `0.2.2-rc.1` | ❌ | ✅ |
| `0.2.5-rc.1` | ❌ | ✅ |
| `0.2.9-rc.1` | ❌ | ✅ |
| `0.2.10-rc.1` | ❌ | ❌（两位 patch，需要时再加分支） |
| `0.3.0-rc.1` | ❌ | ❌ |

> 内核升到 `0.2.10` 或 `0.3.x` 时，需要**手动补一条分支**——见 `MAINTENANCE.md`。

### 顺带补上的工程化

- `.github/workflows/ci.yml`：类型检查 ×2 + 测试 + 构建 + `lib/` 同步检查
- `.github/workflows/release.yml`：**Trusted Publishing (OIDC)** 自动发布，推 tag 即发版
- `CONTRIBUTING.md` / `SECURITY.md` / `CODE_OF_CONDUCT.md` / issue & PR 模板
- `.gitattributes`：统一行尾，消除 Windows/Linux 与 `core.autocrlf` 造成的伪差异

---

## [0.2.0] — 2026-10-17

适配 DSH 0.2.x 内核。上游 `0.1.2` 声明 `^0.1.5-rc.1`，在 0.2.x 上会被 DSH 的兼容性校验直接拒绝
（`installation rejected: Plugin ... is incompatible with dsh 0.2.1-rc.2`），装不上。

### 改了什么

**1. `package.json` — 依赖世代与范围**

- `peerDependencies` 全部从 `^0.1.5-rc.1` 迁到 0.2.x 世代，并改用**范围**而不是精确钉死：
  `>=0.2.1-rc.1 <0.3`。上游把 peer 精确钉到 `0.1.5-rc.1`，意味着内核哪怕只升一个 rc 就要重新放行；
  范围可以让整个 0.2.x 线直接装上，不需要逐个版本申请 `allow-version` 豁免。
- `@deepseek-ai/cordis`：`^4.0.2` → `^4.0.5`
- `@deepseek-ai/schemastery`：`^3.18.2` → `^3.18.5`
- `@earendil-works/pi-ai`：`^0.85.1` → `^1.3.0`（0.2.1 世代内核要求 1.x）
- `devDependencies` 同步到同一世代，以便在 0.2.x 上构建。
- 补 `repository` / `homepage` / `bugs` 元数据。
- 版本号 `0.1.2` → `0.2.0`（对应该插件的第一条 0.2.x 支持线）。
- `package-lock.json` 重新生成。顺带修正一处上游遗留：lockfile 里的版本号还停在 `0.1.0`，
  与 `package.json` 的 `0.1.2` 不一致。

**2. `src/index.ts` — 设置服务 API 更名**

`settings.installSection()` 在 0.2.0 的设置服务改造中被移除，改为：

```diff
-    settingsCtx.settings.installSection(ctx, RACCOON_SETTINGS_NS, SECTION, config, {
-      setSource(source) { current = source as () => Config },
-      onChange() { ... },
-    })
+    settingsCtx.settings.configure({ auto: true })
```

新内核从 `Config` schema 自动派生表单，因此不再需要单独注册 section。降级语义与上游一致：
没有设置服务时插件照常提供模型，只是没有可编辑字段。

> 副作用：`installSection` 的 `setSource` 回调原本让 `config` 跟随设置页的实时编辑。
> 新 API 下这条链路不再存在，配置改动需重启 DSH 生效（0.2.x 上内核自身的表单也走 profile patch）。

`SECTION` 常量（`src/index.ts:156`）因此成为未引用代码，**有意保留**——它是给 0.1.x 路径的 schema，
保留便于日后同时支持两代内核，也让本 fork 相对上游的 diff 更小、更易 rebase。

**3. `src/client/index.tsx`、`src/client/RaccoonPluginCard.tsx` — UI 插槽**

设置卡片的插槽名从 `settings.plugin.item` 变为 `settings.plugins.tab`，且新内核的 slot 注册签名
（旧 API 接受 `key` / `priority`）不再被类型系统接受。改动：

- 插槽名更新为 `settings.plugins.tab`。
- 注册调用改走一个不带类型的桥接（`ctx.slots.register as unknown as ...`）。
- 卡片 props 类型从 `PropsRuntime<'settings.plugins.tab'>` 放宽为 `Record<string, unknown>`——
  新内核的渲染 slot 联合类型里不含这个字面量，无法用它索引。

外层原有的 `try/catch` 保持不变，所以**插槽不存在时卡片静默缺席，host 端的模型服务不受影响**。

### 验证状态

| 项 | 结果 |
|---|---|
| 上游测试套件 | ✅ **176 / 176 通过**（11 个文件）——设置 API 与插槽改动未破坏任何既有测试 |
| `tsc` host 端 | ✅ 0 错误 |
| `tsc` client 端 | ✅ 0 错误 |
| `tsdown` 构建 | ✅ 通过 |
| DSH 装载 | ✅ `0.2.1-rc.2` 实测：插件注册成功，模型分组出现，可正常对话 |
| 设置卡片渲染 | ⚠️ 未逐一验证（运行时桥接，缺席不影响模型） |
| macOS / Linux | ⚠️ 未验证（上游也只在 Windows 实测过） |

环境：Windows、DSH Desktop profile、DSH 内核 `0.2.1-rc.2`、Node 24。

> 上游的 `devDependencies` 缺一个传递依赖 `@deepseek-ai/dsh-launch-environment`（`dsh-llm-pi-ai` 需要），
> 会让 `tests/adapter.spec.ts` 与 `tests/index.spec.ts` 两个文件在 0.2.x 上直接加载失败。本 fork 已补上，
> 测试才能全绿。这是上游在 0.1.x 上不曾暴露的环境差异，不是代码缺陷。

### 上游历史（未改动，供对照）

- **0.1.2**（2026-09-18）— 探测缓存跨重启修正：不再因账号分支清空探测库；README 补真机复核。
- **0.1.1** 及更早 — 见上游仓库提交历史。
