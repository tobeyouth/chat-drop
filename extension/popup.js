// Default settings
const DEFAULTS = {
  savePath: '~/chat-drop/drops/',
  summaryPrompt: '帮我总结当前会话的内容，输出为 markdown 格式',
  apiKey: '',
  serverUrl: 'http://localhost:3131',
  useServer: false,
  provider: 'anthropic',
  apiBase: 'https://api.anthropic.com',
  model: 'claude-sonnet-4-20250514'
};

let currentSummary = '';

const PROVIDER_DEFAULTS = {
  anthropic: { apiBase: 'https://api.anthropic.com', model: 'claude-sonnet-4-20250514' },
  openai: { apiBase: 'https://api.openai.com', model: 'gpt-4o' },
  moonshot: { apiBase: 'https://api.moonshot.cn', model: 'kimi-k2.5' },
  minimax: { apiBase: 'https://api.minimaxi.com/anthropic', model: 'MiniMax-M2.7' },
  custom: { apiBase: '', model: '' }
};

// ========== Injected functions (must be self-contained) ==========

function extractChatContent() {
  const host = location.hostname;
  const messages = [];

  function getElementText(el) {
    const utils = globalThis.ChatDropMarkdownUtils;
    const text = utils?.elementToMarkdownText ? utils.elementToMarkdownText(el) : el.innerText;
    return text?.trim();
  }

  function pushIfText(role, el) {
    const text = getElementText(el);
    if (text) messages.push({ role, content: text });
  }

  if (host.includes('claude.ai') || host.includes('anthropic.com')) {
    document.querySelectorAll('[data-testid="conversation-turn"]').forEach((el) => {
      const isAssistant = el.querySelector('[data-testid="assistant-role"]') !== null;
      pushIfText(isAssistant ? 'assistant' : 'user', el);
    });
  } else if (host.includes('chatgpt.com') || host.includes('chat.openai.com') || host.includes('openai.com')) {
    document.querySelectorAll('article').forEach((article) => {
      const role = article.getAttribute('data-message-author-role') || 'assistant';
      const textEls = article.querySelectorAll('div.text-token-text-primary');
      const parts = [];
      textEls.forEach(t => {
        const txt = getElementText(t);
        if (txt) parts.push(txt);
      });
      const content = parts.join('\n\n');
      if (content) messages.push({ role, content });
    });
    if (messages.length === 0) {
      document.querySelectorAll('[data-message-author-role]').forEach((el) => {
        pushIfText(el.getAttribute('data-message-author-role') || 'assistant', el);
      });
    }
  } else if (host.includes('gemini.google.com')) {
    document.querySelectorAll('model-response, user-query').forEach((el) => {
      const role = el.tagName.toLowerCase() === 'user-query' ? 'user' : 'model';
      pushIfText(role, el);
    });
  } else if (host.includes('kimi.com')) {
    document.querySelectorAll('div.chat-content-item').forEach((el) => {
      const isUser = el.querySelector('.avatar-user, [class*="user-avatar"], [class*="user_icon"]') !== null ||
                     el.getAttribute('data-type') === 'user' ||
                     el.closest('.chat-item-user') !== null;
      pushIfText(isUser ? 'user' : 'assistant', el);
    });
  } else if (host.includes('minimax') || host.includes('hailuoai')) {
    const selectors = ['.chat-item', '.message-item', '.message-content', '[class*="message-content"]', '[class*="chat-content"]'];
    for (const sel of selectors) {
      const els = document.querySelectorAll(sel);
      if (els.length > 0) {
        els.forEach((el) => {
          const isUser = el.classList.contains('user') || el.closest('.user-message') !== null || el.querySelector('[class*="user"], [class*="me"]') !== null;
          pushIfText(isUser ? 'user' : 'assistant', el);
        });
        break;
      }
    }
  }

  if (messages.length === 0) {
    document.querySelectorAll('[class*="message"], [class*="chat"], [class*="conversation"]').forEach((el) => {
      const text = getElementText(el);
      if (text && text.length > 10 && text.length < 5000) {
        const isUser = el.querySelector('[class*="user"], [class*="human"]') !== null;
        messages.push({ role: isUser ? 'user' : 'assistant', content: text });
      }
    });
  }

  const title = document.querySelector('h1')?.textContent?.trim() || document.title;
  const source = host.includes('claude') ? 'claude' :
                 host.includes('openai') || host.includes('chatgpt') ? 'chatgpt' :
                 host.includes('gemini') ? 'gemini' :
                 host.includes('kimi') ? 'kimi' :
                 host.includes('minimax') || host.includes('hailuoai') ? 'minimax' : 'unknown';
  return { title, messages, source };
}

