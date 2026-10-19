# YouDoc Note 实现计划

## 产品方向

面向个人使用的安静型知识库，降低记录摩擦，兼顾本地优先与云端同步。

## 设计系统

- **Design Movement**：编辑室式数字文具（Editorial Digital Stationery）。
- **Core Principles**：内容优先、低干扰、明显层级、可持续积累。
- **Color Philosophy**：纸张米白作为底色，炭黑承载阅读，珊瑚橙作为“正在思考”的提示色，绿色只用于同步/保存状态。
- **Layout Paradigm**：三栏工作台，而非居中卡片：左侧导航、中间索引、右侧沉浸式正文。
- **Signature Elements**：珊瑚橙细线、印刷感衬线标题、纸张层叠灰阶。
- **Interaction Philosophy**：点击即切换、编辑即保存、无登录即可使用，状态始终可见。
- **Animation**：只使用短促的颜色/背景过渡，避免干扰写作的装饰动画。
- **Typography System**：DM Sans 处理 UI，Noto Serif SC 处理正文标题，DM Mono 处理时间与代码。
- **Brand Essence**：一个属于自己的、打开就能写的知识库；个性：安静、利落、可靠。
- **Brand Voice**：短句、温和、明确。示例：“从这里开始记录。”、“本地优先 · 随时可同步”。
- **Wordmark & Logo**：黑色圆角方块中的斜体 Y，像一本合上的小册子。
- **Signature Brand Color**：珊瑚橙 `#DD6647`。

## 技术结构

- `app/page.tsx`：三栏笔记工作台、搜索、分类、编辑、插入表格、代码块和同步入口。
- `app/globals.css`：响应式视觉系统及代码/表格样式。
- `lib/notes.ts`：类型、示例数据、本地存储和可选 Supabase 客户端。
- `templates/note.liquid`：后续 Cloudflare Pages Functions 可复用的 Liquid 模板。
- `next.config.mjs`：Next.js 静态导出到 `out`，适配 Cloudflare Pages。

## 数据策略

默认 localStorage，不需要登录；填写 Supabase URL 与 anon key 后，点击同步即可 upsert 到 `notes` 表。生产环境建议使用 Cloudflare Access 或私有域名保护无登录个人站点。
