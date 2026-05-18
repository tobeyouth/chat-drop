// Service worker for Chat Drop extension

const DEFAULTS = {
  savePath: '~/chat-drop/drops/',
  serverUrl: 'http://localhost:3131',
  useServer: false
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.set({
    savePath: '~/chat-drop/drops/',
    summaryPrompt: '帮我总结当前会话的内容，输出为 markdown 格式',
    apiKey: '',
    serverUrl: 'http://localhost:3131',
    useServer: false,
    provider: 'anthropic',
    apiBase: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-20250514'
  });
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'save-current-chat') {
    await quickSave();
  }
});

async function quickSave() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !tab.url?.startsWith('http')) return;

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['markdown-utils.js']
    });

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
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
    });
    const chatData = results[0]?.result;
    if (!chatData || !chatData.messages || chatData.messages.length === 0) return;

    const time = new Date().toLocaleString('zh-CN');
    let md = `# ${chatData.title || 'AI Chat 会话'}\n\n`;
    md += `> **来源**: ${chatData.source}\n`;
    md += `> **保存时间**: ${time}\n`;
    md += `> **消息数**: ${chatData.messages.length}\n\n`;
    md += `---\n\n`;
    chatData.messages.forEach((msg) => {
      const roleLabel = msg.role === 'user' ? '👤 用户' : '🤖 AI';
      md += `## ${roleLabel}\n\n${msg.content}\n\n`;
    });

    const settings = await chrome.storage.sync.get(['useServer', 'serverUrl', 'savePath']);
    const useServer = !!settings.useServer;
    const serverUrl = settings.serverUrl || DEFAULTS.serverUrl;
    const savePath = settings.savePath || DEFAULTS.savePath;

    if (useServer) {
      try {
        const resp = await fetch(`${serverUrl}/save`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: chatData.title, markdown: md, savePath })
        });
        if (resp.ok) return;
      } catch (e) {}
    }

    // Fallback to download
    const baseName = (chatData.title || 'chat-' + Date.now())
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '-')
      .substring(0, 100) + '.md';

    let subPath = savePath.replace(/^~\//, '').replace(/^\//, '');
    if (subPath.startsWith('Users/') || subPath.startsWith('home/')) {
      const parts = subPath.split('/');
      if (parts.length >= 3) subPath = parts.slice(2).join('/');
    }
    subPath = subPath.replace(/\/+/g, '/').replace(/\/$/, '');
    const filename = subPath ? `${subPath}/${baseName}` : baseName;

    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename, saveAs: false });
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error('Chat Drop quick save failed', e);
  }
}