function injectChatDropUI() {
  const existing = document.getElementById('chat-drop-panel');
  if (existing) existing.remove();

  const host = location.hostname;
  let platform = 'unknown';
  if (host.includes('claude.ai') || host.includes('anthropic.com')) platform = 'claude';
  else if (host.includes('chatgpt.com') || host.includes('chat.openai.com') || host.includes('openai.com')) platform = 'chatgpt';
  else if (host.includes('gemini.google.com')) platform = 'gemini';
  else if (host.includes('kimi.com')) platform = 'kimi';
  else if (host.includes('minimax') || host.includes('hailuoai')) platform = 'minimax';

  const messages = [];

  function getElementText(el) {
    const utils = globalThis.ChatDropMarkdownUtils;
    const text = utils?.elementToMarkdownText ? utils.elementToMarkdownText(el) : el.innerText;
    return text?.trim();
  }

  if (platform === 'claude') {
    document.querySelectorAll('[data-testid="conversation-turn"]').forEach((el) => {
      const isAssistant = el.querySelector('[data-testid="assistant-role"]') !== null;
      const text = getElementText(el);
      if (text) messages.push({ role: isAssistant ? 'assistant' : 'user', content: text, el });
    });
  } else if (platform === 'chatgpt') {
    document.querySelectorAll('article').forEach((article) => {
      const role = article.getAttribute('data-message-author-role') || 'assistant';
      const textEls = article.querySelectorAll('div.text-token-text-primary');
      const parts = [];
      textEls.forEach(t => {
        const txt = getElementText(t);
        if (txt) parts.push(txt);
      });
      const content = parts.join('\n\n');
      if (content) messages.push({ role, content, el: article });
    });
    if (messages.length === 0) {
      document.querySelectorAll('[data-message-author-role]').forEach((el) => {
        const text = getElementText(el);
        if (text) messages.push({ role: el.getAttribute('data-message-author-role') || 'assistant', content: text, el });
      });
    }
  } else if (platform === 'gemini') {
    document.querySelectorAll('model-response, user-query').forEach((el) => {
      const role = el.tagName.toLowerCase() === 'user-query' ? 'user' : 'model';
      const text = getElementText(el);
      if (text) messages.push({ role, content: text, el });
    });
  } else if (platform === 'kimi') {
    document.querySelectorAll('div.chat-content-item').forEach((el) => {
      const isUser = el.querySelector('.avatar-user, [class*="user-avatar"], [class*="user_icon"]') !== null ||
                     el.getAttribute('data-type') === 'user' ||
                     el.closest('.chat-item-user') !== null;
      const text = getElementText(el);
      if (text) messages.push({ role: isUser ? 'user' : 'assistant', content: text, el });
    });
  } else if (platform === 'minimax') {
    const selectors = ['.chat-item', '.message-item', '.message-content', '[class*="message-content"]', '[class*="chat-content"]'];
    for (const sel of selectors) {
      const els = document.querySelectorAll(sel);
      if (els.length > 0) {
        els.forEach((el) => {
          const isUser = el.classList.contains('user') || el.closest('.user-message') !== null || el.querySelector('[class*="user"], [class*="me"]') !== null;
          const text = getElementText(el);
          if (text) messages.push({ role: isUser ? 'user' : 'assistant', content: text, el });
        });
        break;
      }
    }
  }

  if (messages.length === 0) {
    alert('Chat Drop: 未找到聊天内容，可能当前页面不支持');
    return;
  }

  const title = document.querySelector('h1')?.textContent?.trim() || document.title;
  const source = platform;

  let listHtml = '';
  messages.forEach((msg, i) => {
    const roleLabel = msg.role === 'user' ? '用户' : 'AI';
    const preview = msg.content.replace(/\s+/g, ' ').substring(0, 70);
    listHtml += `
      <div class="chat-drop-item" data-index="${i}">
        <input type="checkbox" checked data-index="${i}">
        <span class="chat-drop-role">${roleLabel}</span>
        <span class="chat-drop-preview">${preview}${msg.content.length > 70 ? '...' : ''}</span>
        <button class="chat-drop-select-below" data-index="${i}">以下全选</button>
      </div>
    `;
  });

  const panel = document.createElement('div');
  panel.id = 'chat-drop-panel';
  panel.innerHTML = `
    <div class="chat-drop-header">
      <span>Chat Drop - 选择消息 (${messages.length} 条)</span>
      <button id="chat-drop-close" title="关闭">×</button>
    </div>
    <div class="chat-drop-body">
      <div class="chat-drop-actions">
        <button id="chat-drop-select-all">全选</button>
        <button id="chat-drop-deselect-all">取消全选</button>
      </div>
      <div class="chat-drop-list">${listHtml}</div>
    </div>
    <div class="chat-drop-footer">
      <button id="chat-drop-generate">生成 Markdown</button>
      <div id="chat-drop-actions-wrap" style="display:none;">
        <a id="chat-drop-download" href="#">点击下载 markdown</a>
        <button id="chat-drop-copy">复制 Markdown</button>
      </div>
    </div>
  `;

  const style = document.createElement('style');
  style.textContent = `
    #chat-drop-panel {
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 400px;
      max-height: 600px;
      background: #ffffff;
      border: 1px solid #e0e0e0;
      border-radius: 12px;
      box-shadow: 0 10px 40px rgba(0,0,0,0.18);
      z-index: 2147483647;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      font-size: 13px;
      color: #333;
      display: flex;
      flex-direction: column;
      line-height: 1.4;
    }
    #chat-drop-panel * { box-sizing: border-box; }
    .chat-drop-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 16px;
      border-bottom: 1px solid #f0f0f0;
      font-weight: 600;
      font-size: 14px;
    }
    #chat-drop-close {
      background: transparent;
      border: none;
      font-size: 20px;
      line-height: 1;
      cursor: pointer;
      color: #999;
      padding: 0;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    #chat-drop-close:hover { color: #333; }
    .chat-drop-body {
      padding: 10px 16px;
      overflow-y: auto;
      max-height: 380px;
    }
    .chat-drop-actions {
      display: flex;
      gap: 8px;
      margin-bottom: 8px;
    }
    .chat-drop-actions button {
      padding: 4px 10px;
      border: 1px solid #ddd;
      background: #fafafa;
      border-radius: 6px;
      cursor: pointer;
      font-size: 12px;
      color: #555;
    }
    .chat-drop-actions button:hover { background: #f0f0f0; }
    .chat-drop-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 0;
      border-bottom: 1px solid #f5f5f5;
      cursor: pointer;
    }
    .chat-drop-item:last-child { border-bottom: none; }
    .chat-drop-item input[type="checkbox"] {
      margin: 0;
      flex-shrink: 0;
    }
    .chat-drop-role {
      min-width: 32px;
      font-weight: 500;
      color: #007AFF;
      flex-shrink: 0;
      font-size: 12px;
    }
    .chat-drop-preview {
      flex: 1;
      color: #555;
      word-break: break-all;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      font-size: 12px;
    }
    .chat-drop-select-below {
      padding: 2px 6px;
      border: 1px solid #e0e0e0;
      background: #fff;
      border-radius: 4px;
      cursor: pointer;
      font-size: 11px;
      color: #666;
      flex-shrink: 0;
      opacity: 0.8;
    }
    .chat-drop-select-below:hover {
      background: #f5f5f5;
      color: #333;
    }
    .chat-drop-footer {
      padding: 12px 16px;
      border-top: 1px solid #f0f0f0;
    }
    #chat-drop-generate {
      width: 100%;
      padding: 10px;
      background: #007AFF;
      color: #fff;
      border: none;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    #chat-drop-generate:hover { background: #0066dd; }
    #chat-drop-actions-wrap {
      margin-top: 10px;
      text-align: center;
      padding: 8px;
      background: #f8f8f8;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
    }
    #chat-drop-actions-wrap a {
      color: #007AFF;
      text-decoration: none;
      font-weight: 500;
    }
    #chat-drop-actions-wrap a:hover { text-decoration: underline; }
    #chat-drop-copy {
      padding: 4px 10px;
      border: 1px solid #ddd;
      background: #fff;
      border-radius: 6px;
      cursor: pointer;
      font-size: 12px;
      color: #555;
    }
    #chat-drop-copy:hover { background: #f0f0f0; }
  `;

  document.body.appendChild(panel);
  document.head.appendChild(style);

  let currentBlobUrl = null;
  let currentMd = '';

  document.getElementById('chat-drop-close').addEventListener('click', () => {
    if (currentBlobUrl) URL.revokeObjectURL(currentBlobUrl);
    panel.remove();
  });

  document.getElementById('chat-drop-select-all').addEventListener('click', () => {
    panel.querySelectorAll('.chat-drop-item input[type="checkbox"]').forEach(cb => cb.checked = true);
  });

  document.getElementById('chat-drop-deselect-all').addEventListener('click', () => {
    panel.querySelectorAll('.chat-drop-item input[type="checkbox"]').forEach(cb => cb.checked = false);
  });

  panel.querySelectorAll('.chat-drop-item').forEach((item) => {
    item.addEventListener('click', (e) => {
      if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT' || e.target.tagName === 'A') return;
      const cb = item.querySelector('input[type="checkbox"]');
      cb.checked = !cb.checked;
    });
  });

  panel.querySelectorAll('.chat-drop-select-below').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.index, 10);
      panel.querySelectorAll('.chat-drop-item').forEach((item, i) => {
        item.querySelector('input[type="checkbox"]').checked = i >= idx;
      });
    });
  });

  document.getElementById('chat-drop-generate').addEventListener('click', () => {
    const checked = panel.querySelectorAll('.chat-drop-item input[type="checkbox"]:checked');
    if (checked.length === 0) {
      alert('请至少选择一条消息');
      return;
    }
    const selectedMessages = Array.from(checked).map(cb => messages[parseInt(cb.dataset.index, 10)]);
    const time = new Date().toLocaleString('zh-CN');
    let md = `# ${title || 'AI Chat 会话'}\n\n`;
    md += `> **来源**: ${source}\n`;
    md += `> **保存时间**: ${time}\n`;
    md += `> **消息数**: ${selectedMessages.length}\n\n`;
    md += `---\n\n`;
    selectedMessages.forEach((msg) => {
      const roleLabel = msg.role === 'user' ? '👤 用户' : '🤖 AI';
      md += `## ${roleLabel}\n\n${msg.content}\n\n`;
    });
    currentMd = md;
    if (currentBlobUrl) URL.revokeObjectURL(currentBlobUrl);
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    currentBlobUrl = url;
    const filename = (title || 'chat-' + Date.now())
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '-')
      .substring(0, 100) + '.md';
    const a = document.getElementById('chat-drop-download');
    a.href = url;
    a.download = filename;
    document.getElementById('chat-drop-actions-wrap').style.display = 'flex';
  });

  document.getElementById('chat-drop-copy').addEventListener('click', async () => {
    if (!currentMd) {
      alert('请先生成 Markdown');
      return;
    }
    try {
      await navigator.clipboard.writeText(currentMd);
      const btn = document.getElementById('chat-drop-copy');
      const originalText = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(() => btn.textContent = originalText, 1500);
    } catch (e) {
      alert('复制失败，请手动复制');
    }
  });
}

