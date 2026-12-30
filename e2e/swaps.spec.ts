import { test, expect, APIRequestContext, Page } from '@playwright/test';

const adminPassword = process.env.ADMIN_PASSWORD || 'peasants2026!';

async function getAdminHeaders(request: APIRequestContext): Promise<Record<string, string>> {
  const loginRes = await request.post('/api/admin/login', {
    data: { password: adminPassword },
  });
  expect(loginRes.ok()).toBeTruthy();
  const body = await loginRes.json();
  return body?.token ? { Authorization: `Bearer ${body.token}` } : {};
}

async function cleanupSwapsForProduct(
  request: APIRequestContext,
  headers: Record<string, string>,
  productId: string
) {
  const adminSwapsRes = await request.get('/api/admin/swaps', { headers });
  if (!adminSwapsRes.ok()) return;
  const board = await adminSwapsRes.json();

  // Dissolve confirmed matches for this product first so all swaps can be cleanly deleted
  for (const m of board.confirmedMatches || []) {
    if (m.productId === productId) {
      await request.delete(`/api/admin/swaps/matches/${m.id}`, { headers }).catch(() => {});
    }
  }

  // Reload and delete all remaining swaps for this product
  const refreshedRes = await request.get('/api/admin/swaps', { headers });
  if (!refreshedRes.ok()) return;
  const refreshed = await refreshedRes.json();
  const allToDelete = [
    ...(refreshed.openSwaps || []),
    ...(refreshed.completedSwaps || []),
  ].filter((s) => s.productId === productId);

  for (const s of allToDelete) {
    await request.delete(`/api/admin/swaps/${s.id}`, { headers }).catch(() => {});
  }
}

async function ensureAdminLoggedIn(page: Page) {
  await page.goto('/admin');
  const pwdInput = page.locator('input[type="password"]');
  await pwdInput.waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  if (await pwdInput.isVisible()) {
    await pwdInput.fill(adminPassword);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/admin/login') && r.ok()),
      page.click('button[type="submit"]'),
    ]);
  }
}

