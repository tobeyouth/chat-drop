import express from 'express';
import * as cheerio from 'cheerio';

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';

// Load .env if exists
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const app = express();
app.use(express.json());

// CORS for extension
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

const PORT = process.env.CHAT_DROP_PORT || 3131;
const API_KEY = process.env.CHAT_DROP_APIKEY || '';
const API_BASE = process.env.CHAT_DROP_API_BASE || '';
const PROVIDER = process.env.CHAT_DROP_PROVIDER || 'anthropic';
const MODEL = process.env.CHAT_DROP_MODEL || '';
const DEFAULT_PROMPT = process.env.CHAT_DROP_PROMPT || '帮我总结当前会话的内容，输出为 markdown 格式';

const PROVIDER_DEFAULTS = {
  anthropic: { apiBase: 'https://api.anthropic.com', model: 'claude-sonnet-4-20250514' },
  openai: { apiBase: 'https://api.openai.com', model: 'gpt-4o' },
  moonshot: { apiBase: 'https://api.moonshot.cn', model: 'kimi-k2.5' },
  minimax: { apiBase: 'https://api.minimaxi.com/anthropic', model: 'MiniMax-M2.7' },
  custom: { apiBase: '', model: '' }
};

const resolvedProvider = PROVIDER_DEFAULTS[PROVIDER] ? PROVIDER : 'anthropic';
const resolvedApiBase = API_BASE || PROVIDER_DEFAULTS[resolvedProvider].apiBase;
const resolvedModel = MODEL || PROVIDER_DEFAULTS[resolvedProvider].model;

// Drops directory
const dropsDir = process.env.CHAT_DROP_DROPS_DIR || join(__dirname, 'drops');

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    hasApiKey: !!API_KEY,
    provider: resolvedProvider,
    apiBase: resolvedApiBase,
    model: resolvedModel
  });
});

