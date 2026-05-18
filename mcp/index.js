import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const SERVER_URL = process.env.CHAT_DROP_SERVER_URL || 'http://localhost:3131';

async function fetchAndSave(url, savePath) {
  const response = await fetch(`${SERVER_URL}/fetch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, savePath })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to fetch chat: ${error}`);
  }

  return response.json();
}

async function summarize(messages, prompt) {
  const response = await fetch(`${SERVER_URL}/summarize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, prompt })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to summarize: ${error}`);
  }

  return response.json();
}

const tools = [
  {
    name: 'fetch_chat',
    description: 'Fetch and save an AI chat from a share URL',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The share URL of the AI chat' },
        savePath: { type: 'string', description: 'Local path to save the markdown file' }
      },
      required: ['url']
    }
  },
  {
    name: 'summarize_chat',
    description: 'Summarize chat messages using AI',
    inputSchema: {
      type: 'object',
      properties: {
        messages: {
          type: 'array',
          description: 'Array of chat messages with role and content',
          items: {
            type: 'object',
            properties: {
              role: { type: 'string', enum: ['user', 'assistant'] },
              content: { type: 'string' }
            }
          }
        },
        prompt: { type: 'string', description: 'Custom prompt for summarization' }
      },
      required: ['messages']
    }
  }
];

const server = new Server(
  { name: 'chat-drop-mcp', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  try {
    switch (name) {
      case 'fetch_chat': {
        const result = await fetchAndSave(args.url, args.savePath);
        return {
          content: [{ type: 'text', text: `Saved chat: ${result.title}\nMessages: ${result.messageCount}\nPath: ${result.path || 'N/A'}` }]
        };
      }
      case 'summarize_chat': {
        const result = await summarize(args.messages, args.prompt);
        return {
          content: [{ type: 'text', text: result.summary }]
        };
      }
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (err) {
    return {
      content: [{ type: 'text', text: `Error: ${err.message}` }],
      isError: true
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
console.error('Chat Drop MCP server running on stdio');
