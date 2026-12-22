import { useLanguage } from '../contexts/LanguageContext';
import { useState, useEffect, useMemo, useRef, FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search, Check, Copy, ArrowLeft, Share2,
  ChevronRight, ChevronLeft, Image as ImageIcon,
  Maximize2, X, ExternalLink
} from 'lucide-react';
import { QuickFilterItem } from '../types/quickFilter';
import {
  getStoredQuickFilterItems,
  cleanQuickFilterItems,
  subscribeQuickFilterRealtime
} from '../lib/quickFilterStorage';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';
import { useHideHeaderWhileOpen } from '../lib/overlayVisibility';
import {
  searchBestInsightMatch,
  getInsightSuggestions,
  InsightSearchResult,
  InsightSuggestion
} from '../lib/insightKnowledgeBase';
import {
  VisualSpecimen,
  TrustedWebImage,
  fetchTrustedWikimediaImage
} from '../lib/insightVisuals';
import {
  isExplicitDesignOrColorQuery,
  trySolveMathOrUnit,
  fetchUniversalKnowledgeResult,
  fetchUniversalSuggestions
} from '../lib/insightUniversalSearch';
import {
  trySolveHealthOrSleep,
  isHealthOrSleepQuery,
  getHealthSleepSuggestions
} from '../lib/insightHealthSleep';

export interface SectionInsightProps {
  isSecondHalfLoaded?: boolean;
  isDedicatedPage?: boolean;
}

// Google 4-Color SVG Icon (kept exported for Header)
export const GoogleGIcon = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
    />
  </svg>
);

// Minimal loading placeholder (kept exported for QuickFilterAdmin)
export const CustomLoadingPlaceholder = ({ label = "Memuat" }: { label?: string }) => (
  <div
    className="w-full flex flex-col items-center justify-center py-14 px-4 min-h-[160px]"
    role="status"
    aria-live="polite"
  >
    <div className="w-7 h-7 mb-3 rounded-full border-2 border-zinc-200 dark:border-zinc-800 border-t-black dark:border-t-white animate-spin" />
    <span className="text-xs font-medium tracking-wide text-zinc-500 dark:text-zinc-400">
      {label}
    </span>
  </div>
);

const SpecimenPreview = ({ specimen }: { specimen: VisualSpecimen }) => {
  if (specimen.kind === 'background') {
    const bgClasses =
      specimen.id === 'grid'
        ? 'bg-[linear-gradient(to_right,rgba(113,113,122,0.22)_1px,transparent_1px),linear-gradient(to_bottom,rgba(113,113,122,0.22)_1px,transparent_1px)] bg-[size:20px_20px] bg-zinc-50 dark:bg-zinc-900'
        : specimen.id === 'dots'
        ? 'bg-[radial-gradient(rgba(113,113,122,0.45)_1.5px,transparent_1.5px)] bg-[size:16px_16px] bg-zinc-50 dark:bg-zinc-900'
        : specimen.id === 'stripes'
        ? 'bg-[repeating-linear-gradient(-45deg,rgba(113,113,122,0.18),rgba(113,113,122,0.18)_6px,transparent_6px,transparent_14px)] bg-zinc-50 dark:bg-zinc-900'
        : 'bg-gradient-to-br from-zinc-200 via-zinc-400 to-zinc-800 dark:from-zinc-800 dark:via-zinc-600 dark:to-zinc-950';

    return (
      <div className={`w-full aspect-[4/3] rounded-xl border border-zinc-200 dark:border-zinc-800 ${bgClasses}`} aria-label={specimen.title} />
    );
  }

  return (
    <div
      className="w-full aspect-[4/3] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center p-8 text-black dark:text-white"
      aria-label={specimen.title}
    >
      <svg viewBox="0 0 120 120" className="w-full h-full max-w-[140px] max-h-[140px]" fill="none" stroke="currentColor" strokeWidth="2.5">
        {specimen.id === 'circle' && <circle cx="60" cy="60" r="44" />}
        {specimen.id === 'square' && <rect x="20" y="20" width="80" height="80" rx="6" />}
        {specimen.id === 'triangle' && <polygon points="60,16 106,98 14,98" strokeLinejoin="round" />}
        {specimen.id === 'hexagon' && <polygon points="60,14 102,38 102,82 60,106 18,82 18,38" strokeLinejoin="round" />}
        {specimen.id === 'diamond' && <polygon points="60,12 106,60 60,108 14,60" strokeLinejoin="round" />}
        {specimen.id === 'star' && <polygon points="60,12 73,44 108,46 81,69 89,104 60,86 31,104 39,69 12,46 47,44" strokeLinejoin="round" />}
        {specimen.id === 'spiral' && (
          <path d="M60 60 m0 -2 a2 2 0 1 1 0 4 a6 6 0 1 1 0 -12 a12 12 0 1 1 0 24 a20 20 0 1 1 0 -40 a30 30 0 1 1 0 60" strokeLinecap="round" />
        )}
        {specimen.id === 'wave' && (
          <>
            <path d="M10 46 Q35 22 60 46 T110 46" strokeLinecap="round" />
            <path d="M10 66 Q35 42 60 66 T110 66" strokeLinecap="round" />
            <path d="M10 86 Q35 62 60 86 T110 86" strokeLinecap="round" opacity="0.45" />
          </>
        )}
        {specimen.id === 'line' && (
          <>
            <line x1="16" y1="36" x2="104" y2="36" />
            <line x1="16" y1="60" x2="104" y2="60" strokeWidth="5" />
            <line x1="16" y1="84" x2="72" y2="84" opacity="0.5" />
          </>
        )}
      </svg>
    </div>
  );
};

