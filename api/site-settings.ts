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
  createInitialCvSeed,
  createInitialSiteSettingsSeed,
  type CvJsonData,
  type CvSectionSeed,
  DEFAULT_CV_SECTIONS,
  DEFAULT_SITE_SETTINGS_SEED,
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
      if (sanitizedIncoming.collaboration && typeof sanitizedIncoming.collaboration === 'object') {
        sanitizedIncoming.collaboration = {
          ...sanitizedIncoming.collaboration,
          ...(sanitizedIncoming.collaboration.partnerLogo !== undefined
            ? { partnerLogo: sanitizeStoredMediaUrl(sanitizedIncoming.collaboration.partnerLogo) }
            : {}),
          ...(Array.isArray(sanitizedIncoming.collaboration.collaboratorAccounts)
            ? {
                collaboratorAccounts: sanitizedIncoming.collaboration.collaboratorAccounts.map((acc: any) => ({
                  ...acc,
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

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const urlPath = (req.url || '').split('?')[0];
  const isCvRequest =
    getQueryParam(req, 'resource') === 'cv' ||
    /\/api\/cv(?:\/|$)/.test(urlPath);

  if (isCvRequest) {
    await handleCv(req, res);
    return;
  }

  await handleSiteSettings(req, res);
}
