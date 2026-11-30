import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const update = process.argv.includes('--update');
const baseline = fileURLToPath(new URL('../docs/courseware-ui/', import.meta.url));
const actual = await mkdtemp(join(tmpdir(), 'courseware-ui-'));

async function checkMatrixLayout(region) {
  const layout = await region.evaluate(el => {
    const body = el.querySelector('.demo-ui-body').getBoundingClientRect();
    const groups = [...el.querySelectorAll('.ct-square')].map(grid => {
      const box = grid.getBoundingClientRect();
      const cell = grid.firstElementChild;
      return { left: box.left, top: box.top, right: box.right, width: box.width,
        cell: cell.getBoundingClientRect().width, font: parseFloat(getComputedStyle(cell).fontSize) };
    });
    return { width: body.width, start: groups[0].left - body.left, end: body.right - groups.at(-1).right, groups };
  });
  const [a, b, result] = layout.groups;
  assert.equal(layout.groups.length, 3);
  assert(Math.abs(layout.start - layout.end) < 2, '矩阵算式左右留白应对称');
  assert((result.right - a.left) / layout.width >= .6, '检查三个实际矩阵在正文栏中的占宽');
  for (const group of [a, b, result]) {
    assert(Math.abs(group.top - a.top) < 1 && Math.abs(group.width - a.width) < 1, '三个矩阵同宽且同排');
    assert.equal(group.font, a.font);
    assert(group.cell >= 36);
  }
  if (layout.width > 600) assert(a.cell >= 60 && a.font >= 18, '宽栏应同步放大格子和数字');
  return a.cell;
}

