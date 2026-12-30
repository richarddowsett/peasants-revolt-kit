import {
  ADMIN_TOKEN_STORAGE_KEY,
  ApiError,
  clearAdminToken,
  getAdminToken,
  isUnauthorizedError,
  notifyAdminUnauthorized,
  setAdminToken,
} from './adminSession';

export {
  ADMIN_TOKEN_STORAGE_KEY,
  ApiError,
  clearAdminToken,
  getAdminToken,
  isUnauthorizedError,
  setAdminToken,
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api';

function getAdminAuthHeaders(): Record<string, string> {
  const token = getAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function withAdminGetOptions(baseOptions: RequestInit = { cache: 'no-store' }): RequestInit {
  const token = getAdminToken();
  if (!token) return baseOptions;
  return {
    ...baseOptions,
    headers: {
      ...(baseOptions.headers as Record<string, string> | undefined),
      Authorization: `Bearer ${token}`,
    },
  };
}

async function handleResponse(
  res: Response,
  defaultMessage: string,
  options?: { notifyOn401?: boolean }
) {
  if (!res.ok) {
    let errorMsg = defaultMessage;
    try {
      const errorData = await res.json();
      if (errorData && errorData.error) {
        errorMsg = errorData.error;
      }
    } catch {
      try {
        const text = await res.text();
        if (text) errorMsg = text;
      } catch {
        // Ignore text parse error
      }
    }
    if (res.status === 401 && options?.notifyOn401) {
      notifyAdminUnauthorized();
    }
    throw new ApiError(errorMsg, res.status);
  }
  return res.json();
}

export async function fetchProducts(all: boolean = false) {
  const options = all ? withAdminGetOptions({ cache: 'no-store' }) : { cache: 'no-store' as const };
  const res = await fetch(`${API_BASE}/products${all ? '?all=true' : ''}`, options);
  return handleResponse(res, 'Failed to fetch products', { notifyOn401: all });
}

export async function saveProduct(productData: Record<string, unknown>) {
  const res = await fetch(`${API_BASE}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
    body: JSON.stringify(productData),
  });
  return handleResponse(res, 'Failed to save product', { notifyOn401: true });
}

export async function deleteProduct(id: string) {
  const adminHeaders = getAdminAuthHeaders();
  const res = await fetch(`${API_BASE}/products/${id}`, {
    method: 'DELETE',
    ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
  });
  return handleResponse(res, 'Failed to delete product', { notifyOn401: true });
}

export async function getSignedUploadUrl(
  fileName: string,
  contentType: string
): Promise<{ uploadUrl: string; publicUrl: string; filePath: string }> {
  const res = await fetch(`${API_BASE}/upload/signed-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
    body: JSON.stringify({ fileName, contentType }),
  });
  return handleResponse(res, 'Failed to generate signed upload URL', { notifyOn401: true });
}

export async function uploadImageViaSignedUrl(file: File): Promise<string> {
  const contentType = file.type || 'image/jpeg';
  const { uploadUrl, publicUrl } = await getSignedUploadUrl(file.name, contentType);
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`Direct bucket upload failed with status ${res.status}`);
  }
  return publicUrl;
}

export async function uploadImage(file: File): Promise<string> {
  try {
    return await uploadImageViaSignedUrl(file);
  } catch (err) {
    if (isUnauthorizedError(err)) {
      throw err;
    }
    console.warn('Signed URL direct upload failed, attempting fallback multipart upload:', err);
    const formData = new FormData();
    formData.append('images', file);
    const adminHeaders = getAdminAuthHeaders();
    const res = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
      body: formData,
    });
    const data = await handleResponse(res, 'Failed to upload image', { notifyOn401: true });
    return data.imageUrl || (data.imageUrls && data.imageUrls[0]);
  }
}

export async function uploadImages(files: File[]): Promise<string[]> {
  if (!files || files.length === 0) return [];
  try {
    return await Promise.all(files.map((file) => uploadImageViaSignedUrl(file)));
  } catch (err) {
    if (isUnauthorizedError(err)) {
      throw err;
    }
    console.warn('Signed URL direct uploads failed, attempting fallback multipart upload:', err);
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    const adminHeaders = getAdminAuthHeaders();
    const res = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
      body: formData,
    });
    const data = await handleResponse(res, 'Failed to upload images', { notifyOn401: true });
    return data.imageUrls || (data.imageUrl ? [data.imageUrl] : []);
  }
}

export async function createOrder(orderCommand: Record<string, unknown>) {
  const res = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(orderCommand),
  });
  return handleResponse(res, 'Failed to create order');
}

