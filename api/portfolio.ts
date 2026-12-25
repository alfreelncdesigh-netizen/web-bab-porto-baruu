import type { ServerResponse } from 'http';
import {
  BLOB_PATHS,
  BlobStoreError,
  mutateJsonInBlob,
  readJsonFromBlob,
  sanitizeStoredMediaUrl,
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
  createInitialPortfolioSeed,
  type PortfolioJsonData,
} from './_lib/seedDefaults.js';
import { clearOgMetaCache } from './_lib/ogMeta.js';
import {
  isLinkKaryaItem,
  mergePortfolioItems,
  readKaryaLinksFromBackend,
  saveKaryaLinksToBackend,
} from './_lib/karyaLinkStore.js';

function parsePortfolioTimestampMs(val: any): number {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d{10,15}$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) ? (trimmed.length === 10 ? n * 1000 : n) : 0;
    }
    if (/^\d{4}$/.test(trimmed)) {
      return new Date(Number(trimmed), 0, 1).getTime();
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function getPortfolioCreationRecency(item: any): number {
  if (!item || typeof item !== 'object') return 0;
  const idStr = String(item.id || '').trim();
  const epochMatch = idStr.match(/(?:^|[^0-9])(\d{12,15})(?:$|[^0-9])/);
  const idNum = epochMatch ? Number(epochMatch[1]) : 0;
  const created = parsePortfolioTimestampMs(item.createdAt);
  const added = parsePortfolioTimestampMs(item.dateAdded);
  const dateMs = parsePortfolioTimestampMs(item.date);

  return Math.max(created, added, idNum) || dateMs || 0;
}

function sortPortfolioNewestFirst(items: any[]): any[] {
  return [...(items || [])].sort((a, b) => {
    const hasOrderA = typeof a?.orderIndex === 'number' && Number.isFinite(a.orderIndex);
    const hasOrderB = typeof b?.orderIndex === 'number' && Number.isFinite(b.orderIndex);
    if (hasOrderA && hasOrderB) {
      if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    } else if (!hasOrderA && hasOrderB) {
      return -1;
    } else if (hasOrderA && !hasOrderB) {
      return 1;
    }

    const recencyDiff = getPortfolioCreationRecency(b) - getPortfolioCreationRecency(a);
    if (recencyDiff !== 0) return recencyDiff;
    const dateDiff = String(b?.date || '').localeCompare(String(a?.date || ''));
    if (dateDiff !== 0) return dateDiff;
    return parsePortfolioTimestampMs(b?.updatedAt) - parsePortfolioTimestampMs(a?.updatedAt);
  });
}

function normalizeProjectRecord(raw: any, existing?: any, isWrite = true): any {
  const id = String(raw?.id ?? existing?.id ?? (isWrite ? Date.now() : '')).trim();
  const imagesRaw = Array.isArray(raw?.images)
    ? raw.images
    : Array.isArray(existing?.images)
    ? existing.images
    : [];
  const images = imagesRaw
    .map((u: any) => sanitizeStoredMediaUrl(u))
    .filter((u: string) => u.length > 0);

  const rawMain =
    typeof raw?.image === 'string' && raw.image.trim()
      ? sanitizeStoredMediaUrl(raw.image)
      : sanitizeStoredMediaUrl(existing?.image);
  const mainImg = rawMain || images[0] || '';

  const finalImages =
    images.length > 0
      ? mainImg && !images.includes(mainImg)
        ? [mainImg, ...images]
        : images
      : mainImg
      ? [mainImg]
      : [];

  const existingCreated = parsePortfolioTimestampMs(existing?.createdAt);
  const rawCreated = parsePortfolioTimestampMs(raw?.createdAt);
  const existingUpdated = parsePortfolioTimestampMs(existing?.updatedAt);
  const rawUpdated = parsePortfolioTimestampMs(raw?.updatedAt);

  const createdAt = isWrite
    ? existingCreated || rawCreated || Date.now()
    : existingCreated || rawCreated || undefined;
  const updatedAt = isWrite
    ? Date.now()
    : existingUpdated || rawUpdated || createdAt || undefined;

  const rawOrder = raw?.orderIndex !== undefined ? raw.orderIndex : existing?.orderIndex;
  const parsedOrder =
    rawOrder !== null && rawOrder !== undefined && rawOrder !== '' && Number.isFinite(Number(rawOrder))
      ? Number(rawOrder)
      : undefined;

  const sanitizeExternalUrl = (value: unknown): string => {
    const str = String(value ?? '').trim();
    if (!str) return '';
    try {
      const candidate = /^https?:\/\//i.test(str) ? str : `https://${str}`;
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.toString();
    } catch {
      return '';
    }
  };

  const sanitizeHttpsOnlyUrl = (value: unknown): string => {
    const rawStr = String(value ?? '').trim();
    if (!rawStr) return '';
    if (/^(javascript|data|file|vbscript|blob):/i.test(rawStr)) return '';
    const candidate = /^https:\/\//i.test(rawStr)
      ? rawStr
      : /^http:\/\//i.test(rawStr)
      ? rawStr.replace(/^http:\/\//i, 'https://')
      : `https://${rawStr.replace(/^\/+/, '')}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:') return '';
      if (parsed.username || parsed.password) return '';
      const host = parsed.hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
      if (!host || !host.includes('.') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
        return '';
      }
      return parsed.toString();
    } catch {
      return '';
    }
  };

  const categoryVal = String(raw?.category ?? existing?.category ?? 'UI/UX').trim() || 'UI/UX';
  const rawType = raw?.type ?? existing?.type;
  const isUndanganCat = /undangan/i.test(categoryVal);
  const resolvedType: 'image' | 'undangan' | undefined =
    rawType === 'undangan'
      ? 'undangan'
      : rawType === 'image'
      ? 'image'
      : isUndanganCat
      ? 'undangan'
      : undefined;

  const resolvedHttpsUrl = sanitizeHttpsOnlyUrl(
    raw?.url !== undefined ? raw.url : existing?.url
  );
  const resolvedLink = sanitizeExternalUrl(
    raw?.link !== undefined ? raw.link : existing?.link
  );
  const resolvedLiveUrl = sanitizeExternalUrl(
    raw?.liveUrl !== undefined ? raw.liveUrl : existing?.liveUrl
  );
  const finalUrl =
    resolvedType === 'undangan'
      ? resolvedHttpsUrl || sanitizeHttpsOnlyUrl(resolvedLiveUrl || resolvedLink)
      : resolvedHttpsUrl;

  const rawThumb =
    typeof raw?.thumbnailUrl === 'string' && raw.thumbnailUrl.trim()
      ? sanitizeStoredMediaUrl(raw.thumbnailUrl)
      : sanitizeStoredMediaUrl(existing?.thumbnailUrl);
  const finalThumb = rawThumb || mainImg || '';
  const finalMainImg = mainImg || finalThumb || '';

  const rawW = raw?.imageWidth !== undefined ? Number(raw.imageWidth) : Number(existing?.imageWidth);
  const rawH = raw?.imageHeight !== undefined ? Number(raw.imageHeight) : Number(existing?.imageHeight);
  const validW = Number.isFinite(rawW) && rawW > 0 ? Math.round(rawW) : undefined;
  const validH = Number.isFinite(rawH) && rawH > 0 ? Math.round(rawH) : undefined;
  const computedAspect =
    validW && validH ? `${validW} / ${validH}` : String(raw?.aspectRatio ?? existing?.aspectRatio ?? '');

  const baseRecord: Record<string, any> = {
    ...(existing || {}),
    ...raw,
    id,
    title: String(raw?.title ?? existing?.title ?? 'Tanpa Judul').trim(),
    category: categoryVal,
    image: finalMainImg,
    images: finalImages.length > 0 ? finalImages : finalMainImg ? [finalMainImg] : [],
    thumbnailUrl: finalThumb,
    description: String(raw?.description ?? existing?.description ?? '').trim(),
    date:
      String(raw?.date ?? existing?.date ?? '').trim() ||
      (isWrite ? new Date().toISOString().split('T')[0] : ''),
    role: String(raw?.role ?? existing?.role ?? '').trim(),
    ...(resolvedType ? { type: resolvedType } : {}),
    url: finalUrl,
    link: resolvedType === 'undangan' ? finalUrl : resolvedLink,
    liveUrl: resolvedType === 'undangan' ? finalUrl : resolvedLiveUrl || resolvedLink,
    collaborationLogo: sanitizeStoredMediaUrl(
      raw?.collaborationLogo !== undefined ? raw.collaborationLogo : existing?.collaborationLogo
    ),
    ...(validW ? { imageWidth: validW } : {}),
    ...(validH ? { imageHeight: validH } : {}),
    aspectRatio: computedAspect,
    draft: Boolean(raw?.draft ?? existing?.draft ?? false),
    isArchived: Boolean(raw?.isArchived ?? existing?.isArchived ?? false),
    archiveFolderId:
      raw?.archiveFolderId !== undefined ? raw.archiveFolderId : existing?.archiveFolderId ?? null,
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };

  if (parsedOrder !== undefined) {
    baseRecord.orderIndex = parsedOrder;
  } else {
    delete baseRecord.orderIndex;
  }

  return baseRecord;
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const [{ data }, linkStore] = await Promise.all([
        readJsonFromBlob<PortfolioJsonData>(
          BLOB_PATHS.PORTFOLIO,
          createInitialPortfolioSeed
        ),
        readKaryaLinksFromBackend(),
      ]);
      const combined = mergePortfolioItems(
        Array.isArray(data?.items) ? data.items : [],
        linkStore.items
      );
      const rawItems = sortPortfolioNewestFirst(
        combined.map((item: any) => normalizeProjectRecord(item, item, false))
      );
      const combinedUpdatedAt =
        linkStore.updatedAt && (!data?.updatedAt || linkStore.updatedAt > data.updatedAt)
          ? linkStore.updatedAt
          : data?.updatedAt;
      const includeArchived = getQueryParam(req, 'includeArchived') === 'true';
      const targetId = getQueryParam(req, 'id');

      if (targetId) {
        const found = rawItems.find((p: any) => String(p?.id) === String(targetId));
        if (!found) {
          sendJson(res, 404, { error: `Karya dengan ID "${targetId}" tidak ditemukan.` });
          return;
        }
        sendJson(res, 200, { item: found, updatedAt: combinedUpdatedAt, version: data.version || 1 });
        return;
      }

      const filtered = includeArchived
        ? rawItems
        : rawItems.filter((p: any) => p && p.isArchived !== true && p.isDeleted !== true);

      sendJson(res, 200, {
        items: filtered,
        totalCount: rawItems.length,
        updatedAt: combinedUpdatedAt,
        version: data.version || 1,
      });
      return;
    }

    if (!isAdminAuthorized(req)) {
      sendJson(res, 401, {
        error: 'Akses ditolak: Operasi ini membutuhkan otorisasi administrator.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const body = await readJsonBody(req);

    if (method === 'POST' || method === 'PUT') {
      if (method === 'PUT' && (Array.isArray(body?.orderedIds) || body?.resetOrder === true)) {
        const isReset = body?.resetOrder === true;
        const orderedIds: string[] = Array.isArray(body?.orderedIds)
          ? body.orderedIds.map((id: any) => String(id).trim()).filter(Boolean)
          : [];
        const orderMap = new Map<string, number>();
        orderedIds.forEach((id, idx) => {
          if (!orderMap.has(id)) orderMap.set(id, idx);
        });

        const nowMs = Date.now();
        let fallbackIdx = orderMap.size;
        const applyOrderUpdate = (item: any) => {
          const idStr = String(item?.id || '').trim();
          if (item?.isArchived === true) return item;
          if (isReset) {
            const { orderIndex: _dropOrder, ...rest } = item;
            return { ...rest, updatedAt: nowMs };
          }
          const assignedIdx = orderMap.has(idStr) ? orderMap.get(idStr)! : fallbackIdx++;
          return {
            ...item,
            orderIndex: assignedIdx,
            updatedAt: nowMs,
          };
        };

        const linkStore = await readKaryaLinksFromBackend();
        const updatedLinkItems = linkStore.items.map(applyOrderUpdate);
        if (linkStore.items.length > 0) {
          await saveKaryaLinksToBackend(sortPortfolioNewestFirst(updatedLinkItems), linkStore.version);
        }

        const { data, etag } = await mutateJsonInBlob<PortfolioJsonData>(
          BLOB_PATHS.PORTFOLIO,
          (current) => {
            const existingItems = Array.isArray(current.items) ? current.items : [];
            const updatedItems = existingItems.map(applyOrderUpdate);

            return {
              items: sortPortfolioNewestFirst(updatedItems),
              updatedAt: new Date().toISOString(),
              version: (current.version || 1) + 1,
            };
          },
          createInitialPortfolioSeed,
          3
        );
        const mergedAll = mergePortfolioItems(data.items, updatedLinkItems);
        clearOgMetaCache();
        sendJson(res, 200, {
          success: true,
          items: sortPortfolioNewestFirst(mergedAll.filter((p: any) => p.isArchived !== true)),
          updatedAt: data.updatedAt,
          version: data.version,
          etag,
        });
        return;
      }

      if (method === 'PUT' && Array.isArray(body?.items)) {
        const expectedVersion =
          body?.expectedVersion !== undefined && Number.isFinite(Number(body.expectedVersion))
            ? Number(body.expectedVersion)
            : undefined;

        const normalizedList = body.items.map((item: any) => normalizeProjectRecord(item));
        const nextLinkItems = normalizedList.filter((item: any) => isLinkKaryaItem(item));
        const nextBlobItems = normalizedList.filter((item: any) => !isLinkKaryaItem(item));

        const linkStore = await readKaryaLinksFromBackend();
        const { data, etag } = await mutateJsonInBlob<PortfolioJsonData>(
          BLOB_PATHS.PORTFOLIO,
          (current, ctx) => {
            const currentVersion = current.version || 1;
            if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
              console.warn('[API PORTFOLIO:VERSION_CONFLICT]', {
                expectedVersion,
                currentVersion,
                attempt: ctx.attempt,
              });
              throw new BlobStoreError(
                'Konflik versi: Daftar karya telah berubah di server sejak terakhir kali dimuat. Muat ulang daftar karya sebelum menyimpan ulang.',
                409,
                'PORTFOLIO_VERSION_CONFLICT'
              );
            }
            return {
              items: sortPortfolioNewestFirst(nextBlobItems),
              updatedAt: new Date().toISOString(),
              version: currentVersion + 1,
            };
          },
          createInitialPortfolioSeed,
          3
        );
        const preservedLinkItems =
          nextLinkItems.length === 0 && linkStore.items.length > 0 && body?.allowClearLinks !== true
            ? linkStore.items
            : nextLinkItems;
        const linkSaveResult = await saveKaryaLinksToBackend(
          sortPortfolioNewestFirst(preservedLinkItems),
          linkStore.version
        );
        if (!linkSaveResult.ok) {
          sendJson(res, linkSaveResult.skippedTooLarge ? 413 : 503, {
            error: linkSaveResult.skippedTooLarge
              ? 'Data link karya di backend sudah mencapai batas kapasitas penyimpanan.'
              : 'Gagal menyimpan link karya ke backend secara permanen. Silakan coba lagi.',
            code: linkSaveResult.skippedTooLarge ? 'BACKEND_CAPACITY_EXCEEDED' : 'BACKEND_PERSIST_FAILED',
          });
          return;
        }

        const mergedAll = mergePortfolioItems(data.items, preservedLinkItems);
        clearOgMetaCache();
        sendJson(res, 200, {
          success: true,
          persistedToCloud: linkSaveResult.firestoreSynced,
          items: sortPortfolioNewestFirst(mergedAll.filter((p: any) => p.isArchived !== true)),
          updatedAt: data.updatedAt,
          version: data.version,
          etag,
        });
        return;
      }

      const rawIncoming = body?.project && typeof body.project === 'object' ? body.project : body;
      if (!rawIncoming || typeof rawIncoming !== 'object' || (!rawIncoming.title && !rawIncoming.id)) {
        sendJson(res, 400, { error: 'Data karya tidak valid.' });
        return;
      }

      const baseUpdatedAtRaw = body?.baseUpdatedAt ?? rawIncoming?.baseUpdatedAt;
      const baseUpdatedAt =
        typeof baseUpdatedAtRaw === 'number' && Number.isFinite(baseUpdatedAtRaw) && baseUpdatedAtRaw > 0
          ? baseUpdatedAtRaw
          : undefined;
      const { baseUpdatedAt: _dropBase, expectedVersion: _dropVer, ...incoming } = rawIncoming;

      const targetId = String(incoming.id ?? Date.now()).trim();
      const previewNormalized = normalizeProjectRecord({ ...incoming, id: targetId });

      // Store link-based Karya items (e.g. Undangan Digital) strictly in website backend, NOT Vercel Blob.
      if (isLinkKaryaItem(previewNormalized)) {
        const [linkStore, blobSnapshot] = await Promise.all([
          readKaryaLinksFromBackend(),
          readJsonFromBlob<PortfolioJsonData>(BLOB_PATHS.PORTFOLIO, createInitialPortfolioSeed),
        ]);
        const nextLinkItems = [...linkStore.items];
        const linkIdx = nextLinkItems.findIndex((p: any) => String(p?.id) === targetId);
        const legacyBlobItem = Array.isArray(blobSnapshot.data?.items)
          ? blobSnapshot.data.items.find((p: any) => String(p?.id) === targetId)
          : undefined;
        const existingItem = linkIdx >= 0 ? nextLinkItems[linkIdx] : legacyBlobItem;

        if (existingItem && baseUpdatedAt !== undefined) {
          const existingUpdatedAt = Number(existingItem?.updatedAt || 0);
          if (existingUpdatedAt > baseUpdatedAt) {
            throw new BlobStoreError(
              'Konflik penyimpanan: Karya ini baru saja diperbarui oleh sesi lain sejak terakhir Anda membukanya. Muat ulang data terbaru sebelum menyimpan ulang.',
              409,
              'PORTFOLIO_EDIT_CONFLICT'
            );
          }
        }

        const savedItem = normalizeProjectRecord({ ...incoming, id: targetId }, existingItem);
        if (linkIdx >= 0) {
          nextLinkItems[linkIdx] = savedItem;
        } else {
          nextLinkItems.unshift(savedItem);
        }

        const sortedLinks = sortPortfolioNewestFirst(nextLinkItems);
        const savedResult = await saveKaryaLinksToBackend(sortedLinks, linkStore.version);
        if (savedResult.ok) {
          const mergedAll = mergePortfolioItems(
            Array.isArray(blobSnapshot.data?.items) ? blobSnapshot.data.items : [],
            sortedLinks
          );
          clearOgMetaCache();
          sendJson(res, 200, {
            success: true,
            storage: 'backend',
            persistedToCloud: savedResult.firestoreSynced || savedResult.localSaved,
            firestoreSynced: savedResult.firestoreSynced,
            item: savedItem,
            items: sortPortfolioNewestFirst(mergedAll.filter((p: any) => p.isArchived !== true)),
            updatedAt: savedResult.envelope.updatedAt,
            version: (blobSnapshot.data?.version || 1) + savedResult.envelope.version,
          });
          return;
        }
        if (savedResult.skippedTooLarge) {
          sendJson(res, 413, {
            error: 'Data link karya di backend sudah mencapai batas kapasitas penyimpanan.',
            code: 'BACKEND_CAPACITY_EXCEEDED',
          });
          return;
        }
        // Fallback: Firestore quota (429) or read-only FS prevented backend link save —
        // fall through to BLOB_PATHS.PORTFOLIO JSON store so the invitation link is NOT lost.
        console.warn('[API PORTFOLIO] Primary link store unavailable (e.g. Firestore 429), falling back to BLOB_PATHS.PORTFOLIO');
      }

      let savedItem: any = null;
      const { data, etag } = await mutateJsonInBlob<PortfolioJsonData>(
        BLOB_PATHS.PORTFOLIO,
        (current, ctx) => {
          const items = Array.isArray(current.items) ? [...current.items] : [];
          const idx = items.findIndex((p: any) => String(p?.id) === targetId);

          if (idx >= 0 && baseUpdatedAt !== undefined) {
            const existingUpdatedAt = Number(items[idx]?.updatedAt || 0);
            if (existingUpdatedAt > baseUpdatedAt) {
              console.warn('[API PORTFOLIO:EDIT_CONFLICT]', {
                targetId,
                baseUpdatedAt,
                existingUpdatedAt,
                attempt: ctx.attempt,
              });
              throw new BlobStoreError(
                'Konflik penyimpanan: Karya ini baru saja diperbarui oleh sesi lain sejak terakhir Anda membukanya. Muat ulang data terbaru sebelum menyimpan ulang.',
                409,
                'PORTFOLIO_EDIT_CONFLICT'
              );
            }
          }

          savedItem = normalizeProjectRecord({ ...incoming, id: targetId }, idx >= 0 ? items[idx] : undefined);
          if (idx >= 0) {
            items[idx] = savedItem;
          } else {
            items.unshift(savedItem);
          }
          return {
            items: sortPortfolioNewestFirst(items),
            updatedAt: new Date().toISOString(),
            version: (current.version || 1) + 1,
          };
        },
        createInitialPortfolioSeed,
        3
      );

      const linkStore = await readKaryaLinksFromBackend();
      const mergedAll = mergePortfolioItems(data.items, linkStore.items);
      clearOgMetaCache();
      sendJson(res, 200, {
        success: true,
        item: savedItem,
        items: sortPortfolioNewestFirst(mergedAll.filter((p: any) => p.isArchived !== true)),
        updatedAt: data.updatedAt,
        version: data.version,
        etag,
      });
      return;
    }

    if (method === 'PATCH') {
      const bulkIds: string[] | null = Array.isArray(body?.ids) ? body.ids.map(String) : null;
      const singleId = body?.id !== undefined ? String(body.id) : getQueryParam(req, 'id');
      const updates = body?.updates && typeof body.updates === 'object' ? body.updates : body;

      if (!bulkIds && !singleId) {
        sendJson(res, 400, { error: 'ID karya wajib disertakan untuk pembaruan.' });
        return;
      }

      const idSet = new Set(bulkIds || [String(singleId)]);
      const applyPatchToItem = (item: any) => {
        const nextW =
          updates?.imageWidth !== undefined && Number.isFinite(Number(updates.imageWidth)) && Number(updates.imageWidth) > 0
            ? Math.round(Number(updates.imageWidth))
            : undefined;
        const nextH =
          updates?.imageHeight !== undefined && Number.isFinite(Number(updates.imageHeight)) && Number(updates.imageHeight) > 0
            ? Math.round(Number(updates.imageHeight))
            : undefined;
        return {
          ...item,
          ...(updates?.draft !== undefined ? { draft: Boolean(updates.draft) } : {}),
          ...(updates?.isArchived !== undefined ? { isArchived: Boolean(updates.isArchived) } : {}),
          ...(updates?.archiveFolderId !== undefined
            ? { archiveFolderId: updates.archiveFolderId }
            : {}),
          ...(nextW ? { imageWidth: nextW } : {}),
          ...(nextH ? { imageHeight: nextH } : {}),
          ...(nextW && nextH ? { aspectRatio: `${nextW} / ${nextH}` } : {}),
          ...(updates?.aspectRatio && typeof updates.aspectRatio === 'string' && !(nextW && nextH)
            ? { aspectRatio: updates.aspectRatio.trim() }
            : {}),
          updatedAt: Date.now(),
        };
      };

      const linkStore = await readKaryaLinksFromBackend();
      let matchedLinks = 0;
      const updatedLinkItems = linkStore.items.map((item: any) => {
        if (!idSet.has(String(item?.id))) return item;
        matchedLinks++;
        return applyPatchToItem(item);
      });
      if (matchedLinks > 0) {
        await saveKaryaLinksToBackend(updatedLinkItems, linkStore.version);
      }

      let matchedBlob = 0;
      const blobSnapshot = await readJsonFromBlob<PortfolioJsonData>(
        BLOB_PATHS.PORTFOLIO,
        createInitialPortfolioSeed
      );
      const blobHasMatch = (Array.isArray(blobSnapshot.data?.items) ? blobSnapshot.data.items : []).some(
        (item: any) => idSet.has(String(item?.id))
      );

      let finalBlobData = blobSnapshot.data;
      if (blobHasMatch) {
        const mutated = await mutateJsonInBlob<PortfolioJsonData>(
          BLOB_PATHS.PORTFOLIO,
          (current) => {
            const items = (Array.isArray(current.items) ? current.items : []).map((item: any) => {
              if (!idSet.has(String(item?.id))) return item;
              matchedBlob++;
              return applyPatchToItem(item);
            });
            return {
              items,
              updatedAt: new Date().toISOString(),
              version: (current.version || 1) + 1,
            };
          },
          createInitialPortfolioSeed,
          3
        );
        finalBlobData = mutated.data;
      }

      if (matchedLinks === 0 && matchedBlob === 0) {
        throw new BlobStoreError('Karya tidak ditemukan di backend maupun penyimpanan gambar.', 404, 'NOT_FOUND');
      }

      const mergedAll = mergePortfolioItems(finalBlobData.items, updatedLinkItems);
      clearOgMetaCache();
      sendJson(res, 200, {
        success: true,
        items: sortPortfolioNewestFirst(mergedAll.filter((p: any) => p.isArchived !== true)),
        allItems: sortPortfolioNewestFirst(mergedAll),
        updatedAt: new Date().toISOString(),
        version: finalBlobData.version,
      });
      return;
    }

    if (method === 'DELETE') {
      const bulkIds: string[] | null = Array.isArray(body?.ids) ? body.ids.map(String) : null;
      const singleId = getQueryParam(req, 'id') || (body?.id !== undefined ? String(body.id) : undefined);

      if (!bulkIds && !singleId) {
        sendJson(res, 400, { error: 'ID karya yang akan dihapus wajib diisi.' });
        return;
      }

      const idSet = new Set(bulkIds || [String(singleId)]);

      const linkStore = await readKaryaLinksFromBackend();
      const remainingLinkItems = linkStore.items.filter(
        (item: any) => !idSet.has(String(item?.id))
      );
      if (remainingLinkItems.length !== linkStore.items.length) {
        await saveKaryaLinksToBackend(remainingLinkItems, linkStore.version);
      }

      const blobSnapshot = await readJsonFromBlob<PortfolioJsonData>(
        BLOB_PATHS.PORTFOLIO,
        createInitialPortfolioSeed
      );
      const blobHasMatch = (Array.isArray(blobSnapshot.data?.items) ? blobSnapshot.data.items : []).some(
        (item: any) => idSet.has(String(item?.id))
      );

      let finalBlobData = blobSnapshot.data;
      if (blobHasMatch) {
        const mutated = await mutateJsonInBlob<PortfolioJsonData>(
          BLOB_PATHS.PORTFOLIO,
          (current) => {
            const items = (Array.isArray(current.items) ? current.items : []).filter(
              (item: any) => !idSet.has(String(item?.id))
            );
            return {
              items,
              updatedAt: new Date().toISOString(),
              version: (current.version || 1) + 1,
            };
          },
          createInitialPortfolioSeed,
          3
        );
        finalBlobData = mutated.data;
      }

      const mergedAll = mergePortfolioItems(finalBlobData.items, remainingLinkItems);
      clearOgMetaCache();
      sendJson(res, 200, {
        success: true,
        items: sortPortfolioNewestFirst(mergedAll.filter((p: any) => p.isArchived !== true)),
        updatedAt: new Date().toISOString(),
        version: finalBlobData.version,
      });
      return;
    }

    sendJson(res, 405, { error: 'Method tidak diizinkan.' });
  } catch (err: any) {
    const status = err instanceof BlobStoreError ? err.statusCode : 500;
    const code = err instanceof BlobStoreError ? err.code : 'PORTFOLIO_ERROR';
    logSafeApiError('API PORTFOLIO ERROR', err);
    sendJson(res, status, {
      error: err?.message || 'Gagal mengakses data portofolio di Vercel Blob.',
      code,
    });
  }
}
