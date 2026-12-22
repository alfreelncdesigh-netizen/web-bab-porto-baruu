import type { ServerResponse } from 'http';
import {
  BLOB_PATHS,
  BlobStoreError,
  mutateJsonInBlob,
  readJsonFromBlob,
} from './_lib/blobJsonStore.js';
import {
  type ApiRequest,
  getQueryParam,
  isAdminAuthorized,
  logSafeApiError,
  readJsonBody,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  createInitialMessagesSeed,
  createInitialOrdersSeed,
  type ItemsJsonData,
} from './_lib/seedDefaults.js';

const DUMMY_COMMENT_NAMES = new Set(['Rahmat Hidayat', 'Siti Nurhaliza', 'Dimas Pratama', 'Putri Ayu Lestari']);
const DUMMY_COMMENT_IDS = new Set(['msg_1730000101', 'msg_1730000102', 'msg_1730000103', 'msg_1730000104']);

function isOrdersRequest(req: ApiRequest): boolean {
  const resource = (getQueryParam(req, 'resource') || '').toLowerCase().trim();
  if (resource === 'orders') return true;
  const urlPath = (req.url || '').split('?')[0].toLowerCase();
  return urlPath === '/api/orders' || urlPath.startsWith('/api/orders/');
}

async function handleOrders(req: ApiRequest, res: ServerResponse, method: string): Promise<void> {
  const urlPath = (req.url || '').split('?')[0];
  const pathMatch = urlPath.match(/\/api\/orders\/([^/?]+)/);
  const pathOrderId = pathMatch ? decodeURIComponent(pathMatch[1]) : undefined;

  if (method === 'GET') {
    if (!isAdminAuthorized(req)) {
      sendJson(res, 401, {
        error: 'Akses ditolak: Operasi ini membutuhkan otorisasi administrator.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const { data } = await readJsonFromBlob<ItemsJsonData>(
      BLOB_PATHS.ORDERS,
      createInitialOrdersSeed
    );
    const items = Array.isArray(data?.items) ? data.items : [];
    sendJson(res, 200, {
      items,
      totalCount: items.length,
      updatedAt: data.updatedAt,
      version: data.version || 1,
    });
    return;
  }

  const body = await readJsonBody(req);

  if (method === 'POST') {
    if (!body || typeof body !== 'object') {
      sendJson(res, 400, { error: 'Payload pesanan tidak valid.' });
      return;
    }

    const orderId = String(
      body.id || `ord_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
    );
    const newOrder = {
      ...body,
      id: orderId,
      status: body.status || 'pending',
      createdAt: body.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await mutateJsonInBlob<ItemsJsonData>(
      BLOB_PATHS.ORDERS,
      (current) => {
        const items = (Array.isArray(current.items) ? current.items : []).filter(
          (o: any) => String(o?.id) !== orderId
        );
        items.unshift(newOrder);
        return {
          items,
          updatedAt: new Date().toISOString(),
          version: (current.version || 1) + 1,
        };
      },
      createInitialOrdersSeed,
      3
    );

    sendJson(res, 200, { success: true, order: newOrder });
    return;
  }

  if (!isAdminAuthorized(req)) {
    sendJson(res, 401, {
      error: 'Akses ditolak: Operasi ini membutuhkan otorisasi administrator.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  if (method === 'PATCH') {
    const targetId = pathOrderId || getQueryParam(req, 'id') || (body?.id ? String(body.id) : '');
    if (!targetId) {
      sendJson(res, 400, { error: 'ID pesanan wajib disertakan.' });
      return;
    }

    let updatedOrder: any = null;
    const { data } = await mutateJsonInBlob<ItemsJsonData>(
      BLOB_PATHS.ORDERS,
      (current) => {
        const items = (Array.isArray(current.items) ? current.items : []).map((o: any) => {
          if (String(o?.id) !== targetId) return o;
          updatedOrder = {
            ...o,
            ...(body?.status ? { status: body.status } : {}),
            updatedAt: new Date().toISOString(),
          };
          return updatedOrder;
        });
        if (!updatedOrder) {
          throw new BlobStoreError('Pesanan tidak ditemukan.', 404, 'NOT_FOUND');
        }
        return {
          items,
          updatedAt: new Date().toISOString(),
          version: (current.version || 1) + 1,
        };
      },
      createInitialOrdersSeed,
      3
    );

    sendJson(res, 200, { success: true, order: updatedOrder, items: data.items });
    return;
  }

  if (method === 'DELETE') {
    const targetId = pathOrderId || getQueryParam(req, 'id') || (body?.id ? String(body.id) : '');
    if (!targetId) {
      sendJson(res, 400, { error: 'ID pesanan wajib disertakan.' });
      return;
    }

    const { data } = await mutateJsonInBlob<ItemsJsonData>(
      BLOB_PATHS.ORDERS,
      (current) => ({
        items: (Array.isArray(current.items) ? current.items : []).filter(
          (o: any) => String(o?.id) !== targetId
        ),
        updatedAt: new Date().toISOString(),
        version: (current.version || 1) + 1,
      }),
      createInitialOrdersSeed,
      3
    );

    sendJson(res, 200, { success: true, items: data.items });
    return;
  }

  sendJson(res, 405, { error: 'Method tidak diizinkan.' });
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const ordersMode = isOrdersRequest(req);

  try {
    if (ordersMode) {
      await handleOrders(req, res, method);
      return;
    }

    if (method === 'GET') {
      const { data } = await readJsonFromBlob<ItemsJsonData>(
        BLOB_PATHS.MESSAGES,
        createInitialMessagesSeed
      );
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      const filtered = rawItems.filter(
        (m: any) =>
          m &&
          m.isDeleted !== true &&
          m.status !== 'deleted' &&
          !DUMMY_COMMENT_IDS.has(String(m.id || '')) &&
          !DUMMY_COMMENT_NAMES.has(String(m.name || '').trim())
      );

      sendJson(res, 200, {
        items: filtered,
        totalCount: filtered.length,
        updatedAt: data.updatedAt,
        version: data.version || 1,
      });
      return;
    }

    if (method === 'POST') {
      const body = await readJsonBody(req);
      const messageText = String(body?.message || '').trim();
      if (!messageText) {
        sendJson(res, 400, { error: 'Isi pesan atau komentar wajib diisi.' });
        return;
      }

      const newMsg = {
        id: String(body?.id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`),
        name: String(body?.name || 'Pengunjung Anonim').trim() || 'Pengunjung Anonim',
        email: String(body?.email || '').trim(),
        message: messageText,
        dateAdded: String(body?.dateAdded || new Date().toISOString()),
      };

      const { data } = await mutateJsonInBlob<ItemsJsonData>(
        BLOB_PATHS.MESSAGES,
        (current) => {
          const items = (Array.isArray(current.items) ? current.items : []).filter(
            (m: any) => String(m?.id) !== newMsg.id
          );
          items.unshift(newMsg);
          return {
            items,
            updatedAt: new Date().toISOString(),
            version: (current.version || 1) + 1,
          };
        },
        createInitialMessagesSeed,
        3
      );

      sendJson(res, 200, {
        success: true,
        item: newMsg,
        items: data.items,
        updatedAt: data.updatedAt,
      });
      return;
    }

    if (method === 'DELETE') {
      if (!isAdminAuthorized(req)) {
        sendJson(res, 401, {
          error: 'Akses ditolak: Operasi ini membutuhkan otorisasi administrator.',
          code: 'UNAUTHORIZED',
        });
        return;
      }

      const body = await readJsonBody(req);
      const targetId = getQueryParam(req, 'id') || (body?.id !== undefined ? String(body.id) : undefined);
      if (!targetId) {
        sendJson(res, 400, { error: 'ID pesan wajib disertakan.' });
        return;
      }

      const { data } = await mutateJsonInBlob<ItemsJsonData>(
        BLOB_PATHS.MESSAGES,
        (current) => ({
          items: (Array.isArray(current.items) ? current.items : []).filter(
            (m: any) => String(m?.id) !== String(targetId)
          ),
          updatedAt: new Date().toISOString(),
          version: (current.version || 1) + 1,
        }),
        createInitialMessagesSeed,
        3
      );

      sendJson(res, 200, {
        success: true,
        items: data.items,
        updatedAt: data.updatedAt,
      });
      return;
    }

    sendJson(res, 405, { error: 'Method tidak diizinkan.' });
  } catch (err: any) {
    const status = err instanceof BlobStoreError ? err.statusCode : 500;
    const code = err instanceof BlobStoreError ? err.code : ordersMode ? 'ORDERS_ERROR' : 'MESSAGES_ERROR';
    logSafeApiError(ordersMode ? 'API ORDERS ERROR' : 'API MESSAGES ERROR', err);
    sendJson(res, status, {
      error: err?.message || (ordersMode ? 'Gagal mengakses data pesanan.' : 'Gagal mengakses data pesan.'),
      code,
    });
  }
}
