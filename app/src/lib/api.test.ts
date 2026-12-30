import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fetchProducts,
  saveProduct,
  deleteProduct,
  createOrder,
  fetchOrders,
  lookupOrder,
  updateOrderStatus,
  verifyAdminPassword,
  uploadImage,
  uploadImages,
  getSignedUploadUrl,
  uploadImageViaSignedUrl,
  fetchFeatureFlags,
  fetchFeatureFlag,
  updateFeatureFlag,
  fetchEvents,
  fetchEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  purchaseEventTicket,
  fetchEventTickets,
  updateEventTicketStatus,
  resendEventTicketEmail,
  verifyEventTicketQr,
  fetchEventBroadcastEmails,
  fetchEventBroadcastRecipients,
  previewEventBroadcastEmail,
  sendEventBroadcastEmail,
  fetchPublicSwaps,
  createKitSwap,
  fetchAdminSwaps,
  completeSwapMatch,
  dissolveSwapMatch,
  deleteKitSwap,
  recalculateSwapMatches,
  ApiError,
  getAdminToken,
  setAdminToken,
  clearAdminToken,
  isUnauthorizedError,
} from './api';
import {
  ADMIN_AUTH_STORAGE_KEY,
  ADMIN_TOKEN_STORAGE_KEY,
  ADMIN_UNAUTHORIZED_EVENT,
  isAdminSessionAuthenticated,
  setAdminSessionAuthenticated,
  subscribeAdminUnauthorized,
} from './adminSession';

const mockFetch = vi.fn();
global.fetch = mockFetch as unknown as typeof fetch;

