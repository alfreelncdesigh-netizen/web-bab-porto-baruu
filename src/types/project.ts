export interface Project {
  id: number | string;
  title: string;
  category: string;
  image: string;
  images?: string[];
  imageWidth?: number;
  imageHeight?: number;
  description: string;
  date: string;
  role: string;
  client?: string;
  link?: string;
  liveUrl?: string;
  type?: 'image' | 'undangan';
  url?: string;
  thumbnailUrl?: string;
  aspectRatio?: string;
  orderIndex?: number;
  draft?: boolean;
  totalHoursSpent?: string | number;
  toolsUsed?: string | string[];
  completedDate?: string;
  completionDate?: string;
  revisionCount?: number | string;
  metrics?: {
    totalHoursSpent?: string | number;
    toolsUsed?: string | string[];
    completedDate?: string;
    completionDate?: string;
    revisionCount?: number | string;
  };
  isCollaboration?: boolean;
  collaborationPartner?: string;
  collaborationLogo?: string;
  collaborationText?: string;
  isArchived?: boolean;
  archiveFolderId?: string | null;
  createdAt?: any;
  updatedAt?: any;
}

export const categories = [
  'Semua',
  'Poster',
  'Logo',
  'Branding',
  'UI/UX',
  'Kemasan',
  'Ilustrasi',
  'Konten Sosmed',
  'Undangan Digital',
  'Lainnya',
];

export function sanitizeExternalProjectUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function sanitizeHttpsProjectUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (!/^https:\/\//i.test(value)) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    const host = parsed.hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
    if (
      !host ||
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1'
    ) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function getProjectExternalUrl(
  project?: Pick<Project, 'link' | 'liveUrl' | 'url'> | null
): string {
  if (!project) return '';
  return (
    sanitizeHttpsProjectUrl(project.url) ||
    sanitizeExternalProjectUrl(project.url) ||
    sanitizeExternalProjectUrl(project.liveUrl) ||
    sanitizeExternalProjectUrl(project.link)
  );
}

export function getInvitationUrl(
  project?: Pick<Project, 'url' | 'liveUrl' | 'link'> | null
): string {
  if (!project) return '';
  return (
    sanitizeHttpsProjectUrl(project.url) ||
    sanitizeHttpsProjectUrl(project.liveUrl) ||
    sanitizeHttpsProjectUrl(project.link)
  );
}

export function getProjectHostname(rawUrl?: string | null): string {
  const safe = sanitizeExternalProjectUrl(rawUrl);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function isUndanganDigitalCategory(category?: string | null): boolean {
  const normalized = String(category || '').trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes('undangan digital') ||
    normalized.includes('digital invitation') ||
    normalized === 'undangan'
  );
}

export function isUndanganProject(
  project?: Pick<Project, 'type' | 'category' | 'url' | 'link' | 'liveUrl'> | null
): boolean {
  if (!project) return false;
  if (project.type === 'undangan') return true;
  if (project.type === 'image') return false;
  return isUndanganDigitalCategory(project.category);
}

export function isLinkPortfolioProject(
  project?: Pick<Project, 'type' | 'category' | 'url' | 'link' | 'liveUrl'> | null
): boolean {
  if (!project) return false;
  if (project.type === 'undangan') return true;
  if (project.type === 'image') return false;
  if (isUndanganDigitalCategory(project.category)) return true;
  return Boolean(getProjectExternalUrl(project));
}

export function getLinkProjectButtonLabel(
  project?: Pick<Project, 'category' | 'type'> | null
): string {
  return project?.type === 'undangan' || isUndanganDigitalCategory(project?.category)
    ? 'Lihat Undangan'
    : 'Kunjungi Tautan';
}