export async function fetchOrders(email?: string, userToken?: string) {
  const url = email ? `${API_BASE}/orders?email=${encodeURIComponent(email)}` : `${API_BASE}/orders`;
  const options: RequestInit = userToken
    ? { cache: 'no-store', headers: { Authorization: `Bearer ${userToken}` } }
    : withAdminGetOptions({ cache: 'no-store' });
  const res = await fetch(url, options);
  return handleResponse(res, 'Failed to fetch orders', { notifyOn401: !userToken && !email });
}

export async function lookupOrder(orderRef: string, email: string) {
  const url = `${API_BASE}/orders?orderRef=${encodeURIComponent(orderRef.trim())}&email=${encodeURIComponent(email.trim())}`;
  const res = await fetch(url, { cache: 'no-store' });
  return handleResponse(res, 'Failed to look up order');
}

export async function updateOrderStatus(orderId: string, status: string, batchRef?: string) {
  const payload: { status: string; batchRef?: string } = { status };
  if (batchRef !== undefined && batchRef.trim() !== '') {
    payload.batchRef = batchRef.trim();
  }
  const res = await fetch(`${API_BASE}/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
    body: JSON.stringify(payload),
  });
  return handleResponse(res, 'Failed to update order status', { notifyOn401: true });
}

export async function verifyAdminPassword(password: string) {
  const res = await fetch(`${API_BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) return false;
  const data = await res.json();
  if (data.success === true) {
    if (typeof data.token === 'string' && data.token) {
      setAdminToken(data.token);
    }
    return true;
  }
  return false;
}

export async function fetchFeatureFlags() {
  const res = await fetch(`${API_BASE}/feature-flags`, { cache: 'no-store' });
  return handleResponse(res, 'Failed to fetch feature flags');
}

export async function fetchFeatureFlag(id: string) {
  const res = await fetch(`${API_BASE}/feature-flags/${encodeURIComponent(id)}`, { cache: 'no-store' });
  if (res.status === 404) return null;
  return handleResponse(res, `Failed to fetch feature flag ${id}`);
}

export async function updateFeatureFlag(id: string, enabled: boolean) {
  const res = await fetch(`${API_BASE}/feature-flags/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
    body: JSON.stringify({ enabled }),
  });
  return handleResponse(res, `Failed to update feature flag ${id}`, { notifyOn401: true });
}

export async function fetchEvents(includePast: boolean = false) {
  const res = await fetch(
    `${API_BASE}/events${includePast ? '?includePast=true' : ''}`,
    { cache: 'no-store' }
  );
  return handleResponse(res, 'Failed to fetch events');
}

export async function fetchEventById(eventId: string) {
  const res = await fetch(`${API_BASE}/events/${encodeURIComponent(eventId)}`, {
    cache: 'no-store',
  });
  return handleResponse(res, 'Failed to fetch event');
}

export async function createEvent(payload: Record<string, unknown>) {
  const res = await fetch(`${API_BASE}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
    body: JSON.stringify(payload),
  });
  return handleResponse(res, 'Failed to create event', { notifyOn401: true });
}

export async function updateEvent(eventId: string, payload: Record<string, unknown>) {
  const res = await fetch(`${API_BASE}/events/${encodeURIComponent(eventId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
    body: JSON.stringify(payload),
  });
  return handleResponse(res, 'Failed to update event', { notifyOn401: true });
}

export async function deleteEvent(eventId: string) {
  const adminHeaders = getAdminAuthHeaders();
  const res = await fetch(`${API_BASE}/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
  });
  return handleResponse(res, 'Failed to delete event', { notifyOn401: true });
}

export async function purchaseEventTicket(
  eventId: string,
  payload: {
    userName: string;
    userEmail: string;
    userId?: string;
  }
) {
  const res = await fetch(
    `${API_BASE}/events/${encodeURIComponent(eventId)}/tickets`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res, 'Failed to purchase event ticket');
}

export async function fetchEventTickets(eventId: string) {
  const res = await fetch(
    `${API_BASE}/events/${encodeURIComponent(eventId)}/tickets`,
    withAdminGetOptions({ cache: 'no-store' })
  );
  return handleResponse(res, 'Failed to fetch event tickets', { notifyOn401: true });
}

