// In-memory stub replacing @vercel/blob for AI Studio runtime compatibility.
// Note: api/_lib/blobJsonStore.ts also maintains its own local JSON + Firestore cache fallback.

export class BlobNotFoundError extends Error {
  status = 404;
  statusCode = 404;
  constructor(message = 'Blob not found') {
    super(message);
    this.name = 'BlobNotFoundError';
  }
}

export class BlobPreconditionFailedError extends Error {
  status = 412;
  statusCode = 412;
  constructor(message = 'Blob precondition failed') {
    super(message);
    this.name = 'BlobPreconditionFailedError';
  }
}

export class BlobAccessError extends Error {
  status = 403;
  statusCode = 403;
  constructor(message = 'Blob access denied') {
    super(message);
    this.name = 'BlobAccessError';
  }
}

export class BlobStoreNotFoundError extends Error {
  status = 404;
  statusCode = 404;
  constructor(message = 'Blob store not found') {
    super(message);
    this.name = 'BlobStoreNotFoundError';
  }
}

export class BlobStoreSuspendedError extends Error {
  status = 402;
  statusCode = 402;
  constructor(message = 'Blob store suspended') {
    super(message);
    this.name = 'BlobStoreSuspendedError';
  }
}

interface StoredBlobEntry {
  pathname: string;
  url: string;
  downloadUrl: string;
  etag: string;
  contentType: string;
  size: number;
  body: Buffer;
}

const memoryBlobStore = new Map<string, StoredBlobEntry>();

function toBuffer(body: unknown): Buffer {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body === 'string') return Buffer.from(body, 'utf-8');
  return Buffer.from(String(body ?? ''), 'utf-8');
}

function makeEtag(buf: Buffer): string {
  return `"mem-${buf.length}-${Date.now().toString(36)}"`;
}

export async function put(
  pathname: string,
  body: unknown,
  options?: {
    access?: string;
    contentType?: string;
    addRandomSuffix?: boolean;
    allowOverwrite?: boolean;
    ifMatch?: string;
    cacheControlMaxAge?: number;
    token?: string;
    oidcToken?: string;
    storeId?: string;
  }
): Promise<{
  url: string;
  downloadUrl: string;
  pathname: string;
  contentType: string;
  contentDisposition: string;
  etag: string;
}> {
  const key = pathname.replace(/^\/+/, '');
  const existing = memoryBlobStore.get(key);

  if (existing && options?.allowOverwrite === false) {
    throw new BlobPreconditionFailedError(`Blob already exists: ${key}`);
  }
  if (options?.ifMatch && existing && existing.etag !== options.ifMatch) {
    throw new BlobPreconditionFailedError(`ETag mismatch for: ${key}`);
  }

  const buf = toBuffer(body);
  const etag = makeEtag(buf);
  const contentType = options?.contentType || 'application/octet-stream';
  const url = `https://memory.local.blob/${key}`;
  const entry: StoredBlobEntry = {
    pathname: key,
    url,
    downloadUrl: url,
    etag,
    contentType,
    size: buf.length,
    body: buf,
  };
  memoryBlobStore.set(key, entry);

  return {
    url: entry.url,
    downloadUrl: entry.downloadUrl,
    pathname: entry.pathname,
    contentType: entry.contentType,
    contentDisposition: 'inline',
    etag: entry.etag,
  };
}

export async function head(
  urlOrPathname: string,
  _options?: { token?: string; oidcToken?: string; storeId?: string }
): Promise<{
  url: string;
  downloadUrl: string;
  pathname: string;
  contentType: string;
  size: number;
  etag: string;
  uploadedAt: Date;
}> {
  const key = urlOrPathname.replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, '').split('?')[0];
  const entry = memoryBlobStore.get(key);
  if (!entry) {
    throw new BlobNotFoundError(`Blob not found: ${key}`);
  }
  return {
    url: entry.url,
    downloadUrl: entry.downloadUrl,
    pathname: entry.pathname,
    contentType: entry.contentType,
    size: entry.size,
    etag: entry.etag,
    uploadedAt: new Date(),
  };
}

export async function get(
  urlOrPathname: string,
  _options?: Record<string, unknown>
): Promise<{
  statusCode: number;
  headers: Headers;
  stream: ReadableStream<Uint8Array> | null;
  blob: {
    url: string;
    downloadUrl: string;
    pathname: string;
    contentType: string;
    size: number;
    etag: string;
  };
} | null> {
  const key = urlOrPathname.replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, '').split('?')[0];
  const entry = memoryBlobStore.get(key);
  if (!entry) {
    return null;
  }
  const bytes = new Uint8Array(entry.body);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return {
    statusCode: 200,
    headers: new Headers({ 'content-type': entry.contentType, etag: entry.etag }),
    stream,
    blob: {
      url: entry.url,
      downloadUrl: entry.downloadUrl,
      pathname: entry.pathname,
      contentType: entry.contentType,
      size: entry.size,
      etag: entry.etag,
    },
  };
}
