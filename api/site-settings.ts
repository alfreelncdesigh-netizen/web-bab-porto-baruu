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
  createInitialCollabLogsSeed,
  createInitialCvSeed,
  createInitialSiteSettingsSeed,
  type CvJsonData,
  type CvSectionSeed,
  DEFAULT_CV_SECTIONS,
  DEFAULT_SITE_SETTINGS_SEED,
  type ItemsJsonData,
  type SiteSettingsJsonData,
} from './_lib/seedDefaults.js';
import { clearOgMetaCache } from './_lib/ogMeta.js';

function normalizeCvSections(rawSections: any[]): CvSectionSeed[] {
  return rawSections.map((sec: any) => ({
    title: String(sec?.title || ''),
    content: String(sec?.content || ''),
    images: Array.isArray(sec?.images)
      ? sec.images
          .map((u: any) => sanitizeStoredMediaUrl(u))
          .filter((u: string) => u.length > 0)
      : typeof sec?.image === 'string' && sec.image.trim()
      ? [sanitizeStoredMediaUrl(sec.image)].filter(Boolean)
      : [],
  }));
}

async function handleCv(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const { data } = await readJsonFromBlob<CvJsonData>(BLOB_PATHS.CV, createInitialCvSeed);
      const cleanCv: CvJsonData = {
        ...data,
        cvPdfFile: sanitizeStoredMediaUrl(data?.cvPdfFile),
        cvSections: Array.isArray(data?.cvSections)
          ? normalizeCvSections(data.cvSections)
          : DEFAULT_CV_SECTIONS,
      };
      sendJson(res, 200, { cv: cleanCv, updatedAt: data.updatedAt, version: data.version || 1 });
      return;
    }

    if (method === 'PUT' || method === 'POST' || method === 'PATCH') {
      if (!isAdminAuthorized(req)) {
        sendJson(res, 401, {
          error: 'Akses ditolak: Operasi ini membutuhkan otorisasi administrator.',
          code: 'UNAUTHORIZED',
        });
        return;
      }

      const body = await readJsonBody(req);
      const incoming = body?.cv && typeof body.cv === 'object' ? body.cv : body;
      if (!incoming || typeof incoming !== 'object') {
        sendJson(res, 400, { error: 'Payload data CV tidak valid.' });
        return;
      }

      const { data } = await mutateJsonInBlob<CvJsonData>(
        BLOB_PATHS.CV,
        (current) => ({
          cvRole:
            incoming.cvRole !== undefined
              ? String(incoming.cvRole)
              : current.cvRole || 'Desainer Grafis',
          cvPdfFile:
            incoming.cvPdfFile !== undefined
              ? sanitizeStoredMediaUrl(incoming.cvPdfFile)
              : current.cvPdfFile || '',
          cvSections: Array.isArray(incoming.cvSections)
            ? normalizeCvSections(incoming.cvSections)
            : Array.isArray(current.cvSections) && current.cvSections.length > 0
            ? current.cvSections
            : DEFAULT_CV_SECTIONS,
          updatedAt: new Date().toISOString(),
          version: (current.version || 1) + 1,
        }),
        createInitialCvSeed,
        3
      );

      sendJson(res, 200, {
        success: true,
        cv: data,
        updatedAt: data.updatedAt,
        version: data.version,
      });
      return;
    }

    sendJson(res, 405, { error: 'Method tidak diizinkan.' });
  } catch (err: any) {
    const status = err instanceof BlobStoreError ? err.statusCode : 500;
    const code = err instanceof BlobStoreError ? err.code : 'CV_ERROR';
    logSafeApiError('API CV ERROR', err);
    sendJson(res, status, {
      error: err?.message || 'Gagal mengakses data CV di Vercel Blob.',
      code,
    });
  }
}

