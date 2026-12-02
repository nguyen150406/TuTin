// Chụp màn hình app thật theo mục "captures" trong storyboard.json.
// Mỗi capture: mở URL (đăng nhập bằng tài khoản demo nếu có role), chạy các bước, chụp ảnh
// và ghi lại vị trí phần tử "focus" để Remotion zoom/làm nổi bật đúng chỗ.
// Dùng: node scripts/capture.mjs [captureId ...]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const sb = JSON.parse(fs.readFileSync(path.join(ROOT, 'storyboard.json'), 'utf8'));
const OUT_DIR = path.join(ROOT, 'public', 'captures');
const INDEX = path.join(ROOT, 'public', 'captures.json');
fs.mkdirSync(OUT_DIR, { recursive: true });

const ACCOUNTS = { buyer: 'buyer@trustmart.demo', seller: 'seller@trustmart.demo', shop: 'shop@trustmart.demo', admin: 'admin@trustmart.demo' };
const PASSWORD = 'Demo@12345';
const VIEWPORT = { width: 1440, height: 900 };
const MAX_HEIGHT = 2600; // giới hạn chiều cao ảnh full-page (px CSS)

const only = process.argv.slice(2);
const list = sb.captures.filter((c) => !only.length || only.includes(c.id));
const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, 'utf8')) : {};

const browser = await chromium.launch();
try {
  for (const cap of list) {
    const t0 = Date.now();
    const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, locale: 'vi-VN' });
    // Tắt bong bóng chào của widget chat nổi (app chỉ hiện nó một lần mỗi phiên) để không che nội dung.
    await ctx.addInitScript(() => sessionStorage.setItem('tm_widget_teased', '1'));
    const page = await ctx.newPage();
    try {
      if (cap.role) await login(page, cap.role);
      await page.goto(sb.baseUrl + cap.url);
      await settle(page);
      for (const step of cap.steps ?? []) await runStep(page, step);
      await settle(page);

      const fullPage = cap.fullPage !== false;
      const docHeight = fullPage ? Math.min(MAX_HEIGHT, await page.evaluate(() => document.documentElement.scrollHeight)) : VIEWPORT.height;
      const focus = await findFocus(page, cap, fullPage);
      if (fullPage) await page.evaluate(() => window.scrollTo(0, 0));
      const file = `${cap.id}.png`;
      await page.screenshot({ path: path.join(OUT_DIR, file), fullPage, clip: fullPage ? { x: 0, y: 0, width: VIEWPORT.width, height: docHeight } : undefined });
      index[cap.id] = { file: `captures/${file}`, width: VIEWPORT.width, height: docHeight, focus, capturedAt: new Date().toISOString() };
      console.log(`✓ ${cap.id} (${((Date.now() - t0) / 1000).toFixed(1)}s)${focus ? '' : ' — không tìm thấy focus, dùng toàn trang'}`);
    } catch (e) {
      console.error(`✗ ${cap.id}: ${e.message.split('\n')[0]}`);
      process.exitCode = 1;
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2));
}

async function login(page, role) {
  const email = ACCOUNTS[role] ?? role;
  const r = await page.request.post(`${sb.apiUrl}/auth/login`, { data: { email, password: PASSWORD } });
  if (!r.ok()) throw new Error(`Đăng nhập ${email} thất bại (${r.status()})`);
  const j = await r.json();
  await page.goto(sb.baseUrl + '/');
  await page.evaluate(([a, rf]) => { localStorage.setItem('tm_access', a); localStorage.setItem('tm_refresh', rf); }, [j.accessToken, j.refreshToken]);
}

async function settle(page, timeout = 60000) {
  await page.waitForLoadState('networkidle', { timeout }).catch(() => {});
  await page.getByText(/Đang tải|Đang phân tích/).first().waitFor({ state: 'hidden', timeout }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

async function runStep(page, step) {
  if (step.click) {
    const btn = page.getByRole('button', { name: step.click }).first();
    await ((await btn.count()) ? btn : page.getByText(step.click).first()).click();
  } else if (step.fill) {
    const [selector, text] = step.fill;
    await page.locator(selector).first().fill(text);
  } else if (step.waitText) {
    await page.getByText(step.waitText).first().waitFor({ timeout: 60000 });
  } else if (step.waitGone) {
    await page.waitForTimeout(1000);
    await page.getByText(step.waitGone).first().waitFor({ state: 'hidden', timeout: step.timeout ?? 90000 });
  } else if (step.waitIdle) {
    await page.waitForTimeout(1500);
    await settle(page, step.waitIdle);
  } else if (step.wait) {
    await page.waitForTimeout(step.wait);
  }
}

// Trả về khung phần tử cần làm nổi bật, theo toạ độ của ảnh chụp (px CSS).
async function findFocus(page, cap, fullPage) {
  const loc = cap.focusSelector ? page.locator(cap.focusSelector).first() : cap.focus ? page.getByText(cap.focus).first() : null;
  if (!loc || !(await loc.count())) return null;
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const box = await loc.boundingBox();
  if (!box) return null;
  const scrollY = fullPage ? await page.evaluate(() => window.scrollY) : 0;
  const pad = cap.focusPadding ?? 24;
  // Mở rộng khung sang khối cha (card) để zoom thấy đủ ngữ cảnh.
  const card = await loc.evaluate((el, pad) => {
    let n = el;
    for (let i = 0; i < 6 && n.parentElement; i++) {
      n = n.parentElement;
      const r = n.getBoundingClientRect();
      if (r.width >= 420 && r.height >= 120) return { x: r.x, y: r.y, width: r.width, height: r.height };
    }
    const r = el.getBoundingClientRect();
    return { x: r.x - pad, y: r.y - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
  }, pad);
  const b = cap.focusSelector === 'main' || cap.focusSelector === 'h1' ? box : card;
  return { x: Math.max(0, b.x), y: Math.max(0, b.y + scrollY), w: b.width, h: Math.min(b.height, 900) };
}