// ========== Popup logic ==========

document.addEventListener('DOMContentLoaded', async () => {
  const keys = Object.keys(DEFAULTS);
  const result = await chrome.storage.sync.get(keys);

  const provider = result.provider || DEFAULTS.provider;
  const defs = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.anthropic;

  document.getElementById('ai-provider').value = provider;
  document.getElementById('api-key').value = result.apiKey || '';
  document.getElementById('api-base').value = result.apiBase || defs.apiBase;
  document.getElementById('ai-model').value = result.model || defs.model;
  document.getElementById('server-url').value = result.serverUrl || DEFAULTS.serverUrl;
  document.getElementById('use-server').checked = !!result.useServer;
  document.getElementById('save-path').value = result.savePath || DEFAULTS.savePath;
  document.getElementById('summary-prompt').value = result.summaryPrompt || DEFAULTS.summaryPrompt;

  document.getElementById('ai-provider').addEventListener('change', (e) => {
    const d = PROVIDER_DEFAULTS[e.target.value] || PROVIDER_DEFAULTS.anthropic;
    document.getElementById('api-base').value = d.apiBase;
    document.getElementById('ai-model').value = d.model;
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  document.getElementById('save-settings').addEventListener('click', saveSettings);
  document.getElementById('save-chat').addEventListener('click', saveChat);
  document.getElementById('select-chat').addEventListener('click', openSelector);
  document.getElementById('summarize-chat').addEventListener('click', summarizeChat);

  document.getElementById('copy-summary').addEventListener('click', async () => {
    if (!currentSummary) return;
    try {
      await navigator.clipboard.writeText(currentSummary);
      const btn = document.getElementById('copy-summary');
      const original = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(() => btn.textContent = original, 1500);
    } catch (e) {
      alert('复制失败');
    }
  });

  document.getElementById('download-summary').addEventListener('click', () => {
    if (!currentSummary) return;
    const blob = new Blob([currentSummary], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'summary-' + new Date().toISOString().split('T')[0] + '.md';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('reset-summary').addEventListener('click', resetSummaryState);
});

async function saveSettings() {
  const provider = document.getElementById('ai-provider').value;
  const apiKey = document.getElementById('api-key').value.trim();
  const apiBase = document.getElementById('api-base').value.trim();
  const model = document.getElementById('ai-model').value.trim();
  const serverUrl = document.getElementById('server-url').value.trim();
  const useServer = document.getElementById('use-server').checked;
  const savePath = document.getElementById('save-path').value.trim();
  const summaryPrompt = document.getElementById('summary-prompt').value.trim();

  await chrome.storage.sync.set({
    provider,
    apiKey,
    apiBase,
    model,
    serverUrl: serverUrl || DEFAULTS.serverUrl,
    useServer,
    savePath: savePath || DEFAULTS.savePath,
    summaryPrompt: summaryPrompt || DEFAULTS.summaryPrompt
  });

  showMsg('settings-msg', '设置已保存', 'success');
}

async function saveChat() {
  const msgEl = document.getElementById('status-msg');
  const btn = document.getElementById('save-chat');

  btn.disabled = true;
  msgEl.textContent = '正在提取...';
  msgEl.className = 'msg info';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
      throw new Error('当前页面不支持提取聊天内容');
    }

    await injectMarkdownUtils(tab.id);

    const results = await withTimeout(
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractChatContent }),
      15000,
      '提取聊天内容超时'
    );
    const chatData = results[0]?.result;
    if (!chatData || !chatData.messages || chatData.messages.length === 0) {
      throw new Error('未找到聊天内容，可能页面未加载完成或不支持当前页面');
    }

    const markdown = generateMarkdown(chatData);
    const useServer = await getSetting('useServer');
    const serverUrl = await getSetting('serverUrl') || DEFAULTS.serverUrl;
    const savePath = await getSetting('savePath') || DEFAULTS.savePath;

    if (useServer) {
      msgEl.textContent = '正在保存到服务器...';
      try {
        const resp = await fetch(`${serverUrl}/save`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: chatData.title, markdown, savePath })
        });
        if (resp.ok) {
          const result = await resp.json();
          msgEl.textContent = `已保存到服务器: ${result.path || chatData.title || '会话'}`;
          msgEl.className = 'msg success';
          return;
        }
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || '服务器保存失败');
      } catch (err) {
        msgEl.textContent = '服务器保存失败，尝试本地下载...';
        msgEl.className = 'msg info';
        await doLocalSave(markdown, chatData.title, savePath, msgEl);
      }
    } else {
      await doLocalSave(markdown, chatData.title, savePath, msgEl);
    }
  } catch (err) {
    msgEl.textContent = err.message;
    msgEl.className = 'msg error';
  } finally {
    btn.disabled = false;
  }
}