async function handleSiteSettings(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const { data } = await readJsonFromBlob<SiteSettingsJsonData>(
        BLOB_PATHS.SITE_SETTINGS,
        createInitialSiteSettingsSeed
      );
      const cleanSettings: SiteSettingsJsonData = {
        ...data,
        heroImage: sanitizeStoredMediaUrl(data?.heroImage) || DEFAULT_SITE_SETTINGS_SEED.heroImage,
        aboutImage: sanitizeStoredMediaUrl(data?.aboutImage),
        promoWidgetImage: sanitizeStoredMediaUrl(data?.promoWidgetImage),
        heroBanners: Array.isArray(data?.heroBanners)
          ? data.heroBanners.map((b: any) => ({
              ...b,
              image: sanitizeStoredMediaUrl(b?.image) || b?.image || '',
            }))
          : DEFAULT_SITE_SETTINGS_SEED.heroBanners,
        promoPosters: Array.isArray(data?.promoPosters)
          ? data.promoPosters.map((p: any) => ({
              ...p,
              image: sanitizeStoredMediaUrl(p?.image),
            }))
          : [],
        defaultPortfolioLayout:
          data?.defaultPortfolioLayout === 'grid-2' ? 'grid-2' : 'grid-3',
        collaboration: {
          ...DEFAULT_SITE_SETTINGS_SEED.collaboration,
          ...(data?.collaboration || {}),
          partnerLogo: sanitizeStoredMediaUrl(data?.collaboration?.partnerLogo),
          collaboratorAccounts: Array.isArray(data?.collaboration?.collaboratorAccounts)
            ? data.collaboration.collaboratorAccounts.map((acc: any) => ({
                ...acc,
                partnerLogo: sanitizeStoredMediaUrl(acc?.partnerLogo),
              }))
            : DEFAULT_SITE_SETTINGS_SEED.collaboration.collaboratorAccounts,
        },
      };
      sendJson(res, 200, { settings: cleanSettings, updatedAt: data.updatedAt, version: data.version || 1 });
      return;
    }

    if (method === 'PUT' || method === 'POST' || method === 'PATCH') {
      if (!isAdminAuthorized(req)) {
        sendJson(res, 401, {
          error: 'Akses ditolak: Operasi ini membutuhkan otorisasi administrator.',
          code: 'UNAUTHORIZED',
        });
        return;
      }

      const body = await readJsonBody(req);
      const incoming = body?.settings && typeof body.settings === 'object' ? body.settings : body;
      if (!incoming || typeof incoming !== 'object') {
        sendJson(res, 400, { error: 'Payload pengaturan situs tidak valid.' });
        return;
      }

      const sanitizedIncoming = { ...incoming };
      delete sanitizedIncoming.cvRole;
      delete sanitizedIncoming.cvPdfFile;
      delete sanitizedIncoming.cvSections;
      delete sanitizedIncoming.heroImageDataUrl;
      delete sanitizedIncoming._adminAuth;
      delete sanitizedIncoming.updatedByAdmin;

      if (sanitizedIncoming.heroImage === '__RESET_DEFAULT__') {
        sanitizedIncoming.heroImage = DEFAULT_SITE_SETTINGS_SEED.heroImage;
      } else if (sanitizedIncoming.heroImage !== undefined) {
        sanitizedIncoming.heroImage =
          sanitizeStoredMediaUrl(sanitizedIncoming.heroImage) || DEFAULT_SITE_SETTINGS_SEED.heroImage;
      }
      if (sanitizedIncoming.aboutImage !== undefined) {
        sanitizedIncoming.aboutImage = sanitizeStoredMediaUrl(sanitizedIncoming.aboutImage);
      }
      if (sanitizedIncoming.promoWidgetImage !== undefined) {
        sanitizedIncoming.promoWidgetImage = sanitizeStoredMediaUrl(sanitizedIncoming.promoWidgetImage);
      }
      if (Array.isArray(sanitizedIncoming.heroBanners)) {
        sanitizedIncoming.heroBanners = sanitizedIncoming.heroBanners.map((b: any) => ({
          ...b,
          image: sanitizeStoredMediaUrl(b?.image) || b?.image || '',
        }));
      }
      if (Array.isArray(sanitizedIncoming.promoPosters)) {
        sanitizedIncoming.promoPosters = sanitizedIncoming.promoPosters.map((p: any) => ({
          ...p,
          image: sanitizeStoredMediaUrl(p?.image),
        }));
      }
      if (sanitizedIncoming.defaultPortfolioLayout !== undefined) {
        sanitizedIncoming.defaultPortfolioLayout =
          sanitizedIncoming.defaultPortfolioLayout === 'grid-2' ? 'grid-2' : 'grid-3';
      }
      if (sanitizedIncoming.collaboration && typeof sanitizedIncoming.collaboration === 'object') {
        sanitizedIncoming.collaboration = {
          ...sanitizedIncoming.collaboration,
          ...(sanitizedIncoming.collaboration.partnerName !== undefined
            ? { partnerName: String(sanitizedIncoming.collaboration.partnerName ?? '').trim() }
            : {}),
          ...(sanitizedIncoming.collaboration.collaborationText !== undefined
            ? { collaborationText: String(sanitizedIncoming.collaboration.collaborationText ?? '').trim() }
            : {}),
          ...(sanitizedIncoming.collaboration.partnerLogo !== undefined
            ? { partnerLogo: sanitizeStoredMediaUrl(sanitizedIncoming.collaboration.partnerLogo) }
            : {}),
          ...(Array.isArray(sanitizedIncoming.collaboration.collaboratorAccounts)
            ? {
                collaboratorAccounts: sanitizedIncoming.collaboration.collaboratorAccounts.map((acc: any) => ({
                  ...acc,
                  partnerName: String(acc?.partnerName ?? '').trim(),
                  partnerLogo: sanitizeStoredMediaUrl(acc?.partnerLogo),
                })),
              }
            : {}),
        };
      }

      const { data } = await mutateJsonInBlob<SiteSettingsJsonData>(
        BLOB_PATHS.SITE_SETTINGS,
        (current) => ({
          ...DEFAULT_SITE_SETTINGS_SEED,
          ...current,
          ...sanitizedIncoming,
          collaboration: {
            ...DEFAULT_SITE_SETTINGS_SEED.collaboration,
            ...(current.collaboration || {}),
            ...(sanitizedIncoming.collaboration || {}),
          },
          savedAt: Date.now(),
          updatedAt: new Date().toISOString(),
          version: (current.version || 1) + 1,
        }),
        createInitialSiteSettingsSeed,
        3
      );

      clearOgMetaCache();
      sendJson(res, 200, {
        success: true,
        settings: data,
        updatedAt: data.updatedAt,
        version: data.version,
      });
      return;
    }

    sendJson(res, 405, { error: 'Method tidak diizinkan.' });
  } catch (err: any) {
    const status = err instanceof BlobStoreError ? err.statusCode : 500;
    const code = err instanceof BlobStoreError ? err.code : 'SITE_SETTINGS_ERROR';
    logSafeApiError('API SITE SETTINGS ERROR', err);
    sendJson(res, status, {
      error: err?.message || 'Gagal mengakses pengaturan situs di Vercel Blob.',
      code,
    });
  }
}

