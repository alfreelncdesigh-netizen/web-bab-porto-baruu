import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Film,
  History,
  Home,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  type LegacySourceDiagnostic,
  type LegacyVaultMeta,
  type LocalLegacyArchivesSnapshot,
  type SecretVaultItem,
  type SocialPlatform,
  type VaultCommentItem,
  type VaultMediaItem,
  compressUploadedImageFile,
  computeTotpRemainingSeconds,
  deleteLocalVideoFile,
  destroyStoredVault,
  downloadVaultMediaItem,
  extractSocialPostMedia,
  fetchLegacyVaultMeta,
  fetchSecretLockStatus,
  getTotpClockOffsetMs,
  getVaultItemMedia,
  inspectLocalLegacyArchives,
  isAllowedSocialExtractUrl,
  isDirectVideoUrl,
  isHlsVideoUrl,
  isLikelySocialPostPageUrl,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  logoutSecretLock,
  parseSocialSourceUrl,
  recoverEncryptedMirrorItems,
  regenerateSecretLockBackupCodes,
  restoreLegacyVault,
  revokeAllVaultObjectUrls,
  sanitizeExternalUrl,
  saveLocalVideoFile,
  verifySecretLockOtp,
  warmSecretVaultMediaCache,
} from '../lib/secretVault';
import {
  changeVaultPassword,
  createVaultItem,
  decryptSecretItemBatch,
  exportEncryptedVaultBackup,
  fetchEncryptedSecretItemDocs,
  fetchItemHistoryAndVersions,
  fetchKeyringHistory,
  fetchVaultKeyring,
  generateStableSecretItemId,
  importEncryptedVaultBackup,
  migrateLegacyItemToEnvelope,
  permanentlyDeleteTrashItem,
  recoverVaultPasswordWithKey,
  restoreItemFromVersionSnapshot,
  restoreVaultItem,
  rotateVaultRecoveryKey,
  setupVaultKeyring,
  softDeleteAllActiveItems,
  softDeleteVaultItem,
  updateVaultItem,
  validateVaultItemPayload,
  verifyAndUnlockWithPassword,
  type DecryptedVaultItemEntry,
  type EnvelopeSecretItemRecord,
  type KeyringHistoryEntry,
  type LegacyVaultItemDoc,
  type UndecryptableVaultDoc,
  type VaultItemHistoryEntry,
  type VaultItemVersionEntry,
} from '../lib/secretEnvelopeStore';
import type { VaultKeyringData } from '../lib/vaultEnvelopeCrypto';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import {
  fetchBackendPublicVideos,
  loadLocalPublicVideos,
  saveBackendPublicVideos,
  saveLocalPublicVideos,
} from '../lib/publicVideoHub';
import {
  buildVaultRoutePath,
  clearSecretVaultSessionState,
  getSavedLastRoute,
  loadSessionItemsCache,
  loadVaultUiState,
  nextBackoffDelayMs,
  parseVaultRoute,
  saveSessionItemsCache,
  saveVaultUiState,
  syncVaultHistory,
  type VaultMediaFilter,
  type VaultPlatformRoom,
  type VaultTab,
} from './vault/vaultSessionState';
import { PlatformBrandIcon, VaultFeedCard, VaultFeedSkeleton } from './vault/VaultFeedCard';
import { VaultMediaViewer } from './vault/VaultMediaViewer';
import { AddEditBottomSheet, DeleteConfirmSheet, DuplicateLinkModal } from './vault/VaultSheets';
import {
  clearVaultViewHistory,
  findDuplicateVaultItem,
  getRankedHistoryItems,
  loadVaultViewHistory,
  normalizeCanonicalVaultUrl,
  recordVaultItemView,
  shouldAutoSaveLoadedMedia,
  type VaultViewHistoryMap,
} from './vault/vaultViewHistory';
import {
  ChangePasswordModal,
  ImportBackupModal,
  ItemHistoryModal,
  KeyringHistoryList,
  RecoveryKeyModal,
  VaultSetupScreen,
  VaultUnlockScreen,
  formatShortDateTime,
} from './vault/VaultEnvelopeModals';
import { RotateCcw, Upload } from 'lucide-react';

interface SecretLockVaultProps {
  sessionMaterial?: string;
  onExit: () => void;
  /** When true, runs as the public "Video" menu (no login/OTP, add/edit/delete restricted to Admin mode). */
  publicMode?: boolean;
}

const PAGE_SIZE = 20;
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