export async function updateEventTicketStatus(
  ticketId: string,
  status: string,
  reason?: string
) {
  const res = await fetch(
    `${API_BASE}/event-tickets/${encodeURIComponent(ticketId)}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
      body: JSON.stringify({ status, reason }),
    }
  );
  return handleResponse(res, 'Failed to update ticket status', { notifyOn401: true });
}

export async function resendEventTicketEmail(ticketId: string) {
  const adminHeaders = getAdminAuthHeaders();
  const res = await fetch(
    `${API_BASE}/event-tickets/${encodeURIComponent(ticketId)}/resend-email`,
    {
      method: 'POST',
      ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
    }
  );
  return handleResponse(res, 'Failed to resend ticket email', { notifyOn401: true });
}

export async function verifyEventTicketQr(ticketUuid: string, eventId?: string) {
  const res = await fetch(`${API_BASE}/events/verify-qr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
    body: JSON.stringify({ ticketUuid, eventId }),
  });
  return handleResponse(res, 'Failed to verify ticket QR code', { notifyOn401: true });
}

export async function fetchEventBroadcastEmails(eventId: string) {
  const res = await fetch(
    `${API_BASE}/events/${encodeURIComponent(eventId)}/emails`,
    withAdminGetOptions({ cache: 'no-store' })
  );
  return handleResponse(res, 'Failed to fetch sent event emails', { notifyOn401: true });
}

export async function fetchEventBroadcastRecipients(eventId: string) {
  const res = await fetch(
    `${API_BASE}/events/${encodeURIComponent(eventId)}/emails/recipients`,
    withAdminGetOptions({ cache: 'no-store' })
  );
  return handleResponse(res, 'Failed to fetch confirmed event recipients', { notifyOn401: true });
}

export async function previewEventBroadcastEmail(
  eventId: string,
  payload: {
    subject: string;
    markdownBody: string;
    includeEventDetails?: boolean;
    replyTo?: string;
    sampleRecipientName?: string;
  }
) {
  const res = await fetch(
    `${API_BASE}/events/${encodeURIComponent(eventId)}/emails/preview`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res, 'Failed to generate email preview', { notifyOn401: true });
}

export async function sendEventBroadcastEmail(
  eventId: string,
  payload: {
    subject: string;
    markdownBody: string;
    includeEventDetails?: boolean;
    replyTo?: string;
    recipientEmails: string[];
  }
) {
  const res = await fetch(
    `${API_BASE}/events/${encodeURIComponent(eventId)}/emails/send`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res, 'Failed to send event bulk email', { notifyOn401: true });
}

export async function fetchPublicSwaps() {
  const res = await fetch(`${API_BASE}/swaps`, { cache: 'no-store' });
  return handleResponse(res, 'Failed to fetch kit swaps');
}

export async function createKitSwap(payload: {
  memberName: string;
  productId: string;
  genderFit: 'men' | 'women' | 'unisex';
  haveSize: string;
  wantSize: string;
  notes?: string;
}) {
  const res = await fetch(`${API_BASE}/swaps`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res, 'Failed to add kit swap');
}

export async function fetchAdminSwaps() {
  const res = await fetch(
    `${API_BASE}/admin/swaps`,
    withAdminGetOptions({ cache: 'no-store' })
  );
  return handleResponse(res, 'Failed to fetch admin swaps', { notifyOn401: true });
}

export async function completeSwapMatch(matchId: string) {
  const adminHeaders = getAdminAuthHeaders();
  const res = await fetch(
    `${API_BASE}/admin/swaps/matches/${encodeURIComponent(matchId)}/complete`,
    {
      method: 'PATCH',
      ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
    }
  );
  return handleResponse(res, 'Failed to mark swap match as completed', { notifyOn401: true });
}

export async function dissolveSwapMatch(matchId: string) {
  const adminHeaders = getAdminAuthHeaders();
  const res = await fetch(
    `${API_BASE}/admin/swaps/matches/${encodeURIComponent(matchId)}`,
    {
      method: 'DELETE',
      ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
    }
  );
  return handleResponse(res, 'Failed to dissolve swap match', { notifyOn401: true });
}

export async function deleteKitSwap(swapId: string) {
  const adminHeaders = getAdminAuthHeaders();
  const res = await fetch(
    `${API_BASE}/admin/swaps/${encodeURIComponent(swapId)}`,
    {
      method: 'DELETE',
      ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
    }
  );
  return handleResponse(res, 'Failed to delete kit swap', { notifyOn401: true });
}

export async function recalculateSwapMatches() {
  const adminHeaders = getAdminAuthHeaders();
  const res = await fetch(`${API_BASE}/admin/swaps/recalculate`, {
    method: 'POST',
    ...(Object.keys(adminHeaders).length > 0 ? { headers: adminHeaders } : {}),
  });
  return handleResponse(res, 'Failed to recalculate swap matches', { notifyOn401: true });
}
