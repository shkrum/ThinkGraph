import { test, expect } from '@playwright/test';
import fs from 'fs';

test.describe('High-Res Export, HTML Export, Clone, Top-Left Spawn, Empty Desc, and Line Width', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('.gnode');
  });

  test('new node has no "Description..." text and spawns in top-left corner, new group spawns in top-left corner', async ({ page }) => {
    // Clear canvas first for clean viewport verification
    await page.locator('#btn-file-menu').click();
    await page.locator('#menu-new').click();
    await expect(page.locator('.gnode')).toHaveCount(0);

    // Click Add Node
    await page.locator('#btn-add-node').click();
    const node = page.locator('.gnode:not(.ggroup)').first();
    await expect(node).toBeVisible();

    // Must NOT contain "Description..."
    await expect(node).not.toContainText('Description...');
    const descEl = node.locator('.node-desc');
    await expect(descEl).toBeHidden();

    // Verify top-left placement relative to #canvas-root
    const canvasBox = await page.locator('#canvas-root').boundingBox();
    const nodeBox = await node.boundingBox();
    expect(nodeBox.x - canvasBox.x).toBeLessThan(80);
    expect(nodeBox.y - canvasBox.y).toBeLessThan(80);

    // Typing a description in inspector shows it; clearing hides it again
    const ipDesc = page.locator('#ip-desc');
    await ipDesc.fill('Real details here');
    await expect(descEl).toBeVisible();
    await expect(descEl).toHaveText('Real details here');
    await ipDesc.fill('');
    await expect(descEl).toBeHidden();

    // Click Add Group
    await page.locator('#btn-add-group').click();
    const grp = page.locator('.gnode.ggroup').first();
    await expect(grp).toBeVisible();
    const grpBox = await grp.boundingBox();
    expect(grpBox.x - canvasBox.x).toBeLessThan(90);
    expect(grpBox.y - canvasBox.y).toBeLessThan(90);
  });

  test('Clone button clones node, group, and line with parameters to top-left corner', async ({ page }) => {
    // Select Homer node and clone via Inspector Clone button
    const homer = page.locator('.gnode[data-node-id="homer"]');
    await homer.click();
    const origProps = await page.evaluate(() => {
      const n = state.nodes.find(x => x.id === 'homer');
      return { title: n.title, desc: n.desc, priority: n.priority, color: n.color, borderColor: n.borderColor, shape: n.shape, w: n.w };
    });

    const countBeforeNodeClone = await page.locator('.gnode').count();
    await page.locator('#ip-clone').click();
    await expect(page.locator('.gnode')).toHaveCount(countBeforeNodeClone + 1);

    const clonedNodeCheck = await page.evaluate((orig) => {
      const sel = state.nodes.find(n => n.id === state.selectedNodeId);
      return {
        isDifferentId: sel.id !== 'homer',
        matchesParams: sel.title === orig.title && sel.desc === orig.desc && sel.priority === orig.priority && sel.color === orig.color && sel.borderColor === orig.borderColor && sel.shape === orig.shape && sel.w === orig.w,
        x: sel.x,
        y: sel.y
      };
    }, origProps);
    expect(clonedNodeCheck.isDifferentId).toBe(true);
    expect(clonedNodeCheck.matchesParams).toBe(true);

    // Confirm cloned node is visually in top-left of #canvas-root
    const canvasBox = await page.locator('#canvas-root').boundingBox();
    const clonedNodeEl = page.locator('.gnode.selected');
    const clonedBox = await clonedNodeEl.boundingBox();
    expect(clonedBox.x - canvasBox.x).toBeLessThan(80);
    expect(clonedBox.y - canvasBox.y).toBeLessThan(80);

    // Select a connection, set custom width & color, then clone it
    const firstConnHit = page.locator('#conn-group path.hit').first();
    await firstConnHit.dispatchEvent('pointerdown');
    await page.locator('.cp-width-preset[data-w="6"]').click();

    const connCountBefore = await page.locator('#conn-group path.vis').count();
    await page.locator('#cp-clone').click();
    await expect(page.locator('#conn-group path.vis')).toHaveCount(connCountBefore + 1);

    const clonedConnState = await page.evaluate(() => {
      const c = state.connections.find(x => x.id === state.selectedConnId);
      return {
        src: c.src,
        tgt: c.tgt,
        x1: c.x1,
        y1: c.y1,
        x2: c.x2,
        y2: c.y2,
        strokeWidth: c.strokeWidth
      };
    });
    expect(clonedConnState.src).toBeNull();
    expect(clonedConnState.tgt).toBeNull();
    expect(clonedConnState.strokeWidth).toBe(6);

    // Toolbar Clone button works for groups too
    await page.locator('#btn-add-group').click();
    const grpTitle = page.locator('#gp-title');
    await grpTitle.fill('Cluster Alpha');
    await grpTitle.blur();
    const grpCountBefore = await page.locator('.gnode.ggroup').count();
    await page.locator('#btn-clone').click();
    await expect(page.locator('.gnode.ggroup')).toHaveCount(grpCountBefore + 1);
    await expect(page.locator('#gp-title')).toHaveValue('Cluster Alpha');
  });

  test('supports changing connection line widths individually, from toolbar, and globally', async ({ page }) => {
    // Select first connection
    await page.locator('#conn-group path.hit').first().dispatchEvent('pointerdown');

    // Change width via preset button in Inspector
    await page.locator('.cp-width-preset[data-w="8"]').click();
    const sw1 = await page.locator('#conn-group path.vis.selected').getAttribute('stroke-width');
    expect(Number(sw1)).toBeGreaterThanOrEqual(8);

    // Change via toolbar Width select while connection is selected
    await page.locator('#toolbar-line-width').selectOption('4');
    const storedSw = await page.evaluate(() => state.connections.find(c => c.id === state.selectedConnId)?.strokeWidth);
    expect(storedSw).toBe(4);

    // Global Properties batch line width
    await page.locator('#btn-global-props').click();
    await page.locator('#gp-line-width').fill('6');
    await page.locator('#gp-line-width').dispatchEvent('input');
    await page.locator('#gp-btn-apply-line-width').click();
    await page.locator('#gp-btn-close-footer').click();

    const allWidths = await page.evaluate(() => state.connections.map(c => c.strokeWidth));
    expect(allWidths.every(w => w === 6)).toBe(true);
  });

  test('exports valid non-empty standalone HTML containing the diagram', async ({ page }) => {
    // Modify diagram name & add a unique node so we verify live state is exported
    await page.locator('#diagram-name').fill('HTML Export Verify');
    await page.locator('#btn-add-node').click();
    await page.locator('#ip-title').fill('Unique Exported Node 99');
    await page.locator('#ip-desc').fill('Exported description payload');
    await page.locator('#ip-desc').blur();

    await page.locator('#btn-file-menu').click();
    const downloadPromise = page.waitForEvent('download');
    await page.evaluate(() => document.getElementById('menu-export-html').click());
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.html$/);

    const filePath = await download.path();
    const htmlContent = fs.readFileSync(filePath, 'utf-8');
    expect(htmlContent.length).toBeGreaterThan(50000);
    // Ensure valid closing script tag (no broken <\/script>)
    expect(htmlContent).not.toContain('<\\/script>');
    expect(htmlContent).toContain('Unique Exported Node 99');

    // Copy to a .html path so Chromium treats file:// URL as text/html
    const htmlFilePath = filePath + '.html';
    fs.writeFileSync(htmlFilePath, htmlContent, 'utf-8');
    const fileUrl = 'file:///' + htmlFilePath.replace(/\\/g, '/');
    const newPage = await page.context().newPage();
    const errors = [];
    newPage.on('pageerror', err => errors.push(err.message));
    await newPage.goto(fileUrl);
    await newPage.waitForSelector('.gnode');
    expect(errors).toEqual([]);
    await expect(newPage.locator('#diagram-name')).toHaveValue('HTML Export Verify');
    await expect(newPage.locator('.gnode:has-text("Unique Exported Node 99")')).toBeVisible();
    await expect(newPage.locator('#conn-group path.vis').first()).toBeAttached();
    await newPage.close();
  });

  test('exports high-resolution PNG without dropping lines on large/negative-coordinate graphs', async ({ page }) => {
    // Build a large graph spanning negative and large positive coordinates with straight thick red line
    const exportStats = await page.evaluate(async () => {
      state.nodes = [
        {
          id: 'big_a', x: -200, y: -150, w: 260, h: 140,
          title: 'Far Top-Left Node', desc: 'Crisp high-res text check',
          priority: 'P1', color: '#1e293b', borderColor: '#38bdf8', shape: 'rounded',
          attributes: [], methods: [], attachments: []
        },
        {
          id: 'big_b', x: 2400, y: 1600, w: 260, h: 140,
          title: 'Far Bottom-Right Node', desc: 'Second node far across canvas',
          priority: 'P2', color: '#1e293b', borderColor: '#f59e0b', shape: 'rounded',
          attributes: [], methods: [], attachments: []
        }
      ];
      state.connections = [
        {
          id: 'big_conn', src: 'big_a', tgt: 'big_b',
          lineType: 'one-way', style: 'straight', label: 'Long Link',
          color: '#ff0055', strokeWidth: 8
        }
      ];
      state.zoom = 0.35; // zoomed out! Export should still be high-res!
      state.panX = 120;
      state.panY = 80;
      applyTransform();
      renderAll();

      const canvas = await window.renderDiagramToCanvas();
      // Sample pixels near the center of the exported canvas (where the straight #ff0055 line + label pass)
      const ctx = canvas.getContext('2d');
      const cx = Math.floor(canvas.width / 2);
      const cy = Math.floor(canvas.height / 2);
      const patch = ctx.getImageData(cx - 120, cy - 120, 240, 240).data;
      let redLinePixels = 0;
      for (let i = 0; i < patch.length; i += 4) {
        const r = patch[i], g = patch[i + 1], b = patch[i + 2];
        if (r > 200 && g < 60 && b > 40 && b < 130) redLinePixels++;
      }
      return {
        width: canvas.width,
        height: canvas.height,
        redLinePixels
      };
    });

    // Graph bounds ~2860x1890 + 100px pad = ~2960x1990; at 3x scale => width >= 8500px!
    expect(exportStats.width).toBeGreaterThan(7000);
    expect(exportStats.height).toBeGreaterThan(5000);
    // Line must actually be drawn onto the exported PNG!
    expect(exportStats.redLinePixels).toBeGreaterThan(50);

    // Also verify menu-export-png triggers download cleanly
    await page.evaluate(() => {
      // Reset to normal Demo 1 size so download completes quickly
      loadDemo1();
    });
    await page.locator('#btn-file-menu').click();
    const downloadPromise = page.waitForEvent('download');
    await page.evaluate(() => document.getElementById('menu-export-png').click());
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.png$/);
  });

  test('scales group title font size proportionally with group block size', async ({ page }) => {
    await page.locator('#btn-add-group').click();
    const defaultFontSize = await page.locator('.gnode.ggroup .group-title').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(defaultFontSize).toBeGreaterThanOrEqual(15);

    // Create/resize a large group (1600x1000) and verify title scales up substantially and stays visible
    await page.evaluate(() => {
      const g = state.nodes.find(n => n.type === 'group');
      g.w = 1600;
      g.h = 1000;
      g.title = 'Enterprise Architecture Cluster';
      renderAll();
    });

    const largeTitle = page.locator('.gnode.ggroup .group-title').first();
    await expect(largeTitle).toBeVisible();
    const largeFontSize = await largeTitle.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(largeFontSize).toBeGreaterThanOrEqual(40);
    expect(largeFontSize).toBeGreaterThan(defaultFontSize * 2);
  });
});