export default function SecretLockVault({
  onExit,
  publicMode = false,
}: SecretLockVaultProps) {
  const initialRoute = useMemo(() => parseVaultRoute(publicMode), [publicMode]);
  const initialUi = useMemo(() => loadVaultUiState(publicMode), [publicMode]);
  const basePath = initialRoute.basePath;

  // Detect portfolio Admin mode for publicMode (/video) so only Admin can add/edit/delete videos
  const [isAdminAuth, setIsAdminAuth] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(sessionStorage.getItem('admin_auth_user'));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!publicMode) return;
    const syncAdmin = (e: Event) => {
      const detail = (e as CustomEvent<{ isAuth?: boolean }>)?.detail;
      if (detail && typeof detail.isAuth === 'boolean') {
        setIsAdminAuth(detail.isAuth);
        return;
      }
      try {
        setIsAdminAuth(Boolean(sessionStorage.getItem('admin_auth_user')));
      } catch {
        setIsAdminAuth(false);
      }
    };
    window.addEventListener('admin_auth_changed', syncAdmin);
    return () => window.removeEventListener('admin_auth_changed', syncAdmin);
  }, [publicMode]);

  const canModify = publicMode ? isAdminAuth : true;

  const {
    user: firebaseUser,
    authReady: firebaseAuthReady,
    isMasterAdmin: isFirebaseMasterAdmin,
    isSigningIn: isGoogleAuthBusy,
    authError: globalGoogleAuthError,
    signInWithGoogle,
  } = useFirebaseAuth();

  // Auth / stage states (unchanged security model)
  const [stage, setStage] = useState<'loading' | 'verify_2fa' | 'unlocked'>(
    publicMode ? 'unlocked' : 'loading'
  );
  // Single source of truth for Secret Lock is Firestore (never localStorage/sessionStorage)
  const [items, setItems] = useState<SecretVaultItem[]>(() =>
    publicMode ? loadLocalPublicVideos() : []
  );
  const [trashItems, setTrashItems] = useState<DecryptedVaultItemEntry[]>([]);
  const [undecryptableDocs, setUndecryptableDocs] = useState<UndecryptableVaultDoc[]>([]);
  const [legacyDocs, setLegacyDocs] = useState<LegacyVaultItemDoc[]>([]);
  const [keyringHistory, setKeyringHistory] = useState<KeyringHistoryEntry[]>([]);

  // Envelope encryption keyring state (raw DEK stays strictly in React ref memory)
  const [keyring, setKeyring] = useState<VaultKeyringData | null>(null);
  const [keyringStatus, setKeyringStatus] = useState<
    'idle' | 'loading' | 'missing' | 'ready' | 'error'
  >('idle');
  const [keyringError, setKeyringError] = useState<string | null>(null);
  const [dekUnlocked, setDekUnlocked] = useState<boolean>(false);
  const rawDekRef = useRef<Uint8Array | null>(null);
  // Lazy decryption queue (raw encrypted snapshots stay in memory until visible/requested)
  const pendingActiveDocsRef = useRef<
    Awaited<ReturnType<typeof fetchEncryptedSecretItemDocs>>['activeDocs']
  >([]);
  const pendingTrashDocsRef = useRef<
    Awaited<ReturnType<typeof fetchEncryptedSecretItemDocs>>['trashDocs']
  >([]);
  const isDecryptingMoreRef = useRef<boolean>(false);
  const [remainingEncryptedCount, setRemainingEncryptedCount] = useState<number>(0);
  const [totalEncryptedCount, setTotalEncryptedCount] = useState<number>(0);
  const [isDecryptingMore, setIsDecryptingMore] = useState<boolean>(false);
  const [perfMetrics, setPerfMetrics] = useState<{
    pbkdf2Ms: number | null;
    firestoreMs: number | null;
    decryptMs: number | null;
    mediaMs: number | null;
    mediaKind: 'video' | 'image' | 'embed' | null;
  }>({
    pbkdf2Ms: null,
    firestoreMs: null,
    decryptMs: null,
    mediaMs: null,
    mediaKind: null,
  });

  // Envelope modals & history viewer state
  const [showChangePassword, setShowChangePassword] = useState<boolean>(false);
  const [freshRecoveryKey, setFreshRecoveryKey] = useState<string | null>(null);
  const [isRotatingRecoveryKey, setIsRotatingRecoveryKey] = useState<boolean>(false);
  const [isExportingBackup, setIsExportingBackup] = useState<boolean>(false);
  const [showImportBackup, setShowImportBackup] = useState<boolean>(false);
  const [historyTarget, setHistoryTarget] = useState<{ id: string; title: string } | null>(null);
  const [itemHistory, setItemHistory] = useState<VaultItemHistoryEntry[]>([]);
  const [itemVersions, setItemVersions] = useState<VaultItemVersionEntry[]>([]);
  const [loadingItemHistory, setLoadingItemHistory] = useState<boolean>(false);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState<DecryptedVaultItemEntry | null>(null);
  const [isRestoringId, setIsRestoringId] = useState<string | null>(null);
  const isSavingItemRef = useRef<boolean>(false);

  const [isLoadingItems, setIsLoadingItems] = useState<boolean>(() => !publicMode);
  const [loadError, setLoadError] = useState<{ message: string; code?: string } | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [isWeakNetwork, setIsWeakNetwork] = useState<boolean>(false);
  const [isRetryingLoad, setIsRetryingLoad] = useState<boolean>(false);
  const [retryAttempt, setRetryAttempt] = useState<number>(0);
  const loadedForUidRef = useRef<string | null>(null);

  // OTP / backup code states
  const [codeInput, setCodeInput] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [authMode, setAuthMode] = useState<'totp' | 'backup'>('totp');
  const [serverOtpConfigured, setServerOtpConfigured] = useState<boolean>(true);
  const [statusCheckFailed, setStatusCheckFailed] = useState<boolean>(false);
  const [isRecheckingStatus, setIsRecheckingStatus] = useState<boolean>(false);
  const [remainingBackupCodes, setRemainingBackupCodes] = useState<number>(0);
  const [clockOffsetMs, setClockOffsetMs] = useState<number | null>(null);
  const [totpRemainingSec, setTotpRemainingSec] = useState<number>(() =>
    computeTotpRemainingSeconds()
  );
  const [freshBackupCodes, setFreshBackupCodes] = useState<string[] | null>(null);
  const [isGeneratingBackupCodes, setIsGeneratingBackupCodes] = useState<boolean>(false);
  const [copiedBackupAll, setCopiedBackupAll] = useState<boolean>(false);

  // Legacy encrypted vault restore states
  const [legacyVaultMeta, setLegacyVaultMeta] = useState<LegacyVaultMeta | null>(null);
  const [localLegacySnapshot, setLocalLegacySnapshot] = useState<LocalLegacyArchivesSnapshot>(() =>
    inspectLocalLegacyArchives()
  );
  const [showLegacyRestoreModal, setShowLegacyRestoreModal] = useState<boolean>(false);
  const [legacyPassphrase, setLegacyPassphrase] = useState<string>('');
  const [legacyOldUsername, setLegacyOldUsername] = useState<string>('');
  const [legacyIncludeServerKeys, setLegacyIncludeServerKeys] = useState<boolean>(true);
  const [legacyRestoreError, setLegacyRestoreError] = useState<string>('');
  const [legacyRecoverySummary, setLegacyRecoverySummary] = useState<string>('');
  const [legacyDiagnostics, setLegacyDiagnostics] = useState<LegacySourceDiagnostic[] | null>(null);
  const [legacyBudgetExhausted, setLegacyBudgetExhausted] = useState<boolean>(false);
  const [isRestoringLegacy, setIsRestoringLegacy] = useState<boolean>(false);
  const [isMigratingLegacyDocs, setIsMigratingLegacyDocs] = useState<boolean>(false);
  const legacyCheckedRef = useRef<boolean>(false);

  // X-style UI navigation & filter states (restored from URL + sessionStorage)
  const [activeTab, setActiveTab] = useState<VaultTab>(() => {
    if (initialRoute.itemId) return 'home';
    if (initialRoute.tab !== 'home') return initialRoute.tab;
    return initialUi.activeTab || 'home';
  });
  const [platformRoom, setPlatformRoom] = useState<VaultPlatformRoom>(
    initialUi.platformRoom || 'all'
  );
  const [categoryFilter, setCategoryFilter] = useState<string>(initialUi.categoryFilter || 'all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<VaultMediaFilter>(
    initialUi.mediaTypeFilter || 'all'
  );
  const [searchTerm, setSearchTerm] = useState<string>(initialUi.searchTerm || '');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  // Viewer & modals
  const [pendingOpenItemId, setPendingOpenItemId] = useState<string | null>(
    initialRoute.itemId || initialUi.openItemId || null
  );
  const [activeItem, setActiveItem] = useState<SecretVaultItem | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(initialUi.openSlideIndex || 0);
  const [globalMuted, setGlobalMuted] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadedKey, setDownloadedKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SecretVaultItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    tone: 'ok' | 'warn' | 'err';
  } | null>(null);

  // Add / Edit bottom sheet states (drafts persisted in sessionStorage)
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<SecretVaultItem | null>(null);
  const [primaryUrlInput, setPrimaryUrlInput] = useState<string>(initialUi.draftUrl || '');
  const [manualImageUrlsInput, setManualImageUrlsInput] = useState<string>('');
  const [showManualOptions, setShowManualOptions] = useState<boolean>(false);
  const [extractedMedia, setExtractedMedia] = useState<VaultMediaItem[]>([]);
  const [extractedComments, setExtractedComments] = useState<VaultCommentItem[]>([]);
  const [uploadedMedia, setUploadedMedia] = useState<VaultMediaItem[]>([]);
  const [isUploadingManual, setIsUploadingManual] = useState<boolean>(false);
  const [isUploadingVideo, setIsUploadingVideo] = useState<boolean>(false);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractError, setExtractError] = useState<string>('');
  const [resolvedPlatform, setResolvedPlatform] = useState<SocialPlatform | null>(null);
  const [resolvedAccount, setResolvedAccount] = useState<string>('');
  const [resolvedSourceUrl, setResolvedSourceUrl] = useState<string>('');
  const [titleInput, setTitleInput] = useState<string>(initialUi.draftTitle || '');
  const [captionInput, setCaptionInput] = useState<string>('');
  const [categoryInput, setCategoryInput] = useState<string>(initialUi.draftCategory || '');
  const [noteInput, setNoteInput] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [viewHistory, setViewHistory] = useState<VaultViewHistoryMap>(() =>
    loadVaultViewHistory(publicMode)
  );
  const [duplicateItem, setDuplicateItem] = useState<SecretVaultItem | null>(null);
  const [previewMediaReady, setPreviewMediaReady] = useState<boolean>(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<string>('');

  // Refs
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<SecretVaultItem[]>(items);
  itemsRef.current = items;
  const lastExtractedUrlRef = useRef<string>('');
  const lastAutoSavedKeyRef = useRef<string>('');
  const extractAbortRef = useRef<AbortController | null>(null);
  const extractDebounceRef = useRef<number | null>(null);
  const extractCacheRef = useRef<Map<string, Awaited<ReturnType<typeof extractSocialPostMedia>>>>(new Map());
  const previewDimensionsRef = useRef<Map<string, { width: number; height: number }>>(new Map());
  const retryTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const inactivityRef = useRef<number | null>(null);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const restoredScrollRef = useRef<boolean>(false);

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastMessage({ text, tone });
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3000);
  }, []);

  // Lock document body scroll & overscroll while Secret Lock is mounted to stop mobile pull-to-refresh
  useEffect(() => {
    if (publicMode) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehaviorY;
    const prevDocOverscroll = document.documentElement.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehaviorY = 'none';
    document.documentElement.style.overscrollBehaviorY = 'none';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.overscrollBehaviorY = prevBodyOverscroll;
      document.documentElement.style.overscrollBehaviorY = prevDocOverscroll;
    };
  }, [publicMode]);

  // Keep noindex strictly on Secret Lock (never on public Video menu)
  useEffect(() => {
    if (publicMode) return;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    meta.setAttribute('data-secret-lock', 'true');
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, [publicMode]);

  // Persist UI state + drafts to sessionStorage
  useEffect(() => {
    if (stage !== 'unlocked') return;
    const currentRoute = buildVaultRoutePath(basePath, activeTab, activeItem?.id || null);
    saveVaultUiState(publicMode, {
      activeTab,
      platformRoom,
      categoryFilter,
      mediaTypeFilter,
      searchTerm,
      openItemId: activeItem?.id || null,
      openSlideIndex: activeSlideIndex,
      draftUrl: editingItem ? '' : primaryUrlInput,
      draftCategory: editingItem ? '' : categoryInput,
      draftTitle: editingItem ? '' : titleInput,
      lastRoute: currentRoute,
    });
  }, [
    publicMode,
    stage,
    basePath,
    activeTab,
    platformRoom,
    categoryFilter,
    mediaTypeFilter,
    searchTerm,
    activeItem,
    activeSlideIndex,
    editingItem,
    primaryUrlInput,
    categoryInput,
    titleInput,
  ]);

  // Sync URL with active screen via History API
  useEffect(() => {
    if (stage !== 'unlocked') return;
    const target = buildVaultRoutePath(basePath, activeTab, activeItem?.id || null);
    syncVaultHistory(target, activeItem ? 'push' : 'replace');
  }, [stage, basePath, activeTab, activeItem]);

  // Browser back/forward support without reloading
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseVaultRoute(publicMode);
      if (parsed.itemId) {
        const match = itemsRef.current.find((it) => it.id === parsed.itemId);
        if (match) {
          setActiveItem(match);
          setActiveTab('home');
        }
      } else {
        setActiveItem(null);
        setActiveTab(parsed.tab);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [publicMode]);

  // Handle pageshow (bfcache) without reloading or forcing OTP when simply switching apps.
  // OTP is only requested again when the web page is actually refreshed / loaded fresh.
  useEffect(() => {
    const onPageShow = () => {
      if (stage === 'unlocked' && itemsRef.current.length > 0 && !publicMode) {
        void warmSecretVaultMediaCache(itemsRef.current);
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [stage, publicMode]);

  // Restore scroll position once items load
  useEffect(() => {
    if (stage !== 'unlocked' || restoredScrollRef.current) return;
    if (items.length === 0 && !publicMode) return;
    restoredScrollRef.current = true;
    const targetY = initialUi.scrollY || 0;
    if (targetY > 0 && scrollContainerRef.current) {
      window.requestAnimationFrame(() => {
        scrollContainerRef.current?.scrollTo({ top: targetY, behavior: 'auto' });
      });
    }
  }, [stage, items.length, publicMode, initialUi.scrollY]);

  // Open pending deep-linked item once items are available
  useEffect(() => {
    if (!pendingOpenItemId || items.length === 0) return;
    const found = items.find((it) => it.id === pendingOpenItemId);
    if (found) {
      setActiveItem(found);
      setPendingOpenItemId(null);
    }
  }, [pendingOpenItemId, items]);

  // Logout (wipes secret memory, DEK, sessionStorage, SW secret caches)
  const handleLogout = useCallback(async () => {
    if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    rawDekRef.current = null;
    pendingActiveDocsRef.current = [];
    pendingTrashDocsRef.current = [];
    setRemainingEncryptedCount(0);
    setTotalEncryptedCount(0);
    setDekUnlocked(false);
    setKeyring(null);
    setKeyringStatus('idle');
    setKeyringError(null);
    loadedForUidRef.current = null;
    if (!publicMode) {
      await logoutSecretLock();
      await clearSecretVaultSessionState(false);
    }
    setItems([]);
    setTrashItems([]);
    setUndecryptableDocs([]);
    setLegacyDocs([]);
    setKeyringHistory([]);
    setActiveItem(null);
    setFreshBackupCodes(null);
    setFreshRecoveryKey(null);
    setPerfMetrics({
      pbkdf2Ms: null,
      firestoreMs: null,
      decryptMs: null,
      mediaMs: null,
      mediaKind: null,
    });
    revokeAllVaultObjectUrls();
    onExit();
  }, [publicMode, onExit]);

  // 30-minute sliding inactivity timeout (preserves lastRoute so re-OTP lands back on the same screen)
  useEffect(() => {
    if (publicMode || stage !== 'unlocked') return;
    const resetTimer = () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      inactivityRef.current = window.setTimeout(async () => {
        const lastRoute = buildVaultRoutePath(basePath, activeTab, activeItem?.id || null);
        saveVaultUiState(false, { lastRoute });
        await clearSecretVaultSessionState(true);
        rawDekRef.current = null;
        pendingActiveDocsRef.current = [];
        pendingTrashDocsRef.current = [];
        setRemainingEncryptedCount(0);
        setTotalEncryptedCount(0);
        setDekUnlocked(false);
        setItems([]);
        setTrashItems([]);
        setActiveItem(null);
        const statusResp = await fetchSecretLockStatus();
        if (statusResp && statusResp.stage === 'stage1') {
          setStage('verify_2fa');
        } else {
          await logoutSecretLock();
          onExit();
        }
      }, IDLE_TIMEOUT_MS);
    };
    resetTimer();
    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [publicMode, stage, basePath, activeTab, activeItem, onExit]);

  // Load keyring from Firestore (alfreelncwebsite) before decrypting items
  const loadKeyringFromFirestore = useCallback(async () => {
    if (publicMode) return;
    if (!firebaseAuthReady || !isFirebaseMasterAdmin) return;
    setKeyringStatus('loading');
    setKeyringError(null);
    try {
      const kr = await fetchVaultKeyring();
      if (!kr) {
        setKeyring(null);
        setKeyringStatus('missing');
      } else {
        setKeyring(kr);
        setKeyringStatus('ready');
      }
    } catch (err) {
      setKeyringStatus('error');
      setKeyringError(
        err instanceof Error
          ? err.message
          : 'Gagal membaca kunci enkripsi (vault_keyring) dari Firestore.'
      );
    }
  }, [publicMode, firebaseAuthReady, isFirebaseMasterAdmin]);

  // Initial load & weak-network auto-retry
  const fetchItemsFromBackend = useCallback(
    async (isRetry = false) => {
      if (publicMode) {
        if (isRetry) setIsRetryingLoad(true);
        const remote = await fetchBackendPublicVideos();
        if (isRetry) setIsRetryingLoad(false);
        if (remote.ok === true) {
          setIsWeakNetwork(false);
          setRetryAttempt(0);
          if (remote.items.length > 0 || remote.rev > 0) {
            setItems(remote.items);
            saveLocalPublicVideos(remote.items, remote.updatedAt);
            saveSessionItemsCache(true, remote.items);
          }
          return true;
        }
        setIsWeakNetwork(true);
        return false;
      }

      if (!firebaseAuthReady) return false;
      if (!isFirebaseMasterAdmin) {
        setIsLoadingItems(false);
        setLoadError({
          code: 'FIRESTORE_AUTH_REQUIRED',
          message:
            globalGoogleAuthError ||
            'Silakan masuk dengan akun Google Admin terdaftar untuk membuka koleksi Secret Lock.',
        });
        return true;
      }

      if (!rawDekRef.current) {
        setIsLoadingItems(false);
        await loadKeyringFromFirestore();
        return true;
      }

      if (isRetry) {
        setIsRetryingLoad(true);
        setLoadError(null);
        if (itemsRef.current.length === 0) setIsLoadingItems(true);
      } else if (itemsRef.current.length === 0) {
        setIsLoadingItems(true);
      }

      try {
        // 1) Fetch encrypted index metadata without decrypting every item at once
        const index = await fetchEncryptedSecretItemDocs();
        const firstBatchDocs = index.activeDocs.slice(0, PAGE_SIZE);
        pendingActiveDocsRef.current = index.activeDocs.slice(PAGE_SIZE);
        pendingTrashDocsRef.current = index.trashDocs;
        setRemainingEncryptedCount(pendingActiveDocsRef.current.length);
        setTotalEncryptedCount(index.activeDocs.length);

        // 2) Decrypt ONLY the visible first page using already-unlocked in-memory DEK
        const firstBatch = await decryptSecretItemBatch(rawDekRef.current, firstBatchDocs);
        const activeList = firstBatch.activeItems.map((entry) => entry.item as SecretVaultItem);
        setItems(activeList);
        setTrashItems([]);
        setUndecryptableDocs(firstBatch.undecryptableDocs);
        setLegacyDocs(firstBatch.legacyDocs);
        setPerfMetrics((prev) => ({
          ...prev,
          firestoreMs: index.firestoreMs,
          decryptMs: firstBatch.decryptMs,
        }));
        setLoadError(null);
        setSyncWarning(null);
        setIsWeakNetwork(false);
        setRetryAttempt(0);
        setIsLoadingItems(false);
        if (activeList.length > 0) {
          void warmSecretVaultMediaCache(activeList);
        }
        void fetchKeyringHistory().then(setKeyringHistory);
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal membaca data Secret Lock dari Firestore.';
        setIsLoadingItems(false);
        setLoadError({ message: msg, code: 'FIRESTORE_ERROR' });
        setIsWeakNetwork(false);
        return true;
      } finally {
        if (isRetry) setIsRetryingLoad(false);
      }
    },
    [
      publicMode,
      firebaseAuthReady,
      isFirebaseMasterAdmin,
      globalGoogleAuthError,
      loadKeyringFromFirestore,
    ]
  );

  // Exponential backoff auto-retry when weak network detected
  useEffect(() => {
    if (!isWeakNetwork || stage !== 'unlocked') return;
    if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    const delay = nextBackoffDelayMs(retryAttempt);
    retryTimerRef.current = window.setTimeout(async () => {
      const ok = await fetchItemsFromBackend(true);
      if (!ok) {
        setRetryAttempt((prev) => prev + 1);
      }
    }, delay);
    return () => {
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, [isWeakNetwork, retryAttempt, stage, fetchItemsFromBackend]);

  // Mount: verify session status (Secret Lock) or load public videos
  useEffect(() => {
    let active = true;
    if (publicMode) {
      const localItems = loadLocalPublicVideos();
      const cached = loadSessionItemsCache(true);
      const seed = localItems.length > 0 ? localItems : cached;
      if (seed.length > 0) setItems(seed);
      setIsLoadingItems(false);
      setStage('unlocked');
      void fetchItemsFromBackend(false);
      return () => {
        active = false;
      };
    }

    (async () => {
      const statusResp = await fetchSecretLockStatus();
      if (!active) return;
      if (!statusResp || statusResp.stage === 'none') {
        onExit();
        return;
      }
      setStatusCheckFailed(false);
      setServerOtpConfigured(Boolean(statusResp.otpConfigured));
      setRemainingBackupCodes(Number(statusResp.remainingBackupCodes || 0));
      if (typeof statusResp.serverTimeMs === 'number') {
        setClockOffsetMs(statusResp.serverTimeMs - Date.now());
      }
      if (statusResp.stage === 'full') {
        setStage('unlocked');
        return;
      }
      setItems([]);
      setTrashItems([]);
      setIsLoadingItems(false);
      setAuthError('');
      setStage('verify_2fa');
    })();

    return () => {
      active = false;
    };
  }, [publicMode, onExit, fetchItemsFromBackend]);

  // Single source of truth: fetch keyring ONLY after global onAuthStateChanged finishes and user is verified admin
  useEffect(() => {
    if (publicMode || stage !== 'unlocked') return;

    if (!firebaseAuthReady) {
      setIsLoadingItems(true);
      setLoadError(null);
      return;
    }

    if (!isFirebaseMasterAdmin || !firebaseUser?.uid) {
      loadedForUidRef.current = null;
      setIsLoadingItems(false);
      setLoadError({
        code: 'FIRESTORE_AUTH_REQUIRED',
        message:
          globalGoogleAuthError ||
          'Silakan masuk dengan akun Google Admin terdaftar untuk membaca dan menyimpan link terenkripsi di Secret Lock.',
      });
      return;
    }

    if (loadedForUidRef.current === firebaseUser.uid) {
      return;
    }
    loadedForUidRef.current = firebaseUser.uid;
    setLoadError(null);
    void loadKeyringFromFirestore();
  }, [
    publicMode,
    stage,
    firebaseAuthReady,
    isFirebaseMasterAdmin,
    firebaseUser?.uid,
    globalGoogleAuthError,
    loadKeyringFromFirestore,
  ]);

  // Once DEK is unlocked in memory, load encrypted items directly from Firestore
  useEffect(() => {
    if (publicMode || stage !== 'unlocked' || !dekUnlocked || !rawDekRef.current) return;
    void fetchItemsFromBackend(false);
  }, [publicMode, stage, dekUnlocked, fetchItemsFromBackend]);

  // Check legacy encrypted vault metadata (Secret Lock Settings)
  useEffect(() => {
    if (publicMode || stage !== 'unlocked' || legacyCheckedRef.current) return;
    legacyCheckedRef.current = true;
    void fetchLegacyVaultMeta().then((meta) => {
      setLocalLegacySnapshot(inspectLocalLegacyArchives());
      setLegacyVaultMeta(meta);
    });
  }, [publicMode, stage]);

  // TOTP clock offset & 30s ticker
  useEffect(() => {
    if (stage !== 'verify_2fa') return;
    let active = true;
    void getTotpClockOffsetMs().then((offset) => {
      if (active && offset !== null) setClockOffsetMs(offset);
    });
    const tick = () => {
      const adjusted = clockOffsetMs !== null ? Date.now() + clockOffsetMs : Date.now();
      setTotpRemainingSec(computeTotpRemainingSeconds(adjusted));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [stage, clockOffsetMs]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
      if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
      extractAbortRef.current?.abort();
    };
  }, []);

  // Persist publicMode items only (Secret Lock writes use atomic envelope transactions directly)
  const persistItems = useCallback(
    async (nextItems: SecretVaultItem[]) => {
      if (!publicMode) return;
      const updatedAt = new Date().toISOString();
      setItems(nextItems);
      saveSessionItemsCache(true, nextItems);
      saveLocalPublicVideos(nextItems, updatedAt);
      const res = await saveBackendPublicVideos(nextItems);
      if (res.ok === true) {
        if (res.strippedInlineImages > 0) {
          showToast('Link tersimpan. Gambar unggahan besar hanya disimpan lokal.', 'warn');
        }
      } else {
        const fail = res as Extract<typeof res, { ok: false }>;
        showToast(fail.error || 'Gagal menyinkronkan ke server.', 'err');
      }
    },
    [publicMode, showToast]
  );

  // OTP Verification Handler (unchanged security logic, restores lastRoute after OTP)
  const handleVerify2fa = async (e?: FormEvent, overrideCode?: string) => {
    if (e) e.preventDefault();
    if (isVerifying) return;
    const now = Date.now();
    if (now < lockoutUntil) {
      const secs = Math.ceil((lockoutUntil - now) / 1000);
      setAuthError(`Terlalu banyak percobaan. Tunggu ${secs} detik.`);
      return;
    }

    const rawValue = overrideCode !== undefined ? overrideCode : codeInput;
    const sanitized =
      authMode === 'backup'
        ? rawValue.toUpperCase().replace(/[^A-Z0-9]/g, '')
        : rawValue.replace(/\D/g, '');

    if (authMode === 'totp' && sanitized.length !== 6) {
      setAuthError('Masukkan tepat 6 digit angka kode OTP.');
      return;
    }
    if (authMode === 'backup' && sanitized.length < 6) {
      setAuthError('Masukkan kode cadangan dengan benar.');
      return;
    }

    setIsVerifying(true);
    setAuthError('');
    try {
      const data = await verifySecretLockOtp(authMode, sanitized, Date.now());
      if (typeof data.serverTimeMs === 'number') {
        setClockOffsetMs(data.serverTimeMs - Date.now());
      }
      if (!data.ok) {
        if (data.status === 404) {
          onExit();
          return;
        }
        if (data.code === 'SECRET_NOT_CONFIGURED') {
          setServerOtpConfigured(false);
          return;
        }
        if (data.code === 'RATE_LIMITED' && typeof data.retryAfterSec === 'number') {
          setLockoutUntil(Date.now() + data.retryAfterSec * 1000);
          setAuthError(
            data.error ||
              `Terlalu banyak percobaan. Tunggu ${Math.ceil(data.retryAfterSec / 60)} menit.`
          );
          return;
        }
        setFailedAttempts(failedAttempts + 1);
        setCodeInput('');
        otpInputRef.current?.focus();
        setAuthError(data.error || 'Kode salah');
        return;
      }

      if (typeof data.remainingBackupCodes === 'number') {
        setRemainingBackupCodes(data.remainingBackupCodes);
      }
      if (data.method === 'backup') {
        showToast(
          `Masuk dengan kode cadangan. Tersisa ${data.remainingBackupCodes ?? 0} kode.`,
          'warn'
        );
      }

      setCodeInput('');
      setFailedAttempts(0);
      setAuthError('');
      setIsLoadingItems(itemsRef.current.length === 0);
      setStage('unlocked');

      // Restore last opened vault route after successful OTP
      const savedRoute = getSavedLastRoute(false);
      if (savedRoute) {
        syncVaultHistory(savedRoute, 'replace');
        const parsed = parseVaultRoute(false);
        setActiveTab(parsed.tab);
        if (parsed.itemId) setPendingOpenItemId(parsed.itemId);
      }
    } catch {
      setAuthError('Gagal menghubungi server verifikasi OTP.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleRecheckStatus = async () => {
    if (isRecheckingStatus) return;
    setIsRecheckingStatus(true);
    const resp = await fetchSecretLockStatus();
    setIsRecheckingStatus(false);
    if (resp) {
      if (resp.stage === 'none') {
        onExit();
        return;
      }
      setStatusCheckFailed(false);
      setServerOtpConfigured(Boolean(resp.otpConfigured));
      setRemainingBackupCodes(Number(resp.remainingBackupCodes || 0));
      setAuthError('');
    } else {
      setStatusCheckFailed(true);
    }
  };

  const handleGenerateBackupCodes = useCallback(async () => {
    if (isGeneratingBackupCodes || publicMode) return;
    setIsGeneratingBackupCodes(true);
    try {
      const res = await regenerateSecretLockBackupCodes();
      if (res.ok === true) {
        setFreshBackupCodes(res.codes);
        setRemainingBackupCodes(res.remainingCount);
        setCopiedBackupAll(false);
        if (res.persistedToFirestore) {
          showToast('8 kode cadangan baru dibuat & tersimpan ke Firestore.', 'ok');
        } else {
          showToast(
            '8 kode cadangan dibuat, tapi belum tersimpan ke Firestore. Verifikasi Google Admin terlebih dahulu.',
            'warn'
          );
        }
      } else {
        const fail = res as Extract<typeof res, { ok: false }>;
        if (fail.status === 401) {
          void handleLogout();
          return;
        }
        showToast(fail.error || 'Gagal membuat kode cadangan.', 'err');
      }
    } finally {
      setIsGeneratingBackupCodes(false);
    }
  }, [isGeneratingBackupCodes, publicMode, showToast, handleLogout]);

  const handleGoogleAdminVerify = useCallback(async (forceAccountSelect = false) => {
    if (isGoogleAuthBusy) return;
    const res = await signInWithGoogle({ forceAccountSelect });
    if (res.ok === false) {
      setLoadError({ message: res.error, code: 'FIRESTORE_AUTH_REQUIRED' });
      showToast(res.error, 'err');
      return;
    }
    showToast(`Google Admin terverifikasi (${res.email}).`, 'ok');
    loadedForUidRef.current = null;
    setLoadError(null);
    setIsLoadingItems(true);
  }, [isGoogleAuthBusy, signInWithGoogle, showToast]);

  const saveRecoveredItemsAsEnvelope = useCallback(
    async (
      recoveredItems: SecretVaultItem[]
    ): Promise<{
      savedCount: number;
      migratedCount: number;
      skippedCount: number;
      failedCount: number;
    }> => {
      const activeDek = rawDekRef.current;
      if (!activeDek || !keyring) {
        throw new Error('Brankas envelope belum dibuka. Masukkan sandi Secret Lock terlebih dahulu.');
      }
      const existingIds = new Set<string>([
        ...items.map((it) => it.id),
        ...trashItems.map((entry) => entry.item.id),
      ]);
      const legacyDocIds = new Set<string>(legacyDocs.map((d) => d.id));
      let savedCount = 0;
      let migratedCount = 0;
      let skippedCount = 0;
      let failedCount = 0;

      for (const raw of recoveredItems) {
        const safeId = raw.id || generateStableSecretItemId();
        const normalized: EnvelopeSecretItemRecord = {
          id: safeId,
          imageUrl: raw.imageUrl || '',
          imageUrls: raw.imageUrls,
          media: raw.media,
          sourceUrl: raw.sourceUrl || '',
          platform: raw.platform || 'website',
          accountName: raw.accountName || '',
          hostname: raw.hostname || '',
          title: raw.title || '',
          caption: raw.caption,
          category: raw.category,
          note: raw.note || '',
          comments: raw.comments,
          videoFailed: raw.videoFailed,
          createdAt: raw.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        try {
          if (legacyDocIds.has(safeId)) {
            await migrateLegacyItemToEnvelope(activeDek, keyring.keyVersion, safeId, normalized);
            migratedCount += 1;
            legacyDocIds.delete(safeId);
          } else if (existingIds.has(safeId)) {
            skippedCount += 1;
          } else {
            await createVaultItem(activeDek, keyring.keyVersion, normalized);
            savedCount += 1;
            existingIds.add(safeId);
          }
        } catch {
          failedCount += 1;
        }
      }
      return { savedCount, migratedCount, skippedCount, failedCount };
    },
    [items, trashItems, legacyDocs, keyring]
  );

  const handleMigrateFirestoreLegacyDocs = useCallback(async () => {
    if (isMigratingLegacyDocs || legacyDocs.length === 0) return;
    if (!rawDekRef.current || !keyring) {
      showToast('Buka kunci brankas terlebih dahulu sebelum migrasi.', 'warn');
      return;
    }
    setIsMigratingLegacyDocs(true);
    try {
      const dec = await recoverEncryptedMirrorItems(legacyDocs);
      if (dec.ok === false) {
        showToast(dec.error || 'Gagal mendekripsi dokumen lama di server.', 'err');
        return;
      }
      if (dec.items.length === 0) {
        showToast(
          dec.undecryptableCount > 0
            ? `${dec.undecryptableCount} dokumen encV 1/2 tidak cocok dengan kunci server saat ini.`
            : 'Tidak ada dokumen encV 1/2 yang berhasil didekripsi.',
          'warn'
        );
        return;
      }
      const counts = await saveRecoveredItemsAsEnvelope(dec.items);
      await fetchItemsFromBackend(false);
      showToast(
        `Migrasi selesai: ${counts.migratedCount} dimigrasi ke encV 3, ${counts.failedCount} gagal.`,
        counts.failedCount > 0 ? 'warn' : 'ok'
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal memigrasikan dokumen lama.', 'err');
    } finally {
      setIsMigratingLegacyDocs(false);
    }
  }, [isMigratingLegacyDocs, legacyDocs, keyring, saveRecoveredItemsAsEnvelope, fetchItemsFromBackend, showToast]);

  const handleAutoLegacyRestore = useCallback(async () => {
    if (isRestoringLegacy) return;
    setIsRestoringLegacy(true);
    setLegacyRestoreError('');
    setLegacyRecoverySummary('');
    setLegacyDiagnostics(null);
    setLegacyBudgetExhausted(false);
    try {
      setLocalLegacySnapshot(inspectLocalLegacyArchives());
      const recoveredMap = new Map<string, SecretVaultItem>();
      const notes: string[] = [];

      // Step 1: Try __sl_enc_items_v2 mirror + Firestore encV 1/2 via server decrypt endpoint (no old passphrase required)
      const mirrorRes = await recoverEncryptedMirrorItems(legacyDocs);
      if (mirrorRes.ok === true && mirrorRes.items.length > 0) {
        for (const it of mirrorRes.items) {
          recoveredMap.set(it.id, it);
        }
        notes.push(
          `${mirrorRes.items.length} item berhasil dibuka dari mirror/Firestore encV 1/2`
        );
      } else if (mirrorRes.ok === false) {
        notes.push(`Mirror/Firestore encV 1/2: ${mirrorRes.error}`);
      }

      // Step 2: Try server vault & __sl_v1_blob / __sl_v1_links using current server keys (never deletes blobs)
      const envRes = await restoreLegacyVault({
        autoTryServerKeys: true,
        useLatestCredentials: true,
        skipLegacyFirestoreWrite: true,
      });
      if (envRes.ok === true) {
        for (const it of envRes.items) {
          if (!recoveredMap.has(it.id)) recoveredMap.set(it.id, it);
        }
        if (envRes.sourcesChecked) setLegacyDiagnostics(envRes.sourcesChecked);
        setLegacyBudgetExhausted(Boolean(envRes.budgetExhausted));
        notes.push(
          `${envRes.items.length} item dibuka dari arsip terenkripsi (${envRes.matchedMode || 'kunci server'})`
        );
      } else {
        const fail = envRes as Extract<typeof envRes, { ok: false }>;
        if (fail.sourcesChecked) setLegacyDiagnostics(fail.sourcesChecked);
        setLegacyBudgetExhausted(Boolean(fail.budgetExhausted));
        if (recoveredMap.size === 0) {
          setLegacyRestoreError(fail.error || 'Tidak ada kunci server yang cocok dengan arsip lama.');
        } else {
          notes.push(`Arsip __sl_v1 belum terbuka: ${fail.error}`);
        }
      }

      if (recoveredMap.size > 0) {
        const counts = await saveRecoveredItemsAsEnvelope(Array.from(recoveredMap.values()));
        await fetchItemsFromBackend(false);
        const resultText = `Selesai: +${counts.savedCount} disimpan sebagai encV 3, ${counts.migratedCount} dimigrasi, ${counts.skippedCount} sudah ada, ${counts.failedCount} gagal.${notes.length ? ` (${notes.join('; ')})` : ''}`;
        setLegacyRecoverySummary(resultText);
        showToast(
          `Pemulihan selesai: +${counts.savedCount + counts.migratedCount} item encV 3.`,
          counts.failedCount > 0 ? 'warn' : 'ok'
        );
      }
    } catch (err: any) {
      setLegacyRestoreError(err?.message || 'Gagal menjalankan pemulihan otomatis.');
    } finally {
      setIsRestoringLegacy(false);
    }
  }, [isRestoringLegacy, legacyDocs, saveRecoveredItemsAsEnvelope, fetchItemsFromBackend, showToast]);

  const handleLegacyRestore = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (isRestoringLegacy) return;
    setIsRestoringLegacy(true);
    setLegacyRestoreError('');
    setLegacyRecoverySummary('');
    setLegacyDiagnostics(null);
    setLegacyBudgetExhausted(false);
    try {
      setLocalLegacySnapshot(inspectLocalLegacyArchives());
      const res = await restoreLegacyVault({
        oldUsername: legacyOldUsername.trim() || undefined,
        passphrase: legacyPassphrase || undefined,
        autoTryServerKeys: legacyIncludeServerKeys,
        useLatestCredentials: legacyIncludeServerKeys,
        skipLegacyFirestoreWrite: true,
      });
      if (res.ok === true) {
        if (res.sourcesChecked) setLegacyDiagnostics(res.sourcesChecked);
        setLegacyBudgetExhausted(Boolean(res.budgetExhausted));
        const counts = await saveRecoveredItemsAsEnvelope(res.items);
        setLegacyPassphrase('');
        await fetchItemsFromBackend(false);
        const detailMode = res.matchedMode ? ` via ${res.matchedMode}` : '';
        const summary = `Berhasil dibuka${detailMode}: +${counts.savedCount} disimpan sebagai encV 3, ${counts.migratedCount} dimigrasi, ${counts.skippedCount} sudah ada, ${counts.failedCount} gagal. Arsip lama lokal tidak dihapus.`;
        setLegacyRecoverySummary(summary);
        showToast(
          `Arsip lama dipulihkan (+${counts.savedCount + counts.migratedCount} ke encV 3).`,
          counts.failedCount > 0 ? 'warn' : 'ok'
        );
      } else {
        const fail = res as Extract<typeof res, { ok: false }>;
        if (fail.sourcesChecked) setLegacyDiagnostics(fail.sourcesChecked);
        setLegacyBudgetExhausted(Boolean(fail.budgetExhausted));
        setLegacyRestoreError(fail.error || 'Gagal memulihkan arsip lama.');
      }
    } catch (err: any) {
      setLegacyRestoreError(err?.message || 'Gagal menghubungi server pemulihan.');
    } finally {
      setIsRestoringLegacy(false);
    }
  };

  // Media extraction for Add / Edit sheet
  const manualParsedMedia = useMemo<VaultMediaItem[]>(() => {
    if (!manualImageUrlsInput.trim()) return [];
    const lines = manualImageUrlsInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const out: VaultMediaItem[] = [];
    for (const line of lines) {
      const safe = sanitizeExternalUrl(line);
      if (!safe) continue;
      if (isDirectVideoUrl(safe)) {
        out.push({ type: 'video', url: safe, format: isHlsVideoUrl(safe) ? 'hls' : 'mp4' });
      } else {
        out.push({ type: 'image', url: safe });
      }
    }
    return out;
  }, [manualImageUrlsInput]);

  const previewMedia = useMemo<VaultMediaItem[]>(() => {
    const merged: VaultMediaItem[] = [];
    const seen = new Set<string>();
    for (const m of [...extractedMedia, ...uploadedMedia, ...manualParsedMedia]) {
      if (!m?.url || seen.has(m.url)) continue;
      seen.add(m.url);
      merged.push(m);
    }
    return merged;
  }, [extractedMedia, uploadedMedia, manualParsedMedia]);

  const runExtractUrl = useCallback(
    async (rawUrl: string, force = false) => {
      const safeUrl = sanitizeExternalUrl(rawUrl);
      if (!safeUrl) {
        setIsExtracting(false);
        setExtractError('Format URL tidak valid. Gunakan https:// atau http://.');
        return;
      }

      if (isDirectVideoUrl(safeUrl)) {
        lastExtractedUrlRef.current = safeUrl;
        setIsExtracting(false);
        setExtractError('');
        setResolvedSourceUrl(safeUrl);
        setResolvedPlatform((prev) => prev || 'website');
        setExtractedMedia([
          { type: 'video', url: safeUrl, format: isHlsVideoUrl(safeUrl) ? 'hls' : 'mp4' },
        ]);
        return;
      }

      if (!isAllowedSocialExtractUrl(safeUrl)) {
        setIsExtracting(false);
        setExtractedMedia([]);
        setExtractError('Domain tidak didukung. Gunakan Instagram, X, Threads, atau URL MP4/M3U8.');
        setShowManualOptions(true);
        return;
      }

      if (!force && lastExtractedUrlRef.current === safeUrl) return;

      // Immediate duplicate check before hitting network extractors
      if (!editingItem) {
        const directDup = findDuplicateVaultItem(itemsRef.current, safeUrl);
        if (directDup) {
          lastExtractedUrlRef.current = safeUrl;
          extractAbortRef.current?.abort();
          setIsExtracting(false);
          setPreviewMediaReady(false);
          setAutoSaveStatus('');
          setExtractedMedia([]);
          setExtractError('');
          setDuplicateItem(directDup);
          return;
        }
      }

      const applyExtractResult = (result: Awaited<ReturnType<typeof extractSocialPostMedia>>) => {
        const parsed = parseSocialSourceUrl(result.sourceUrl || safeUrl);
        setResolvedPlatform(result.platform || parsed?.platform || null);
        setResolvedAccount(result.accountName || parsed?.accountName || '');
        if (result.caption) {
          setCaptionInput((prev) => (prev && editingItem ? prev : result.caption));
        }
        if (result.sourceUrl) setResolvedSourceUrl(result.sourceUrl);
        if (result.ok && result.media.length > 0) {
          // Post-extract duplicate check (catches redirected URLs & shared media CDNs)
          if (!editingItem) {
            const mediaDup = findDuplicateVaultItem(
              itemsRef.current,
              result.sourceUrl || safeUrl,
              result.media.map((m) => m.url)
            );
            if (mediaDup) {
              setPreviewMediaReady(false);
              setAutoSaveStatus('');
              setExtractedMedia([]);
              setExtractError('');
              setDuplicateItem(mediaDup);
              return;
            }
          }
          setPreviewMediaReady(false);
          setAutoSaveStatus('');
          setExtractedMedia(result.media);
          setExtractedComments(Array.isArray(result.comments) ? result.comments : []);
          setExtractError('');
        } else {
          setExtractedMedia([]);
          setPreviewMediaReady(false);
          setAutoSaveStatus('');
          setExtractError(result.error || 'Media tidak ditemukan. Gunakan unggah manual di bawah.');
          setShowManualOptions(true);
        }
      };

      const cached = extractCacheRef.current.get(safeUrl);
      if (cached && cached.ok && cached.media.length > 0) {
        lastExtractedUrlRef.current = safeUrl;
        extractAbortRef.current?.abort();
        setIsExtracting(false);
        applyExtractResult(cached);
        return;
      }

      lastExtractedUrlRef.current = safeUrl;
      extractAbortRef.current?.abort();
      const controller = new AbortController();
      extractAbortRef.current = controller;

      setIsExtracting(true);
      setExtractError('');
      try {
        const result = await extractSocialPostMedia(safeUrl, controller.signal);
        if (controller.signal.aborted) return;
        if (result.ok && result.media.length > 0) {
          extractCacheRef.current.set(safeUrl, result);
          if (extractCacheRef.current.size > 40) {
            const firstKey = extractCacheRef.current.keys().next().value;
            if (firstKey) extractCacheRef.current.delete(firstKey);
          }
        }
        applyExtractResult(result);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setExtractedMedia([]);
        setExtractError('Gagal mengambil media. Coba lagi atau unggah manual.');
        setShowManualOptions(true);
      } finally {
        if (!controller.signal.aborted) setIsExtracting(false);
      }
    },
    [editingItem]
  );

  // Auto-extract shortly after typing URL
  useEffect(() => {
    if (!isAddOpen) return;
    const trimmed = primaryUrlInput.trim();
    if (!trimmed) {
      lastExtractedUrlRef.current = '';
      setExtractError('');
      return;
    }
    if (!/^https?:\/\//i.test(trimmed)) return;
    if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
    extractDebounceRef.current = window.setTimeout(() => {
      void runExtractUrl(trimmed);
    }, 180);
    return () => {
      if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
    };
  }, [isAddOpen, primaryUrlInput, runExtractUrl]);

  const handlePrimaryUrlChange = useCallback((nextVal: string) => {
    setPrimaryUrlInput(nextVal);
    setPreviewMediaReady(false);
    setAutoSaveStatus('');
    lastAutoSavedKeyRef.current = '';
  }, []);

  const handlePrimaryUrlPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text')?.trim();
    if (pasted && /^https?:\/\//i.test(pasted)) {
      if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
      setPreviewMediaReady(false);
      setAutoSaveStatus('');
      lastAutoSavedKeyRef.current = '';
      if (!editingItem) {
        const dup = findDuplicateVaultItem(itemsRef.current, pasted);
        if (dup) {
          setDuplicateItem(dup);
          return;
        }
      }
      void runExtractUrl(pasted, true);
    }
  };

  const handleClipboardPasteIntoForm = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        showToast('Clipboard kosong', 'warn');
        return;
      }
      if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
      setPrimaryUrlInput(text);
      setPreviewMediaReady(false);
      setAutoSaveStatus('');
      lastAutoSavedKeyRef.current = '';
      if (!editingItem) {
        const dup = findDuplicateVaultItem(itemsRef.current, text);
        if (dup) {
          setDuplicateItem(dup);
          return;
        }
      }
      void runExtractUrl(text, true);
    } catch {
      showToast('Izin clipboard ditolak — tempel manual', 'warn');
    }
  };

  const handlePreviewMediaDimensions = useCallback((url: string, width: number, height: number) => {
    if (!url || width <= 0 || height <= 0) return;
    previewDimensionsRef.current.set(url, { width, height });
  }, []);

  const handlePreviewMediaReady = useCallback(() => {
    setPreviewMediaReady(true);
  }, []);

  const handleManualFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setIsUploadingManual(true);
    try {
      const added: VaultMediaItem[] = [];
      for (const file of files) {
        const mediaItem = await compressUploadedImageFile(file);
        if (mediaItem?.url) added.push(mediaItem);
      }
      if (added.length > 0) {
        setUploadedMedia((prev) => [...prev, ...added]);
        setExtractError('');
      }
    } catch (err: unknown) {
      showToast((err as { message?: string })?.message || 'Gagal memproses gambar.', 'err');
    } finally {
      setIsUploadingManual(false);
    }
  };

  const handleManualVideoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingVideo(true);
    try {
      const saved = await saveLocalVideoFile(file);
      if (saved?.url) {
        setUploadedMedia((prev) => [...prev, saved]);
        setExtractError('');
      }
    } catch (err: unknown) {
      showToast((err as { message?: string })?.message || 'Gagal menyimpan video lokal.', 'err');
    } finally {
      setIsUploadingVideo(false);
    }
  };

  const handleRemovePreviewSlide = (idx: number) => {
    const target = previewMedia[idx];
    if (!target) return;
    setExtractedMedia((prev) => prev.filter((m) => m.url !== target.url));
    setUploadedMedia((prev) => prev.filter((m) => m.url !== target.url));
  };

  const openAddSheet = () => {
    if (!canModify) return;
    extractAbortRef.current?.abort();
    lastExtractedUrlRef.current = '';
    lastAutoSavedKeyRef.current = '';
    setEditingItem(null);
    setDuplicateItem(null);
    setPreviewMediaReady(false);
    setAutoSaveStatus('');
    setManualImageUrlsInput('');
    setShowManualOptions(false);
    setExtractedMedia([]);
    setExtractedComments([]);
    setUploadedMedia([]);
    setIsExtracting(false);
    setExtractError('');
    setResolvedPlatform(null);
    setResolvedAccount('');
    setResolvedSourceUrl('');
    setCaptionInput('');
    setNoteInput('');
    setFormError('');
    // Preserve draft or default to active category filter
    if (!categoryInput && categoryFilter !== 'all') {
      setCategoryInput(categoryFilter);
    }
    setIsAddOpen(true);
  };

  const openEditSheet = (item: SecretVaultItem) => {
    if (!canModify) return;
    extractAbortRef.current?.abort();
    const existing = getVaultItemMedia(item).filter((m) => !isLikelySocialPostPageUrl(m.url));
    const uploadedExisting = existing.filter(
      (m) => isSafeRasterDataUrl(m.url) || isLocalVideoRefUrl(m.url)
    );
    const remoteExisting = existing.filter(
      (m) => !isSafeRasterDataUrl(m.url) && !isLocalVideoRefUrl(m.url)
    );
    lastExtractedUrlRef.current = sanitizeExternalUrl(item.sourceUrl) || '';
    lastAutoSavedKeyRef.current = '';
    setEditingItem(item);
    setDuplicateItem(null);
    setPreviewMediaReady(false);
    setAutoSaveStatus('');
    setPrimaryUrlInput(item.sourceUrl || '');
    setManualImageUrlsInput('');
    setShowManualOptions(uploadedExisting.length > 0);
    setExtractedMedia(remoteExisting);
    setExtractedComments(Array.isArray(item.comments) ? item.comments : []);
    setUploadedMedia(uploadedExisting);
    setIsExtracting(false);
    setExtractError('');
    setResolvedPlatform(item.platform);
    setResolvedAccount(item.accountName || '');
    setResolvedSourceUrl(item.sourceUrl || '');
    setTitleInput(item.title || '');
    setCaptionInput(item.caption || '');
    setCategoryInput(item.category || '');
    setNoteInput(item.note || '');
    setFormError('');
    setActiveItem(null);
    setIsAddOpen(true);
  };

  const saveCurrentVaultItem = async () => {
    if (!canModify) return;
    setFormError('');

    const rawPrimary = primaryUrlInput.trim();
    const safeSource = sanitizeExternalUrl(resolvedSourceUrl || rawPrimary) || '';

    if (rawPrimary && !safeSource) {
      setFormError('Format link tidak valid. Gunakan https:// atau http://.');
      return;
    }

    let finalMedia = previewMedia;
    let finalPlatform: SocialPlatform | null = resolvedPlatform;
    let finalAccount = resolvedAccount;
    let finalCaption = captionInput.trim();
    let finalComments: VaultCommentItem[] =
      extractedComments.length > 0 ? extractedComments : editingItem?.comments || [];

    if (finalMedia.length === 0 && safeSource && isAllowedSocialExtractUrl(safeSource) && !isExtracting) {
      setIsExtracting(true);
      try {
        const res = await extractSocialPostMedia(safeSource);
        if (res.ok && res.media.length > 0) {
          finalMedia = res.media;
          finalPlatform = res.platform;
          finalAccount = finalAccount || res.accountName;
          if (!finalCaption && res.caption) finalCaption = res.caption;
          if (Array.isArray(res.comments) && res.comments.length > 0) {
            finalComments = res.comments;
          }
        }
      } finally {
        setIsExtracting(false);
      }
    }

    if (finalMedia.length === 0) {
      setFormError('Belum ada media yang bisa disimpan. Tempel link valid atau unggah manual.');
      setShowManualOptions(true);
      return;
    }

    if (!publicMode && (!rawDekRef.current || !keyring)) {
      const msg = 'Brankas terkunci. Buka kunci dengan password terlebih dahulu.';
      setFormError(msg);
      showToast(msg, 'err');
      return;
    }

    // Final duplicate guard before writing to Firestore
    if (!editingItem) {
      const saveDup = findDuplicateVaultItem(
        itemsRef.current,
        safeSource,
        finalMedia.map((m) => m.url)
      );
      if (saveDup) {
        setAutoSaveStatus('');
        setPreviewMediaReady(false);
        setDuplicateItem(saveDup);
        return;
      }
    }

    if (isSavingItemRef.current) return;
    isSavingItemRef.current = true;

    // Attach decoded preview dimensions so the saved card keeps exact aspect ratio on frame 0
    const enrichedMedia = finalMedia.map((m) => {
      if (m.width && m.height) return m;
      const dimKey = m.type === 'video' ? m.poster || '' : m.url;
      const dims = dimKey ? previewDimensionsRef.current.get(dimKey) : undefined;
      return dims ? { ...m, width: dims.width, height: dims.height } : m;
    });

    const parsed = safeSource ? parseSocialSourceUrl(safeSource) : null;
    const platform = finalPlatform || parsed?.platform || 'website';
    const hostname = parsed?.hostname || 'lokal';
    const mediaUrls = enrichedMedia.map((m) => m.url);
    const firstPosterOrImage =
      enrichedMedia.find((m) => m.type === 'image')?.url ||
      enrichedMedia.find((m) => m.type === 'video' && m.poster)?.poster ||
      mediaUrls[0];
    const targetEditing = editingItem;
    const itemId = targetEditing
      ? targetEditing.id
      : publicMode
      ? `pv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      : generateStableSecretItemId();

    const newItem: SecretVaultItem = {
      id: itemId,
      imageUrl: firstPosterOrImage || mediaUrls[0],
      imageUrls: mediaUrls,
      media: enrichedMedia,
      sourceUrl: safeSource,
      platform,
      accountName: finalAccount || parsed?.accountName || hostname,
      hostname,
      title: titleInput.trim(),
      caption: finalCaption,
      category: categoryInput.trim(),
      note: noteInput.trim(),
      comments: finalComments,
      videoFailed: false,
      createdAt: targetEditing ? targetEditing.createdAt : new Date().toISOString(),
    };

    if (!publicMode) {
      const payloadErr = validateVaultItemPayload(newItem as EnvelopeSecretItemRecord);
      if (payloadErr) {
        isSavingItemRef.current = false;
        setFormError(payloadErr);
        showToast(payloadErr, 'err');
        return;
      }
    }

    // Snapshot for instant rollback if backend save fails
    const prevItemsSnapshot = itemsRef.current;

    // Optimistic UI update + close popup immediately so image appears right away
    const optimisticItems = targetEditing
      ? prevItemsSnapshot.map((it) => (it.id === targetEditing.id ? newItem : it))
      : [newItem, ...prevItemsSnapshot];
    setItems(optimisticItems);
    setIsAddOpen(false);
    setEditingItem(null);
    setPrimaryUrlInput('');
    setTitleInput('');
    setCategoryInput('');
    setCaptionInput('');
    setResolvedAccount('');
    setResolvedSourceUrl('');
    setExtractedMedia([]);
    setUploadedMedia([]);
    setManualImageUrlsInput('');
    setFormError('');
    saveVaultUiState(publicMode, { draftUrl: '', draftTitle: '', draftCategory: '' });
    void warmSecretVaultMediaCache([newItem]);

    try {
      if (publicMode) {
        await persistItems(optimisticItems);
      } else {
        const dek = rawDekRef.current;
        const kr = keyring;
        if (!dek || !kr) {
          throw new Error('Brankas terkunci. Buka kunci dengan password terlebih dahulu.');
        }
        if (targetEditing) {
          const saved = await updateVaultItem(
            dek,
            kr.keyVersion,
            newItem as EnvelopeSecretItemRecord
          );
          setItems((prev) =>
            prev.map((it) => (it.id === targetEditing.id ? (saved.item as SecretVaultItem) : it))
          );
        } else {
          const saved = await createVaultItem(
            dek,
            kr.keyVersion,
            newItem as EnvelopeSecretItemRecord
          );
          setItems((prev) =>
            prev.map((it) => (it.id === newItem.id ? (saved.item as SecretVaultItem) : it))
          );
        }
      }
      showToast(targetEditing ? 'Perubahan disimpan.' : 'Berhasil disimpan.', 'ok');
    } catch (err: unknown) {
      // Revert optimistic item and surface exact error clearly
      setItems((prev) =>
        targetEditing
          ? prev.map((it) => {
              const orig = prevItemsSnapshot.find((o) => o.id === targetEditing.id);
              return it.id === targetEditing.id && orig ? orig : it;
            })
          : prev.filter((it) => it.id !== newItem.id)
      );
      const msg = (err as { message?: string })?.message || 'Gagal menyimpan item.';
      setFormError(msg);
      showToast(msg, 'err');
    } finally {
      isSavingItemRef.current = false;
    }
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    await saveCurrentVaultItem();
  };

  // Auto-add newly pasted link once its media has finished loading & is playable
  const saveCurrentVaultItemRef = useRef(saveCurrentVaultItem);
  saveCurrentVaultItemRef.current = saveCurrentVaultItem;

  useEffect(() => {
    const candidateUrl = sanitizeExternalUrl(resolvedSourceUrl || primaryUrlInput.trim()) || '';
    const canonicalKey =
      normalizeCanonicalVaultUrl(candidateUrl) ||
      normalizeCanonicalVaultUrl(previewMedia[0]?.url || '');

    const readyToAutoSave = shouldAutoSaveLoadedMedia({
      isAddOpen: isAddOpen && canModify,
      isEditing: Boolean(editingItem),
      isExtracting,
      hasDuplicate: Boolean(duplicateItem),
      previewMediaCount: previewMedia.length,
      mediaReady: previewMediaReady,
      canonicalKey,
      lastAutoSavedKey: lastAutoSavedKeyRef.current,
      isSaving: isSavingItemRef.current,
    });

    if (!readyToAutoSave) return;

    setAutoSaveStatus('Media siap — menambahkan otomatis...');
    const timer = window.setTimeout(() => {
      const dupCheck = findDuplicateVaultItem(
        itemsRef.current,
        candidateUrl,
        previewMedia.map((m) => m.url)
      );
      if (dupCheck) {
        setAutoSaveStatus('');
        setPreviewMediaReady(false);
        setDuplicateItem(dupCheck);
        return;
      }
      lastAutoSavedKeyRef.current = canonicalKey;
      setAutoSaveStatus('');
      void saveCurrentVaultItemRef.current();
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    isAddOpen,
    canModify,
    editingItem,
    isExtracting,
    duplicateItem,
    previewMedia,
    previewMediaReady,
    resolvedSourceUrl,
    primaryUrlInput,
  ]);

  const handleConfirmDeleteItem = async () => {
    if (!deleteTarget || !canModify || isDeleting) return;
    setIsDeleting(true);
    const target = deleteTarget;
    try {
      if (publicMode) {
        for (const m of getVaultItemMedia(target)) {
          if (isLocalVideoRefUrl(m.url)) void deleteLocalVideoFile(m.url);
        }
        const nextItems = items.filter((it) => it.id !== target.id);
        if (activeItem?.id === target.id) setActiveItem(null);
        await persistItems(nextItems);
        setDeleteTarget(null);
        showToast('Video dihapus.', 'ok');
      } else {
        // Soft delete: move to Tempat Sampah so data can always be restored
        await softDeleteVaultItem(target.id);
        if (activeItem?.id === target.id) setActiveItem(null);
        setDeleteTarget(null);
        await fetchItemsFromBackend(false);
        showToast('Dipindahkan ke Tempat Sampah.', 'ok');
      }
    } catch (err: unknown) {
      showToast((err as { message?: string })?.message || 'Gagal menghapus item.', 'err');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreTrashItem = async (itemId: string) => {
    if (publicMode || isRestoringId) return;
    setIsRestoringId(itemId);
    try {
      await restoreVaultItem(itemId);
      await fetchItemsFromBackend(false);
      showToast('Link dipulihkan dari Tempat Sampah.', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memulihkan link.', 'err');
    } finally {
      setIsRestoringId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permanentDeleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await permanentlyDeleteTrashItem(permanentDeleteTarget.item.id);
      for (const m of getVaultItemMedia(permanentDeleteTarget.item as SecretVaultItem)) {
        if (isLocalVideoRefUrl(m.url)) void deleteLocalVideoFile(m.url);
      }
      setPermanentDeleteTarget(null);
      await fetchItemsFromBackend(false);
      showToast('Item dihapus permanen (arsip akhir tersimpan).', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus permanen.', 'err');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleResetVault = async () => {
    if (publicMode) {
      destroyStoredVault();
      setItems([]);
      setConfirmReset(false);
      onExit();
      return;
    }
    try {
      const moved = await softDeleteAllActiveItems(items.map((it) => it.id));
      setConfirmReset(false);
      await fetchItemsFromBackend(false);
      showToast(`${moved} link dipindahkan ke Tempat Sampah.`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memindahkan link.', 'err');
    }
  };

  // Envelope encryption handlers
  const handleSetupKeyring = async (password: string) => {
    const { keyring: created, rawDek, recoveryKey } = await setupVaultKeyring(password);
    rawDekRef.current = rawDek;
    setKeyring(created);
    setKeyringStatus('ready');
    showToast('DEK 256-bit dan Recovery Key berhasil dibuat.', 'ok');
    return { recoveryKey };
  };

  const handleUnlockWithPassword = async (password: string) => {
    if (!keyring) throw new Error('Keyring belum dimuat.');
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const { rawDek, usedPreviousWrap } = await verifyAndUnlockWithPassword(keyring, password);
    const pbkdf2Ms = Math.max(
      0,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
    );
    rawDekRef.current = rawDek;
    setPerfMetrics((prev) => ({ ...prev, pbkdf2Ms }));
    setDekUnlocked(true);
    if (usedPreviousWrap) {
      showToast('Terbuka dengan pembungkus password lama. Segera perbarui password.', 'warn');
    }
  };

  const handleRecoverWithKey = async (recoveryKeyInput: string, newPassword: string) => {
    const { keyring: updated, rawDek } = await recoverVaultPasswordWithKey(
      recoveryKeyInput,
      newPassword
    );
    rawDekRef.current = rawDek;
    setKeyring(updated);
    setDekUnlocked(true);
    showToast('Password baru aktif & brankas terbuka tanpa kehilangan data.', 'ok');
  };

  const handleChangeVaultPassword = async (oldPassword: string, newPassword: string) => {
    const { keyring: updated, rawDek } = await changeVaultPassword(oldPassword, newPassword);
    rawDekRef.current = rawDek;
    setKeyring(updated);
    void fetchKeyringHistory().then(setKeyringHistory);
    showToast('Password diganti (data link tidak perlu dienkripsi ulang).', 'ok');
  };

  const handleRotateRecoveryKey = async () => {
    if (!rawDekRef.current || isRotatingRecoveryKey) return;
    setIsRotatingRecoveryKey(true);
    try {
      const { keyring: updated, recoveryKey } = await rotateVaultRecoveryKey(rawDekRef.current);
      setKeyring(updated);
      setFreshRecoveryKey(recoveryKey);
      void fetchKeyringHistory().then(setKeyringHistory);
      showToast('Recovery Key baru dibuat.', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat ulang Recovery Key.', 'err');
    } finally {
      setIsRotatingRecoveryKey(false);
    }
  };

  const handleExportBackup = async () => {
    if (!keyring || isExportingBackup) return;
    setIsExportingBackup(true);
    try {
      const backup = await exportEncryptedVaultBackup(keyring);
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `secret-lock-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(`Cadangan diekspor (${backup.items.length} item terenkripsi).`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengekspor cadangan.', 'err');
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleImportBackup = async (rawJson: unknown, backupSecret?: string) => {
    if (!rawDekRef.current || !keyring) {
      throw new Error('Buka brankas terlebih dahulu sebelum mengimpor cadangan.');
    }
    const res = await importEncryptedVaultBackup({
      rawJson,
      activeRawDek: rawDekRef.current,
      activeKeyring: keyring,
      backupSecret,
    });
    await fetchItemsFromBackend(false);
    showToast(`Impor selesai: +${res.imported} baru, ${res.updated} diperbarui.`, 'ok');
    return res;
  };

  const handleOpenItemHistory = async (item: SecretVaultItem) => {
    if (publicMode) return;
    setHistoryTarget({ id: item.id, title: item.title || item.accountName || item.hostname });
    setItemHistory([]);
    setItemVersions([]);
    setLoadingItemHistory(true);
    try {
      const res = await fetchItemHistoryAndVersions(item.id);
      setItemHistory(res.history);
      setItemVersions(res.versions);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat versi.', 'err');
    } finally {
      setLoadingItemHistory(false);
    }
  };

  const handleRestoreVersionSnapshot = async (ver: VaultItemVersionEntry) => {
    if (!historyTarget || !rawDekRef.current || !keyring) return;
    try {
      await restoreItemFromVersionSnapshot(
        rawDekRef.current,
        keyring.keyVersion,
        historyTarget.id,
        ver
      );
      await fetchItemsFromBackend(false);
      showToast(`Versi #${ver.revision} dipulihkan.`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memulihkan versi.', 'err');
    }
  };

  const handleCopy = async (id: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('Gagal menyalin link.', 'warn');
    }
  };

  const handleDownloadMedia = useCallback(
    async (media: VaultMediaItem, label: string, slideIndex: number, btnKey: string) => {
      if (downloadingKey) return;
      setDownloadingKey(btnKey);
      try {
        const res = await downloadVaultMediaItem(media, label, slideIndex);
        if (res === 'ok') {
          setDownloadedKey(btnKey);
          window.setTimeout(() => setDownloadedKey((prev) => (prev === btnKey ? null : prev)), 1800);
          showToast('Berhasil diunduh.', 'ok');
        } else if (res === 'hls_unsupported') {
          showToast('Stream HLS tidak bisa diunduh langsung.', 'warn');
        } else {
          showToast('Gagal mengunduh media.', 'warn');
        }
      } catch {
        showToast('Gagal mengunduh media.', 'err');
      } finally {
        setDownloadingKey(null);
      }
    },
    [downloadingKey, showToast]
  );

  // Platform room counts (X, Instagram, Threads, Web Browser)
  const platformCounts = useMemo(() => {
    const counts = { all: items.length, x: 0, instagram: 0, threads: 0, website: 0 };
    for (const it of items) {
      const p: SocialPlatform = it.platform || 'website';
      if (p === 'x') counts.x += 1;
      else if (p === 'instagram') counts.instagram += 1;
      else if (p === 'threads') counts.threads += 1;
      else counts.website += 1;
    }
    return counts;
  }, [items]);

  // Derived categories & filtered feed items scoped to active platform room
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      const p: SocialPlatform = it.platform || 'website';
      if (!publicMode && platformRoom !== 'all' && p !== platformRoom) continue;
      const cat = (it.category || '').trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items, publicMode, platformRoom]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((it) => {
      const p: SocialPlatform = it.platform || 'website';
      if (!publicMode && platformRoom !== 'all' && p !== platformRoom) {
        return false;
      }
      if (categoryFilter !== 'all' && (it.category || '').trim() !== categoryFilter) {
        return false;
      }
      if (mediaTypeFilter !== 'all') {
        const list = getVaultItemMedia(it);
        const hasVideo = list.some((m) => m.type === 'video');
        if (mediaTypeFilter === 'video' && !hasVideo) return false;
        if (mediaTypeFilter === 'image' && hasVideo) return false;
      }
      if (q) {
        return (
          (it.accountName || '').toLowerCase().includes(q) ||
          (it.caption || '').toLowerCase().includes(q) ||
          (it.title || '').toLowerCase().includes(q) ||
          (it.category || '').toLowerCase().includes(q) ||
          (it.note || '').toLowerCase().includes(q) ||
          (it.hostname || '').toLowerCase().includes(q) ||
          (it.sourceUrl || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, publicMode, platformRoom, categoryFilter, mediaTypeFilter, searchTerm]);

  // Same-type vertical viewer queue: clicking a video scrolls ONLY videos, clicking a photo scrolls ONLY photos
  const viewerQueueMeta = useMemo(() => {
    if (!activeItem) {
      return {
        queue: [] as SecretVaultItem[],
        index: -1,
        mediaType: 'image' as 'video' | 'image',
      };
    }
    const isItemVideo = (it: SecretVaultItem) =>
      getVaultItemMedia(it).some((m) => m.type === 'video');
    const targetIsVideo = isItemVideo(activeItem);
    const queue = filteredItems.filter((it) => isItemVideo(it) === targetIsVideo);
    const index = queue.findIndex((it) => it.id === activeItem.id);
    return {
      queue,
      index,
      mediaType: (targetIsVideo ? 'video' : 'image') as 'video' | 'image',
    };
  }, [activeItem, filteredItems]);

  const handleViewerPrevItem = useCallback(() => {
    if (viewerQueueMeta.index > 0) {
      setActiveSlideIndex(0);
      setActiveItem(viewerQueueMeta.queue[viewerQueueMeta.index - 1]);
    }
  }, [viewerQueueMeta]);

  const handleViewerNextItem = useCallback(() => {
    if (
      viewerQueueMeta.index >= 0 &&
      viewerQueueMeta.index < viewerQueueMeta.queue.length - 1
    ) {
      setActiveSlideIndex(0);
      setActiveItem(viewerQueueMeta.queue[viewerQueueMeta.index + 1]);
    }
  }, [viewerQueueMeta]);

  // Reset pagination when filter/search changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [categoryFilter, mediaTypeFilter, searchTerm]);

  const pagedItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );
  const hasMoreItems = filteredItems.length > visibleCount;

  // Story (top 4 most clicked) & full History list
  const storyItems = useMemo(
    () => getRankedHistoryItems(items, viewHistory, 4),
    [items, viewHistory]
  );
  const allHistoryItems = useMemo(
    () => getRankedHistoryItems(items, viewHistory),
    [items, viewHistory]
  );

  const decryptNextActiveBatch = useCallback(
    async (decryptAll = false) => {
      if (publicMode || !rawDekRef.current || isDecryptingMoreRef.current) return;
      const pending = pendingActiveDocsRef.current;
      if (pending.length === 0) return;
      isDecryptingMoreRef.current = true;
      setIsDecryptingMore(true);
      try {
        const takeCount = decryptAll ? pending.length : PAGE_SIZE;
        const batchDocs = pending.slice(0, takeCount);
        pendingActiveDocsRef.current = pending.slice(takeCount);
        setRemainingEncryptedCount(pendingActiveDocsRef.current.length);

        const batch = await decryptSecretItemBatch(rawDekRef.current, batchDocs);
        const newItems = batch.activeItems.map((entry) => entry.item as SecretVaultItem);
        if (newItems.length > 0) {
          setItems((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            const merged = [...prev];
            for (const it of newItems) {
              if (!seen.has(it.id)) {
                seen.add(it.id);
                merged.push(it);
              }
            }
            return merged;
          });
          setVisibleCount((prev) => (decryptAll ? prev : prev + newItems.length));
          void warmSecretVaultMediaCache(newItems);
        }
        if (batch.undecryptableDocs.length > 0) {
          setUndecryptableDocs((prev) => [...prev, ...batch.undecryptableDocs]);
        }
        if (batch.legacyDocs.length > 0) {
          setLegacyDocs((prev) => [...prev, ...batch.legacyDocs]);
        }
        setPerfMetrics((prev) => ({ ...prev, decryptMs: batch.decryptMs }));
      } finally {
        isDecryptingMoreRef.current = false;
        setIsDecryptingMore(false);
      }
    },
    [publicMode]
  );

  // Lazy-decrypt remaining active docs on demand when user searches or filters
  useEffect(() => {
    if (publicMode || !dekUnlocked || remainingEncryptedCount === 0) return;
    if (searchTerm.trim() || categoryFilter !== 'all' || platformRoom !== 'all') {
      void decryptNextActiveBatch(true);
    }
  }, [publicMode, dekUnlocked, remainingEncryptedCount, searchTerm, categoryFilter, platformRoom, decryptNextActiveBatch]);

  // Lazy-decrypt trash docs ONLY when the user opens the Trash tab
  useEffect(() => {
    if (publicMode || !dekUnlocked || activeTab !== 'trash') return;
    if (!rawDekRef.current || pendingTrashDocsRef.current.length === 0) return;
    const docs = pendingTrashDocsRef.current;
    pendingTrashDocsRef.current = [];
    void decryptSecretItemBatch(rawDekRef.current, docs).then((res) => {
      if (res.trashItems.length > 0) {
        setTrashItems((prev) => {
          const seen = new Set(prev.map((x) => x.item.id));
          return [...prev, ...res.trashItems.filter((x) => !seen.has(x.item.id))];
        });
      }
      if (res.undecryptableDocs.length > 0) {
        setUndecryptableDocs((prev) => [...prev, ...res.undecryptableDocs]);
      }
      if (res.legacyDocs.length > 0) {
        setLegacyDocs((prev) => [...prev, ...res.legacyDocs]);
      }
      setPerfMetrics((prev) => ({ ...prev, decryptMs: res.decryptMs }));
    });
  }, [publicMode, dekUnlocked, activeTab]);

  // Infinite scroll sentinel (+20 decrypted per page)
  useEffect(() => {
    const canLoadMore = hasMoreItems || (!publicMode && remainingEncryptedCount > 0);
    if (
      !canLoadMore ||
      activeTab === 'settings' ||
      activeTab === 'trash' ||
      activeTab === 'history'
    ) {
      return;
    }
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          if (hasMoreItems) {
            setVisibleCount((prev) => prev + PAGE_SIZE);
          } else if (!publicMode && remainingEncryptedCount > 0) {
            void decryptNextActiveBatch(false);
          }
        }
      },
      { rootMargin: '360px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreItems, remainingEncryptedCount, publicMode, activeTab, pagedItems.length, decryptNextActiveBatch]);

  const handleOpenCard = useCallback(
    (item: SecretVaultItem, slideIndex: number) => {
      setActiveSlideIndex(slideIndex);
      setActiveItem(item);
      setViewHistory(recordVaultItemView(publicMode, item.id));
    },
    [publicMode]
  );

  const handleClearViewHistory = useCallback(() => {
    clearVaultViewHistory(publicMode);
    setViewHistory({});
    showToast('Riwayat tontonan dibersihkan.', 'ok');
  }, [publicMode, showToast]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
    scrollSaveTimerRef.current = window.setTimeout(() => {
      saveVaultUiState(publicMode, { scrollY: el.scrollTop });
    }, 180);
  };

  // Loading state (Secret Lock initial session check)
  if (!publicMode && stage === 'loading') {
    return (
      <div className="fixed inset-0 z-[200000] bg-black text-white flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-[#1d9bf0] animate-spin" />
      </div>
    );
  }

  // OTP Verification Screen (unchanged security logic, X-style pure black look)
  if (!publicMode && stage === 'verify_2fa') {
    const hasSkew = clockOffsetMs !== null && Math.abs(clockOffsetMs) > 60_000;
    return (
      <div className="fixed inset-0 z-[200000] bg-black text-white flex items-center justify-center px-5 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[400px] space-y-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full border border-white/[0.14] flex items-center justify-center text-[#1d9bf0]">
                <ShieldCheck size={22} />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">Verifikasi OTP</h1>
                <p className="text-[13px] text-zinc-400">Secret Lock</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Keluar"
              className="w-12 h-12 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300 cursor-pointer"
            >
              <LogOut size={20} />
            </button>
          </div>

          {!serverOtpConfigured && !statusCheckFailed && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-950/35 p-4 text-[13px] text-amber-200 space-y-2">
              <p>OTP belum dikonfigurasi di server.</p>
              <button
                type="button"
                onClick={() => void handleRecheckStatus()}
                className="text-xs font-semibold text-white underline cursor-pointer"
              >
                {isRecheckingStatus ? 'Memeriksa...' : 'Periksa ulang'}
              </button>
            </div>
          )}

          {hasSkew && authMode === 'totp' && (
            <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-950/35 px-4 py-3 text-xs text-amber-200">
              <AlertCircle size={15} className="shrink-0" />
              <span>Selisih waktu server ~{Math.round(Math.abs(clockOffsetMs!) / 1000)} detik.</span>
            </div>
          )}

          <form onSubmit={handleVerify2fa} autoComplete="off" className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                <span>{authMode === 'totp' ? 'Kode 6 Digit' : 'Kode Cadangan'}</span>
                {authMode === 'totp' && <span className="tabular-nums">{totpRemainingSec}s</span>}
              </div>
              <input
                ref={otpInputRef}
                type="text"
                inputMode={authMode === 'totp' ? 'numeric' : 'text'}
                autoComplete={authMode === 'totp' ? 'one-time-code' : 'off'}
                autoFocus
                value={codeInput}
                onChange={(e) => {
                  const next =
                    authMode === 'totp'
                      ? e.target.value.replace(/\D/g, '').slice(0, 6)
                      : e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
                  setCodeInput(next);
                  if (authError && serverOtpConfigured) setAuthError('');
                  if (authMode === 'totp' && serverOtpConfigured && next.length === 6) {
                    void handleVerify2fa(undefined, next);
                  }
                }}
                placeholder={authMode === 'totp' ? '000000' : 'XXXX-XXXX'}
                className="w-full h-16 rounded-2xl border border-white/[0.16] focus:border-[#1d9bf0] bg-black text-center text-3xl font-mono font-bold tracking-[0.34em] text-white placeholder:text-zinc-700 outline-none transition-colors"
              />
            </div>

            {authError && (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-[13px] text-rose-200">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full min-h-[50px] rounded-full bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-45 text-white text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {isVerifying && <Loader2 size={18} className="animate-spin" />}
              <span>{isVerifying ? 'Memverifikasi...' : 'Masuk'}</span>
            </button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'totp' ? 'backup' : 'totp');
                  setCodeInput('');
                  setAuthError('');
                }}
                className="min-h-[44px] text-[13px] text-zinc-400 hover:text-white cursor-pointer"
              >
                {authMode === 'totp'
                  ? `Pakai kode cadangan${remainingBackupCodes > 0 ? ` (${remainingBackupCodes})` : ''}`
                  : 'Pakai Authenticator'}
              </button>
              <button
                type="button"
                onClick={() => {
                  window.history.pushState({}, '', '/setup-otp');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                  onExit();
                }}
                className="min-h-[44px] text-[13px] text-zinc-400 hover:text-white cursor-pointer"
              >
                Setup OTP
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    );
  }

  if (publicMode) {
    return (
      <div className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18 pb-16 sm:pb-20 min-h-[calc(100dvh-180px)] font-sans">
        {/* Minimalist inline header row (Header & Back button rendered above by App) */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-zinc-200/70 dark:border-zinc-800/70">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
              Video
            </h1>
            {items.length > 0 && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                · {items.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Inline tab toggle: Beranda / Cari */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-100/90 dark:bg-[#141414] border border-zinc-200/70 dark:border-zinc-800">
              {(
                [
                  { id: 'home' as const, label: 'Beranda', Icon: Home },
                  { id: 'search' as const, label: 'Cari', Icon: Search },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active =
                  activeTab === id ||
                  (id === 'home' && (activeTab === 'settings' || activeTab === 'trash'));
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    aria-label={label}
                    aria-pressed={active}
                    className={`min-h-[38px] px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Admin-only Add button (hidden for regular visitors) */}
            {canModify && (
              <button
                type="button"
                onClick={openAddSheet}
                aria-label="Tambah video"
                className="min-h-[42px] px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors active:scale-95 cursor-pointer"
              >
                <Plus size={16} strokeWidth={2.2} />
                <span className="hidden sm:inline">Tambah Video</span>
              </button>
            )}
          </div>
        </div>

        {/* Weak-network notice */}
        <AnimatePresence>
          {isWeakNetwork && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <WifiOff size={15} className="shrink-0" />
                <span className="truncate">Koneksi lemah, mencoba lagi</span>
              </div>
              <button
                type="button"
                disabled={isRetryingLoad}
                onClick={() => void fetchItemsFromBackend(true)}
                className="shrink-0 inline-flex items-center gap-1 font-semibold cursor-pointer"
              >
                <RefreshCw size={13} className={isRetryingLoad ? 'animate-spin' : ''} />
                <span>Coba</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Category Filter Chips */}
        {activeTab !== 'search' && availableCategories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto py-4 -mx-6 px-6 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`shrink-0 min-h-[38px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                  : 'bg-zinc-50/90 dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200/70 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              Semua
            </button>
            {availableCategories.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(active ? 'all' : cat)}
                  className={`shrink-0 min-h-[38px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                      : 'bg-zinc-50/90 dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200/70 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        {/* Search & Filter Panel */}
        {activeTab === 'search' && (
          <div className="py-4 space-y-3 border-b border-zinc-200/70 dark:border-zinc-800/70 mb-6">
            <div className="relative max-w-lg">
              <Search
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari judul atau kategori video..."
                autoFocus
                className="w-full min-h-[44px] rounded-xl border border-zinc-200/80 dark:border-zinc-800 focus:border-zinc-500 dark:focus:border-zinc-500 bg-zinc-50 dark:bg-[#121214] pl-10 pr-10 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition-colors"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  { id: 'all', label: 'Semua', Icon: LayoutGrid },
                  { id: 'video', label: 'Video', Icon: Film },
                  { id: 'image', label: 'Gambar', Icon: ImageIcon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = mediaTypeFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMediaTypeFilter(id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                        : 'border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Content Grid */}
        <div className="pt-2">
          {isLoadingItems && items.length === 0 ? (
            <VaultFeedSkeleton embeddedMode />
          ) : pagedItems.length === 0 ? (
            <div className="py-20 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-full border border-zinc-200 dark:border-zinc-800 text-zinc-400 mx-auto flex items-center justify-center">
                <Film size={20} />
              </div>
              <p className="text-sm font-medium text-zinc-900 dark:text-white">
                {items.length === 0 ? 'Belum ada video tersimpan' : 'Tidak ada video yang cocok'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
                {pagedItems.map((it) => (
                  <VaultFeedCard
                    key={it.id}
                    item={it}
                    embeddedMode
                    onOpen={handleOpenCard}
                    onCategoryClick={(cat) =>
                      setCategoryFilter((prev) => (prev === cat ? 'all' : cat))
                    }
                  />
                ))}
              </div>

              {hasMoreItems && (
                <div ref={sentinelRef} className="pt-8 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    className="min-h-[44px] px-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors"
                  >
                    Muat lebih banyak ({filteredItems.length - visibleCount} lagi)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Fullscreen Media Viewer when clicking a video/image */}
        <AnimatePresence>
          {activeItem && (
            <VaultMediaViewer
              item={activeItem}
              initialSlideIndex={activeSlideIndex}
              canModify={canModify}
              isMuted={globalMuted}
              copiedId={copiedId}
              downloadingKey={downloadingKey}
              downloadedKey={downloadedKey}
              hasPrevItem={viewerQueueMeta.index > 0}
              hasNextItem={
                viewerQueueMeta.index >= 0 &&
                viewerQueueMeta.index < viewerQueueMeta.queue.length - 1
              }
              onPrevItem={handleViewerPrevItem}
              onNextItem={handleViewerNextItem}
              queueInfo={
                viewerQueueMeta.index >= 0
                  ? {
                      index: viewerQueueMeta.index,
                      total: viewerQueueMeta.queue.length,
                      mediaType: viewerQueueMeta.mediaType,
                    }
                  : undefined
              }
              onToggleMute={() => setGlobalMuted((m) => !m)}
              onClose={() => setActiveItem(null)}
              onCopy={handleCopy}
              onDownload={(media, label, slideIndex, btnKey) =>
                void handleDownloadMedia(media, label, slideIndex, btnKey)
              }
              onEdit={openEditSheet}
              onRequestDelete={(it) => setDeleteTarget(it)}
              onSlideChange={(idx) => setActiveSlideIndex(idx)}
            />
          )}
        </AnimatePresence>

        {/* Admin-only Add/Edit & Delete Sheets */}
        <AddEditBottomSheet
          open={isAddOpen && canModify}
          isEditing={Boolean(editingItem)}
          primaryUrlInput={primaryUrlInput}
          onPrimaryUrlChange={handlePrimaryUrlChange}
          onPrimaryUrlPaste={handlePrimaryUrlPaste}
          onPasteFromClipboard={() => void handleClipboardPasteIntoForm()}
          onExtractNow={() => void runExtractUrl(primaryUrlInput.trim(), true)}
          isExtracting={isExtracting}
          extractError={extractError}
          titleInput={titleInput}
          onTitleChange={setTitleInput}
          accountNameInput={resolvedAccount}
          onAccountNameChange={setResolvedAccount}
          captionInput={captionInput}
          onCaptionChange={setCaptionInput}
          categoryInput={categoryInput}
          onCategoryChange={setCategoryInput}
          availableCategories={availableCategories}
          previewMedia={previewMedia}
          onRemovePreviewSlide={handleRemovePreviewSlide}
          onMediaDimensions={handlePreviewMediaDimensions}
          showManualOptions={showManualOptions}
          onToggleManualOptions={() => setShowManualOptions((v) => !v)}
          manualImageUrlsInput={manualImageUrlsInput}
          onManualImageUrlsChange={setManualImageUrlsInput}
          isUploadingManual={isUploadingManual}
          isUploadingVideo={isUploadingVideo}
          onManualFileUpload={(e) => void handleManualFileUpload(e)}
          onManualVideoUpload={(e) => void handleManualVideoUpload(e)}
          fileInputRef={fileInputRef}
          videoFileInputRef={videoFileInputRef}
          formError={formError}
          autoSaveStatus={autoSaveStatus}
          isDuplicate={Boolean(duplicateItem)}
          onPreviewMediaReady={handlePreviewMediaReady}
          onClose={() => {
            setIsAddOpen(false);
            setEditingItem(null);
            setAutoSaveStatus('');
            setPreviewMediaReady(false);
          }}
          onSubmit={(e) => void handleSaveItem(e)}
        />

        <DuplicateLinkModal
          item={duplicateItem}
          onClose={() => setDuplicateItem(null)}
          onOpenExisting={(existing) => {
            setDuplicateItem(null);
            setIsAddOpen(false);
            setAutoSaveStatus('');
            setPreviewMediaReady(false);
            handleOpenCard(existing, 0);
          }}
        />

        <DeleteConfirmSheet
          open={Boolean(deleteTarget)}
          title="Hapus Video?"
          description="Video ini akan dihapus dari koleksi Anda. Tindakan ini tidak bisa dibatalkan."
          confirmLabel="Hapus"
          busy={isDeleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDeleteItem()}
        />

        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.16 }}
              className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[200040] rounded-full px-4 py-2.5 text-xs font-medium border pointer-events-none ${
                toastMessage.tone === 'ok'
                  ? 'bg-zinc-900 border-zinc-700 text-white'
                  : toastMessage.tone === 'warn'
                  ? 'bg-amber-950 border-amber-500/40 text-amber-200'
                  : 'bg-rose-950 border-rose-500/40 text-rose-200'
              }`}
            >
              {toastMessage.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Secret Lock Envelope Keyring Gate (ONLY after OTP & Google Admin login succeed)
  if (!publicMode && stage === 'unlocked' && firebaseAuthReady && isFirebaseMasterAdmin) {
    if (keyringStatus === 'idle' || keyringStatus === 'loading') {
      return (
        <div className="fixed inset-0 z-[200000] bg-black text-white flex flex-col items-center justify-center gap-3 px-6 text-center">
          <Loader2 className="w-7 h-7 text-[#1d9bf0] animate-spin" />
          <p className="text-sm text-zinc-400">Memeriksa kunci enkripsi brankas di Firestore...</p>
        </div>
      );
    }

    if (keyringStatus === 'error') {
      return (
        <div className="fixed inset-0 z-[200000] bg-black text-white flex items-center justify-center px-6">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-zinc-950 p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-500/15 text-rose-400 mx-auto flex items-center justify-center">
              <AlertCircle size={24} />
            </div>
            <h1 className="text-lg font-bold">Gagal Membaca Keyring</h1>
            <p className="text-xs text-zinc-400 leading-relaxed break-words">
              {keyringError || 'Tidak dapat memuat dokumen secret_lock_meta/vault_keyring.'}
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void loadKeyringFromFirestore()}
                className="min-h-[44px] px-5 rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw size={15} />
                <span>Coba lagi</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="min-h-[44px] px-5 rounded-xl border border-white/[0.14] text-zinc-300 hover:bg-white/[0.06] text-sm font-medium cursor-pointer"
              >
                Keluar
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (keyringStatus === 'missing') {
      return (
        <VaultSetupScreen
          onSetup={handleSetupKeyring}
          onComplete={() => setDekUnlocked(true)}
          onExit={() => void handleLogout()}
        />
      );
    }

    if (keyringStatus === 'ready' && keyring && !dekUnlocked) {
      return (
        <VaultUnlockScreen
          keyring={keyring}
          onUnlockPassword={handleUnlockWithPassword}
          onRecoverWithKey={handleRecoverWithKey}
          onExit={() => void handleLogout()}
        />
      );
    }
  }

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      className="fixed inset-0 z-[200000] bg-white dark:bg-[#0A0A0C] text-zinc-950 dark:text-white overflow-y-auto overflow-x-clip overscroll-contain touch-pan-y font-sans"
    >
      <div className="flex min-h-full w-full">
        {/* Left Main Content Area (maximized width, aligned to the left) */}
        <div className="flex-1 min-w-0 px-3 sm:px-5 pt-[max(0.9rem,env(safe-area-inset-top))] pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10">
          {/* Compact Left-Aligned Header */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-200/70 dark:border-zinc-800/70">
            <div className="flex items-center gap-2 min-w-0">
              {!publicMode && platformRoom !== 'all' && (
                <span
                  className={`inline-flex items-center justify-center w-7 h-7 rounded-xl shrink-0 ${
                    platformRoom === 'instagram'
                      ? 'bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white'
                      : platformRoom === 'x'
                      ? 'bg-black text-white border border-white/20'
                      : platformRoom === 'threads'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                      : 'bg-sky-600 text-white'
                  }`}
                >
                  <PlatformBrandIcon platform={platformRoom} className="w-4 h-4" />
                </span>
              )}
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white truncate">
                {publicMode || platformRoom === 'all'
                  ? 'Secret Lock'
                  : platformRoom === 'x'
                  ? 'X'
                  : platformRoom === 'instagram'
                  ? 'Instagram'
                  : platformRoom === 'threads'
                  ? 'Threads'
                  : 'Web Browser'}
              </h1>
              {items.length > 0 && (
                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  · {publicMode || platformRoom === 'all' ? items.length : filteredItems.length}
                </span>
              )}
            </div>
            {canModify && activeTab !== 'settings' && activeTab !== 'trash' && (
              <button
                type="button"
                onClick={openAddSheet}
                aria-label="Tambahkan Link"
                className="lg:hidden min-h-[36px] px-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors active:scale-95 cursor-pointer"
              >
                <Plus size={14} strokeWidth={2.3} />
                <span>Tambah</span>
              </button>
            )}
          </div>

          {/* Dedicated Platform Rooms Switcher (X, Instagram, Threads, Web Browser) */}
          {!publicMode && (activeTab === 'home' || activeTab === 'search') && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-3 pb-1 -mx-3 px-3 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  { id: 'all' as const, label: 'Semua', count: platformCounts.all },
                  { id: 'x' as const, label: 'X', count: platformCounts.x },
                  { id: 'instagram' as const, label: 'Instagram', count: platformCounts.instagram },
                  { id: 'threads' as const, label: 'Threads', count: platformCounts.threads },
                  { id: 'website' as const, label: 'Browser', count: platformCounts.website },
                ] as const
              ).map(({ id, label, count }) => {
                const active = platformRoom === id;
                const activeClass =
                  id === 'instagram'
                    ? 'bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white border-transparent'
                    : id === 'x'
                    ? 'bg-black text-white border-[#1d9bf0]/70'
                    : id === 'threads'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                    : id === 'website'
                    ? 'bg-sky-600 text-white border-transparent'
                    : 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setPlatformRoom(id);
                      setCategoryFilter('all');
                      setVisibleCount(PAGE_SIZE);
                      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`shrink-0 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      active
                        ? activeClass
                        : 'bg-zinc-50/90 dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    {id !== 'all' && <PlatformBrandIcon platform={id} className="w-3.5 h-3.5 shrink-0" />}
                    <span>{label}</span>
                    <span
                      className={`text-[10px] tabular-nums px-1.5 py-[1px] rounded-full ${
                        active
                          ? 'bg-white/20 text-current'
                          : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact Performance Timing Readout (PBKDF2 / Firestore / Decrypt / Media) */}
          {!publicMode &&
            (perfMetrics.pbkdf2Ms !== null ||
              perfMetrics.firestoreMs !== null ||
              perfMetrics.decryptMs !== null ||
              perfMetrics.mediaMs !== null) && (
              <div
                aria-label="Statistik waktu muat Secret Lock"
                className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 px-2.5 py-1.5 rounded-xl bg-zinc-100/70 dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.08] text-[10.5px] font-mono tabular-nums text-zinc-600 dark:text-zinc-400"
              >
                {perfMetrics.pbkdf2Ms !== null && (
                  <span>PBKDF2: <strong className="text-zinc-900 dark:text-zinc-200">{perfMetrics.pbkdf2Ms} ms</strong></span>
                )}
                {perfMetrics.firestoreMs !== null && (
                  <span>Firestore: <strong className="text-zinc-900 dark:text-zinc-200">{perfMetrics.firestoreMs} ms</strong></span>
                )}
                {perfMetrics.decryptMs !== null && (
                  <span>
                    Dekripsi: <strong className="text-zinc-900 dark:text-zinc-200">{perfMetrics.decryptMs} ms</strong>
                    {totalEncryptedCount > 0 ? ` (${items.length}/${totalEncryptedCount})` : ''}
                  </span>
                )}
                {perfMetrics.mediaMs !== null && (
                  <span>
                    Media{perfMetrics.mediaKind ? ` (${perfMetrics.mediaKind})` : ''}:{' '}
                    <strong className="text-zinc-900 dark:text-zinc-200">{perfMetrics.mediaMs} ms</strong>
                  </span>
                )}
              </div>
            )}

        {/* Weak-Network Auto-Retry Banner */}
        <AnimatePresence>
          {isWeakNetwork && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <WifiOff size={15} className="shrink-0" />
                <span className="truncate">Koneksi lemah, mencoba lagi</span>
              </div>
              <button
                type="button"
                disabled={isRetryingLoad}
                onClick={() => void fetchItemsFromBackend(true)}
                className="shrink-0 inline-flex items-center gap-1 font-semibold cursor-pointer"
              >
                <RefreshCw size={13} className={isRetryingLoad ? 'animate-spin' : ''} />
                <span>Coba</span>
              </button>
            </motion.div>
          )}
          {syncWarning && !publicMode && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle size={15} className="shrink-0" />
                <span className="break-words">{syncWarning}</span>
              </div>
              <button
                type="button"
                disabled={isRetryingLoad}
                onClick={() => void fetchItemsFromBackend(true)}
                className="shrink-0 inline-flex items-center gap-1 font-semibold cursor-pointer"
              >
                <RefreshCw size={13} className={isRetryingLoad ? 'animate-spin' : ''} />
                <span>Sinkron</span>
              </button>
            </motion.div>
          )}
          {undecryptableDocs.length > 0 && !publicMode && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="mt-4 flex items-start gap-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/35 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-semibold">
                  {undecryptableDocs.length} dokumen tidak dapat didekripsi (data tetap aman & tidak dihapus).
                </p>
                <p className="text-rose-700/80 dark:text-rose-300/80 break-words">
                  ID: {undecryptableDocs.map((d) => d.id).join(', ')}
                </p>
              </div>
            </motion.div>
          )}
          {legacyDocs.length > 0 && !publicMode && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-500/35 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-200"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <History size={15} className="shrink-0" />
                <span>
                  {legacyDocs.length} dokumen format lama (encV 1/2) tetap utuh di Firestore dan tidak dihapus.
                </span>
              </div>
              {dekUnlocked && (
                <button
                  type="button"
                  disabled={isMigratingLegacyDocs}
                  onClick={() => void handleMigrateFirestoreLegacyDocs()}
                  className="shrink-0 rounded-full bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white px-3.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isMigratingLegacyDocs && <Loader2 size={12} className="animate-spin" />}
                  <span>Migrasi ke encV 3</span>
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Category Filter Chips (matching Video menu) */}
        {activeTab === 'home' && availableCategories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-3 -mx-3 px-3 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`shrink-0 min-h-[38px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                  : 'bg-zinc-50/90 dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200/70 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              Semua
            </button>
            {availableCategories.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(active ? 'all' : cat)}
                  className={`shrink-0 min-h-[38px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                      : 'bg-zinc-50/90 dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200/70 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        {/* Search & Filter Panel (matching Video menu) */}
        {activeTab === 'search' && (
          <div className="py-4 space-y-3 border-b border-zinc-200/70 dark:border-zinc-800/70 mb-6">
            <div className="relative max-w-lg">
              <Search
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari akun, caption, judul, atau kategori..."
                autoFocus
                className="w-full min-h-[44px] rounded-xl border border-zinc-200/80 dark:border-zinc-800 focus:border-zinc-500 dark:focus:border-zinc-500 bg-zinc-50 dark:bg-[#121214] pl-10 pr-10 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition-colors"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  { id: 'all', label: 'Semua', Icon: LayoutGrid },
                  { id: 'video', label: 'Video', Icon: Film },
                  { id: 'image', label: 'Gambar', Icon: ImageIcon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = mediaTypeFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMediaTypeFilter(id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                        : 'border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {availableCategories.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`shrink-0 min-h-[34px] px-3.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    categoryFilter === 'all'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                      : 'border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Semua kategori
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(categoryFilter === cat ? 'all' : cat)}
                    className={`shrink-0 min-h-[34px] px-3.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent'
                        : 'border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main Content Area */}
        <main className="pt-2">
          {/* BERANDA & CARI share exact Video menu grid & cards */}
          {(activeTab === 'home' || activeTab === 'search') && (
            <>
              {!publicMode && !firebaseAuthReady ? (
                <div className="px-6 py-20 text-center space-y-3 max-w-md mx-auto">
                  <Loader2 className="w-7 h-7 text-[#1d9bf0] animate-spin mx-auto" />
                  <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                    Memeriksa sesi login Google...
                  </p>
                </div>
              ) : isLoadingItems && items.length === 0 ? (
                <VaultFeedSkeleton embeddedMode preserveOriginalRatio={!publicMode} />
              ) : !publicMode && loadError && items.length === 0 ? (
                <div className="px-6 py-20 text-center space-y-4 max-w-md mx-auto">
                  <div className="w-12 h-12 rounded-full bg-rose-500/15 text-rose-500 mx-auto flex items-center justify-center">
                    {loadError.code === 'FIRESTORE_AUTH_REQUIRED' ? (
                      <ShieldCheck size={24} />
                    ) : (
                      <AlertCircle size={24} />
                    )}
                  </div>
                  <h2 className="text-[17px] font-bold text-zinc-950 dark:text-white">
                    {loadError.code === 'FIRESTORE_AUTH_REQUIRED'
                      ? 'Login Google Admin'
                      : 'Gagal memuat'}
                  </h2>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed break-words">
                    {loadError.message}
                  </p>
                  {loadError.code === 'FIRESTORE_AUTH_REQUIRED' && firebaseUser?.email && !isFirebaseMasterAdmin && (
                    <p className="text-xs text-amber-500 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2">
                      Saat ini browser masuk sebagai <span className="font-semibold">{firebaseUser.email}</span>. Silakan ganti ke akun Google Admin Anda.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    {!isFirebaseMasterAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleGoogleAdminVerify(true)}
                          disabled={isGoogleAuthBusy}
                          className="inline-flex items-center gap-2 min-h-[44px] px-6 rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                        >
                          {isGoogleAuthBusy ? (
                            <Loader2 size={16} className="animate-spin" />
                          ) : (
                            <ShieldCheck size={16} />
                          )}
                          <span>
                            {isGoogleAuthBusy
                              ? 'Memverifikasi...'
                              : firebaseUser?.email
                              ? 'Ganti Akun Google'
                              : 'Masuk dengan Google Admin'}
                          </span>
                        </button>
                      </>
                    )}
                    {loadError.code !== 'FIRESTORE_AUTH_REQUIRED' && (
                      <button
                        type="button"
                        onClick={() => void fetchItemsFromBackend(true)}
                        disabled={isRetryingLoad}
                        className="inline-flex items-center gap-2 min-h-[44px] px-6 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-semibold cursor-pointer"
                      >
                        <RefreshCw size={16} className={isRetryingLoad ? 'animate-spin' : ''} />
                        <span>Coba lagi</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : pagedItems.length === 0 ? (
                <div className="py-20 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-full border border-zinc-200 dark:border-zinc-800 text-zinc-400 mx-auto flex items-center justify-center">
                    <Film size={20} />
                  </div>
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    {items.length === 0
                      ? publicMode
                        ? 'Belum ada video tersimpan'
                        : 'Belum ada link'
                      : 'Tidak ada link yang cocok'}
                  </p>
                  {canModify && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Tekan tombol Tambah Media di atas untuk menyimpan link atau file baru.
                    </p>
                  )}
                </div>
              ) : (
                <>
                  {/* Story Section (Top 4 most clicked/watched items on Beranda) */}
                  {activeTab === 'home' &&
                    storyItems.length > 0 &&
                    !searchTerm.trim() &&
                    categoryFilter === 'all' &&
                    (publicMode || platformRoom === 'all') && (
                      <section
                        aria-label="Story - paling sering dibuka"
                        className="mb-6 pb-5 border-b border-zinc-200/70 dark:border-white/[0.08]"
                      >
                        <div className="flex items-center justify-between gap-3 mb-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-[#1d9bf0]/12 border border-[#1d9bf0]/25 text-[#1d9bf0] flex items-center justify-center shrink-0">
                              <History size={15} />
                            </div>
                            <div className="min-w-0">
                              <h2 className="text-[14px] font-bold text-zinc-950 dark:text-white leading-tight truncate">
                                Story
                              </h2>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-tight truncate">
                                Paling sering dibuka
                              </p>
                            </div>
                          </div>
                          {!publicMode && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('history')}
                              className="shrink-0 text-[11.5px] font-semibold text-[#1d9bf0] hover:underline cursor-pointer"
                            >
                              Lihat semua ({allHistoryItems.length})
                            </button>
                          )}
                        </div>
                        <div
                          className={
                            publicMode
                              ? 'grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5'
                              : 'columns-2 sm:columns-3 lg:columns-4 gap-2.5 sm:gap-3'
                          }
                        >
                          {storyItems.map(({ item: sItem, count }) => (
                            <VaultFeedCard
                              key={`story_${sItem.id}`}
                              item={sItem}
                              embeddedMode
                              preserveOriginalRatio={!publicMode}
                              size={!publicMode ? 'small' : 'default'}
                              platformTheme={publicMode ? 'all' : platformRoom}
                              showPlatformBadge={!publicMode}
                              viewCount={count}
                              priority
                              onOpen={handleOpenCard}
                              onCategoryClick={(cat) =>
                                setCategoryFilter((prev) => (prev === cat ? 'all' : cat))
                              }
                            />
                          ))}
                        </div>
                      </section>
                    )}

                  <div
                    className={
                      publicMode
                        ? 'grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6'
                        : platformRoom === 'threads'
                        ? 'columns-1 sm:columns-2 lg:columns-3 gap-4'
                        : platformRoom === 'website'
                        ? 'columns-1 sm:columns-2 lg:columns-3 gap-3.5'
                        : 'columns-2 sm:columns-3 lg:columns-4 gap-2.5 sm:gap-3'
                    }
                  >
                    {pagedItems.map((it, idx) => (
                      <VaultFeedCard
                        key={it.id}
                        item={it}
                        embeddedMode
                        preserveOriginalRatio={!publicMode}
                        size={!publicMode ? 'small' : 'default'}
                        platformTheme={publicMode ? 'all' : platformRoom}
                        showPlatformBadge={!publicMode && platformRoom === 'all'}
                        priority={idx < 8}
                        onOpen={handleOpenCard}
                        onCategoryClick={(cat) =>
                          setCategoryFilter((prev) => (prev === cat ? 'all' : cat))
                        }
                      />
                    ))}
                  </div>

                  {(hasMoreItems || (!publicMode && remainingEncryptedCount > 0)) && (
                    <div ref={sentinelRef} className="pt-8 flex justify-center">
                      <button
                        type="button"
                        disabled={isDecryptingMore}
                        onClick={() => {
                          if (hasMoreItems) {
                            setVisibleCount((prev) => prev + PAGE_SIZE);
                          } else if (!publicMode && remainingEncryptedCount > 0) {
                            void decryptNextActiveBatch(false);
                          }
                        }}
                        className="min-h-[44px] px-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-60 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors inline-flex items-center gap-2"
                      >
                        {isDecryptingMore && <Loader2 size={14} className="animate-spin" />}
                        <span>
                          Muat lebih banyak (
                          {Math.max(0, filteredItems.length - visibleCount) +
                            (!publicMode ? remainingEncryptedCount : 0)}{' '}
                          lagi)
                        </span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB: HISTORY (Semua konten yang pernah diklik/dibuka) */}
          {activeTab === 'history' && (
            <div className="space-y-4 mt-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                    <History size={18} className="text-[#1d9bf0]" />
                    <span>History</span>
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Semua konten yang pernah kamu buka, diurutkan dari yang paling sering ditonton.
                  </p>
                </div>
                {allHistoryItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearViewHistory}
                    className="shrink-0 min-h-[36px] px-3 rounded-xl border border-zinc-200/80 dark:border-white/[0.14] hover:border-rose-500/40 hover:bg-rose-500/10 text-zinc-600 dark:text-zinc-300 hover:text-rose-500 dark:hover:text-rose-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Hapus Riwayat</span>
                  </button>
                )}
              </div>

              {allHistoryItems.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/70 dark:bg-[#111113] py-16 text-center space-y-2">
                  <History size={24} className="mx-auto text-zinc-400" />
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    Belum ada riwayat tontonan
                  </p>
                  <p className="text-xs text-zinc-500">
                    Konten yang kamu buka akan otomatis tercatat di sini.
                  </p>
                </div>
              ) : (
                <div
                  className={
                    publicMode
                      ? 'grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5'
                      : 'columns-2 sm:columns-3 lg:columns-4 gap-2.5 sm:gap-3'
                  }
                >
                  {allHistoryItems.map(({ item: hItem, count }) => (
                    <VaultFeedCard
                      key={`history_${hItem.id}`}
                      item={hItem}
                      embeddedMode
                      preserveOriginalRatio={!publicMode}
                      size={!publicMode ? 'small' : 'default'}
                      platformTheme={publicMode ? 'all' : 'all'}
                      showPlatformBadge={!publicMode}
                      viewCount={count}
                      onOpen={handleOpenCard}
                      onCategoryClick={(cat) => {
                        setCategoryFilter(cat);
                        setActiveTab('home');
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TEMPAT SAMPAH (SOFT DELETE) */}
          {activeTab === 'trash' && (
            <div className="space-y-4 mt-4 max-w-3xl">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-zinc-950 dark:text-white">Tempat Sampah</h2>
                  <p className="text-xs text-zinc-500">
                    Link yang dihapus tetap tersimpan di Firestore (soft delete) dan bisa dipulihkan kapan saja.
                  </p>
                </div>
                <span className="text-xs font-semibold tabular-nums text-zinc-500">
                  {trashItems.length} item
                </span>
              </div>

              {trashItems.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/70 dark:bg-[#111113] py-16 text-center space-y-2">
                  <Trash2 size={22} className="mx-auto text-zinc-400" />
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    Tempat sampah kosong
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 rounded-2xl border border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/70 dark:bg-[#111113] overflow-hidden">
                  {trashItems.map((entry) => (
                    <div
                      key={entry.item.id}
                      className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                          {entry.item.title || entry.item.accountName || entry.item.sourceUrl || entry.item.id}
                        </p>
                        <p className="text-xs text-zinc-500 truncate">
                          {entry.item.sourceUrl || entry.item.hostname || '-'}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Dihapus: {formatShortDateTime(entry.meta.deletedAt)} · rev #{entry.meta.revision}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isRestoringId === entry.item.id}
                          onClick={() => void handleRestoreTrashItem(entry.item.id)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {isRestoringId === entry.item.id ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <RotateCcw size={14} />
                          )}
                          <span>Pulihkan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPermanentDeleteTarget(entry)}
                          className="min-h-[38px] px-3 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span className="hidden sm:inline">Hapus Permanen</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: PENGATURAN */}
          {activeTab === 'settings' && (
            <div className="max-w-2xl space-y-5 mt-4">
              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 rounded-2xl border border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/70 dark:bg-[#111113] overflow-hidden">
                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Status Enkripsi Envelope
                    </p>
                    <p className="text-xs text-zinc-500 mt-0.5 break-all">
                      {keyring
                        ? `keyVersion #${keyring.keyVersion} · PBKDF2 ${keyring.iterations.toLocaleString('id-ID')} iterasi · ID: ${keyring.dekFingerprint.slice(0, 16)}…`
                        : 'Aktif'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-lg font-bold tabular-nums text-[#1d9bf0]">{items.length}</span>
                    <p className="text-[11px] text-zinc-500">{trashItems.length} di sampah</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowChangePassword(true)}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center gap-3 text-left hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <Lock size={20} className="text-[#1d9bf0]" />
                  <div>
                    <p className="text-sm font-medium text-zinc-950 dark:text-white">
                      Ganti Password Brankas
                    </p>
                    <p className="text-xs text-zinc-500">
                      Bungkus ulang DEK saja tanpa mengenkripsi ulang data link
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isRotatingRecoveryKey}
                  onClick={() => void handleRotateRecoveryKey()}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center justify-between text-left hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <KeyRound size={20} className="text-amber-500" />
                    <div>
                      <p className="text-sm font-medium text-zinc-950 dark:text-white">
                        Buat Ulang Recovery Key
                      </p>
                      <p className="text-xs text-zinc-500">
                        Mengganti kode pemulihan lama untuk lupa password
                      </p>
                    </div>
                  </div>
                  {isRotatingRecoveryKey && <Loader2 size={18} className="animate-spin" />}
                </button>

                <button
                  type="button"
                  disabled={isExportingBackup}
                  onClick={() => void handleExportBackup()}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center justify-between text-left hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Download size={20} className="text-emerald-500" />
                    <div>
                      <p className="text-sm font-medium text-zinc-950 dark:text-white">
                        Ekspor Cadangan (JSON Terenkripsi)
                      </p>
                      <p className="text-xs text-zinc-500">
                        Berisi ciphertext & keyring terbungkus (tanpa plaintext)
                      </p>
                    </div>
                  </div>
                  {isExportingBackup && <Loader2 size={18} className="animate-spin" />}
                </button>

                <button
                  type="button"
                  onClick={() => setShowImportBackup(true)}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center gap-3 text-left hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <Upload size={20} className="text-sky-500" />
                  <div>
                    <p className="text-sm font-medium text-zinc-950 dark:text-white">
                      Impor Cadangan (JSON Terenkripsi)
                    </p>
                    <p className="text-xs text-zinc-500">
                      Arsipkan versi lama sebelum memperbarui dokumen
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isGeneratingBackupCodes}
                  onClick={() => void handleGenerateBackupCodes()}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center justify-between text-left hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <ShieldCheck size={20} className="text-[#1d9bf0]" />
                    <div>
                      <p className="text-sm font-medium text-zinc-950 dark:text-white">
                        Buat 8 Kode Cadangan OTP
                      </p>
                      <p className="text-xs text-zinc-500">
                        Tersisa {remainingBackupCodes} kode cadangan
                      </p>
                    </div>
                  </div>
                  {isGeneratingBackupCodes && <Loader2 size={18} className="animate-spin" />}
                </button>

                {(legacyVaultMeta?.hasLegacyVault ||
                  legacyVaultMeta?.hasLocalBlob ||
                  (legacyVaultMeta?.localMirrorCount || 0) > 0 ||
                  localLegacySnapshot.hasBlobEnvelope ||
                  localLegacySnapshot.hasLinksEnvelope ||
                  localLegacySnapshot.encryptedMirrorCount > 0 ||
                  legacyDocs.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalLegacySnapshot(inspectLocalLegacyArchives());
                      setLegacyRestoreError('');
                      setLegacyRecoverySummary('');
                      setShowLegacyRestoreModal(true);
                    }}
                    className="w-full px-5 py-4 min-h-[60px] flex items-center justify-between text-left hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <History size={20} className="text-zinc-500 dark:text-zinc-300" />
                      <div>
                        <p className="text-sm font-medium text-zinc-950 dark:text-white">
                          Pulihkan Arsip Lama
                        </p>
                        <p className="text-xs text-zinc-500">
                          Cek arsip server, browser lokal, dan Firestore encV 1/2
                        </p>
                      </div>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  disabled={items.length === 0}
                  onClick={() => setConfirmReset(true)}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center gap-3 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Trash2 size={20} />
                  <div>
                    <p className="text-sm font-medium">Pindahkan Semua ke Tempat Sampah</p>
                    <p className="text-xs text-rose-500/80 dark:text-rose-400/70">
                      Soft delete — tetap bisa dipulihkan
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void fetchItemsFromBackend(true)}
                  disabled={isRetryingLoad}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center gap-3 text-left hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <RefreshCw
                    size={20}
                    className={`text-zinc-500 dark:text-zinc-300 ${isRetryingLoad ? 'animate-spin' : ''}`}
                  />
                  <span className="text-sm font-medium text-zinc-950 dark:text-white">
                    Segarkan Data
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full px-5 py-4 min-h-[60px] flex items-center gap-3 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <LogOut size={20} />
                  <span className="text-sm font-medium">Keluar</span>
                </button>
              </div>

              {/* Keyring Change History */}
              <div className="rounded-2xl border border-zinc-200/70 dark:border-zinc-800/70 bg-zinc-50/70 dark:bg-[#111113] overflow-hidden">
                <div className="px-5 py-3 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center gap-2">
                  <History size={16} className="text-[#1d9bf0]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Riwayat Perubahan Kunci
                  </h3>
                </div>
                <KeyringHistoryList entries={keyringHistory} />
              </div>
            </div>
          )}
        </main>
        </div>

        {/* Sticky Right Navigation Rail (Desktop: stays completely fixed while content scrolls) */}
        <aside
          aria-label="Navigasi Secret Lock"
          className="hidden lg:flex lg:flex-col justify-between sticky top-0 h-[100dvh] w-[190px] xl:w-[214px] shrink-0 border-l border-zinc-200/60 dark:border-white/[0.08] bg-white/75 dark:bg-[#0A0A0E]/65 backdrop-blur-2xl px-3 py-5"
        >
          <div className="space-y-4">
            <div className="px-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Navigasi
              </p>
            </div>

            <nav className="flex flex-col gap-1">
              {(
                [
                  { id: 'home' as const, label: 'Beranda', Icon: Home },
                  { id: 'search' as const, label: 'Cari', Icon: Search },
                  { id: 'history' as const, label: 'History', Icon: History },
                  { id: 'trash' as const, label: 'Sampah', Icon: Trash2 },
                  { id: 'settings' as const, label: 'Pengaturan', Icon: Settings },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      if (id === 'home' && activeTab === 'home') {
                        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    aria-label={label}
                    aria-pressed={active}
                    className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 text-[13px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                        : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Icon size={17} />
                      <span className="truncate">{label}</span>
                    </span>
                    {id === 'trash' && trashItems.length > 0 && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                          active
                            ? 'bg-white/20 dark:bg-zinc-900/15 text-current'
                            : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {trashItems.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {canModify && (
              <button
                type="button"
                onClick={openAddSheet}
                aria-label="Tambahkan Link"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer"
              >
                <Plus size={17} strokeWidth={2.3} />
                <span>Tambahkan Link</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Keluar"
            className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200/80 dark:border-zinc-800 hover:bg-rose-500/10 hover:border-rose-500/35 text-zinc-700 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-300 text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut size={16} />
            <span>Keluar</span>
          </button>
        </aside>
      </div>

      {/* Fixed Bottom Navigation Bar (Mobile & Tablet) */}
      <nav
        aria-label="Navigasi mobile Secret Lock"
        className="lg:hidden fixed inset-x-0 bottom-0 z-[200005] border-t border-zinc-200/60 dark:border-white/[0.10] bg-white/78 dark:bg-[#0A0A0E]/68 backdrop-blur-2xl px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-around gap-0.5">
          {(
            [
              { id: 'home' as const, label: 'Beranda', Icon: Home },
              { id: 'search' as const, label: 'Cari', Icon: Search },
              { id: 'history' as const, label: 'History', Icon: History },
              { id: 'trash' as const, label: 'Sampah', Icon: Trash2 },
              { id: 'settings' as const, label: 'Atur', Icon: Settings },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  if (id === 'home' && activeTab === 'home') {
                    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
                aria-label={label}
                aria-pressed={active}
                className={`relative flex-1 min-w-0 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/[0.08]'
                    : 'text-zinc-500'
                }`}
              >
                <Icon size={17} />
                <span className="truncate">{label}</span>
                {id === 'trash' && trashItems.length > 0 && (
                  <span className="absolute top-0.5 right-2 text-[9px] font-bold px-1 rounded-full bg-rose-500 text-white tabular-nums">
                    {trashItems.length}
                  </span>
                )}
              </button>
            );
          })}
          {canModify && (
            <button
              type="button"
              onClick={openAddSheet}
              aria-label="Tambahkan Link"
              className="flex-1 min-w-0 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-[#1d9bf0] cursor-pointer"
            >
              <Plus size={18} strokeWidth={2.4} />
              <span className="truncate">Tambah</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Keluar"
            className="flex-1 min-w-0 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-rose-500 dark:text-rose-400 cursor-pointer"
          >
            <LogOut size={17} />
            <span className="truncate">Keluar</span>
          </button>
        </div>
      </nav>

      {/* Fullscreen X-Style Media Viewer */}
      <AnimatePresence>
        {activeItem && (
          <VaultMediaViewer
            item={activeItem}
            initialSlideIndex={activeSlideIndex}
            allItems={!publicMode ? items : undefined}
            onSelectItem={!publicMode ? handleOpenCard : undefined}
            activeTab={activeTab}
            trashCount={trashItems.length}
            onNavigateTab={
              !publicMode
                ? (tab) => {
                    setActiveItem(null);
                    setActiveTab(tab);
                  }
                : undefined
            }
            onAddLink={
              !publicMode && canModify
                ? () => {
                    openAddSheet();
                  }
                : undefined
            }
            onLogout={
              !publicMode
                ? () => {
                    setActiveItem(null);
                    void handleLogout();
                  }
                : undefined
            }
            canModify={canModify}
            isMuted={globalMuted}
            copiedId={copiedId}
            downloadingKey={downloadingKey}
            downloadedKey={downloadedKey}
            hasPrevItem={viewerQueueMeta.index > 0}
            hasNextItem={
              viewerQueueMeta.index >= 0 &&
              viewerQueueMeta.index < viewerQueueMeta.queue.length - 1
            }
            onPrevItem={handleViewerPrevItem}
            onNextItem={handleViewerNextItem}
            queueInfo={
              viewerQueueMeta.index >= 0
                ? {
                    index: viewerQueueMeta.index,
                    total: viewerQueueMeta.queue.length,
                    mediaType: viewerQueueMeta.mediaType,
                  }
                : undefined
            }
            onToggleMute={() => setGlobalMuted((m) => !m)}
            onClose={() => setActiveItem(null)}
            onCopy={handleCopy}
            onDownload={(media, label, slideIndex, btnKey) =>
              void handleDownloadMedia(media, label, slideIndex, btnKey)
            }
            onEdit={openEditSheet}
            onRequestDelete={(it) => setDeleteTarget(it)}
            onOpenHistory={(it) => void handleOpenItemHistory(it)}
            onSlideChange={(idx) => setActiveSlideIndex(idx)}
            decryptTimeMs={perfMetrics.decryptMs}
            onMediaLoadTime={(ms, kind) =>
              setPerfMetrics((prev) => ({ ...prev, mediaMs: ms, mediaKind: kind }))
            }
          />
        )}
      </AnimatePresence>

      {/* Add / Edit Bottom Sheet */}
      <AddEditBottomSheet
        open={isAddOpen && canModify}
        isEditing={Boolean(editingItem)}
        floatingOverViewer={Boolean(activeItem && !editingItem)}
        primaryUrlInput={primaryUrlInput}
        onPrimaryUrlChange={handlePrimaryUrlChange}
        onPrimaryUrlPaste={handlePrimaryUrlPaste}
        onPasteFromClipboard={() => void handleClipboardPasteIntoForm()}
        onExtractNow={() => void runExtractUrl(primaryUrlInput.trim(), true)}
        isExtracting={isExtracting}
        extractError={extractError}
        titleInput={titleInput}
        onTitleChange={setTitleInput}
        accountNameInput={resolvedAccount}
        onAccountNameChange={setResolvedAccount}
        captionInput={captionInput}
        onCaptionChange={setCaptionInput}
        categoryInput={categoryInput}
        onCategoryChange={setCategoryInput}
        availableCategories={availableCategories}
        previewMedia={previewMedia}
        onRemovePreviewSlide={handleRemovePreviewSlide}
        onMediaDimensions={handlePreviewMediaDimensions}
        showManualOptions={showManualOptions}
        onToggleManualOptions={() => setShowManualOptions((v) => !v)}
        manualImageUrlsInput={manualImageUrlsInput}
        onManualImageUrlsChange={setManualImageUrlsInput}
        isUploadingManual={isUploadingManual}
        isUploadingVideo={isUploadingVideo}
        onManualFileUpload={(e) => void handleManualFileUpload(e)}
        onManualVideoUpload={(e) => void handleManualVideoUpload(e)}
        fileInputRef={fileInputRef}
        videoFileInputRef={videoFileInputRef}
        formError={formError}
        autoSaveStatus={autoSaveStatus}
        isDuplicate={Boolean(duplicateItem)}
        onPreviewMediaReady={handlePreviewMediaReady}
        onClose={() => {
          setIsAddOpen(false);
          setEditingItem(null);
          setAutoSaveStatus('');
          setPreviewMediaReady(false);
        }}
        onSubmit={(e) => void handleSaveItem(e)}
      />

      {/* Duplicate Link Alert Shape */}
      <DuplicateLinkModal
        item={duplicateItem}
        onClose={() => setDuplicateItem(null)}
        onOpenExisting={(existing) => {
          setDuplicateItem(null);
          setIsAddOpen(false);
          setAutoSaveStatus('');
          setPreviewMediaReady(false);
          handleOpenCard(existing, 0);
        }}
      />

      {/* Delete Single Item Confirmation Bottom Sheet (Soft Delete) */}
      <DeleteConfirmSheet
        open={Boolean(deleteTarget)}
        title="Pindahkan ke Tempat Sampah?"
        description="Item ini akan ditandai terhapus (soft delete) dan tetap bisa dipulihkan dari tab Sampah."
        confirmLabel="Pindahkan"
        busy={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDeleteItem()}
      />

      {/* Permanent Delete from Trash Confirmation */}
      <DeleteConfirmSheet
        open={Boolean(permanentDeleteTarget)}
        title="Hapus Permanen dari Sampah?"
        description="Dokumen utama akan dihapus dari daftar (snapshot versi terakhir tetap diarsipkan)."
        confirmLabel="Hapus Permanen"
        busy={isDeleting}
        onCancel={() => setPermanentDeleteTarget(null)}
        onConfirm={() => void handleConfirmPermanentDelete()}
      />

      {/* Move All Active Items to Trash Confirmation */}
      <DeleteConfirmSheet
        open={confirmReset}
        title="Pindahkan Semua ke Sampah?"
        description="Seluruh link aktif akan dipindahkan ke Tempat Sampah (soft delete) dan masih bisa dipulihkan."
        confirmLabel="Pindahkan Semua"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => void handleResetVault()}
      />

      {/* Envelope Encryption Modals */}
      <ChangePasswordModal
        open={showChangePassword}
        onClose={() => setShowChangePassword(false)}
        onSubmit={handleChangeVaultPassword}
      />
      <RecoveryKeyModal
        recoveryKey={freshRecoveryKey}
        onClose={() => setFreshRecoveryKey(null)}
      />
      <ImportBackupModal
        open={showImportBackup}
        activeKeyring={keyring}
        onClose={() => setShowImportBackup(false)}
        onImport={handleImportBackup}
      />
      <ItemHistoryModal
        open={Boolean(historyTarget)}
        title={historyTarget?.title || ''}
        history={itemHistory}
        versions={itemVersions}
        loading={loadingItemHistory}
        onRestoreVersion={handleRestoreVersionSnapshot}
        onClose={() => setHistoryTarget(null)}
      />

      {/* Backup Codes Modal */}
      <AnimatePresence>
        {freshBackupCodes && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setFreshBackupCodes(null)}
            className="fixed inset-0 z-[200030] bg-black/85 flex items-end sm:items-center justify-center"
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-zinc-950 border-t sm:border border-white/[0.12] rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[17px] font-bold text-white">8 Kode Cadangan</h3>
                <button
                  type="button"
                  onClick={() => setFreshBackupCodes(null)}
                  className="w-10 h-10 rounded-full hover:bg-white/10 text-zinc-400 flex items-center justify-center cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
              <p className="text-xs text-zinc-400">
                Simpan kode ini sekarang. Hanya ditampilkan satu kali.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {freshBackupCodes.map((code) => (
                  <div
                    key={code}
                    className="rounded-xl border border-white/[0.1] bg-black py-2.5 text-center font-mono text-sm font-semibold select-all"
                  >
                    {code}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(freshBackupCodes.join('\n')).then(() => {
                      setCopiedBackupAll(true);
                      window.setTimeout(() => setCopiedBackupAll(false), 1800);
                    });
                  }}
                  className="flex-1 min-h-[48px] rounded-full bg-[#1d9bf0] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedBackupAll ? <Check size={16} /> : <Copy size={16} />}
                  <span>{copiedBackupAll ? 'Tersalin' : 'Salin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([`${freshBackupCodes.join('\n')}\n`], {
                      type: 'text/plain;charset=utf-8',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'secret-lock-backup-codes.txt';
                    a.click();
                    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
                  }}
                  className="flex-1 min-h-[48px] rounded-full border border-white/[0.16] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download size={16} />
                  <span>Unduh</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Legacy Encrypted Vault Restore Bottom Sheet */}
      <AnimatePresence>
        {showLegacyRestoreModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setShowLegacyRestoreModal(false)}
            className="fixed inset-0 z-[200030] bg-black/85 flex items-end sm:items-center justify-center"
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-zinc-950 border-t sm:border border-white/[0.12] rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[17px] font-bold text-white">Pulihkan Arsip Lama</h3>
                <button
                  type="button"
                  onClick={() => setShowLegacyRestoreModal(false)}
                  className="w-10 h-10 rounded-full hover:bg-white/10 text-zinc-400 flex items-center justify-center cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Honest Detected Archive Sources */}
              <div className="rounded-xl border border-white/[0.1] bg-zinc-900/70 p-3 space-y-1.5 text-[11px]">
                <p className="font-semibold text-zinc-200">Sumber Arsip Terdeteksi</p>
                <div className="grid grid-cols-1 gap-1 text-zinc-400">
                  <div className="flex items-center justify-between gap-2">
                    <span>Arsip Server</span>
                    <span className={legacyVaultMeta?.hasLegacyVault ? 'text-emerald-300' : 'text-zinc-500'}>
                      {legacyVaultMeta?.hasLegacyVault
                        ? `Ada (revisi ${legacyVaultMeta.rev})`
                        : 'Tidak ditemukan'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Browser __sl_v1_blob</span>
                    <span className={localLegacySnapshot.hasBlobEnvelope ? 'text-emerald-300' : 'text-zinc-500'}>
                      {localLegacySnapshot.hasBlobEnvelope
                        ? `Ada (${Math.max(1, Math.round(localLegacySnapshot.blobBytes / 1024))} KB)`
                        : 'Tidak ada'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Browser __sl_v1_links</span>
                    <span className={localLegacySnapshot.hasLinksEnvelope ? 'text-emerald-300' : 'text-zinc-500'}>
                      {localLegacySnapshot.hasLinksEnvelope
                        ? `Ada (${Math.max(1, Math.round(localLegacySnapshot.linksBytes / 1024))} KB)`
                        : 'Tidak ada'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Mirror __sl_enc_items_v2</span>
                    <span className={localLegacySnapshot.encryptedMirrorCount > 0 ? 'text-sky-300' : 'text-zinc-500'}>
                      {localLegacySnapshot.encryptedMirrorCount > 0
                        ? `${localLegacySnapshot.encryptedMirrorCount} dokumen`
                        : 'Tidak ada'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Firestore encV 1/2</span>
                    <span className={legacyDocs.length > 0 ? 'text-sky-300' : 'text-zinc-500'}>
                      {legacyDocs.length > 0 ? `${legacyDocs.length} dokumen` : 'Tidak ada'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 1-click Automatic Recovery (mirror, Firestore encV 1/2, and current server keys) */}
              <button
                type="button"
                disabled={isRestoringLegacy}
                onClick={() => void handleAutoLegacyRestore()}
                className="w-full min-h-[44px] rounded-full border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 text-sky-200 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isRestoringLegacy && <Loader2 size={14} className="animate-spin" />}
                <span>Coba Pulihkan Otomatis (Server + Mirror + Firestore)</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                <div className="flex-1 h-px bg-white/[0.1]" />
                <span>atau gunakan sandi lama</span>
                <div className="flex-1 h-px bg-white/[0.1]" />
              </div>

              <form onSubmit={(e) => void handleLegacyRestore(e)} className="space-y-3">
                <input
                  type="text"
                  value={legacyOldUsername}
                  onChange={(e) => setLegacyOldUsername(e.target.value)}
                  placeholder="Username lama (opsional)"
                  className="w-full min-h-[48px] rounded-2xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none"
                />
                <input
                  type="password"
                  value={legacyPassphrase}
                  onChange={(e) => setLegacyPassphrase(e.target.value)}
                  placeholder="Sandi lama / hash / kunci asli"
                  className="w-full min-h-[48px] rounded-2xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none"
                />
                <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={legacyIncludeServerKeys}
                    onChange={(e) => setLegacyIncludeServerKeys(e.target.checked)}
                    className="rounded border-white/25 bg-black accent-[#1d9bf0]"
                  />
                  <span>Sertakan kombinasi kunci server saat ini</span>
                </label>

                {legacyRecoverySummary && (
                  <p className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200 leading-relaxed">
                    {legacyRecoverySummary}
                  </p>
                )}

                {legacyRestoreError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-3 py-2 space-y-1.5">
                    <p className="text-xs text-rose-200 leading-relaxed">{legacyRestoreError}</p>
                    {legacyBudgetExhausted && (
                      <p className="text-[11px] text-amber-200/90">
                        Catatan: Waktu pemindaian berakhir sebelum semua variasi sekunder selesai diuji.
                      </p>
                    )}
                  </div>
                )}

                {legacyDiagnostics && legacyDiagnostics.some((d) => d.present) && (
                  <div className="rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2 text-[11px] text-zinc-400 space-y-1">
                    <p className="font-medium text-zinc-300">Diagnostik Pemindaian</p>
                    {legacyDiagnostics
                      .filter((d) => d.present)
                      .map((d) => (
                        <div key={d.source} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-zinc-300">
                              {d.source === 'server'
                                ? 'Server'
                                : d.source === 'localBlob'
                                ? '__sl_v1_blob'
                                : '__sl_v1_links'}
                            </span>
                            <span className={d.matched ? 'text-emerald-300' : d.budgetExhausted ? 'text-amber-300' : 'text-zinc-400'}>
                              {d.matched
                                ? `Cocok (${d.matchedMode || 'ok'})`
                                : `${d.testedCount} uji${d.budgetExhausted ? ' (waktu habis)' : ' (tuntas)'}`}
                            </span>
                          </div>
                          {d.passesCompleted.length > 0 && (
                            <p className="text-[10px] text-zinc-500 truncate">
                              Tahap: {d.passesCompleted.join(', ')}
                            </p>
                          )}
                        </div>
                      ))}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isRestoringLegacy}
                  className="w-full min-h-[48px] rounded-full bg-[#1d9bf0] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isRestoringLegacy && <Loader2 size={16} className="animate-spin" />}
                  <span>Pulihkan dengan Kunci</span>
                </button>
                <p className="text-[11px] text-zinc-500 text-center">
                  Item yang berhasil dipulihkan langsung dienkripsi ulang ke format encV 3. Arsip lama tidak dihapus.
                </p>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtle Toast Notice */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={{ duration: 0.16 }}
            className={`fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[200040] rounded-full px-4 py-2.5 text-[13px] font-medium border shadow-xl pointer-events-none ${
              toastMessage.tone === 'ok'
                ? 'bg-zinc-900 border-[#1d9bf0]/40 text-white'
                : toastMessage.tone === 'warn'
                ? 'bg-amber-950 border-amber-500/40 text-amber-200'
                : 'bg-rose-950 border-rose-500/40 text-rose-200'
            }`}
          >
            {toastMessage.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