test.describe('Kit & Jacket Swaps End-to-End Journeys', () => {
  test('Public 3-way swap loop + non-reshuffling stability + gender isolation + 2-way swap + Admin complete, dissolve & recalculate', async ({
    page,
    request,
  }) => {
    const headers = await getAdminHeaders(request);
    const jacketName = `PRRC E2E Custom Jacket ${Date.now()}`;
    let createdProductId: string | null = null;

    try {
      // 1. Seed a published custom jacket with Men's and Women's sizes
      const createProductRes = await request.post('/api/products', {
        headers,
        data: {
          name: jacketName,
          description: 'Custom club windproof jacket for swap testing.',
          price: 48,
          imageUrl: '/logo.png',
          sizes: [
            "Men's M",
            "Men's L",
            "Men's XL",
            "Women's S",
            "Women's M",
            "Women's L",
          ],
          isPublished: true,
        },
      });
      expect(createProductRes.ok()).toBeTruthy();
      const createdProduct = await createProductRes.json();
      createdProductId = createdProduct.id;

      // 2. Visit /swaps directly with NO login required
      await page.goto('/swaps');
      await expect(
        page.getByRole('heading', { level: 1, name: /Kit & Jacket Swap Board/i })
      ).toBeVisible();

      const productSelect = page.getByTestId('swap-product-select');
      await productSelect.selectOption(createdProductId!);

      // Helper to submit a swap through the public UI form
      const submitSwap = async (opts: {
        name: string;
        fit: 'men' | 'women';
        haveSize: string;
        wantSize: string;
        notes?: string;
      }) => {
        await productSelect.selectOption(createdProductId!);
        await page.getByTestId(`swap-fit-${opts.fit}`).click();
        await page.getByTestId('swap-member-name').fill(opts.name);
        await page.getByTestId('swap-have-size').selectOption(opts.haveSize);
        await page.getByTestId('swap-want-size').selectOption(opts.wantSize);
        await page.getByTestId('swap-notes').fill(opts.notes || '');

        const postPromise = page.waitForResponse(
          (r) => r.url().includes('/api/swaps') && r.request().method() === 'POST' && r.ok()
        );
        await page.getByTestId('swap-submit-button').click();
        const res = await postPromise;
        return res.json();
      };

      // 3. Submit 3-way swap loop: Joe (XL->L), Pete (L->M), Sam (M->XL)
      const joeRes = await submitSwap({
        name: 'Joe Runner',
        fit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
        notes: 'Unworn with tags',
      });
      expect(joeRes.createdMatches).toHaveLength(0);
      await expect(page.getByTestId('swap-feedback-banner')).toContainText(
        'Swap added for Joe Runner!'
      );
      await expect(page.getByTestId(`open-swap-card-${joeRes.swap.id}`)).toBeVisible();

      const peteRes = await submitSwap({
        name: 'Pete Pacer',
        fit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's M",
      });
      expect(peteRes.createdMatches).toHaveLength(0);
      await expect(page.getByTestId(`open-swap-card-${peteRes.swap.id}`)).toBeVisible();

      const samRes = await submitSwap({
        name: 'Sam Sprinter',
        fit: 'men',
        haveSize: "Men's M",
        wantSize: "Men's XL",
        notes: 'Usually at Tuesday runs',
      });
      expect(samRes.createdMatches).toHaveLength(1);
      const threeWayMatchId = samRes.createdMatches[0].id as string;

      // Celebratory instant match banner appears immediately
      await expect(page.getByTestId('swap-feedback-banner')).toContainText(
        'Instant Match Found! Your 3-way swap has been confirmed!'
      );

      // Confirmed match card displays exact handoffs: Joe->Sam (XL), Sam->Pete (M), Pete->Joe (L)
      const threeWayCard = page.getByTestId(`confirmed-match-card-${threeWayMatchId}`);
      await expect(threeWayCard).toBeVisible();
      await expect(threeWayCard).toContainText('3-Way Swap');
      await expect(threeWayCard).toContainText("Joe Runner");
      await expect(threeWayCard).toContainText("Sam Sprinter");
      await expect(threeWayCard).toContainText("Pete Pacer");
      await expect(threeWayCard).toContainText('Unworn with tags');

      // Joe, Pete, Sam are no longer in Open Swaps
      await expect(page.getByTestId(`open-swap-card-${joeRes.swap.id}`)).not.toBeVisible();
      await expect(page.getByTestId(`open-swap-card-${peteRes.swap.id}`)).not.toBeVisible();

      // Reload page to confirm Firestore persistence
      await page.reload();
      await expect(page.getByTestId(`confirmed-match-card-${threeWayMatchId}`)).toBeVisible();

      // 4. Stability check: Alex adds Men's L -> XL (must NOT reshuffle Joe's confirmed 3-way match!)
      const alexRes = await submitSwap({
        name: 'Alex Trail',
        fit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
      });
      expect(alexRes.createdMatches).toHaveLength(0);
      await expect(page.getByTestId(`confirmed-match-card-${threeWayMatchId}`)).toBeVisible();
      await expect(page.getByTestId(`open-swap-card-${alexRes.swap.id}`)).toBeVisible();

      // 5. Gender isolation check: Maya adds Women's L -> M (must NOT pair with Alex!)
      const mayaRes = await submitSwap({
        name: 'Maya Miles',
        fit: 'women',
        haveSize: "Women's L",
        wantSize: "Women's M",
      });
      expect(mayaRes.createdMatches).toHaveLength(0);
      await expect(page.getByTestId(`open-swap-card-${mayaRes.swap.id}`)).toBeVisible();

      // 6. 2-way swap check: Riley adds Men's XL -> L -> immediately pairs with Alex!
      const rileyRes = await submitSwap({
        name: 'Riley Road',
        fit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
      });
      expect(rileyRes.createdMatches).toHaveLength(1);
      const twoWayMatchId = rileyRes.createdMatches[0].id as string;
      const twoWayCard = page.getByTestId(`confirmed-match-card-${twoWayMatchId}`);
      await expect(twoWayCard).toBeVisible();
      await expect(twoWayCard).toContainText('2-Way Swap');
      await expect(twoWayCard).toContainText('Alex Trail');
      await expect(twoWayCard).toContainText('Riley Road');

      // 7. Admin flow (/admin/swaps): Complete 3-way match, Dissolve 2-way match, Recalculate Matches, Delete listing
      await ensureAdminLoggedIn(page);
      await page.getByTestId('admin-tab-swaps').click();
      await expect(page).toHaveURL(/\/admin\/swaps/);
      await expect(page.getByTestId('swaps-admin-panel')).toBeVisible();

      // Verify both confirmed matches appear in Admin
      await expect(page.getByTestId(`admin-match-card-${threeWayMatchId}`)).toBeVisible();
      await expect(page.getByTestId(`admin-match-card-${twoWayMatchId}`)).toBeVisible();

      // Mark 3-way match as Completed
      await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes(`/api/admin/swaps/matches/${threeWayMatchId}/complete`) && r.ok()
        ),
        page.getByTestId(`admin-complete-match-${threeWayMatchId}`).click(),
      ]);
      await expect(page.getByTestId(`admin-match-card-${threeWayMatchId}`)).not.toBeVisible();
      await expect(page.getByTestId(`admin-completed-match-${threeWayMatchId}`)).toBeVisible();

      // Dissolve the 2-way match -> Alex & Riley return to Open Swaps without auto-recalculating
      page.once('dialog', (dialog) => dialog.accept());
      await Promise.all([
        page.waitForResponse(
          (r) =>
            r.url().includes(`/api/admin/swaps/matches/${twoWayMatchId}`) &&
            r.request().method() === 'DELETE' &&
            r.ok()
        ),
        page.getByTestId(`admin-dissolve-match-${twoWayMatchId}`).click(),
      ]);
      await expect(page.getByTestId(`admin-match-card-${twoWayMatchId}`)).not.toBeVisible();
      await expect(page.getByTestId(`admin-open-swap-${alexRes.swap.id}`)).toBeVisible();
      await expect(page.getByTestId(`admin-open-swap-${rileyRes.swap.id}`)).toBeVisible();

      // Click Recalculate Matches -> Alex & Riley are re-paired, while Completed 3-way stays in Completed History!
      page.once('dialog', (dialog) => dialog.accept());
      const recalcPromise = page.waitForResponse(
        (r) => r.url().includes('/api/admin/swaps/recalculate') && r.ok()
      );
      await page.getByTestId('admin-recalculate-swaps-button').click();
      const recalcRes = await recalcPromise;
      const recalcData = await recalcRes.json();
      expect(recalcData.matchCount).toBeGreaterThanOrEqual(1);
      await expect(page.getByTestId('admin-swaps-feedback')).toContainText('Recalculated matches');
      await expect(page.getByTestId(`admin-completed-match-${threeWayMatchId}`)).toBeVisible();

      // Public /swaps hides the completed 3-way match!
      await page.goto('/swaps');
      await expect(page.getByTestId(`confirmed-match-card-${threeWayMatchId}`)).not.toBeVisible();
      await expect(page.getByTestId(`open-swap-card-${mayaRes.swap.id}`)).toBeVisible();
    } finally {
      if (createdProductId) {
        await cleanupSwapsForProduct(request, headers, createdProductId);
        await request
          .delete(`/api/products/${createdProductId}`, { headers })
          .catch(() => {});
      }
    }
  });

  test('Kit Swaps board remains accessible and linked from the Store Holding Page when the main store is closed', async ({
    page,
    request,
  }) => {
    const headers = await getAdminHeaders(request);

    // Record existing store_closed flag so we always restore it cleanly
    const currentFlagRes = await request.get('/api/feature-flags/store_closed');
    const originalFlag = currentFlagRes.ok() ? await currentFlagRes.json() : null;
    const originalEnabled = Boolean(originalFlag?.enabled);

    try {
      // Close the store
      const closeRes = await request.patch('/api/feature-flags/store_closed', {
        headers,
        data: { enabled: true },
      });
      expect(closeRes.ok()).toBeTruthy();

      // Visit home page -> Holding page renders with Kit Swaps link
      await page.goto('/');
      await expect(
        page.getByRole('heading', { level: 1, name: /The Store Is Currently Closed/i })
      ).toBeVisible();

      const swapsBtn = page.getByTestId('holding-page-swaps-button');
      await expect(swapsBtn).toBeVisible();
      await swapsBtn.click();

      // /swaps loads cleanly even while store is closed
      await expect(page).toHaveURL(/\/swaps/);
      await expect(
        page.getByRole('heading', { level: 1, name: /Kit & Jacket Swap Board/i })
      ).toBeVisible();
    } finally {
      await request
        .patch('/api/feature-flags/store_closed', {
          headers,
          data: { enabled: originalEnabled },
        })
        .catch(() => {});
    }
  });
});