async function openSelector() {
  const msgEl = document.getElementById('status-msg');
  const btn = document.getElementById('select-chat');
  btn.disabled = true;
  msgEl.textContent = '正在打开选择器...';
  msgEl.className = 'msg info';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url?.startsWith('http')) {
      throw new Error('当前页面不支持');
    }
    await injectMarkdownUtils(tab.id);
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: injectChatDropUI
    });
    msgEl.textContent = '已打开选择器，请在页面右下角操作';
    msgEl.className = 'msg success';
  } catch (err) {
    msgEl.textContent = err.message;
    msgEl.className = 'msg error';
  } finally {
    btn.disabled = false;
  }
}

async function summarizeChat() {
  const msgEl = document.getElementById('status-msg');
  const btn = document.getElementById('summarize-chat');
  const resultBox = document.getElementById('summary-result');

  btn.disabled = true;
  resultBox.style.display = 'none';
  msgEl.textContent = '正在提取...';
  msgEl.className = 'msg info';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url?.startsWith('http')) {
      throw new Error('当前页面不支持提取聊天内容');
    }

    await injectMarkdownUtils(tab.id);

    const results = await withTimeout(
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractChatContent }),
      15000,
      '提取聊天内容超时'
    );
    const chatData = results[0]?.result;
    if (!chatData || !chatData.messages || chatData.messages.length === 0) {
      throw new Error('未找到聊天内容');
    }

    msgEl.textContent = '正在总结...';

    const provider = await getSetting('provider') || DEFAULTS.provider;
    const apiKey = await getSetting('apiKey') || '';
    const apiBase = await getSetting('apiBase') || PROVIDER_DEFAULTS[provider]?.apiBase || '';
    const model = await getSetting('model') || PROVIDER_DEFAULTS[provider]?.model || '';
    const prompt = await getSetting('summaryPrompt') || DEFAULTS.summaryPrompt;

    if (apiKey) {
      if (!apiBase) throw new Error('请先填写 API Base URL');
      if (!model) throw new Error('请先填写模型名称');

      const isAnthropicFormat = provider === 'anthropic' || provider === 'minimax';
      const base = apiBase.replace(/\/$/, '');
      let resp;

      const markdown = generateMarkdown(chatData);
      const content = `${prompt}\n\n---\n\n${markdown}`;
      const requestBody = {
        model,
        max_tokens: 4096,
        messages: [{ role: 'user', content }]
      };

      console.log('[Chat Drop] summarize request:', { provider, base, isAnthropicFormat, requestBody });

      let lastStatus = 0;
      let lastText = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        if (isAnthropicFormat) {
          const headers = {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01'
          };
          if (provider === 'anthropic') {
            headers['anthropic-dangerous-direct-browser-access'] = 'true';
          }
          resp = await fetch(`${base}/v1/messages`, {
            method: 'POST',
            headers,
            body: JSON.stringify(requestBody)
          });
        } else {
          resp = await fetch(`${base}/v1/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify(requestBody)
          });
        }

        lastStatus = resp.status;
        lastText = await resp.text().catch(() => '');
        console.log(`[Chat Drop] summarize response (attempt ${attempt + 1}):`, { status: lastStatus, body: lastText });

        if (resp.ok) break;
        if (lastStatus === 529 && attempt < 2) {
          await new Promise(r => setTimeout(r, 2000));
          continue;
        }
        break;
      }

      if (!resp.ok) {
        throw new Error(`API 请求失败 (${lastStatus}): ${lastText}`);
      }

      const data = JSON.parse(lastText);
      console.log('[Chat Drop] parsed response data:', data);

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
        console.error('[Chat Drop] unable to extract summary from:', data);
        throw new Error('API 返回结果为空，请查看 Console 中的原始响应结构');
      }

      showSummaryActions(summary);
    } else {
      const serverUrl = await getSetting('serverUrl') || DEFAULTS.serverUrl;
      const md = generateMarkdown(chatData);
      const resp = await fetch(`${serverUrl}/summarize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markdown: md, prompt })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || '本地服务器总结失败');
      }
      const { summary } = await resp.json();
      showSummaryActions(summary, '总结完成（本地服务器）');
    }
  } catch (err) {
    msgEl.textContent = err.message;
    msgEl.className = 'msg error';
    resetSummaryState(false);
  } finally {
    btn.disabled = false;
  }
}

