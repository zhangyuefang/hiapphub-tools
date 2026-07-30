#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { HiAppHub } from '@hiapphub/sdk';

let hub: HiAppHub | null = null;

async function getHub(): Promise<HiAppHub> {
  if (!hub) {
    hub = await HiAppHub.connect({ maxRetries: 20, retryDelayMs: 1000, timeoutMs: 20000 });
  }
  return hub;
}

async function withHub<T>(fn: (h: HiAppHub) => Promise<T>): Promise<T> {
  try {
    const h = await getHub();
    return await fn(h);
  } catch (e: any) {
    if (e?.code === 'UNAUTHORIZED' || e?.message?.includes('token')) {
      hub = null;
      const h = await getHub();
      return await fn(h);
    }
    throw e;
  }
}

const server = new McpServer({
  name: 'hiapphub',
  version: '0.1.0',
});

server.registerTool(
  'hiapphub_status',
  {
    description: 'Get HiAppHub runtime status - lists all running apps',
    inputSchema: z.object({}),
  },
  async () => {
    return withHub(async (h) => {
      const apps = await h.apps();
      return { content: [{ type: 'text', text: JSON.stringify({ running: true, apps }, null, 2) }] };
    });
  }
);

server.registerTool(
  'hiapphub_list_projects',
  {
    description: 'List all running HAP projects/applications',
    inputSchema: z.object({}),
  },
  async () => {
    return withHub(async (h) => {
      const apps = await h.apps();
      return { content: [{ type: 'text', text: JSON.stringify(apps, null, 2) }] };
    });
  }
);

server.registerTool(
  'hiapphub_open_project',
  {
    description: 'Open and run a HAP project by its directory path',
    inputSchema: z.object({
      projectDir: z.string().describe('Absolute path to the HAP app directory containing manifest.json'),
    }),
  },
  async ({ projectDir }) => {
    return withHub(async (h) => {
      const project = await h.openProject(projectDir);
      return { content: [{ type: 'text', text: JSON.stringify({ started: true, appId: project.appId }) }] };
    });
  }
);

