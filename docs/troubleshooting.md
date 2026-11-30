# 故障排查 / Troubleshooting

本文件按**症状**组织，每条都来自真实发生过的故障与实测证据，不是设想。
顺序是「先判断属于哪一类 → 再动手」，因为同类症状在不同原因下处理方式完全相反。

- [一、模型分组不出现](#一模型分组不出现)
- [二、429 限流：两种完全不同的情况](#二429-限流两种完全不同的情况)
- [三、请求能发出但一直不返回](#三请求能发出但一直不返回)
- [四、发版流程中的坑](#四发版流程中的坑)

---

## 一、模型分组不出现

**先分清两类**：插件即使**未登录**也会展示 5 个内置兜底模型，所以「连模型分组都看不到」说明
插件根本没被加载，而不是登录问题。

| 现象 | 结论 |
|---|---|
| 选择器里没有「商汤小浣熊」分组 | 插件未挂载 |
| 有分组，但发消息报 401 | 桌面端未登录 / 凭据失效 |
| 有分组，但只有 5 个模型 | 已挂载但目录未能实时拉取，正在用兜底名册 |

### 最常见原因：装了但没挂载

`dsh plugin add` **只把包装进 node_modules，不会把它加进挂载列表**。
DSH 的插件树只由 profile 的 `dsh.profile.bundles` 决定——不在这个数组里就等于禁用。

```powershell
# 确认是否已挂载
(Get-Content "$env:USERPROFILE\.dsh\profiles\desktop\package.json" -Raw | ConvertFrom-Json).dsh.profile.bundles
```

输出里没有 `dsh-raccoon-connect` 就是这个问题。手工加到数组里（位置放在 `@deepseek-ai/dsh-web-app`
之后即可），然后**完全退出 DSH（含托盘图标）再启动**——只关窗口不算。

### 其他要查的

```powershell
# 装的版本
(Get-Content "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-raccoon-connect\package.json" -Raw | ConvertFrom-Json).version

# 诊断：版本、登录态、宿主注册状态、兜底名册
dsh plugin --profile desktop exec dsh-raccoon-connect doctor
```

`doctor` 里两行最关键：

- **宿主状态**必须是「有 DSH 进程已注册该 provider」。不是的话 = 没挂载。
  它读的是 `$DSH_HOME/.raccoon-host-heartbeat.json`；该文件缺失说明当前进程从未注册过该插件。
- **登录态**：`未登录` 说明凭据缺失，看 `~/.box-agent/config/auth.json` 是否存在。

> **心跳里的 pid 判定注意**：沙箱内 `Get-Process -Id <pid>` 可能因权限报「找不到进程」，
> 这不代表宿主已退出。插件自己的判定逻辑是 `process.kill(pid, 0)`——返回 `EPERM` 表示
> **进程存在但无信号权限**，仍算存活。别把 `Get-Process` 的失败当成宿主已死。

---

## 二、429 限流：两种完全不同的情况

两者都随 HTTP 429 返回、都归在 `soft_rate` 之外/之内，但**处理方式相反**。
插件从 0.2.6 起已能把二者区分开，这里说明如何判断与应对。

### A. 模型级限流 —— `user_model_rate_limited`

```json
{"error":{"code":"user_model_rate_limited","message":"您的模型请求频率超限，请稍后重试"}}
```

- **性质**：按「用户 × 模型」的配额/并发阈值
- **特征**：换一个模型通常立刻可用
- **插件行为**（0.2.5+）：归类 `soft_rate`，透传上游 `Retry-After`；无提示时在消息里说明
  「同模型重试通常不会解除限流」
- **应对**：等待 1–2 分钟，或切换模型

> 实测（2026-11-02）：切到 `glm-5-3-flash` 后提问，内核自动重试 5 次（退避 2/2/3/5/9 秒），
> **23 秒内 6 次请求全部被限流**。限流窗口内重试没有任何机会，只会把报错时间拉长。
> 被限流拒绝的请求**不扣积分**。

### B. 账号级风控 —— `200108`

```json
{"error":{"code":200108,"message":"系统检测到当前账号存在异常调用，模型调用功能已暂时受限。请稍后重试；如仍未恢复，或你认为是误判，请点击左下角头像，选择「问题反馈」提交说明。","type":"rate_limit_error"},"type":"soft_rate","code":"soft_rate"}
```

- **性质**：账号级的风控判定，**不是**模型限流
- **特征**：换模型**无效**——限的是整个账号；重试会加深
- **插件行为**（0.2.6+）：归为终端错误 `account_blocked`，映射为 HTTP **400**（pi-ai 对 400
  不重试），且**不透传 `Retry-After`**，避免被当作重试依据
- **应对**：停下等待恢复（时间窗通常几十分钟到几小时），不要连续重试；
  确认是误判则按提示走「头像 → 问题反馈」申诉

### 降低触发概率（客户端能做的部分）

这类判定看的是**调用模式**，无法从客户端绕过，只能降低强度：

- 避免短时间密集提问与自动重试风暴
- 避免多会话 / 子代理 / 后台任务同时对同一账号发请求
- 密集任务错峰执行
- 长期看，第三方客户端的调用节奏与官方 App 存在差异，这是无法完全消除的风险

### 如何从错误消息里区分

`classifyUpstreamError()`（`src/upstream.ts`）的判定顺序是关键：
业务码 `200108` 或「账号存在异常调用 / 模型调用功能已暂时受限」等短语**先于** HTTP 429 命中，
因此账号风控永远不会进入可重试的 `soft_rate` 分支。

> 注意真实 200108 响应把 `code` **嵌在 `error` 对象里**，而普通错误把它放在顶层。
> 解析器因此同时读两处，否则嵌套码会落空、被状态码兜成 `soft_rate`。

---

## 三、请求能发出但一直不返回

### 首字节很慢

实测（2026-10-29，本机到小浣熊网关）首字节中位数 1–2 秒，但：

| 情况 | 观测 |
|---|---|
| 晚间高峰 | 首字节 10–27 秒，比中午慢一个数量级 |
| 偶发卡死 | 单轮 **60 秒以上**没有任何响应，既不报错也不结束 |
| 上下文超过 ~10 万字符 | 首字节延迟翻 3–4 倍 |

插件从 **0.2.4** 起有 `streamFirstByteTimeoutMs`（默认 60 秒），只覆盖「请求发出 → 收到响应头」，
收到响应头后立即取消计时，**不会截断慢而正常的回答**。

### 先确认是不是插件加的延迟

用 A/B 对比：直连上游 vs 经插件 shim，同一模型同一提示。

```sh
npm run build
node tools/live-stream-check.mjs     # 走完整链路，确认能正常出流
```

实测结论：插件路径就是「解析 JSON → 取令牌 → 原样透传 SSE」，中位数差值约 200–400 ms，
属于本机回环 + 读一次凭据文件的量级，不是瓶颈。

### 换模型能提速吗

能。本机实测（2026-10-29，首字节中位数）：

| 模型 | 首字节 | 总时长 |
|---|---|---|
| `sn-deepseek-v4-1-flash-1017` | **2.2 s** | 2.3 s |
| `sn-sensenova-6-8-flash-lite` | 2.8 s | 2.9 s |
| `sn-glm-5-3-flash` | 6.3 s | 7.0 s（长尾 62 s） |
| `sn-kimi-k3` | 6.4 s | 10.5 s |
| `sn-glm-5-3` | 6.8 s | 12.4 s |
| `sn-sensenova-6-8-flash` | 6.8 s | 13.1 s |

数字随负载波动很大，但**相对关系稳定**：deepseek 那条线最快。时段与上下文长度的影响大于模型选择。

---

## 四、发版流程中的坑

### 1. `git push` 到 GitHub 卡死

本机到 GitHub 的 git-over-HTTPS 会间歇性卡死（不是立刻失败，而是挂住几分钟无输出）。
`api.github.com` 一直是通的，所以走 **Git Data API** 兜底：按 blob / tree / commit 逐层提交。

要点：

- 每个 blob 提交后用返回的 `sha` 与 `git rev-parse <ref>:<path>` 比对，**不一致就中止**
- `parents` 必须取**远端 tip 的 parent**（API 提交产生的 SHA 与本地对应提交不同，不能用本地 SHA）
- 提交信息的换行要用 `git log -1 --pretty=%B` 完整取回并 join，单行取值会变成数组导致 422

### 2. ⚠️ PowerShell 重定向会把文件写成 UTF-16

**这是最隐蔽的一个坑，会导致推上去的代码全是坏的。**

```powershell
# 错的：会把文本写成 UTF-16LE，文件体积翻倍
& git cat-file blob $sha > $tmp
$bytes = [IO.File]::ReadAllBytes($tmp)
```

实测后果：`src/shim.ts` 从 9376 字节变成 19202 字节（每个 ASCII 字符前插一个 `0x00`），
字节头是 `ff fe`（UTF-16LE BOM）。整份提交内容作废，但语法检查、测试在本地全过——
因为本地文件是好的，坏的只是推上去那份。

**正确做法**：用 Node/Python 处理二进制，别用 PowerShell 重定向。

```js
const bytes = execFileSync('git', ['cat-file', 'blob', sha], { encoding: 'buffer' })
```

**验证**：推送后抽样比对字节头与体积，或对每个 blob 校验 SHA。

### 3. API 推送后本地与远端分叉

API 提交的 SHA 与本地那份必然不同（committer、时间戳不同），于是本地 `main` 与 `origin/main`
分叉，下次 `git push` 被拒为 non-fast-forward。

```sh
git fetch origin
git diff --stat origin/main HEAD    # 先确认内容是否真的一致，别只看 SHA
git reset --hard origin/main        # 内容一致时重置是安全的
```

Gitee 侧同理：若被 API 兜底分成两条历史，内容一致时用 `git push gitee main --force` 对齐。
**force 之前必须先用 `git diff --stat <旧> <新>` 确认内容一致。**

### 4. 标签要指向正确提交

若在错误的提交上打过 tag，先删再建。GitHub 侧可用 API 建带注释的标签：

```
POST /repos/{owner}/{repo}/git/tags        # 创建 tag 对象
POST /repos/{owner}/{repo}/git/refs        # refs/tags/<name>
```

已存在的同名标签用 `PATCH /git/refs/tags/<name>` 加 `force: true` 覆盖。

### 5. 发布后核对

```powershell
"package=$( (Get-Content package.json -Raw | ConvertFrom-Json).version )"
"npm=$((Invoke-RestMethod 'https://registry.npmjs.org/dsh-raccoon-connect/latest').version)"
git ls-remote --tags origin v0.2.6 ; git ls-remote --tags gitee v0.2.6
git rev-parse --short HEAD; git rev-parse --short origin/main; git rev-parse --short gitee/main
```

npm 的 `dist-tags` 更新有几十秒 CDN 延迟，刚发完查不到属正常，加个 cache-buster 重查即可：

```powershell
Invoke-RestMethod "https://registry.npmjs.org/dsh-raccoon-connect?ts=$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())"
```

---

## 附：一次典型排查的取证方式

出错时先看**会话日志**，它记录了每一轮的错误事件、模型选择与请求时间，比界面提示详细得多。

会话文件是分帧压缩的 zstd（`~/.dsh/sessions/<workspace>/<session>/session.v4.jsonl.zstd`），
`zstdDecompressSync` 只能解第一帧，需要按 magic `28 B5 2F FD` 切帧后逐帧解。
解出来是 JSONL，`turn/end` 事件的 `data.reason.error.message` 就是原始错误。