const InsightImageWithFallback = ({
  src,
  alt,
  className = "",
  onClick
}: {
  src: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}) => {
  const [imageLoaded, setImageLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setImageLoaded(false);
    setHasError(false);
  }, [src]);

  return (
    <div
      data-protected-media="true"
      onClick={onClick}
      className={`relative overflow-hidden group ${onClick ? 'cursor-zoom-in' : ''} ${className}`}
    >
      {!imageLoaded && !hasError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-zinc-100 dark:bg-zinc-900">
          <div className="w-6 h-6 rounded-full border-2 border-zinc-300 dark:border-zinc-700 border-t-black dark:border-t-white animate-spin" />
        </div>
      )}

      {hasError ? (
        <div className="w-full h-full min-h-[180px] flex items-center justify-center bg-zinc-100 dark:bg-zinc-900">
          <ImageIcon className="w-6 h-6 text-zinc-400" />
        </div>
      ) : (
        <img
          src={resolveImageUrl(src)}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setImageLoaded(true)}
          onError={(e) => {
            handleImageError(e);
            setHasError(true);
          }}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.015]"
        />
      )}

      {onClick && imageLoaded && !hasError && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="absolute bottom-2.5 right-2.5 p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          aria-label="Perbesar gambar"
        >
          <Maximize2 size={13} />
        </button>
      )}
    </div>
  );
};