async function handleCollabLogs(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (!isAdminAuthorized(req)) {
      sendJson(res, 401, {
        error: 'Akses ditolak: Operasi log kolaborator membutuhkan otorisasi admin/kolaborator.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    if (method === 'GET') {
      const { data } = await readJsonFromBlob<ItemsJsonData>(
        BLOB_PATHS.COLLAB_LOGS,
        createInitialCollabLogsSeed
      );
      const items = Array.isArray(data?.items)
        ? [...data.items].sort((a, b) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0)).slice(0, 150)
        : [];
      sendJson(res, 200, { logs: items, updatedAt: data?.updatedAt, version: data?.version || 1 });
      return;
    }

    if (method === 'POST') {
      const body = await readJsonBody(req);
      const rawLog = body?.log && typeof body.log === 'object' ? body.log : body;
      if (!rawLog || typeof rawLog !== 'object' || !rawLog.action) {
        sendJson(res, 400, { error: 'Payload log aktivitas tidak valid.' });
        return;
      }

      const now = Date.now();
      const entry = {
        id: String(rawLog.id || `collab_log_${now}_${Math.random().toString(36).slice(2, 7)}`),
        username: String(rawLog.username || 'kolaborator').toLowerCase().trim(),
        partnerName: String(rawLog.partnerName || '').trim(),
        role: 'collaborator' as const,
        action: String(rawLog.action || 'Aktivitas').trim(),
        details: String(rawLog.details || '').trim(),
        timestamp: Number(rawLog.timestamp) || now,
        isoDate: String(rawLog.isoDate || new Date(now).toISOString()),
        date: String(rawLog.date || ''),
        time: String(rawLog.time || ''),
        device: String(rawLog.device || 'Browser Web'),
        path: String(rawLog.path || ''),
      };

      const { data } = await mutateJsonInBlob<ItemsJsonData>(
        BLOB_PATHS.COLLAB_LOGS,
        (current) => {
          const prev = Array.isArray(current?.items) ? current.items : [];
          const next = [entry, ...prev.filter((item: any) => String(item?.id) !== entry.id)]
            .sort((a: any, b: any) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0))
            .slice(0, 150);
          return {
            items: next,
            updatedAt: new Date().toISOString(),
            version: (current?.version || 1) + 1,
          };
        },
        createInitialCollabLogsSeed,
        3
      );

      sendJson(res, 200, { success: true, log: entry, logs: data.items });
      return;
    }

    if (method === 'DELETE') {
      const logId = getQueryParam(req, 'id');
      const { data } = await mutateJsonInBlob<ItemsJsonData>(
        BLOB_PATHS.COLLAB_LOGS,
        (current) => {
          const prev = Array.isArray(current?.items) ? current.items : [];
          const next = logId ? prev.filter((item: any) => String(item?.id) !== String(logId)) : [];
          return {
            items: next,
            updatedAt: new Date().toISOString(),
            version: (current?.version || 1) + 1,
          };
        },
        createInitialCollabLogsSeed,
        3
      );
      sendJson(res, 200, { success: true, logs: data.items });
      return;
    }

    sendJson(res, 405, { error: 'Method tidak diizinkan.' });
  } catch (err: any) {
    const status = err instanceof BlobStoreError ? err.statusCode : 500;
    const code = err instanceof BlobStoreError ? err.code : 'COLLAB_LOGS_ERROR';
    logSafeApiError('API COLLAB LOGS ERROR', err);
    sendJson(res, status, {
      error: err?.message || 'Gagal mengakses log kolaborator di Vercel Blob.',
      code,
    });
  }
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const urlPath = (req.url || '').split('?')[0];
  const resource = getQueryParam(req, 'resource');
  const isCvRequest =
    resource === 'cv' ||
    /\/api\/cv(?:\/|$)/.test(urlPath);
  const isCollabLogsRequest =
    resource === 'collab-logs' ||
    /\/api\/collab-logs(?:\/|$)/.test(urlPath);

  if (isCollabLogsRequest) {
    await handleCollabLogs(req, res);
    return;
  }

  if (isCvRequest) {
    await handleCv(req, res);
    return;
  }

  await handleSiteSettings(req, res);
}