describe('Frontend API Client (lib/api)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('fetchProducts calls /api/products', async () => {
    const mockProducts = [{ id: '1', name: 'Running Top', price: 25 }];
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockProducts,
    });

    const products = await fetchProducts(false);
    expect(global.fetch).toHaveBeenCalledWith('/api/products', expect.objectContaining({ cache: 'no-store' }));
    expect(products).toEqual(mockProducts);
  });

  it('fetchProducts with all=true calls /api/products?all=true', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    });

    await fetchProducts(true);
    expect(global.fetch).toHaveBeenCalledWith('/api/products?all=true', expect.objectContaining({ cache: 'no-store' }));
  });


  it('saveProduct posts data to /api/products', async () => {
    const productPayload = { name: 'Vest', price: 20 };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 'prod_123', ...productPayload }),
    });

    const result = await saveProduct(productPayload);
    expect(global.fetch).toHaveBeenCalledWith('/api/products', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }));
    expect(result.id).toBe('prod_123');
  });

  it('deleteProduct sends DELETE to /api/products/:id', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true }),
    });

    await deleteProduct('prod_123');
    expect(global.fetch).toHaveBeenCalledWith('/api/products/prod_123', expect.objectContaining({
      method: 'DELETE',
    }));
  });

  it('createOrder posts order data to /api/orders', async () => {
    const orderPayload = { userName: 'Runner', userEmail: 'runner@example.com' };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 'PRRC-1234', ...orderPayload }),
    });

    const result = await createOrder(orderPayload);
    expect(global.fetch).toHaveBeenCalledWith('/api/orders', expect.objectContaining({
      method: 'POST',
    }));
    expect(result.id).toBe('PRRC-1234');
  });

  it('lookupOrder calls /api/orders with orderRef and email query parameters', async () => {
    const mockOrder = { id: 'PRRC-1234', userEmail: 'runner@example.com', status: 'pending_payment' };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockOrder,
    });

    const result = await lookupOrder('PRRC-1234', 'runner@example.com');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/orders?orderRef=PRRC-1234&email=runner%40example.com',
      expect.objectContaining({ cache: 'no-store' })
    );
    expect(result).toEqual(mockOrder);
  });

  it('verifyAdminPassword sends password to /api/admin/login', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true }),
    });

    const isValid = await verifyAdminPassword('peasants2026!');
    expect(isValid).toBe(true);
  });

  it('getSignedUploadUrl posts fileName and contentType to /api/upload/signed-url', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        uploadUrl: 'https://storage.googleapis.com/upload-signed',
        publicUrl: 'https://storage.googleapis.com/bucket/product-images/pic.png',
        filePath: 'product-images/pic.png',
      }),
    });

    const result = await getSignedUploadUrl('pic.png', 'image/png');
    expect(global.fetch).toHaveBeenCalledWith('/api/upload/signed-url', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'pic.png', contentType: 'image/png' }),
    }));
    expect(result.publicUrl).toBe('https://storage.googleapis.com/bucket/product-images/pic.png');
  });

  it('uploadImageViaSignedUrl fetches signed url and executes PUT directly to storage', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          uploadUrl: 'https://storage.googleapis.com/upload-signed',
          publicUrl: 'https://storage.googleapis.com/bucket/product-images/pic.png',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
      });

    const mockFile = new File(['file contents'], 'pic.png', { type: 'image/png' });
    const url = await uploadImageViaSignedUrl(mockFile);

    expect(global.fetch).toHaveBeenNthCalledWith(1, '/api/upload/signed-url', expect.any(Object));
    expect(global.fetch).toHaveBeenNthCalledWith(2, 'https://storage.googleapis.com/upload-signed', expect.objectContaining({
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: mockFile,
    }));
    expect(url).toBe('https://storage.googleapis.com/bucket/product-images/pic.png');
  });

  it('uploadImages uploads all files via signed URLs', async () => {
    mockFetch.mockImplementation(async (url: string, options?: RequestInit) => {
      if (url === '/api/upload/signed-url') {
        const body = JSON.parse(typeof options?.body === 'string' ? options.body : '{}');
        return {
          ok: true,
          json: async () => ({
            uploadUrl: `https://storage.googleapis.com/signed/${body.fileName}`,
            publicUrl: `https://storage.googleapis.com/bucket/product-images/${body.fileName}`,
          }),
        };
      }
      if (typeof url === 'string' && url.startsWith('https://storage.googleapis.com/signed/')) {
        return { ok: true };
      }
      return { ok: false, status: 404 };
    });

    const file1 = new File(['a'], '1.jpg', { type: 'image/jpeg' });
    const file2 = new File(['b'], '2.jpg', { type: 'image/jpeg' });

    const urls = await uploadImages([file1, file2]);
    expect(urls).toEqual([
      'https://storage.googleapis.com/bucket/product-images/1.jpg',
      'https://storage.googleapis.com/bucket/product-images/2.jpg',
    ]);
  });

  it('uploadImages falls back to /api/upload multipart if signed URL upload fails', async () => {
    mockFetch
      .mockRejectedValueOnce(new Error('Network error on signed url'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          imageUrl: 'https://storage.googleapis.com/bucket/product-images/fallback.jpg',
          imageUrls: ['https://storage.googleapis.com/bucket/product-images/fallback.jpg'],
        }),
      });

    const file = new File(['a'], 'fallback.jpg', { type: 'image/jpeg' });
    const urls = await uploadImages([file]);

    expect(global.fetch).toHaveBeenLastCalledWith('/api/upload', expect.objectContaining({
      method: 'POST',
      body: expect.any(FormData),
    }));
    expect(urls).toEqual(['https://storage.googleapis.com/bucket/product-images/fallback.jpg']);
  });

  it('fetchFeatureFlags calls GET /api/feature-flags', async () => {
    const mockFlags = [{ id: 'store_closed', enabled: true }];
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockFlags,
    });

    const flags = await fetchFeatureFlags();
    expect(global.fetch).toHaveBeenCalledWith('/api/feature-flags', expect.objectContaining({ cache: 'no-store' }));
    expect(flags).toEqual(mockFlags);
  });

  it('fetchFeatureFlag calls GET /api/feature-flags/:id and returns null on 404', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
    });

    const notFound = await fetchFeatureFlag('unknown');
    expect(global.fetch).toHaveBeenCalledWith('/api/feature-flags/unknown', expect.objectContaining({ cache: 'no-store' }));
    expect(notFound).toBeNull();

    const mockFlag = { id: 'store_closed', enabled: false };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockFlag,
    });

    const flag = await fetchFeatureFlag('store_closed');
    expect(flag).toEqual(mockFlag);
  });

  it('updateFeatureFlag sends PATCH to /api/feature-flags/:id', async () => {
    const updatedFlag = { id: 'store_closed', enabled: true };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => updatedFlag,
    });

    const result = await updateFeatureFlag('store_closed', true);
    expect(global.fetch).toHaveBeenCalledWith('/api/feature-flags/store_closed', expect.objectContaining({
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }));
    expect(result).toEqual(updatedFlag);
  });

  it('updateOrderStatus sends PATCH to /api/orders/:id/status without batchRef', async () => {
    const updatedOrder = { id: 'ORD-1', status: 'cancelled' };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => updatedOrder,
    });

    const result = await updateOrderStatus('ORD-1', 'cancelled');
    expect(global.fetch).toHaveBeenCalledWith('/api/orders/ORD-1/status', expect.objectContaining({
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' }),
    }));
    expect(result).toEqual(updatedOrder);
  });

  it('updateOrderStatus sends PATCH to /api/orders/:id/status with trimmed batchRef when provided', async () => {
    const updatedOrder = { id: 'ORD-1', status: 'order_sent', batchRef: 'BATCH-2026-OCT' };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => updatedOrder,
    });

    const result = await updateOrderStatus('ORD-1', 'order_sent', '  BATCH-2026-OCT  ');
    expect(global.fetch).toHaveBeenCalledWith('/api/orders/ORD-1/status', expect.objectContaining({
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'order_sent', batchRef: 'BATCH-2026-OCT' }),
    }));
    expect(result).toEqual(updatedOrder);
  });

  it('updateOrderStatus omits batchRef when it is empty string or whitespace', async () => {
    const updatedOrder = { id: 'ORD-1', status: 'order_sent' };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => updatedOrder,
    });

    const result = await updateOrderStatus('ORD-1', 'order_sent', '   ');
    expect(global.fetch).toHaveBeenCalledWith('/api/orders/ORD-1/status', expect.objectContaining({
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'order_sent' }),
    }));
    expect(result).toEqual(updatedOrder);
  });

  describe('Events API functions', () => {
    it('fetchEvents calls /api/events with and without includePast', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'evt-1' }] });
      const events = await fetchEvents(false);
      expect(global.fetch).toHaveBeenCalledWith('/api/events', { cache: 'no-store' });
      expect(events).toEqual([{ id: 'evt-1' }]);

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'evt-1' }] });
      await fetchEvents(true);
      expect(global.fetch).toHaveBeenCalledWith('/api/events?includePast=true', { cache: 'no-store' });
    });

    it('fetchEventById calls /api/events/:id', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'evt-1' }) });
      const event = await fetchEventById('evt-1');
      expect(global.fetch).toHaveBeenCalledWith('/api/events/evt-1', { cache: 'no-store' });
      expect(event).toEqual({ id: 'evt-1' });
    });

    it('createEvent, updateEvent, deleteEvent perform correct requests', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'new-evt' }) });
      await createEvent({ title: 'Party' });
      expect(global.fetch).toHaveBeenCalledWith('/api/events', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ title: 'Party' }),
      }));

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'evt-1', title: 'Updated' }) });
      await updateEvent('evt-1', { title: 'Updated' });
      expect(global.fetch).toHaveBeenCalledWith('/api/events/evt-1', expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ title: 'Updated' }),
      }));

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ deleted: true }) });
      await deleteEvent('evt-1');
      expect(global.fetch).toHaveBeenCalledWith('/api/events/evt-1', expect.objectContaining({
        method: 'DELETE',
      }));
    });

    it('purchaseEventTicket, fetchEventTickets, updateEventTicketStatus, resendEventTicketEmail, verifyEventTicketQr', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'tick-1' }) });
      await purchaseEventTicket('evt-1', { userName: 'User', userEmail: 'u@test.com' });
      expect(global.fetch).toHaveBeenCalledWith('/api/events/evt-1/tickets', expect.objectContaining({
        method: 'POST',
      }));

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'tick-1' }] });
      await fetchEventTickets('evt-1');
      expect(global.fetch).toHaveBeenCalledWith('/api/events/evt-1/tickets', { cache: 'no-store' });

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'tick-1', status: 'completed' }) });
      await updateEventTicketStatus('tick-1', 'completed');
      expect(global.fetch).toHaveBeenCalledWith('/api/event-tickets/tick-1/status', expect.objectContaining({
        method: 'PATCH',
      }));

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) });
      await resendEventTicketEmail('tick-1');
      expect(global.fetch).toHaveBeenCalledWith('/api/event-tickets/tick-1/resend-email', expect.objectContaining({
        method: 'POST',
      }));

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'checked_in_now' }) });
      await verifyEventTicketQr('uuid-123', 'evt-1');
      expect(global.fetch).toHaveBeenCalledWith('/api/events/verify-qr', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ ticketUuid: 'uuid-123', eventId: 'evt-1' }),
      }));

      setAdminToken('admin.jwt');
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'evmail_1' }] });
      await fetchEventBroadcastEmails('evt-1');
      expect(global.fetch).toHaveBeenCalledWith('/api/events/evt-1/emails', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer admin.jwt' },
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => [{ email: 'a@test.com', attendeeNames: ['A'], ticketCount: 1 }],
      });
      await fetchEventBroadcastRecipients('evt-1');
      expect(global.fetch).toHaveBeenCalledWith('/api/events/evt-1/emails/recipients', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer admin.jwt' },
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ html: '<html>preview</html>' }),
      });
      await previewEventBroadcastEmail('evt-1', {
        subject: 'Hello',
        markdownBody: '**Hi**',
        includeEventDetails: true,
      });
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/events/evt-1/emails/preview',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer admin.jwt',
          },
        })
      );

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          record: { id: 'evmail_1', recipientCount: 1 },
          delivery: { sentCount: 1, status: 'sent' },
        }),
      });
      await sendEventBroadcastEmail('evt-1', {
        subject: 'Hello',
        markdownBody: '**Hi**',
        recipientEmails: ['a@test.com'],
      });
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/events/evt-1/emails/send',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer admin.jwt',
          },
        })
      );
      clearAdminToken();
    });

    it('fetchOrders calls /api/orders or /api/orders?email=', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [] });
      await fetchOrders();
      expect(global.fetch).toHaveBeenCalledWith('/api/orders', { cache: 'no-store' });

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [] });
      await fetchOrders('user@test.com');
      expect(global.fetch).toHaveBeenCalledWith('/api/orders?email=user%40test.com', { cache: 'no-store' });
    });

    it('uploadImage falls back to multipart /api/upload when signed url fails', async () => {
      mockFetch
        .mockRejectedValueOnce(new Error('Signed URL failure'))
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ imageUrl: 'https://storage/fallback.png' }),
        });

      const file = new File(['data'], 'test.png', { type: 'image/png' });
      const result = await uploadImage(file);
      expect(result).toBe('https://storage/fallback.png');
      expect(global.fetch).toHaveBeenCalledWith('/api/upload', expect.objectContaining({
        method: 'POST',
      }));
    });

    it('stores admin token on login and attaches Authorization Bearer header to admin and authenticated requests', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, token: 'signed.admin.token' }),
      });

      const loggedIn = await verifyAdminPassword('peasants2026!');
      expect(loggedIn).toBe(true);
      expect(sessionStorage.getItem('admin_auth_token')).toBe('signed.admin.token');

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [] });
      await fetchEventTickets('evt-123');
      expect(global.fetch).toHaveBeenLastCalledWith('/api/events/evt-123/tickets', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer signed.admin.token' },
      });

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [] });
      await fetchOrders();
      expect(global.fetch).toHaveBeenLastCalledWith('/api/orders', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer signed.admin.token' },
      });

      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [] });
      await fetchOrders('member@example.com', 'firebase-id-token-999');
      expect(global.fetch).toHaveBeenLastCalledWith('/api/orders?email=member%40example.com', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer firebase-id-token-999' },
      });
    });

    it('clears admin token, clears admin session, and dispatches unauthorized event on admin 401 responses', async () => {
      setAdminToken('expired.admin.token');
      setAdminSessionAuthenticated();
      expect(getAdminToken()).toBe('expired.admin.token');
      expect(isAdminSessionAuthenticated()).toBe(true);

      const unauthorizedListener = vi.fn();
      const unsubscribe = subscribeAdminUnauthorized(unauthorizedListener);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Unauthorized: Valid administrator session required.' }),
      });

      await expect(fetchOrders()).rejects.toMatchObject({
        name: 'ApiError',
        status: 401,
        message: 'Unauthorized: Valid administrator session required.',
      });

      expect(sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
      expect(sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY)).toBeNull();
      expect(getAdminToken()).toBeNull();
      expect(isAdminSessionAuthenticated()).toBe(false);
      expect(unauthorizedListener).toHaveBeenCalledTimes(1);

      unsubscribe();
    });

    it('clears admin session on 401 across admin mutations and skips upload fallback on 401', async () => {
      setAdminToken('expired.admin.token');
      setAdminSessionAuthenticated();

      const events: Event[] = [];
      const handler = (e: Event) => events.push(e);
      window.addEventListener(ADMIN_UNAUTHORIZED_EVENT, handler);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Token expired' }),
      });

      const file = new File(['data'], 'kit.png', { type: 'image/png' });
      await expect(uploadImage(file)).rejects.toBeInstanceOf(ApiError);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
      expect(sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY)).toBeNull();
      expect(events).toHaveLength(1);

      setAdminToken('expired.admin.token');
      setAdminSessionAuthenticated();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Token expired' }),
      });
      await expect(uploadImages([file])).rejects.toBeInstanceOf(ApiError);
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();

      setAdminToken('expired.admin.token');
      setAdminSessionAuthenticated();
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'Unauthorized',
      });
      await expect(updateOrderStatus('ORD-1', 'completed')).rejects.toMatchObject({
        status: 401,
        message: 'Unauthorized',
      });
      expect(sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();

      clearAdminToken();
      window.removeEventListener(ADMIN_UNAUTHORIZED_EVENT, handler);
    });

    it('does not clear admin session on 401 for non-admin customer fetchOrders calls', async () => {
      setAdminToken('valid.admin.token');
      setAdminSessionAuthenticated();
      const unauthorizedListener = vi.fn();
      const unsubscribe = subscribeAdminUnauthorized(unauthorizedListener);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Invalid user token' }),
      });

      await expect(fetchOrders('member@example.com', 'expired-firebase-token')).rejects.toMatchObject({
        status: 401,
      });

      expect(sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBe('valid.admin.token');
      expect(sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY)).toBe('true');
      expect(unauthorizedListener).not.toHaveBeenCalled();

      unsubscribe();
    });

    it('isUnauthorizedError detects ApiError 401 and status 401 objects', () => {
      expect(isUnauthorizedError(new ApiError('Unauthorized', 401))).toBe(true);
      expect(isUnauthorizedError(new ApiError('Forbidden', 403))).toBe(false);
      expect(isUnauthorizedError({ status: 401 })).toBe(true);
      expect(isUnauthorizedError({ status: 500 })).toBe(false);
      expect(isUnauthorizedError(new Error('Network error'))).toBe(false);
      expect(isUnauthorizedError(null)).toBe(false);
    });
  });

  describe('Kit Swaps API helpers', () => {
    it('fetchPublicSwaps calls GET /api/swaps', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ openSwaps: [], confirmedMatches: [] }),
      });

      const board = await fetchPublicSwaps();
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/swaps',
        expect.objectContaining({ cache: 'no-store' })
      );
      expect(board).toEqual({ openSwaps: [], confirmedMatches: [] });
    });

    it('createKitSwap posts JSON payload to /api/swaps', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ swap: { id: 'SWP-1' }, createdMatches: [] }),
      });

      const res = await createKitSwap({
        memberName: 'Joe',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
      });
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/swaps',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        })
      );
      expect(res.swap.id).toBe('SWP-1');
    });

    it('admin swap helpers attach admin auth token and hit expected endpoints', async () => {
      setAdminToken('admin.jwt.token');

      mockFetch
        .mockResolvedValueOnce({ ok: true, json: async () => ({ openSwaps: [], confirmedMatches: [], completedMatches: [], completedSwaps: [] }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ match: { id: 'M1' }, swaps: [] }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ dissolvedMatchId: 'M1', reopenedSwaps: [] }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ deletedSwapId: 'S1', reopenedSwaps: [] }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ openSwaps: [], confirmedMatches: [], totalMatchedSwaps: 0, matchCount: 0 }) });

      await fetchAdminSwaps();
      expect(global.fetch).toHaveBeenNthCalledWith(
        1,
        '/api/admin/swaps',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer admin.jwt.token' }) })
      );

      await completeSwapMatch('M1');
      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        '/api/admin/swaps/matches/M1/complete',
        expect.objectContaining({ method: 'PATCH', headers: { Authorization: 'Bearer admin.jwt.token' } })
      );

      await dissolveSwapMatch('M1');
      expect(global.fetch).toHaveBeenNthCalledWith(
        3,
        '/api/admin/swaps/matches/M1',
        expect.objectContaining({ method: 'DELETE', headers: { Authorization: 'Bearer admin.jwt.token' } })
      );

      await deleteKitSwap('S1');
      expect(global.fetch).toHaveBeenNthCalledWith(
        4,
        '/api/admin/swaps/S1',
        expect.objectContaining({ method: 'DELETE', headers: { Authorization: 'Bearer admin.jwt.token' } })
      );

      await recalculateSwapMatches();
      expect(global.fetch).toHaveBeenNthCalledWith(
        5,
        '/api/admin/swaps/recalculate',
        expect.objectContaining({ method: 'POST', headers: { Authorization: 'Bearer admin.jwt.token' } })
      );
    });
  });
});