export default function SectionInsight(_props: SectionInsightProps) {
  const { t, translateDynamic } = useLanguage();
  const [items, setItems] = useState<QuickFilterItem[]>(() => getStoredQuickFilterItems());
  const [activeCategory, setActiveCategory] = useState<string>(() => {
    if (typeof window !== 'undefined' && (window as any).__selectedInsight?.category) {
      return (window as any).__selectedInsight.category;
    }
    return 'Semua';
  });

  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && (window as any).__selectedInsight?.questionId) {
      return (window as any).__selectedInsight.questionId;
    }
    return null;
  });

  const [activeImageIdx, setActiveImageIdx] = useState<number>(0);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  useHideHeaderWhileOpen(Boolean(lightboxImage), 'insight-lightbox');

  // Two-stage search: live suggestions (no answers) -> submit / click search icon / click suggestion -> loading -> answer
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [submittedResult, setSubmittedResult] = useState<InsightSearchResult | null>(null);
  const [webImage, setWebImage] = useState<TrustedWebImage | null>(null);
  const [remoteSuggestions, setRemoteSuggestions] = useState<string[]>([]);
  const searchTimerRef = useRef<number | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const sugAbortRef = useRef<AbortController | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(() => {
    const cached = getStoredQuickFilterItems();
    return !cached || cached.length === 0;
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
      if (searchAbortRef.current) searchAbortRef.current.abort();
      if (sugAbortRef.current) sugAbortRef.current.abort();
    };
  }, []);

  // Load real, non-AI reference image from Wikimedia Commons when result has a wikimediaQuery
  useEffect(() => {
    if (submittedResult?.id?.startsWith('wiki_')) return;
    const q = submittedResult?.wikimediaQuery;
    if (!q) {
      setWebImage(null);
      return;
    }
    let active = true;
    setWebImage(null);
    fetchTrustedWikimediaImage(q).then((img) => {
      if (active) setWebImage(img);
    });
    return () => {
      active = false;
    };
  }, [submittedResult?.id, submittedResult?.wikimediaQuery]);

  // Live OpenSearch suggestions (no answers) when typing non-design general knowledge queries
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3 || submittedResult || isSearching || isExplicitDesignOrColorQuery(trimmed) || trySolveMathOrUnit(trimmed)) {
      setRemoteSuggestions([]);
      return;
    }
    if (sugAbortRef.current) sugAbortRef.current.abort();
    const controller = new AbortController();
    sugAbortRef.current = controller;
    const timer = window.setTimeout(() => {
      fetchUniversalSuggestions(trimmed, 5, controller.signal).then((titles) => {
        if (!controller.signal.aborted) setRemoteSuggestions(titles);
      });
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, submittedResult, isSearching]);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxImage]);

  useEffect(() => {
    let isMounted = true;

    const handleLocalUpdate = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) {
        setItems(cleanQuickFilterItems(e.detail));
        setIsLoading(false);
      }
    };
    window.addEventListener('quick_filter_updated', handleLocalUpdate);

    const loadTimer = setTimeout(() => {
      if (isMounted) setIsLoading(false);
    }, 1500);

    const unsubscribe = subscribeQuickFilterRealtime((cleaned) => {
      if (!isMounted) return;
      setItems(cleaned);
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      clearTimeout(loadTimer);
      unsubscribe();
      window.removeEventListener('quick_filter_updated', handleLocalUpdate);
    };
  }, []);

  const executeSearch = (rawQuery: string, forceAdminItem?: QuickFilterItem) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      setSubmittedResult(null);
      setIsSearching(false);
      setWebImage(null);
      setRemoteSuggestions([]);
      return;
    }

    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();
    if (sugAbortRef.current) sugAbortRef.current.abort();
    setActiveImageIdx(0);
    setSelectedQuestionId(null);
    setSubmittedResult(null);
    setWebImage(null);
    setRemoteSuggestions([]);
    setIsSearching(true);

    const controller = new AbortController();
    searchAbortRef.current = controller;

    searchTimerRef.current = window.setTimeout(async () => {
      if (controller.signal.aborted) return;

      if (forceAdminItem) {
        setSubmittedResult({
          id: forceAdminItem.id,
          question: forceAdminItem.question,
          canonicalQuestion: forceAdminItem.question,
          answer: forceAdminItem.answer,
          sources: [],
          category: forceAdminItem.category || 'Insight',
          isAdminItem: true,
          adminItem: forceAdminItem,
          score: 999,
        });
        setIsSearching(false);
        return;
      }

      // 1. Deterministic safe math & unit conversion solver
      const mathOutcome = trySolveMathOrUnit(trimmed);
      if (mathOutcome) {
        setWebImage(null);
        setSubmittedResult(mathOutcome.result);
        setIsSearching(false);
        return;
      }

      // 2. Check exact/strong admin item match first
      const lower = trimmed.toLowerCase();
      const adminExact = items.find(
        (i) => i.published !== false && i.question.trim().toLowerCase() === lower
      );
      if (adminExact) {
        setSubmittedResult({
          id: adminExact.id,
          question: adminExact.question,
          canonicalQuestion: adminExact.question,
          answer: adminExact.answer,
          sources: [],
          category: adminExact.category || 'Insight',
          isAdminItem: true,
          adminItem: adminExact,
          score: 999,
        });
        setIsSearching(false);
        return;
      }

      // 3. Evidence-based Health & Sleep (WHO/CDC/NIH/AASM/Kemenkes RI) + Sleep/BMI/Water calculators
      const healthRes = trySolveHealthOrSleep(trimmed);
      if (healthRes) {
        setWebImage(null);
        setSubmittedResult(healthRes);
        setIsSearching(false);
        return;
      }

      // 4. Explicit Graphic Design, Color (16.7M sRGB), Shape/Background Specimen, or Software query
      if (isExplicitDesignOrColorQuery(trimmed)) {
        const res = searchBestInsightMatch(trimmed, items, activeCategory);
        setSubmittedResult(res);
        setIsSearching(false);
        return;
      }

      // 5. Open-Knowledge Federation (Wikipedia ID -> PubMed/NIH for health -> Wikipedia EN -> Wikidata -> Wiktionary ID)
      const wikiOutcome = await fetchUniversalKnowledgeResult(trimmed, controller.signal, {
        preferHealthPubMed: isHealthOrSleepQuery(trimmed),
      });
      if (controller.signal.aborted) return;
      if (wikiOutcome) {
        setWebImage(wikiOutcome.image);
        setSubmittedResult(wikiOutcome.result);
        setIsSearching(false);
        return;
      }

      // 6. Guaranteed fallback: local cross-synthesis analyzer (never leaves a query unanswered)
      const fallbackRes = searchBestInsightMatch(trimmed, items, activeCategory);
      setSubmittedResult(fallbackRes);
      setIsSearching(false);
    }, 240);
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    executeSearch(searchQuery);
  };

  const handlePickSuggestion = (suggestion: InsightSuggestion) => {
    setSearchQuery(suggestion.question);
    executeSearch(suggestion.question, suggestion.isAdminItem ? suggestion.adminItem : undefined);
  };

  const handleInputChange = (val: string) => {
    setSearchQuery(val);
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();
    setIsSearching(false);
    setSubmittedResult(null);
    setWebImage(null);
    setActiveImageIdx(0);
  };

  const handleClearSearch = () => {
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();
    if (sugAbortRef.current) sugAbortRef.current.abort();
    setSearchQuery('');
    setSubmittedResult(null);
    setWebImage(null);
    setRemoteSuggestions([]);
    setIsSearching(false);
    setActiveImageIdx(0);
  };

  const handleOpenQuestion = (questionId: string) => {
    setActiveImageIdx(0);
    setSubmittedResult(null);
    setWebImage(null);
    setIsSearching(false);
    setSelectedQuestionId(questionId);
    if (sectionRef.current) {
      sectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleBackToList = () => {
    setSelectedQuestionId(null);
    setActiveImageIdx(0);
    if (sectionRef.current) {
      sectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    const handleSelectInsight = (e: any) => {
      const { questionId, category } = e.detail || {};
      if (category && category !== 'Semua') {
        setActiveCategory(category);
      } else {
        setActiveCategory('Semua');
      }

      if (questionId) {
        setSearchQuery('');
        setSubmittedResult(null);
        setWebImage(null);
        setIsSearching(false);
        handleOpenQuestion(questionId);
      } else {
        setSelectedQuestionId(null);
      }
    };

    window.addEventListener('select_insight', handleSelectInsight);
    return () => window.removeEventListener('select_insight', handleSelectInsight);
  }, []);

  const presetCategories = useMemo(() => {
    const set = new Set<string>();
    items.filter(i => i.published !== false).forEach(i => {
      if (i.category && i.category.trim()) {
        set.add(i.category.trim());
      }
    });

    const priority = ['Tren Warna', 'Tren Desain', 'Tips Branding', 'Jasa & Order'];
    const result: string[] = ['Semua'];
    priority.forEach(cat => {
      if (set.has(cat)) result.push(cat);
    });
    set.forEach(cat => {
      if (!priority.includes(cat) && cat !== 'Semua') result.push(cat);
    });
    return result;
  }, [items]);

  const curatedByCategory = useMemo(() => {
    const publishedOnly = items.filter(i => i.published !== false);
    if (activeCategory === 'Semua') return publishedOnly;
    return publishedOnly.filter(i => i.category.toLowerCase() === activeCategory.toLowerCase());
  }, [items, activeCategory]);

  const liveSuggestions = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || submittedResult || isSearching) return [];
    const mathPreview = trySolveMathOrUnit(trimmed);
    if (mathPreview) {
      return [
        {
          id: `sug_math_${trimmed}`,
          question: mathPreview.result.question,
          category: 'Matematika & Konversi',
          isAdminItem: false,
        } as InsightSuggestion,
      ];
    }
    const healthSugs = getHealthSleepSuggestions(trimmed, 6);
    if (healthSugs.length > 0 && !isExplicitDesignOrColorQuery(trimmed)) {
      return healthSugs.map(
        (q, idx) =>
          ({
            id: `sug_health_${idx}_${q}`,
            question: q,
            category: 'Kesehatan & Tidur',
            isAdminItem: false,
          }) as InsightSuggestion
      );
    }
    if (!isExplicitDesignOrColorQuery(trimmed) && remoteSuggestions.length > 0) {
      return remoteSuggestions.map(
        (title, idx) =>
          ({
            id: `sug_wiki_${idx}_${title}`,
            question: title,
            category: 'Ensiklopedia Umum',
            isAdminItem: false,
          }) as InsightSuggestion
      );
    }
    return getInsightSuggestions(searchQuery, items, activeCategory, 8);
  }, [searchQuery, items, activeCategory, submittedResult, isSearching, remoteSuggestions]);

  const selectedItem = useMemo(() => {
    if (!selectedQuestionId) return null;
    return items.find(i => i.id === selectedQuestionId) || null;
  }, [items, selectedQuestionId]);

  const { prevItem, nextItem } = useMemo(() => {
    if (!selectedItem) return { prevItem: null, nextItem: null };
    const currentIndex = curatedByCategory.findIndex(i => i.id === selectedItem.id);
    const prev = currentIndex > 0 ? curatedByCategory[currentIndex - 1] : null;
    const next = currentIndex >= 0 && currentIndex < curatedByCategory.length - 1 ? curatedByCategory[currentIndex + 1] : null;
    return { prevItem: prev, nextItem: next };
  }, [curatedByCategory, selectedItem]);

  const handleCopy = (id: string, text: string) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  const handleShare = async (id: string, question: string, answer: string) => {
    const shareUrl = `${window.location.origin}/#insight`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: question,
          text: `${question}\n\n${answer.slice(0, 160)}...`,
          url: shareUrl
        });
      } catch {}
    } else {
      handleCopy(id, `${question}\n\n${answer}\n\n${shareUrl}`);
    }
  };

  const renderImages = (images: string[], title: string) => {
    if (!images || images.length === 0) return null;
    const safeIdx = activeImageIdx < images.length ? activeImageIdx : 0;
    return (
      <div className="mt-7 space-y-2.5">
        <div className="w-full aspect-[16/10] rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
          <InsightImageWithFallback
            src={images[safeIdx]}
            alt={title}
            className="w-full h-full"
            onClick={() => setLightboxImage(images[safeIdx])}
          />
        </div>
        {images.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {images.map((imgUrl, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveImageIdx(idx)}
                className={`w-14 h-10 rounded-md overflow-hidden shrink-0 border transition-all cursor-pointer ${
                  safeIdx === idx
                    ? 'border-black dark:border-white opacity-100'
                    : 'border-transparent opacity-50 hover:opacity-90'
                }`}
                aria-label={`Gambar ${idx + 1}`}
              >
                <img
                  src={resolveImageUrl(imgUrl)}
                  alt=""
                  className="w-full h-full object-cover"
                  onError={handleImageError}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const hasSideVisual = Boolean(
    submittedResult && (submittedResult.colorData || submittedResult.specimen || webImage)
  );

  return (
    <section
      ref={sectionRef}
      id="section-insight"
      className="w-full py-10 sm:py-14 md:py-16 relative transition-colors overflow-x-clip"
      aria-label="Insight"
    >
      <div id="insight" className="absolute -top-24 left-0" />

      <div className={`w-full ${hasSideVisual ? 'max-w-5xl' : 'max-w-3xl'} mx-auto px-4 sm:px-6 transition-all duration-300`}>
        {/* Heading */}
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-black dark:text-white leading-tight mb-6 sm:mb-7">
          {t('insight.title')}
        </h2>

        {/* Search Input Form (Submit via Search button or Enter to reveal answer) */}
        {!selectedItem && (
          <form
            onSubmit={handleFormSubmit}
            className="relative flex items-center border-b border-zinc-300 dark:border-zinc-700 focus-within:border-black dark:focus-within:border-white transition-colors pb-3 mb-6 sm:mb-7"
          >
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={translateDynamic('Cari pertanyaan, warna (#HEX), bentuk, atau kata kunci...')}
              aria-label={translateDynamic('Cari pertanyaan, warna (#HEX), bentuk, atau kata kunci...')}
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 outline-none pr-2"
            />
            <div className="flex items-center gap-1 shrink-0">
              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="p-2 text-zinc-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
                  aria-label="Hapus"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                disabled={!searchQuery.trim() || isSearching}
                className="p-2 rounded-lg text-black dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                aria-label={translateDynamic('Cari')}
                title={translateDynamic('Cari')}
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {/* Content */}
        {selectedItem ? (
          <motion.article
            key={selectedItem.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="flex items-center justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4 mb-6">
              <button
                type="button"
                onClick={handleBackToList}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft size={15} />
                <span>{t('insight.back_btn')}</span>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleCopy(selectedItem.id, `${selectedItem.question}\n\n${selectedItem.answer}`)}
                  className="p-2 text-zinc-500 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer"
                  aria-label="Salin"
                >
                  {copiedId === selectedItem.id ? <Check size={15} /> : <Copy size={15} />}
                </button>
                <button
                  type="button"
                  onClick={() => handleShare(selectedItem.id, selectedItem.question, selectedItem.answer)}
                  className="p-2 text-zinc-500 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer"
                  aria-label="Bagikan"
                >
                  <Share2 size={15} />
                </button>
              </div>
            </div>

            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 mb-3">
              {translateDynamic(selectedItem.category)}
            </div>

            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-black dark:text-white leading-[1.3] mb-5">
              {translateDynamic(selectedItem.question)}
            </h3>

            <div className="text-sm sm:text-[15.5px] text-zinc-700 dark:text-zinc-300 leading-[1.85] space-y-4">
              {translateDynamic(selectedItem.answer).split('\n\n').map((paragraph, pIdx) => (
                <p key={pIdx}>{paragraph}</p>
              ))}
            </div>

            {selectedItem.images && selectedItem.images.length > 0 &&
              renderImages(selectedItem.images, selectedItem.question)
            }

            {(prevItem || nextItem) && (
              <div className="mt-10 pt-5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
                {prevItem ? (
                  <button
                    type="button"
                    onClick={() => handleOpenQuestion(prevItem.id)}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-zinc-500 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer min-w-0"
                  >
                    <ChevronLeft size={15} className="shrink-0" />
                    <span className="truncate max-w-[200px] sm:max-w-[280px]">{translateDynamic(prevItem.question)}</span>
                  </button>
                ) : <div />}

                {nextItem && (
                  <button
                    type="button"
                    onClick={() => handleOpenQuestion(nextItem.id)}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-zinc-500 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer min-w-0 ml-auto"
                  >
                    <span className="truncate max-w-[200px] sm:max-w-[280px]">{translateDynamic(nextItem.question)}</span>
                    <ChevronRight size={15} className="shrink-0" />
                  </button>
                )}
              </div>
            )}
          </motion.article>
        ) : isSearching ? (
          <CustomLoadingPlaceholder label={translateDynamic('Mencari jawaban yang paling sesuai...')} />
        ) : submittedResult ? (
          /* Final Answer with optional blurred color backdrop, side swatch, SVG shape/bg specimen, or trusted Wikimedia photo */
          <motion.article
            key={submittedResult.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`relative rounded-2xl ${
              submittedResult.colorData
                ? 'p-5 sm:p-8 border border-zinc-200/80 dark:border-zinc-800/80 overflow-hidden'
                : 'pt-1'
            }`}
          >
            {/* Blurred ambient color backdrop (high contrast protected by surface veil) */}
            {submittedResult.colorData && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-12 blur-3xl opacity-30 dark:opacity-35"
                  style={{
                    background: `radial-gradient(circle at 80% 25%, ${submittedResult.colorData.hex}, transparent 65%), radial-gradient(circle at 15% 85%, ${submittedResult.colorData.palette.analogous1}, transparent 60%)`,
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-white/75 dark:bg-zinc-950/80 backdrop-blur-md"
                />
              </>
            )}

            <div className="relative z-10">
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                  {translateDynamic(submittedResult.category)}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const stepsText = submittedResult.steps && submittedResult.steps.length > 0
                        ? `\n\n${translateDynamic('Langkah Resmi:')}\n${submittedResult.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
                        : '';
                      const sourcesText = submittedResult.sources && submittedResult.sources.length > 0
                        ? `\n\n${translateDynamic('Sumber:')}\n${submittedResult.sources.map((src, i) => `[${i + 1}] ${src.title} — ${src.publisher}${src.url ? ` (${src.url})` : ''}`).join('\n')}`
                        : '';
                      handleCopy(submittedResult.id, `${submittedResult.question}\n\n${submittedResult.answer}${stepsText}${sourcesText}`);
                    }}
                    className="p-1.5 text-zinc-500 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer"
                    aria-label="Salin"
                  >
                    {copiedId === submittedResult.id ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShare(submittedResult.id, submittedResult.question, submittedResult.answer)}
                    className="p-1.5 text-zinc-500 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer"
                    aria-label="Bagikan"
                  >
                    <Share2 size={14} />
                  </button>
                </div>
              </div>

              <div className={hasSideVisual ? 'grid grid-cols-1 md:grid-cols-12 gap-7 md:gap-9 items-start' : ''}>
                {/* Main text column */}
                <div className={hasSideVisual ? 'md:col-span-7' : ''}>
                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-black dark:text-white leading-[1.3] mb-5">
                    {translateDynamic(submittedResult.question)}
                  </h3>

                  {submittedResult.colorData && submittedResult.colorIntent === 'codes' ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {([
                          { key: 'HEX', label: 'HEX', value: submittedResult.colorData.hex, copyable: true },
                          {
                            key: 'RGB',
                            label: 'RGB',
                            value: `rgb(${submittedResult.colorData.rgb.r}, ${submittedResult.colorData.rgb.g}, ${submittedResult.colorData.rgb.b})`,
                            copyable: true,
                          },
                          {
                            key: 'RGB%',
                            label: 'RGB %',
                            value: `${submittedResult.colorData.rgbPercent.r}%, ${submittedResult.colorData.rgbPercent.g}%, ${submittedResult.colorData.rgbPercent.b}%`,
                            copyable: true,
                          },
                          {
                            key: 'HSL',
                            label: 'HSL',
                            value: `hsl(${submittedResult.colorData.hsl.h}°, ${submittedResult.colorData.hsl.s}%, ${submittedResult.colorData.hsl.l}%)`,
                            copyable: true,
                          },
                          {
                            key: 'HSV',
                            label: 'HSV / HSB',
                            value: `hsv(${submittedResult.colorData.hsv.h}°, ${submittedResult.colorData.hsv.s}%, ${submittedResult.colorData.hsv.v}%)`,
                            copyable: true,
                          },
                          {
                            key: 'CMYK',
                            label: 'CMYK',
                            value: `cmyk(${submittedResult.colorData.cmyk.c}%, ${submittedResult.colorData.cmyk.m}%, ${submittedResult.colorData.cmyk.y}%, ${submittedResult.colorData.cmyk.k}%)`,
                            copyable: true,
                          },
                          {
                            key: 'DEC',
                            label: 'Decimal',
                            value: String(submittedResult.colorData.decimal),
                            copyable: true,
                          },
                          {
                            key: 'LUM',
                            label: 'Luminance',
                            value: String(submittedResult.colorData.luminance),
                            copyable: true,
                          },
                          {
                            key: 'WCAG_W',
                            label: 'WCAG White',
                            value: `${submittedResult.colorData.contrastWhite}:1`,
                            copyable: false,
                          },
                          {
                            key: 'WCAG_B',
                            label: 'WCAG Black',
                            value: `${submittedResult.colorData.contrastBlack}:1`,
                            copyable: false,
                          },
                        ] as const).map((row) => {
                          const rowCopyId = `code-${submittedResult.colorData!.hex}-${row.key}`;
                          return (
                            <div
                              key={row.key}
                              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-zinc-200/80 dark:border-zinc-800/80 bg-white/60 dark:bg-zinc-900/50"
                            >
                              <div className="min-w-0">
                                <span className="block text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500 dark:text-zinc-400">
                                  {row.label}
                                </span>
                                <span className="block text-xs sm:text-[13px] font-mono font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                  {row.value}
                                </span>
                              </div>
                              {row.copyable && (
                                <button
                                  type="button"
                                  onClick={() => handleCopy(rowCopyId, row.value)}
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-black dark:hover:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer shrink-0"
                                  aria-label={`Salin ${row.label}`}
                                  title={`Salin ${row.label}`}
                                >
                                  {copiedId === rowCopyId ? <Check size={13} /> : <Copy size={13} />}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="text-sm sm:text-[15.5px] text-zinc-800 dark:text-zinc-200 leading-[1.85] space-y-4">
                      {translateDynamic(submittedResult.answer).split('\n\n').map((paragraph, pIdx) => (
                        <p key={pIdx}>{paragraph}</p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Side visual column: Exact Color Swatch / Vector Shape / Trusted Wikimedia Image */}
                {hasSideVisual && (
                  <aside className="md:col-span-5 space-y-5">
                    {submittedResult.colorData && (
                      <div className="space-y-3">
                        <div
                          className="w-full aspect-[4/3] rounded-xl border border-black/10 dark:border-white/15 flex items-end justify-between p-4 shadow-sm"
                          style={{
                            backgroundColor: submittedResult.colorData.hex,
                            color: submittedResult.colorData.recommendedText,
                          }}
                        >
                          <div>
                            <div className="text-xs font-mono opacity-85 uppercase tracking-wider">
                              {submittedResult.colorData.family}
                            </div>
                            <div className="text-xl font-bold font-mono tracking-tight">
                              {submittedResult.colorData.hex}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(submittedResult.colorData!.hex, submittedResult.colorData!.hex)}
                            className="p-2 rounded-lg bg-black/15 hover:bg-black/25 backdrop-blur-xs transition-colors cursor-pointer"
                            style={{ color: submittedResult.colorData.recommendedText }}
                            aria-label="Salin HEX"
                          >
                            {copiedId === submittedResult.colorData.hex ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>

                        {submittedResult.colorIntent !== 'codes' && (
                          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 border-t border-zinc-200/80 dark:border-zinc-800 pt-3">
                            <span>RGB: {submittedResult.colorData.rgb.r}, {submittedResult.colorData.rgb.g}, {submittedResult.colorData.rgb.b}</span>
                            <span>HSL: {submittedResult.colorData.hsl.h}°, {submittedResult.colorData.hsl.s}%, {submittedResult.colorData.hsl.l}%</span>
                            <span>HSV: {submittedResult.colorData.hsv.h}°, {submittedResult.colorData.hsv.s}%, {submittedResult.colorData.hsv.v}%</span>
                            <span>CMYK: {submittedResult.colorData.cmyk.c}/{submittedResult.colorData.cmyk.m}/{submittedResult.colorData.cmyk.y}/{submittedResult.colorData.cmyk.k}</span>
                            <span className="col-span-2">WCAG: W {submittedResult.colorData.contrastWhite}:1 · B {submittedResult.colorData.contrastBlack}:1 · Lum {submittedResult.colorData.luminance}</span>
                          </div>
                        )}

                        {submittedResult.colorIntent === 'codes' ? (
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 border-t border-zinc-200/80 dark:border-zinc-800 pt-3">
                            <span>Teks ideal: {submittedResult.colorData.recommendedText}</span>
                            <span>{submittedResult.colorData.contrastWhite >= 4.5 ? 'W AA' : submittedResult.colorData.contrastBlack >= 4.5 ? 'B AA' : 'Besar AA'}</span>
                          </div>
                        ) : submittedResult.colorIntent === 'palette' ? (
                          <div className="grid grid-cols-4 gap-2 pt-1">
                            {[
                              ['Tint', submittedResult.colorData.palette.tint],
                              ['Base', submittedResult.colorData.hex],
                              ['Shade', submittedResult.colorData.palette.shade],
                              ['Comp', submittedResult.colorData.palette.complementary],
                              ['Ana 1', submittedResult.colorData.palette.analogous1],
                              ['Ana 2', submittedResult.colorData.palette.analogous2],
                              ['Tri 1', submittedResult.colorData.palette.triadic1],
                              ['Tri 2', submittedResult.colorData.palette.triadic2],
                            ].map(([label, hex]) => (
                              <button
                                key={label}
                                type="button"
                                onClick={() => {
                                  setSearchQuery(`palet ${hex}`);
                                  executeSearch(`palet ${hex}`);
                                }}
                                className="group text-left cursor-pointer"
                                title={`${label} ${hex}`}
                              >
                                <div
                                  className="w-full h-9 rounded-md border border-black/10 dark:border-white/10 transition-transform group-hover:scale-105"
                                  style={{ backgroundColor: hex }}
                                />
                                <span className="block text-[9.5px] font-mono text-zinc-600 dark:text-zinc-300 mt-1 truncate">
                                  {label}
                                </span>
                                <span className="block text-[9px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                                  {hex}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="grid grid-cols-5 gap-1.5 pt-1">
                            {[
                              ['Tint', submittedResult.colorData.palette.tint],
                              ['Base', submittedResult.colorData.hex],
                              ['Shade', submittedResult.colorData.palette.shade],
                              ['Ana', submittedResult.colorData.palette.analogous1],
                              ['Comp', submittedResult.colorData.palette.complementary],
                            ].map(([label, hex]) => (
                              <button
                                key={label}
                                type="button"
                                onClick={() => {
                                  setSearchQuery(hex);
                                  executeSearch(hex);
                                }}
                                className="group text-left cursor-pointer"
                                title={hex}
                              >
                                <div
                                  className="w-full h-9 rounded-md border border-black/10 dark:border-white/10 transition-transform group-hover:scale-105"
                                  style={{ backgroundColor: hex }}
                                />
                                <span className="block text-[9.5px] font-mono text-zinc-500 dark:text-zinc-400 mt-1 truncate">
                                  {hex}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {submittedResult.specimen && (
                      <SpecimenPreview specimen={submittedResult.specimen} />
                    )}

                    {webImage && (
                      <figure className="space-y-2">
                        <div className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                          <img
                            src={webImage.url}
                            alt={webImage.title}
                            loading="lazy"
                            onClick={() => setLightboxImage(webImage.url)}
                            onError={() => setWebImage(null)}
                            className="w-full h-full object-cover cursor-zoom-in transition-transform duration-500 hover:scale-[1.02]"
                          />
                        </div>
                        <figcaption className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="line-clamp-1">{webImage.title}</span>
                          {webImage.license && <span>· {webImage.license}</span>}
                          <a
                            href={webImage.sourcePage}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 underline underline-offset-2 decoration-zinc-300 dark:decoration-zinc-700 hover:text-black dark:hover:text-white transition-colors"
                          >
                            <span>{webImage.provider}</span>
                            <ExternalLink size={10} />
                          </a>
                        </figcaption>
                      </figure>
                    )}
                  </aside>
                )}
              </div>

              {submittedResult.colorData &&
                submittedResult.colorIntent === 'codes' &&
                submittedResult.colorData.relatedShades.length > 0 && (
                  <div className="mt-8 pt-6 border-t border-zinc-200/80 dark:border-zinc-800">
                    <h4 className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 mb-4">
                      {translateDynamic(`Variasi Kode ${submittedResult.colorData.family}`)}
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
                      {submittedResult.colorData.relatedShades.map((shade) => {
                        const shadeCopyId = `shade-${shade.hex}`;
                        return (
                          <div
                            key={`${shade.name}-${shade.hex}`}
                            className="group flex items-center gap-2.5 p-2 rounded-lg border border-zinc-200/80 dark:border-zinc-800/80 bg-white/60 dark:bg-zinc-900/50 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const q = `kode warna ${shade.hex}`;
                                setSearchQuery(q);
                                executeSearch(q);
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                              title={`Lihat semua kode ${shade.name} (${shade.hex})`}
                            >
                              <span
                                className="w-7 h-7 rounded-md shrink-0 border border-black/10 dark:border-white/15"
                                style={{ backgroundColor: shade.hex }}
                              />
                              <span className="min-w-0">
                                <span className="block text-[11px] font-medium text-zinc-900 dark:text-zinc-100 truncate capitalize">
                                  {shade.name}
                                </span>
                                <span className="block text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                                  {shade.hex}
                                </span>
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(shadeCopyId, shade.hex)}
                              className="p-1 text-zinc-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer shrink-0"
                              aria-label={`Salin ${shade.hex}`}
                              title={`Salin ${shade.hex}`}
                            >
                              {copiedId === shadeCopyId ? <Check size={12} /> : <Copy size={12} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              {submittedResult.steps && submittedResult.steps.length > 0 && (
                <div className="mt-8 pt-6 border-t border-zinc-200 dark:border-zinc-800">
                  <h4 className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 mb-4">
                    {translateDynamic('Langkah Resmi')}
                  </h4>
                  <ol className="space-y-3.5">
                    {submittedResult.steps.map((step, sIdx) => (
                      <li
                        key={sIdx}
                        className="flex items-start gap-3.5 text-sm sm:text-[15px] text-zinc-800 dark:text-zinc-200 leading-[1.75]"
                      >
                        <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500 pt-1 shrink-0 w-5">
                          {String(sIdx + 1).padStart(2, '0')}
                        </span>
                        <span>{translateDynamic(step)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {submittedResult.sources && submittedResult.sources.length > 0 && (
                <footer className="mt-8 pt-5 border-t border-zinc-200 dark:border-zinc-800">
                  <h4 className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500 mb-3">
                    {translateDynamic('Catatan Kaki & Sumber')}
                  </h4>
                  <ol className="space-y-1.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {submittedResult.sources.map((src, idx) => (
                      <li key={src.id} className="flex items-start gap-2">
                        <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0">
                          [{idx + 1}]
                        </span>
                        <span>
                          {src.url ? (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline underline-offset-2 decoration-zinc-300 dark:decoration-zinc-700 hover:text-black dark:hover:text-white transition-colors"
                            >
                              {src.title}
                            </a>
                          ) : (
                            <span>{src.title}</span>
                          )}
                          {' — '}
                          <span className="text-zinc-400 dark:text-zinc-500">{src.publisher}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </footer>
              )}

              {submittedResult.isAdminItem && submittedResult.adminItem?.images && submittedResult.adminItem.images.length > 0 &&
                renderImages(submittedResult.adminItem.images, submittedResult.question)
              }
            </div>
          </motion.article>
        ) : searchQuery.trim().length > 0 ? (
          /* Live Question Suggestions ONLY (No Answers Shown Yet!) */
          <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
            {liveSuggestions.map((sug) => (
              <button
                key={sug.id}
                type="button"
                onClick={() => handlePickSuggestion(sug)}
                className="w-full group flex items-center justify-between gap-4 py-3.5 sm:py-4 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Search size={14} className="shrink-0 mt-1 text-zinc-400 group-hover:text-black dark:group-hover:text-white transition-colors" />
                  <span className="text-sm sm:text-[15px] font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-black dark:group-hover:text-white leading-snug">
                    {translateDynamic(sug.question)}
                  </span>
                </div>
                <ChevronRight
                  size={15}
                  className="shrink-0 text-zinc-400 group-hover:text-black dark:group-hover:text-white transition-transform group-hover:translate-x-0.5"
                />
              </button>
            ))}
          </div>
        ) : isLoading ? (
          <CustomLoadingPlaceholder label={translateDynamic('Memuat')} />
        ) : (
          /* Minimalist curated list */
          <div>
            {presetCategories.length > 1 && (
              <div className="flex items-center gap-5 sm:gap-6 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto no-scrollbar mb-2">
                {presetCategories.map((category) => {
                  const isActive = activeCategory.toLowerCase() === category.toLowerCase();
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setActiveCategory(category)}
                      className={`shrink-0 pb-3 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px ${
                        isActive
                          ? 'border-black dark:border-white text-black dark:text-white'
                          : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-black dark:hover:text-white'
                      }`}
                      aria-pressed={isActive}
                    >
                      {translateDynamic(category)}
                    </button>
                  );
                })}
              </div>
            )}

            {curatedByCategory.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {translateDynamic('Belum ada item pada kategori ini.')}
                </p>
                {activeCategory !== 'Semua' && (
                  <button
                    type="button"
                    onClick={() => setActiveCategory('Semua')}
                    className="mt-3 text-xs font-medium text-black dark:text-white underline underline-offset-4 cursor-pointer"
                  >
                    {translateDynamic('Semua')}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                {curatedByCategory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenQuestion(item.id)}
                    className="w-full group flex items-center justify-between gap-4 py-4 sm:py-5 text-left transition-colors cursor-pointer"
                  >
                    <span className="text-sm sm:text-[15.5px] font-medium text-zinc-900 dark:text-zinc-100 group-hover:text-black dark:group-hover:text-white leading-snug">
                      {translateDynamic(item.question)}
                    </span>
                    <ChevronRight
                      size={16}
                      className="shrink-0 text-zinc-400 group-hover:text-black dark:group-hover:text-white transition-transform group-hover:translate-x-0.5"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {lightboxImage && (
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-[100000] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm cursor-zoom-out"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[90vh] rounded-xl overflow-hidden bg-zinc-950"
            >
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="absolute top-3 right-3 z-10 p-2 rounded-full bg-black/60 hover:bg-black/90 text-white transition-colors cursor-pointer"
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
              <img
                src={resolveImageUrl(lightboxImage)}
                alt=""
                className="w-full h-auto max-h-[85vh] object-contain"
                onError={handleImageError}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}