// Save markdown directly
app.post('/save', async (req, res) => {
  const { title, markdown, savePath } = req.body;
  if (!markdown) {
    return res.status(400).json({ error: 'markdown is required' });
  }
  try {
    const path = savePath || dropsDir;
    const fullPath = await saveMarkdown(markdown, title, path);
    res.json({ success: true, path: fullPath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch and save chat from URL
app.post('/fetch', async (req, res) => {
  const { url, savePath } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      }
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.status}`);
    }

    const html = await response.text();
    const domain = extractDomain(url);
    const chatData = extractChatFromHtml(html, domain);
    const markdown = generateMarkdown(chatData);

    if (savePath) {
      await saveMarkdown(markdown, chatData.title, savePath);
    }

    res.json({ title: chatData.title, messageCount: chatData.messages.length, markdown });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Summarize chat using AI
app.post('/summarize', async (req, res) => {
  const { messages, prompt, markdown: reqMarkdown, apiKey: reqApiKey, apiBase: reqApiBase, provider: reqProvider, model: reqModel } = req.body;

  const key = reqApiKey || API_KEY;
  if (!key) {
    return res.status(400).json({ error: 'API key not configured' });
  }

  const provider = reqProvider || resolvedProvider;
  const base = (reqApiBase || resolvedApiBase).replace(/\/$/, '');
  const model = reqModel || resolvedModel;
  const summaryPrompt = prompt || DEFAULT_PROMPT;

  let content;
  if (reqMarkdown) {
    content = `${summaryPrompt}\n\n---\n\n${reqMarkdown}`;
  } else if (messages && Array.isArray(messages)) {
    const md = generateMarkdown({
      title: 'AI Chat 会话',
      messages,
      source: 'unknown'
    });
    content = `${summaryPrompt}\n\n---\n\n${md}`;
  } else {
    return res.status(400).json({ error: 'markdown or messages is required' });
  }

  const isAnthropicFormat = provider === 'anthropic' || provider === 'minimax';

  try {
    let response;
    let lastStatus = 0;
    let lastText = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      if (isAnthropicFormat) {
        response = await fetch(`${base}/v1/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': key,
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify({
            model,
            max_tokens: 1024,
            messages: [{ role: 'user', content }]
          })
        });
      } else {
        response = await fetch(`${base}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${key}`
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content }]
          })
        });
      }

      lastStatus = response.status;
      lastText = await response.text().catch(() => '');

      if (response.ok) break;
      if (lastStatus === 529 && attempt < 2) {
        await new Promise(r => setTimeout(r, 2000));
        continue;
      }
      break;
    }

    if (!response.ok) {
      throw new Error(`API error: ${lastStatus} - ${lastText}`);
    }

    const data = JSON.parse(lastText);
    const findAnthropicText = (content) => {
      if (!Array.isArray(content)) return undefined;
      const textItem = content.find(c => c.type === 'text');
      return textItem?.text || content[0]?.text;
    };
    const summary =
      findAnthropicText(data.content) ||
      data.choices?.[0]?.message?.content ||
      data.text ||
      data.result ||
      data.output;
    if (!summary) {
      console.error('[Chat Drop Server] unable to extract summary from:', data);
      throw new Error('API 返回结果为空');
    }

    res.json({ summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List saved drops
app.get('/list', async (req, res) => {
  const { readdirSync, statSync } = await import('fs');
  try {
    const files = [];
    const walk = (dir, base) => {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        const relativePath = join(base, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath, relativePath);
        } else if (entry.name.endsWith('.md')) {
          const stat = statSync(fullPath);
          files.push({
            name: entry.name,
            path: relativePath,
            size: stat.size,
            updatedAt: stat.mtime.toISOString()
          });
        }
      }
    };
    walk(dropsDir, '');
    files.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    res.json({ files, total: files.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Read a specific drop
app.get('/file', async (req, res) => {
  const { readFileSync } = await import('fs');
  const relativePath = req.query.path;
  if (!relativePath) {
    return res.status(400).json({ error: 'path query parameter is required' });
  }
  const safePath = join(dropsDir, relativePath.replace(/^\.\./, '').replace(/\\/g, '/'));
  if (!safePath.startsWith(dropsDir) || !safePath.endsWith('.md')) {
    return res.status(400).json({ error: 'Invalid path' });
  }
  try {
    const content = readFileSync(safePath, 'utf-8');
    res.json({ path: relativePath, content });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace('www.', '');
  } catch {
    return 'unknown';
  }
}

function extractChatFromHtml(html, domain) {
  const $ = cheerio.load(html);
  const messages = [];
  let title = $('h1, title').first().text().trim() || 'Untitled Chat';

  if (domain.includes('claude.ai') || domain.includes('anthropic.com')) {
    $('[data-testid="conversation-turn"]').each((_, el) => {
      const $el = $(el);
      const isAssistant = $el.find('[data-testid="assistant-role"]').length > 0;
      const text = $el.text().trim();
      if (text) messages.push({ role: isAssistant ? 'assistant' : 'user', content: text });
    });
  } else if (domain.includes('chatgpt.com') || domain.includes('chat.openai.com') || domain.includes('openai.com')) {
    $('article').each((_, el) => {
      const $el = $(el);
      const role = $el.attr('data-message-author-role') || 'assistant';
      const text = $el.find('.markdown, .whitespace-pre-wrap').text().trim();
      if (text) messages.push({ role, content: text });
    });
  } else if (domain.includes('gemini.google.com')) {
    $('model-response, user-query').each((_, el) => {
      const tag = el.tagName.toLowerCase();
      const role = tag === 'user-query' ? 'user' : 'model';
      const text = $(el).text().trim();
      if (text) messages.push({ role, content: text });
    });
  } else if (domain.includes('kimi.com')) {
    $('div.chat-content-item').each((_, el) => {
      const $el = $(el);
      const isUser = $el.find('.avatar-user, [class*="user-avatar"], [class*="user_icon"]').length > 0 ||
                     $el.attr('data-type') === 'user';
      const text = $el.text().trim();
      if (text) messages.push({ role: isUser ? 'user' : 'assistant', content: text });
    });
  } else if (domain.includes('minimax') || domain.includes('hailuoai')) {
    const selectors = ['.chat-item', '.message-item', '.message-content', '[class*="message-content"]', '[class*="chat-content"]'];
    for (const sel of selectors) {
      const els = $(sel);
      if (els.length > 0) {
        els.each((_, el) => {
          const $el = $(el);
          const isUser = $el.hasClass('user') || $el.find('[class*="user"], [class*="me"]').length > 0;
          const text = $el.text().trim();
          if (text) messages.push({ role: isUser ? 'user' : 'assistant', content: text });
        });
        break;
      }
    }
  }

  if (messages.length === 0) {
    $('[data-testid], .message, .turn, [class*="message"]').each((_, el) => {
      const text = $(el).text().trim();
      if (text && text.length > 5) {
        const isUser = $(el).find('[data-testid*="user"], [class*="user"]').length > 0;
        messages.push({ role: isUser ? 'user' : 'assistant', content: text });
      }
    });
  }

  return { title, messages, source: domain };
}

function generateMarkdown(chatData) {
  const { title, messages, source } = chatData;
  const time = new Date().toLocaleString('zh-CN');

  let md = `# ${title || 'AI Chat 会话'}\n\n`;
  md += `> **来源**: ${source}\n`;
  md += `> **保存时间**: ${time}\n`;
  md += `> **消息数**: ${messages.length}\n\n`;
  md += `---\n\n`;

  messages.forEach((msg) => {
    const roleLabel = msg.role === 'user' ? '👤 用户' : '🤖 AI';
    md += `## ${roleLabel}\n\n`;
    md += `${msg.content}\n\n`;
  });

  return md;
}

async function saveMarkdown(content, title, savePath) {
  const { writeFileSync, mkdirSync } = await import('fs');

  const filename = (title || 'chat-' + Date.now())
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '-')
    .substring(0, 100) + '.md';

  const expandedPath = savePath.replace(/^~/, process.env.HOME || '');
  const fullPath = join(expandedPath, filename);

  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, 'utf-8');

  return fullPath;
}

app.listen(PORT, () => {
  console.log(`Chat Drop server running on http://localhost:${PORT}`);
  console.log(`Provider: ${resolvedProvider}`);
  console.log(`Model: ${resolvedModel}`);
  console.log(`API Base: ${resolvedApiBase}`);
  console.log(`API Key configured: ${!!API_KEY}`);
  console.log(`Drops directory: ${dropsDir}`);
});
