// 生成文档用截图：先注入固定的示例任务与打卡数据，再逐屏截图
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('F:/chaoxing-helper/node_modules/playwright-core');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'screenshots', 'doc');
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(root, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(root)) { res.statusCode = 403; return res.end('forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
});
const PORT = 8795;
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const base = `http://127.0.0.1:${PORT}/`;

const D = 24 * 3600 * 1000;
const now = Date.now()
const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
const T0 = todayStart.getTime();

const tasks = [
  { id: 't_demo_1', title: '高数第三章习题 1—10', subject: '高数', dueAt: now + 2 * D, estimateMin: 45, priority: 'high', note: '', done: false, createdAt: now - 3 * D, doneAt: null },
  { id: 't_demo_2', title: '英语单词 50 个', subject: '英语', dueAt: now + 1 * D, estimateMin: 30, priority: 'normal', note: '', done: false, createdAt: now - 2 * D, doneAt: null },
  { id: 't_demo_3', title: '数据结构实验报告', subject: '数据结构', dueAt: now - 1 * D, estimateMin: 90, priority: 'high', note: '', done: false, createdAt: now - 5 * D, doneAt: null },
  { id: 't_demo_4', title: '线性代数第一章复习', subject: '线代', dueAt: null, estimateMin: 60, priority: 'low', note: '', done: true, createdAt: now - 6 * D, doneAt: now - 2 * D },
  { id: 't_demo_5', title: '近代史读书笔记', subject: '近代史', dueAt: now + 4 * D, estimateMin: 40, priority: 'normal', note: '', done: false, createdAt: now - 1 * D, doneAt: null }
];

function mkSession(id, taskId, subject, minutes, dayOffset, note, hour) {
  const day = T0 - dayOffset * D
  const createdAt = day + (hour || 20) * 3600 * 1000
  return { id, taskId, subject, seconds: minutes * 60, note: note || '', day, createdAt }
}
const sessions = [
  mkSession('s_demo_1', 't_demo_2', '英语', 25, 0, '背单词', 20),
  mkSession('s_demo_2', 't_demo_1', '高数', 60, 0, '图书馆自习', 21),
  mkSession('s_demo_3', 't_demo_1', '高数', 45, 1, '', 20),
  mkSession('s_demo_4', 't_demo_3', '数据结构', 30, 1, '', 21),
  mkSession('s_demo_5', 't_demo_2', '英语', 50, 2, '', 19),
  mkSession('s_demo_6', 't_demo_1', '高数', 40, 3, '', 20),
  mkSession('s_demo_7', 't_demo_4', '线代', 30, 5, '', 18)
];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 900, height: 1000 }, deviceScaleFactor: 2, locale: 'zh-CN' });
const page = await context.newPage();

await page.goto(base + '#/');
await page.evaluate((data) => {
  localStorage.setItem('study.tasks.v1', JSON.stringify(data.tasks));
  localStorage.setItem('study.sessions.v1', JSON.stringify(data.sessions));
}, { tasks, sessions });
await page.reload();
await page.waitForSelector('.stats-row');

const shot = async (name, opts = {}) => {
  if (opts.full !== false) {
    await page.evaluate(() => window.scrollTo(0, 0));
    const h = await page.evaluate(() => Math.ceil(document.getElementById('app').getBoundingClientRect().bottom + 24));
    await page.screenshot({ path: path.join(outDir, name), clip: { x: 0, y: 0, width: 900, height: Math.max(h, 200) } });
  } else {
    await page.screenshot({ path: path.join(outDir, name) });
  }
  console.log('saved', name);
};

// 1 概览（统计卡 + 智能建议 + 待办）
await shot('01-概览-统计与建议.png');

// 2 任务列表
await page.locator('.nav button[data-route="/tasks"]').click();
await page.waitForSelector('#btnAddTask');
await shot('02-任务-列表.png');

// 3 任务添加校验失败
await page.locator('#btnAddTask').click();
await page.waitForSelector('#tErr.show');
await shot('03-任务-添加校验.png');

// 4 任务页已完成筛选
await page.locator('.tab[data-filter="done"]').click();
await page.waitForTimeout(150);
await shot('04-任务-已完成.png');
await page.locator('.tab[data-filter="all"]').click();

// 5 专注页：开始 25 分钟计时
await page.goto(base + '#/focus');
await page.waitForSelector('#btnStart');
await page.locator('#focusTask').selectOption({ label: '高数第三章习题 1—10（高数）' });
await page.locator('.preset[data-min="25"]').click();
await page.locator('#btnStart').click();
await page.waitForSelector('#clock');
await page.waitForTimeout(1100);
await shot('05-专注-计时中.png');
await page.locator('#btnFinish').click();
await page.waitForTimeout(2600);

// 6 专注页：打卡记录与补录（整页）
await page.goto(base + '#/focus');
await page.waitForSelector('#btnManual');
await shot('06-专注-打卡与补录.png');

// 7 统计页
await page.goto(base + '#/stats');
await page.waitForSelector('#chart7');
await page.waitForTimeout(200);
await shot('07-统计-周视图.png');

// 8 智能设置弹窗
await page.goto(base + '#/');
await page.waitForSelector('#btnAiSet');
await page.locator('#btnAiSet').click();
await page.waitForSelector('#aiSave');
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(outDir, '08-智能设置弹窗.png'), clip: { x: 0, y: 0, width: 900, height: 720 } });
console.log('saved', '08-智能设置弹窗.png');

// 9 QA 日志
const logText = fs.readFileSync(path.join(root, 'tests', 'qa-result.txt'), 'utf8');
const logPage = await context.newPage();
await logPage.setViewportSize({ width: 900, height: 640 });
await logPage.setContent(
  '<body style="margin:0;background:#1e1e1e;color:#d6e2d0;font-family:Consolas,\'Microsoft YaHei\',monospace">' +
  '<div style="padding:14px 18px;background:#2c2c2c;color:#cfd8c8;font-size:14px">终端 — node tests\\qa.mjs（自动化测试输出）</div>' +
  '<pre style="margin:0;padding:16px 18px;font-size:14px;line-height:1.6;white-space:pre-wrap">' +
  logText.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</pre></body>'
);
await logPage.screenshot({ path: path.join(outDir, '09-QA测试日志.png'), fullPage: true });
console.log('saved', '09-QA测试日志.png');

await browser.close();
server.close();