function showSummaryActions(summary, statusText = '总结完成') {
  currentSummary = summary;
  const resultBox = document.getElementById('summary-result');
  const msgEl = document.getElementById('status-msg');
  const summarizeBtn = document.getElementById('summarize-chat');
  const actionsEl = document.getElementById('summary-actions');

  resultBox.style.display = 'block';
  resultBox.textContent = summary;
  msgEl.textContent = statusText;
  msgEl.className = 'msg success';
  summarizeBtn.style.display = 'none';
  actionsEl.style.display = 'flex';
}

function resetSummaryState(clearResult = true) {
  currentSummary = '';
  const resultBox = document.getElementById('summary-result');
  const summarizeBtn = document.getElementById('summarize-chat');
  const actionsEl = document.getElementById('summary-actions');
  summarizeBtn.style.display = 'block';
  actionsEl.style.display = 'none';
  if (clearResult) {
    resultBox.style.display = 'none';
    resultBox.textContent = '';
  }
}

async function doLocalSave(markdown, title, savePath, msgEl) {
  try {
    const downloadId = await saveToLocal(markdown, title, savePath);
    msgEl.textContent = `已下载: ${title || '会话'} (ID: ${downloadId})`;
    msgEl.className = 'msg success';
  } catch (err) {
    msgEl.textContent = '浏览器下载受限，正在页面内生成下载链接...';
    msgEl.className = 'msg info';
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error('无法获取标签页');
      const filename = (title || 'chat-' + Date.now())
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '-')
        .substring(0, 100) + '.md';
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (md, fname) => {
          const blob = new Blob([md], { type: 'text/markdown' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fname;
          a.style.cssText = 'position:fixed;top:10px;left:10px;z-index:2147483647;padding:10px 16px;background:#007AFF;color:#fff;border-radius:8px;text-decoration:none;font-family:sans-serif;font-size:13px;box-shadow:0 4px 12px rgba(0,0,0,0.15);';
          a.textContent = 'Chat Drop: 点击下载 markdown';
          document.body.appendChild(a);
          a.click();
          setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 5000);
        },
        args: [markdown, filename]
      });
      msgEl.textContent = '已在页面左上角生成下载链接，5 秒内自动下载';
      msgEl.className = 'msg success';
    } catch (fallbackErr) {
      msgEl.textContent = `下载失败: ${fallbackErr.message}`;
      msgEl.className = 'msg error';
    }
  }
}

