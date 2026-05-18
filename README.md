# Chat Drop

将 AI Chat 会话保存到本地。支持浏览器扩展一键保存、AI 总结、本地服务器归档和 MCP 集成。

---

## 项目结构

```
chat-drop/
├── extension/           # 浏览器扩展 (Chrome/Edge Manifest V3)
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.js
│   ├── popup.css
│   └── service-worker.js
├── server/              # Node.js 本地服务器
│   ├── package.json
│   ├── index.js
│   └── .env.example
├── mcp/                 # MCP (Model Context Protocol) 服务器
│   ├── package.json
│   └── index.js
└── README.md
```

---

## 浏览器扩展

### 安装

1. 打开 Chrome/Edge，进入 `chrome://extensions/`
2. 开启「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择 `extension/` 目录

### 主要功能

#### 1. 保存当前会话
点击「保存当前会话」，自动提取当前页面的 AI 聊天内容并保存为 Markdown：
- **开启「通过本地服务器保存文件」时**：直接写入服务器所在机器的指定目录
- **独立运行时**：使用浏览器下载 API 保存到默认下载目录，配置的「保存路径」会作为子目录前缀
- **全局快捷键**：`Ctrl+Shift+S`（Mac 为 `Cmd+Shift+S`）快速保存，无需打开 popup

#### 2. 选择并保存
点击「选择并保存」，会在页面右下角注入一个浮动面板：
- 自动按域名识别平台（Claude / ChatGPT / Gemini / Kimi / MiniMax）
- 列出所有聊天消息，**默认全选**
- 点击消息行可快速切换选中状态
- 每条消息右侧有 **「以下全选」** 按钮，方便选中当前及之后的所有消息
- 支持 **生成 Markdown、点击下载、一键复制**

#### 3. AI 总结
点击「AI 总结」，提取当前会话并调用 AI 生成总结：
- **优先直连供应商 API**：如果设置了 API Key，直接在 popup 内调用对应 API
- **留空则 fallback 到本地服务器**：由 `.env` 配置的 provider 和 key 进行总结
- 总结完成后，「AI 总结」按钮会切换为 **「复制总结」+「下载总结」+「重新总结」**，避免重复点击

### 支持的平台

| 类型 | 平台 | 域名 |
|------|------|------|
| 国外 | Claude | `claude.ai` |
| 国外 | ChatGPT | `chatgpt.com` / `chat.openai.com` |
| 国外 | Gemini | `gemini.google.com` |
| 国内 | Kimi | `kimi.com` |
| 国内 | MiniMax / 海螺AI | `minimax.chat` / `hailuoai.video` |

### 设置说明

设置面板分为两个 Tab：

- **API 调用**：配置 AI 供应商、API Key、Base URL、模型
  - 支持 `anthropic`、`openai`、`moonshot`、`minimax`、`custom`
  - 切换供应商时自动填充默认参数
- **本地服务器**：配置服务器地址、保存开关、保存路径

通用配置：
- **总结提示词**：自定义 AI 总结的 system prompt

---

## 本地服务器

### 安装与启动

```bash
cd server
npm install

# 可选：复制并编辑环境变量
cp .env.example .env

npm start      # 生产启动
npm run dev    # 开发模式（自动重启）
```

### 环境变量 (.env)

```bash
# AI 供应商: anthropic | openai | moonshot | minimax | custom
CHAT_DROP_PROVIDER=anthropic

# API Key（用于 /summarize 端点）
CHAT_DROP_APIKEY=sk-xxx

# API Base URL（可选，留空使用供应商默认值）
CHAT_DROP_API_BASE=https://api.anthropic.com

# 模型名称（可选，留空使用供应商默认值）
CHAT_DROP_MODEL=claude-sonnet-4-20250514

# 默认总结提示词
CHAT_DROP_PROMPT=帮我总结当前会话的内容，输出为 markdown 格式

# 文件保存目录
CHAT_DROP_DROPS_DIR=~/chat-drop/drops

# 服务端口
CHAT_DROP_PORT=3131
```

### API 端点

#### `GET /health`
健康检查，返回当前 provider / model / apiBase 等配置信息。

#### `POST /save`
直接保存 Markdown 到本地。
```json
{
  "title": "会话标题",
  "markdown": "# Hello\n",
  "savePath": "~/chat-drop/drops/"
}
```

#### `POST /fetch`
从公开分享 URL 抓取聊天内容并保存。
```json
{
  "url": "https://claude.ai/share/xxx",
  "savePath": "~/chat-drop/drops/"
}
```
- 支持按域名分类提取（Claude / ChatGPT / Gemini / Kimi / MiniMax）
- 仅适用于静态 HTML 可解析的页面

#### `POST /summarize`
AI 总结。
```json
{
  "markdown": "# AI Chat 会话\n...",
  "prompt": "帮我总结",
  "provider": "minimax",
  "model": "MiniMax-M2.7"
}
```
- 支持 `provider`、`model`、`apiKey`、`apiBase` 覆盖 `.env` 默认值
- 自动根据 provider 选择 Anthropic 兼容格式或 OpenAI 兼容格式
- 遇到 529 (overloaded) 会自动重试 3 次

#### `GET /list`
递归列出 `dropsDir` 下所有 `.md` 文件，按修改时间倒序。

#### `GET /file?path=...`
读取指定 Markdown 文件内容。

---

## MCP 服务器

### 安装

```bash
cd mcp
npm install
```

### 功能

基于 `@modelcontextprotocol/sdk` 实现的标准 **stdio** MCP 服务器，提供两个工具：

- `fetch_chat` — 通过 URL 抓取并保存聊天内容
- `summarize_chat` — 对聊天消息进行 AI 总结

### 配置示例 (Kimi CLI)

```json
{
  "mcpServers": {
    "chat-drop": {
      "command": "node",
      "args": ["/absolute/path/to/chat-drop/mcp/index.js"],
      "env": {
        "CHAT_DROP_SERVER_URL": "http://localhost:3131"
      }
    }
  }
}
```

---

## 浏览器扩展 ↔ 本地服务器联动

扩展可通过 CORS 直接访问 `http://localhost:3131`：

| 扩展行为 | 服务端端点 |
|---------|-----------|
| 保存当前会话（开启服务器时） | `POST /save` |
| AI 总结（API Key 留空时） | `POST /summarize` |

---

## License

MIT
