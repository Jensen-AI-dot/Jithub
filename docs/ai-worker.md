# 可选的 Jithub AI 服务

[Worker 示例](../tools/jithub-ai/worker.mjs)供维护者自行部署。Jithub 不会自动部署它。离线搜索与本地解读不依赖这个服务。示例没有用户登录，知道地址的人都可能消耗同一账户的额度。

## 先核对费用与数据范围

- [Workers AI 定价](https://developers.cloudflare.com/workers-ai/platform/pricing/)目前为每账户每天提供 10,000 Neurons，多次调用共享，消耗量取决于模型和输入输出长度。免费计划超额会失败，付费计划超额可能扣费。只想试用时请确认账户仍在免费计划，并检查所选[模型](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/)的可用性。模型别名 `jithub-free` 不保证服务永久免费。
- 云端搜索会发送问题及最多 8 个候选仓库的名称、标识和简介。项目解读和更新摘要会发送仓库标识、名称与所选正文。只提交可以交给服务运营方和 Cloudflare 处理的资料。
- Worker 使用 Cloudflare 提供的来源 IP 限流。代码不写日志，配置关闭 [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)，响应禁止缓存。平台仍会处理网络请求和推理数据。
- [限流绑定](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)在各机房分别计数。示例每个 IP 每分钟允许约 6 次请求，同一个公网 IP 下的用户会共享次数。它不能提供严格的全局预算，也无法识别真实客户端。公开推广前要单独评估滥用风险与用量上限。

## 验证与部署

在仓库根目录运行 `node --test tests/ai-worker.test.mjs`。这只使用本地模拟绑定。以下部署与客户端请求会访问 Cloudflare，真实推理会消耗额度。

1. 准备已登录的 Wrangler 4.36.0 或更新版本。进入 `tools/jithub-ai`，在 `worker.mjs` 同级新建 `wrangler.jsonc`。选择自己的 Worker 名称和账户内未使用的限流命名空间编号。

```json
{
  "name": "jithub-ai",
  "main": "worker.mjs",
  "compatibility_date": "2026-12-01",
  "workers_dev": true,
  "ai": { "binding": "AI" },
  "observability": { "enabled": false },
  "ratelimits": [
    { "name": "LIMITER", "namespace_id": "1040", "simple": { "limit": 6, "period": 60 } }
  ]
}
```

2. 确认账户、费用和服务名称，按 [Cloudflare 绑定部署指南](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/)运行 `wrangler deploy`。保留实际部署地址。代码通过 `env.AI` 访问模型，无需把 Cloudflare 令牌写进客户端。
3. 在 Jithub 的「AI 助手 → 模型设置 → 自定义接口」填写 `https://<实际域名>/v1/chat/completions`，模型填 `jithub-free`，API Key 留空。选择一款公开项目，核对即将发送的内容后发起解读，并检查 Cloudflare 控制台的用量。

构建带公共服务入口的桌面版时，可以将公开的 HTTPS 完整聊天地址写入构建环境变量 `VITE_JITHUB_AI_URL`。模型设置中会出现带域名的「使用公共服务」按钮，选中后仍需保存并逐次确认发送。未配置或地址无效时隐藏该入口。这个变量会被打包到应用中，切勿填写密钥。默认模式始终离线。

接口使用非流式 POST。服务端按 `search`、`project`、`notes` 三类数据重建提示词，不采用客户端系统指令。请求上限 64 KiB，搜索词上限 300 字，项目或更新正文上限 6,000 字，每次生成上限 1,024 tokens。返回 429 时请稍后重试。遇到 502 或 503 时请检查模型、额度和绑定，也可以继续使用离线功能。