async function injectMarkdownUtils(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['markdown-utils.js']
  });
}

function withTimeout(promise, ms, timeoutMsg) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(timeoutMsg)), ms);
    promise.then((val) => {
      clearTimeout(timer);
      resolve(val);
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function getSetting(key) {
  const result = await chrome.storage.sync.get(key);
  return result[key];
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

function normalizeDownloadSubPath(savePath) {
  if (!savePath) return '';
  let p = savePath.replace(/^~\//, '').replace(/^\//, '');
  if (p.startsWith('Users/') || p.startsWith('home/')) {
    const parts = p.split('/');
    if (parts.length >= 3) {
      p = parts.slice(2).join('/');
    }
  }
  return p.replace(/\/+/g, '/').replace(/\/$/, '');
}

async function saveToLocal(content, title, savePath) {
  const baseName = (title || 'chat-' + Date.now())
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '-')
    .substring(0, 100) + '.md';

  const subPath = normalizeDownloadSubPath(savePath);
  const filename = subPath ? `${subPath}/${baseName}` : baseName;

  const blob = new Blob([content], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);

  return new Promise((resolve, reject) => {
    chrome.downloads.download({
      url: url,
      filename: filename,
      saveAs: false
    }, (downloadId) => {
      URL.revokeObjectURL(url);
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (typeof downloadId === 'undefined') {
        reject(new Error('下载被取消或失败'));
      } else {
        resolve(downloadId);
      }
    });
  });
}

function showMsg(elementId, text, type) {
  const el = document.getElementById(elementId);
  el.textContent = text;
  el.className = `msg ${type}`;
  setTimeout(() => {
    el.textContent = '';
    el.className = 'msg';
  }, 3000);
}
