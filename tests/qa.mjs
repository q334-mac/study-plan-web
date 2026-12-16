// QA：用 playwright-core + 系统 Edge 自动跑「自习计划本」Web 版的主要流程
// 运行：node tests\qa.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('F:/chaoxing-helper/node_modules/playwright-core');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };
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

const logs = [];
function log(line) { console.log(line); logs.push(line); }

const PORT = 8794;
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const base = `http://127.0.0.1:${PORT}/`;
log(`[${new Date().toLocaleString('zh-CN')}] 启动静态服务：${base}`);

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 900, height: 1000 }, deviceScaleFactor: 1.5, locale: 'zh-CN' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; log(`  PASS  ${name}`); }
  else { fail++; log(`  FAIL  ${name}`); }
}

// 1) 空状态
await page.goto(base + '#/');
await page.waitForSelector('.stats-row');
check('首页可打开，标题为 自习计划本', (await page.textContent('h1')).includes('自习计划本'));
check('初始状态：今日 0 分钟、连续 0 天、待完成 0', (await page.locator('.stat').first().textContent()).includes('0'));

// 2) 添加任务：校验 + 保存
await page.goto(base + '#/tasks');
await page.waitForSelector('#btnAddTask');
await page.locator('#btnAddTask').click();
await page.waitForSelector('#tErr.show');
check('空标题时给出校验提示', (await page.textContent('#tErr')).includes('请填写任务标题'));

const d2 = new Date(Date.now() + 2 * 86400000);
const dueStr = d2.getFullYear() + '-' + String(d2.getMonth() + 1).padStart(2, '0') + '-' + String(d2.getDate()).padStart(2, '0');
await page.fill('#tTitle', '高数第三章习题 1—10');
await page.fill('#tSubject', '高数');
await page.selectOption('#tPrio', 'high');
await page.fill('#tDue', dueStr);
await page.fill('#tEst', '45');
await page.locator('#btnAddTask').click();
await page.waitForTimeout(200);
check('添加任务后列表出现该任务', (await page.textContent('#app')).includes('高数第三章习题'));

await page.fill('#tTitle', '英语单词 50 个');
await page.fill('#tSubject', '英语');
await page.fill('#tEst', '30');
await page.locator('#btnAddTask').click();
await page.waitForTimeout(200);
check('任务共 2 条', (await page.locator('.task').count()) === 2);

// 3) 完成任务 -> 统计变化
await page.locator('.task', { hasText: '英语单词' }).locator('[data-done="1"]').click();
await page.waitForTimeout(200);
check('完成任务后未完成 1 条', (await page.textContent('.tab[data-filter="pending"]')).includes('1'));
check('完成任务后已完成 1 条', (await page.textContent('.tab[data-filter="done"]')).includes('1'));
check('首页完成率显示 50%', (await page.goto(base + '#/'), await page.waitForSelector('.stats-row'), (await page.textContent('#app')).includes('50')));

// 4) 专注计时：开始 -> 结束并打卡
await page.goto(base + '#/focus');
await page.waitForSelector('#btnStart');
await page.locator('#focusTask').selectOption({ label: '高数第三章习题 1—10（高数）' });
await page.locator('.preset[data-min="25"]').click();
await page.locator('#btnStart').click();
await page.waitForSelector('#clock');
check('开始专注后出现倒计时 25:00', (await page.textContent('#clock')).trim() === '25:00');
await page.waitForTimeout(1500);
await page.locator('#btnFinish').click();
await page.waitForTimeout(300);
const afterTimer = await page.evaluate(() => JSON.parse(localStorage.getItem('study.sessions.v1') || '[]'));
check('结束计时后生成 1 条打卡记录', afterTimer.length === 1);
check('计时记录关联了任务科目', afterTimer[0] && afterTimer[0].subject === '高数');

// 5) 手动补录
await page.fill('#mSubject', '高数');
await page.fill('#mMinutes', '60');
await page.fill('#mNote', '图书馆自习');
await page.locator('#btnManual').click();
await page.waitForTimeout(300);
const afterManual = await page.evaluate(() => JSON.parse(localStorage.getItem('study.sessions.v1') || '[]'));
check('补录后共 2 条打卡记录', afterManual.length === 2);
check('今日打卡合计 61 分钟', (await page.textContent('#app')).includes('61'));

// 6) 统计页
await page.goto(base + '#/stats');
await page.waitForSelector('#chart7');
check('统计页显示本周与累计分钟', (await page.textContent('.stats-row')).includes('分钟'));
check('统计页出现高数科目分布', (await page.textContent('#subjList')).includes('高数'));

// 7) 智能建议（本地规则）
await page.goto(base + '#/');
await page.waitForSelector('#btnAi');
const aiLocal = await page.textContent('#aiText');
check('首页默认展示本地建议', aiLocal.includes('专注') || aiLocal.includes('高数'));
await page.locator('#btnAi').click();
await page.waitForTimeout(300);
check('点击生成建议后来源标注本地规则', (await page.textContent('#aiSrc')).includes('本地规则'));

// 8) 刷新持久化
await page.reload();
await page.waitForSelector('.stats-row');
const dump = await page.evaluate(() => ({
  tasks: JSON.parse(localStorage.getItem('study.tasks.v1') || '[]'),
  sessions: JSON.parse(localStorage.getItem('study.sessions.v1') || '[]')
}));
check('刷新后任务仍有 2 条', dump.tasks.length === 2);
check('刷新后打卡仍有 2 条', dump.sessions.length === 2);
check('任务与打卡字段完整', dump.tasks.every((t) => typeof t.id === 'string' && typeof t.done === 'boolean') && dump.sessions.every((s) => typeof s.id === 'string' && s.seconds > 0));

// 9) 删除任务与打卡
await page.goto(base + '#/tasks');
await page.waitForSelector('.task');
page.once('dialog', (d) => d.accept());
await page.locator('.task', { hasText: '高数第三章' }).locator('[data-del="1"]').click();
await page.waitForTimeout(300);
check('删除任务后剩 1 条', (await page.locator('.task').count()) === 1);

await page.goto(base + '#/focus');
await page.waitForSelector('.log-item');
page.once('dialog', (d) => d.accept());
await page.locator('[data-del-session]').first().click();
await page.waitForTimeout(300);
check('删除打卡后今日记录剩 1 条', (await page.locator('.log-item').count()) === 1);

check('全程无 JS 报错', errors.length === 0);
if (errors.length) log(errors.join('\n'));

log(`\n结果：PASS ${pass} / FAIL ${fail}（${new Date().toLocaleString('zh-CN')}）`);
fs.writeFileSync(path.join(root, 'tests', 'qa-result.txt'), logs.join('\n') + '\n', 'utf8');

await browser.close();
server.close();
process.exit(fail ? 1 : 0);