async function checkRouteLayout(page) {
  const demo = page.getByRole('region', { name: '四条询问各在哪一层结算？' });
  const next = demo.locator('.demo-ui-button-primary');
  await demo.locator('canvas').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const positions = () => demo.evaluate(el => {
    const region = el.getBoundingClientRect();
    const box = selector => el.querySelector(selector).getBoundingClientRect();
    const button = box('.demo-ui-button-primary');
    return {
      cards: box('.ct-route-cards').top - region.top, note: box('.demo-ui-note').top - region.top,
      buttonTop: button.top - region.top, buttonLeft: button.left - region.left,
      buttonWidth: button.width, height: region.height
    };
  });
  const start = await positions();
  const stable = async () => {
    const current = await positions();
    for (const key of Object.keys(start)) {
      assert(Math.abs(current[key] - start[key]) <= 1,
        '分流演示 ' + key + ' 随点步移动：' + start[key] + ' → ' + current[key]);
    }
  };
  const values = demo.locator('.ct-route-value');
  assert((await values.allTextContents()).every(value => !value));
  for (let step = 1; step < 16; step++) {
    if (step === 2) {
      await next.scrollIntoViewIfNeeded();
      const bounds = await next.boundingBox();
      const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      await page.mouse.click(point.x, point.y);
      assert(await next.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), point),
        '揭晓两格后，原点击位置仍应落在下一步按钮上');
    } else {
      await next.click();
    }
    await stable();
    if (step === 2) {
      assert.equal(await values.nth(2).innerText(), 'TF');
      assert.equal(await values.nth(6).innerText(), 'ISH');
      assert.match(await demo.locator('.demo-ui-note').innerText(), /S\[3\] = TF/);
    }
    if (step === 3) assert.match(await demo.locator('.ct-route-cards').innerText(), /TFISH/);
  }
  assert(await next.isDisabled());
  await demo.getByRole('button', { name: '上一步' }).click();
  await stable();
  await demo.getByRole('button', { name: '重置' }).click();
  await stable();
  assert((await values.allTextContents()).every(value => !value));
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const executablePath = process.env.COURSEWARE_CHROME;
  browser = await chromium.launch({ ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader'], headless: true });
  const cellSizes = [];
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 960 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0] + 'design/courseware');
    const sample = page.locator('[data-courseware-ui-sample]');
    const frames = sample.locator('.demo-ui-demo'), bits = frames.first();
    await bits.locator('.ct-equation').waitFor();
    await bits.locator('.ct-tree-layer[data-visible=true] canvas').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const metrics = await frames.evaluateAll(els => els.map(el => {
      const css = getComputedStyle(el);
      const px = name => css.getPropertyValue(name).trim();
      const title = getComputedStyle(el.querySelector('.demo-ui-title'));
      return {
        width: el.getBoundingClientRect().width, left: el.getBoundingClientRect().left, radius: css.borderRadius,
        padding: css.padding, font: css.fontFamily, body: css.fontSize, title: title.fontSize,
        valid: css.borderRadius === '0px' && css.boxShadow === 'none' && css.borderTopWidth === '1px' &&
          [css.borderLeftWidth, css.borderRightWidth, css.borderBottomWidth].every(w => w === '0px') &&
          css.fontSize === px('--viz-body-size') &&
          title.fontSize === px('--viz-title-size') && title.fontFamily === css.fontFamily &&
          el.scrollWidth <= el.clientWidth + 1 && [...el.querySelectorAll('button,select')].every(control =>
            getComputedStyle(control).fontFamily === css.fontFamily &&
            control.clientHeight + 2 >= parseFloat(px('--viz-control-height')))
      };
    }));
    assert.equal(metrics.length, 2);
    assert.deepEqual(metrics[0], metrics[1]);
    assert(metrics[0].valid, JSON.stringify(metrics));
    cellSizes.push(await checkMatrixLayout(frames.nth(1)));
    const canvasStyle = await bits.locator('.ct-tree-layer[data-visible=true] .graph-canvas-surface').evaluate(el => {
      const style = getComputedStyle(el);
      return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth, style.borderRadius];
    });
    assert.deepEqual(canvasStyle, Array(5).fill('0px'), '演示中的画布应与页面融为一体');
    // Renderer entrance animations are time based even with reduced motion.
    await page.waitForTimeout(1400);
    const file = (width === 390 ? 'mobile' : 'desktop') + '.png';
    const shot = await sample.screenshot({ animations: 'disabled', style: '.navbar { visibility:hidden !important }' });
    await writeFile(join(actual, file), shot);
    if (!update) {
      const reference = await readFile(join(baseline, file));
      const mismatch = await page.evaluate(async ([a, b]) => {
        async function pixels(data) {
          const image = new Image();
          image.src = 'data:image/png;base64,' + data;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width; canvas.height = image.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0, 0, canvas.width, canvas.height);
        }
        const [p, q] = await Promise.all([pixels(a), pixels(b)]);
        if (p.width !== q.width || p.height !== q.height) return 1;
        let changed = 0;
        for (let i = 0; i < p.data.length; i += 4) {
          if ([0, 1, 2].some(c => Math.abs(p.data[i + c] - q.data[i + c]) > 32)) changed++;
        }
        return changed / (p.width * p.height);
      }, [reference.toString('base64'), shot.toString('base64')]);
      assert(mismatch < 0.008, file + ' 与基准不符，差异 ' + (100 * mismatch).toFixed(2) + '%；查看 ' + actual);
    }
    await bits.getByRole('button', { name: '重置' }).click();
    for (const name of ['补齐叶子', '标出节点编号', '对齐异或结果']) await bits.getByRole('button', { name }).click();
    const jump = bits.getByRole('button', { name: '按最高位直达祖先' });
    assert(await jump.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert(await bits.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await jump.click();
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert(cellSizes[0] > cellSizes[1], '宽栏与窄栏应采用不同的矩阵尺寸');
  const reader = await browser.newPage({ viewport: { width: 979, height: 832 }, reducedMotion: 'reduce' });
  await reader.goto(server.resolvedUrls.local[0] + 'courseware/Segment-Tree');
  await reader.getByText('猫树', { exact: true }).first().click();
  const matrix = reader.getByRole('region', { name: '逐格查看矩阵积' });
  await matrix.scrollIntoViewIfNeeded();
  await checkMatrixLayout(matrix);
  await matrix.getByRole('button', { name: '第 2 行第 1 列' }).click();
  assert.match(await matrix.locator('p').innerText(), /= 2。/);
  await matrix.getByRole('button', { name: '交换左右矩阵' }).click();
  assert.match(await matrix.locator('p').innerText(), /= 3。/);
  await reader.emulateMedia({ reducedMotion: 'no-preference' });
  for (const width of [979, 390]) {
    await reader.setViewportSize({ width, height: 832 });
    await checkRouteLayout(reader);
  }
  await reader.close();
  if (update) {
    await mkdir(baseline, { recursive: true });
    for (const file of ['desktop.png', 'mobile.png']) await copyFile(join(actual, file), join(baseline, file));
  }
  console.log('桌面、窄屏样例已核对。截图目录 ' + (update ? baseline : actual));
} finally {
  await browser?.close();
  await server.close();
}
