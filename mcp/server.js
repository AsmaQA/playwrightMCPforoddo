#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { z } = require('zod');
const { chromium } = require('playwright');

const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');

const ROOT = process.cwd();
const resolveSafe = (p) => {
  const full = path.resolve(ROOT, p);
  if (!full.startsWith(ROOT)) throw new Error('Refused path outside workspace');
  return full;
};

function parsePlaywrightFailures(output) {
  const lines = output.split('\n');
  const interesting = lines.filter((l) =>
    l.includes('Error:') ||
    l.includes('Timeout') ||
    l.includes('locator.') ||
    l.includes('expect(') ||
    l.includes('strict mode violation') ||
    l.includes('Test timeout') ||
    l.includes('page.goto') ||
    l.includes('Element is not attached') ||
    l.includes('Target closed')
  );
  return interesting.slice(-80);
}

const server = new McpServer({ name: 'swaglabs-pw-mcp', version: '1.0.0' });

server.tool(
  'snapshot',
  'Open a URL in Playwright and return page HTML, accessibility snapshot, and a full-page screenshot (base64).',
  {
    url: z.string().url(),
    waitFor: z.enum(['domcontentloaded', 'load', 'networkidle']).default('domcontentloaded'),
  },
  async ({ url, waitFor }) => {
    let browser = null;
    try {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage();

      await page.goto(url, { waitUntil: waitFor });

      const html = await page.content();
      const png = await page.screenshot({ fullPage: true });
      await browser.close();

      // Note: page.accessibility is not available in recent Playwright versions
      // Provide metadata from HTML analysis for accessibility purposes
      const a11y = {
        note: 'Accessibility snapshot not available in current Playwright version. Using HTML-based analysis.',
        availableInHTML: true,
      };

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                url,
                html,
                a11y,
                screenshotBase64: png.toString('base64'),
                note:
                  'Prefer a11y-based locators (getByRole/getByLabel). Use HTML to find ids, names, labels, placeholders. Avoid XPath.',
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (error) {
      if (browser) await browser.close();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                error: error.message,
                stack: error.stack,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  }
);

server.tool(
  'patchFile',
  'Replace a specific token string in a file with provided code (safe within workspace).',
  {
    filePath: z.string(),
    search: z.string(),
    replace: z.string(),
  },
  async ({ filePath, search, replace }) => {
    const full = resolveSafe(filePath);
    const before = fs.readFileSync(full, 'utf8');

    if (!before.includes(search)) {
      return { content: [{ type: 'text', text: `Search token not found in ${filePath}` }] };
    }

    const after = before.replace(search, replace);
    fs.writeFileSync(full, after, 'utf8');

    return { content: [{ type: 'text', text: `Patched: ${filePath}` }] };
  }
);

server.tool(
  'runTests',
  'Run Playwright tests (npx playwright test). Returns exitCode, summarized failure lines, and report paths.',
  {
    grep: z.string().optional(),
  },
  async ({ grep }) => {
    const args = ['playwright', 'test'];
    if (grep) args.push('-g', grep);

    const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const child = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });

    let out = '';
    let err = '';

    for await (const c of child.stdout) out += c.toString();
    for await (const c of child.stderr) err += c.toString();

    const code = await new Promise((res) => child.on('close', res));

    const combined = `${out}\n${err}`;
    const failures = parsePlaywrightFailures(combined);

    const reportPath = path.join(ROOT, 'playwright-report', 'index.html');
    const jsonPath = path.join(ROOT, 'playwright-report', 'report.json');

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              exitCode: code,
              failures,
              report: fs.existsSync(reportPath) ? reportPath : null,
              jsonReport: fs.existsSync(jsonPath) ? jsonPath : null,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);
server.tool(
  'autoLoginPatch',
  'Open saucedemo, auto-detect robust locators from HTML, patch the login test, run it, and return failures + report path.',
  {
    url: z.string().url().default('https://www.saucedemo.com/'),
    filePath: z.string().default('tests/login.spec.js'),
    token: z.string().default('// MCP_INSERT_LOCATORS'),
    usernameValue: z.string().default('standard_user'),
    passwordValue: z.string().default('secret_sauce'),
    waitFor: z.enum(['domcontentloaded', 'load', 'networkidle']).default('domcontentloaded'),
    grep: z.string().default('Swag Labs - login'),
  },
  async ({ url, filePath, token, usernameValue, passwordValue, waitFor, grep }) => {
    // 1) Load page and capture HTML
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: waitFor });
    const html = await page.content();
    await browser.close();

    // 2) Verify candidate selectors exist in HTML (simple but effective for ids/data-test)
    const exists = (selector) => {
      if (selector.startsWith('#')) {
        const id = selector.slice(1);
        return html.includes(`id="${id}"`) || html.includes(`id='${id}'`);
      }
      const m = selector.match(/^\[data-test=["'](.+)["']\]$/);
      if (m) {
        const v = m[1];
        return html.includes(`data-test="${v}"`) || html.includes(`data-test='${v}'`);
      }
      return false;
    };

    // 3) Choose best locators (verified)
    const pick = (arr) => arr.find(exists) || arr[0];

    const userSel = pick(['#user-name', '[data-test="username"]']);
    const passSel = pick(['#password', '[data-test="password"]']);
    const loginSel = pick(['#login-button', '[data-test="login-button"]']);

    // 4) Patch file at token
    const full = resolveSafe(filePath);
    const before = fs.readFileSync(full, 'utf8');
    if (!before.includes(token)) {
      return { content: [{ type: 'text', text: `Token not found in ${filePath}: ${token}` }] };
    }

    const replace = `
  // Auto-generated locators (verified in HTML)
  const username = page.locator('${userSel}');
  const password = page.locator('${passSel}');
  const loginBtn = page.locator('${loginSel}');

  await username.fill('${usernameValue}');
  await password.fill('${passwordValue}');
  await loginBtn.click();
`.trim();

    fs.writeFileSync(full, before.replace(token, replace), 'utf8');

    // 5) Run the test (Playwright)
    const args = ['playwright', 'test'];
    if (grep) args.push('-g', grep);

    const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const child = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });

    let out = '';
    let err = '';
    for await (const c of child.stdout) out += c.toString();
    for await (const c of child.stderr) err += c.toString();

    const code = await new Promise((res) => child.on('close', res));

    const combined = `${out}\n${err}`;
    const failures = parsePlaywrightFailures(combined);

    const reportPath = path.join(ROOT, 'playwright-report', 'index.html');
    const jsonPath = path.join(ROOT, 'playwright-report', 'report.json');

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              detectedLocators: { username: userSel, password: passSel, login: loginSel },
              exitCode: code,
              failures,
              report: fs.existsSync(reportPath) ? reportPath : null,
              jsonReport: fs.existsSync(jsonPath) ? jsonPath : null,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);


(async () => {
  const transport = new StdioServerTransport();
  await server.connect(transport);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