server.registerTool(
  'hiapphub_eval',
  {
    description: 'Execute JavaScript code in a running HAP app window',
    inputSchema: z.object({
      appId: z.string().describe('Application ID (e.g. com.developer.myapp, hiapphub-devtools, hiapphub-shell)'),
      code: z.string().describe('JavaScript code to execute'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, code, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      const result = await win.eval(code);
      return { content: [{ type: 'text', text: JSON.stringify({ result }) }] };
    });
  }
);

server.registerTool(
  'hiapphub_click',
  {
    description: 'Click an element in a running HAP app window',
    inputSchema: z.object({
      appId: z.string().describe('Application ID'),
      selector: z.string().describe('CSS selector of element to click'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, selector, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      await win.click(selector);
      return { content: [{ type: 'text', text: JSON.stringify({ clicked: true, selector }) }] };
    });
  }
);

server.registerTool(
  'hiapphub_type',
  {
    description: 'Type text into an element in a running HAP app window',
    inputSchema: z.object({
      appId: z.string().describe('Application ID'),
      selector: z.string().describe('CSS selector of input element'),
      text: z.string().describe('Text to type'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, selector, text, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      await win.type(selector, text);
      return { content: [{ type: 'text', text: JSON.stringify({ typed: true, selector, text }) }] };
    });
  }
);

server.registerTool(
  'hiapphub_screenshot',
  {
    description: 'Take a screenshot of a running HAP app window (returns base64 PNG)',
    inputSchema: z.object({
      appId: z.string().describe('Application ID'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      const shot = await win.screenshot();
      if (shot.data) {
        return { content: [{ type: 'image', data: shot.data, mimeType: 'image/png' }] };
      }
      return { content: [{ type: 'text', text: 'Screenshot failed' }], isError: true };
    });
  }
);

server.registerTool(
  'hiapphub_dom_query',
  {
    description: 'Query DOM elements in a running HAP app window',
    inputSchema: z.object({
      appId: z.string().describe('Application ID'),
      selector: z.string().describe('CSS selector, XPath (starting with /), or text= query'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, selector, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      const result = await win.query(selector);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    });
  }
);

server.registerTool(
  'hiapphub_wait_for',
  {
    description: 'Wait for a DOM element to appear in a running HAP app window',
    inputSchema: z.object({
      appId: z.string().describe('Application ID'),
      selector: z.string().describe('CSS selector to wait for'),
      timeout: z.number().optional().describe('Timeout in milliseconds, defaults to 5000'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, selector, timeout, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      const found = await win.waitForSelector(selector, timeout || 5000);
      return { content: [{ type: 'text', text: JSON.stringify({ found, selector }) }] };
    });
  }
);

server.registerTool(
  'hiapphub_bounds',
  {
    description: 'Get window position and size of a running HAP app',
    inputSchema: z.object({
      appId: z.string().describe('Application ID'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      const bounds = await win.bounds();
      return { content: [{ type: 'text', text: JSON.stringify(bounds) }] };
    });
  }
);

server.registerTool(
  'hiapphub_resize',
  {
    description: 'Resize a running HAP app window',
    inputSchema: z.object({
      appId: z.string().describe('Application ID'),
      width: z.number().describe('New width in pixels'),
      height: z.number().describe('New height in pixels'),
      window: z.string().optional().describe('Window label, defaults to "main"'),
    }),
  },
  async ({ appId, width, height, window }) => {
    return withHub(async (h) => {
      const win = h.window(appId, window || 'main');
      await win.resize(width, height);
      return { content: [{ type: 'text', text: JSON.stringify({ resized: true, width, height }) }] };
    });
  }
);

server.registerTool(
  'hiapphub_close_project',
  {
    description: 'Close a running HAP project/application',
    inputSchema: z.object({
      appId: z.string().describe('Application ID to close'),
    }),
  },
  async ({ appId }) => {
    return withHub(async (h) => {
      const project = await h.app(appId);
      await project.close();
      return { content: [{ type: 'text', text: JSON.stringify({ closed: true, appId }) }] };
    });
  }
);

server.registerTool(
  'hiapphub_devtools_state',
  {
    description: 'Get DevTools current state (view, workspace, active project, vite status)',
    inputSchema: z.object({}),
  },
  async () => {
    return withHub(async (h) => {
      const state = await h.devtoolsState();
      return { content: [{ type: 'text', text: JSON.stringify(state, null, 2) }] };
    });
  }
);

server.registerTool(
  'hiapphub_devtools_projects',
  {
    description: 'List all projects in current DevTools workspace with their status',
    inputSchema: z.object({}),
  },
  async () => {
    return withHub(async (h) => {
      const list = await h.devtoolsProjects();
      return { content: [{ type: 'text', text: JSON.stringify(list, null, 2) }] };
    });
  }
);

server.registerTool(
  'hiapphub_open_workspace',
  {
    description: 'Open an existing workspace directory in DevTools',
    inputSchema: z.object({
      dir: z.string().describe('Absolute path to workspace directory containing hiapphub-workspace.json'),
    }),
  },
  async ({ dir }) => {
    return withHub(async (h) => {
      const result = await h.openWorkspace(dir);
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    });
  }
);

server.registerTool(
  'hiapphub_create_workspace',
  {
    description: 'Create a new workspace in a directory',
    inputSchema: z.object({
      dir: z.string().describe('Absolute path to directory'),
      name: z.string().describe('Workspace name'),
    }),
  },
  async ({ dir, name }) => {
    return withHub(async (h) => {
      const result = await h.createWorkspace(dir, name);
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    });
  }
);

server.registerTool(
  'hiapphub_close_workspace',
  {
    description: 'Close the currently open workspace in DevTools',
    inputSchema: z.object({}),
  },
  async () => {
    return withHub(async (h) => {
      const result = await h.closeWorkspace();
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    });
  }
);

server.registerTool(
  'hiapphub_add_project',
  {
    description: 'Add a new project to the current workspace',
    inputSchema: z.object({
      id: z.string().describe('Project directory name (e.g. "myapp")'),
      type: z.string().describe('Project type: "vue" or "react"'),
    }),
  },
  async ({ id, type }) => {
    return withHub(async (h) => {
      const result = await h.addProjectToWorkspace(id, type);
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    });
  }
);

server.registerTool(
  'hiapphub_start_project',
  {
    description: 'Start Vite dev server for a project (launches dev-runner automatically)',
    inputSchema: z.object({
      id: z.string().optional().describe('Project ID; if omitted, starts the active project'),
    }),
  },
  async ({ id }) => {
    return withHub(async (h) => {
      const result = await h.startProjectVite(id);
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    });
  }
);

server.registerTool(
  'hiapphub_stop_project',
  {
    description: 'Stop Vite dev server and close associated dev-runner for a project',
    inputSchema: z.object({
      id: z.string().optional().describe('Project ID; if omitted, stops the active project'),
    }),
  },
  async ({ id }) => {
    return withHub(async (h) => {
      const result = await h.stopProjectVite(id);
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    });
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[hiapphub-mcp] Server running on stdio');
  getHub().catch(() => {});
}

main();
