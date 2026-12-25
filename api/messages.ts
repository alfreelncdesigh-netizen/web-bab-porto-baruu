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

function isValidSixDigitCode(val: unknown): val is string {
  return typeof val === 'string' && /^\d{6}$/.test(val.trim());
}

function deterministicSixDigitCodeFromId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return String(100000 + (hash % 900000));
}

function generateUniqueSixDigitCode(usedCodes: Set<string>, preferred?: unknown): string {
  const prefStr = String(preferred ?? '').trim();
  if (/^\d{6}$/.test(prefStr) && !usedCodes.has(prefStr)) {
    return prefStr;
  }
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = String(Math.floor(100000 + Math.random() * 900000));
    if (!usedCodes.has(candidate)) {
      return candidate;
    }
  }
  // Fallback deterministik yang tetap 6 digit angka
  let fallback = 100000 + (Date.now() % 900000);
  while (usedCodes.has(String(fallback))) {
    fallback = fallback >= 999999 ? 100000 : fallback + 1;
  }
  return String(fallback);
}

function sanitizeOrderBreakdown(raw: unknown): Array<{ label: string; price: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item: any) => ({
      label: String(item.label || '').trim().slice(0, 120),
      price: Number.isFinite(Number(item.price)) ? Math.max(0, Math.round(Number(item.price))) : 0,
    }))
    .filter((item) => item.label.length > 0);
}

function sanitizeOrderText(raw: unknown, maxLen = 1000): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim().slice(0, maxLen);
}

function sanitizeOrderUrl(raw: unknown): string {
  const trimmed = sanitizeOrderText(raw, 1500);
  if (!trimmed || /^(data|blob|javascript|file):/i.test(trimmed)) return '';
  if (trimmed.startsWith('/api/media-cache?')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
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
    const rawItems = Array.isArray(data?.items) ? data.items : [];
    const items = rawItems.map((o: any) => {
      if (!o || typeof o !== 'object') return o;
      const existingCode = isValidSixDigitCode(o.orderCode)
        ? o.orderCode.trim()
        : deterministicSixDigitCodeFromId(String(o.id || '0'));
      return {
        ...o,
        orderCode: existingCode,
      };
    });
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

    const orderId = sanitizeOrderText(
      body.id || `order_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      100
    );
    const nowIso = new Date().toISOString();
    const allowedStatuses = new Set(['pending', 'proses', 'selesai']);
    const incomingStatus = allowedStatuses.has(String(body.status)) ? String(body.status) : 'pending';
    const rawTotal = Number(body.totalEstimasi);

    let savedOrder: any = null;

    await mutateJsonInBlob<ItemsJsonData>(
      BLOB_PATHS.ORDERS,
      (current) => {
        const currentItems = Array.isArray(current.items) ? current.items : [];
        const existingIndex = currentItems.findIndex((o: any) => String(o?.id) === orderId);
        const existingOrder = existingIndex !== -1 ? currentItems[existingIndex] : null;

        const usedCodes = new Set<string>();
        for (const item of currentItems) {
          if (item && String(item.id) !== orderId && isValidSixDigitCode(item.orderCode)) {
            usedCodes.add(item.orderCode.trim());
          }
        }

        const resolvedCode = generateUniqueSixDigitCode(
          usedCodes,
          existingOrder?.orderCode || body.orderCode
        );

        savedOrder = {
          ...(existingOrder || {}),
          id: orderId,
          orderCode: resolvedCode,
          nama: sanitizeOrderText(body.nama, 200),
          whatsapp: sanitizeOrderText(body.whatsapp, 40),
          email: sanitizeOrderText(body.email, 200),
          sosmed: sanitizeOrderText(body.sosmed, 200),
          layanan: sanitizeOrderText(body.layanan, 200),
          kategori: sanitizeOrderText(body.kategori, 120),
          tujuan: sanitizeOrderText(body.tujuan, 300),
          gaya: sanitizeOrderText(body.gaya, 200),
          format: sanitizeOrderText(body.format, 200),
          jumlah: sanitizeOrderText(body.jumlah, 40) || '1',
          deadline: sanitizeOrderText(body.deadline, 40),
          estimasiWaktu: sanitizeOrderText(body.estimasiWaktu, 120),
          budget: sanitizeOrderText(body.budget, 120),
          referensiUrl: sanitizeOrderUrl(body.referensiUrl),
          materi: sanitizeOrderText(body.materi, 4000),
          materiPendukung: sanitizeOrderUrl(body.materiPendukung) || sanitizeOrderText(body.materiPendukung, 1500),
          catatan: sanitizeOrderText(body.catatan, 2000),
          breakdown: sanitizeOrderBreakdown(body.breakdown),
          totalEstimasi: Number.isFinite(rawTotal) ? Math.max(0, Math.round(rawTotal)) : 0,
          status: existingOrder?.status || incomingStatus,
          createdAt: existingOrder?.createdAt || sanitizeOrderText(body.createdAt, 60) || nowIso,
          updatedAt: nowIso,
        };

        const nextItems = currentItems.filter((o: any) => String(o?.id) !== orderId);
        nextItems.unshift(savedOrder);
        return {
          items: nextItems,
          updatedAt: nowIso,
          version: (current.version || 1) + 1,
        };
      },
      createInitialOrdersSeed,
      3
    );

    sendJson(res, 200, { success: true, order: savedOrder, orderCode: savedOrder?.orderCode });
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
          if (String(o?.id) !== targetId && String(o?.orderCode) !== targetId) return o;
          updatedOrder = {
            ...o,
            orderCode: isValidSixDigitCode(o?.orderCode)
              ? o.orderCode.trim()
              : deterministicSixDigitCodeFromId(String(o?.id || '0')),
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
          (o: any) => String(o?.id) !== targetId && String(o?.orderCode) !== targetId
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
