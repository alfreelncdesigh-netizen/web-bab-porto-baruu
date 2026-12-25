import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShoppingCart,
  Trash2,
  Calendar,
  Phone,
  Clock,
  Search,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  Eye,
  X,
  FileText,
  Link2,
  Mail,
  User,
  Layers,
  Image as ImageIcon,
} from 'lucide-react';
import ConfirmModal from './ConfirmModal';
import { getTimestampMs } from '../lib/contentStorage';
import { normalizeWhatsAppNumber } from '../lib/orderWhatsApp';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';

const ADMIN_AUTH_TOKEN = 'alfreelnc_admin_auth_verified';

interface OrderBreakdownItem {
  label: string;
  price: number;
}

interface OrderItem {
  id: string;
  orderCode?: string;
  nama?: string;
  whatsapp?: string;
  email?: string;
  sosmed?: string;
  layanan?: string;
  kategori?: string;
  tujuan?: string;
  gaya?: string;
  format?: string;
  jumlah?: string;
  deadline?: string;
  estimasiWaktu?: string;
  budget?: string;
  breakdown?: OrderBreakdownItem[];
  totalEstimasi?: number;
  referensiUrl?: string;
  materi?: string;
  materiPendukung?: string;
  catatan?: string;
  status?: 'pending' | 'proses' | 'selesai';
  createdAt?: any;
  updatedAt?: any;
}

function getSafeExternalUrl(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return trimmed;
  return '';
}

function getStatusBadgeClass(status: 'pending' | 'proses' | 'selesai'): string {
  if (status === 'selesai') {
    return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400';
  }
  if (status === 'proses') {
    return 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400';
  }
  return 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400';
}

export default function StoreAdmin() {
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderItem | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<OrderItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadOrders = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const res = await fetch('/api/orders', {
          method: 'GET',
          cache: 'no-store',
          headers: { 'x-admin-token': ADMIN_AUTH_TOKEN },
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || 'Gagal memuat daftar pesanan.');
        }
        const rawList = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
          ? data.items
          : [];
        const loaded = [...rawList] as OrderItem[];
        loaded.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
        setOrders(loaded);
        setSelectedOrder((prev) =>
          prev ? loaded.find((item) => String(item.id) === String(prev.id)) || null : null
        );
        if (isManualRefresh) {
          showToast('Daftar pesanan berhasil diperbarui.');
        }
      } catch (error: any) {
        showToast(error?.message || 'Gagal memuat daftar pesanan.', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadOrders(false);
  }, [loadOrders]);

  useEffect(() => {
    if (!selectedOrder) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedOrder(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedOrder]);

  const handleCopyCode = async (code: string | undefined, key: string) => {
    const clean = String(code || '').replace(/\D/g, '');
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedKey(key);
      showToast(`Kode #${clean} disalin.`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = clean;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedKey(key);
        showToast(`Kode #${clean} disalin.`);
        setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
      } catch {
        showToast('Gagal menyalin kode pesanan.', 'error');
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleDelete = (order: OrderItem) => {
    setOrderToDelete(order);
  };

  const handleConfirmDelete = async () => {
    if (!orderToDelete) return;
    setIsDeleting(true);
    const id = String(orderToDelete.id);

    try {
      const res = await fetch(`/api/orders?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': ADMIN_AUTH_TOKEN,
        },
        body: JSON.stringify({ id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Gagal menghapus pesanan (HTTP ${res.status})`);
      }

      setOrders((prev) => prev.filter((o) => String(o.id) !== id));
      if (selectedOrder?.id === id) setSelectedOrder(null);
      showToast(
        `Order ${orderToDelete.orderCode ? `#${orderToDelete.orderCode} ` : ''}dari ${
          orderToDelete.nama || 'Pelanggan'
        } berhasil dihapus.`
      );
      setOrderToDelete(null);
    } catch (e: any) {
      console.error('Delete order error:', e);
      showToast(e?.message || 'Gagal menghapus order.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: 'pending' | 'proses' | 'selesai') => {
    try {
      const res = await fetch(`/api/orders?id=${encodeURIComponent(id)}`, {
        method: 'PATCH',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': ADMIN_AUTH_TOKEN,
        },
        body: JSON.stringify({ id, status }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Gagal memperbarui status order (HTTP ${res.status})`);
      }

      const nextUpdatedAt = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, status, updatedAt: nextUpdatedAt } : o))
      );
      if (selectedOrder && selectedOrder.id === id) {
        setSelectedOrder({ ...selectedOrder, status, updatedAt: nextUpdatedAt });
      }
      showToast(`Status order diperbarui menjadi ${status}.`);
    } catch (e: any) {
      console.error('Update order status error:', e);
      showToast(e?.message || 'Gagal memperbarui status order.', 'error');
    }
  };

  const normalizedQuery = searchTerm.trim().toLowerCase().replace(/^#/, '');
  const filteredOrders = orders.filter((o) => {
    if (!normalizedQuery) return true;
    return (
      (o.orderCode || '').toLowerCase().includes(normalizedQuery) ||
      (o.nama || '').toLowerCase().includes(normalizedQuery) ||
      (o.sosmed || '').toLowerCase().includes(normalizedQuery) ||
      (o.whatsapp || '').toLowerCase().includes(normalizedQuery) ||
      (o.email || '').toLowerCase().includes(normalizedQuery) ||
      (o.layanan || '').toLowerCase().includes(normalizedQuery) ||
      (o.kategori || '').toLowerCase().includes(normalizedQuery)
    );
  });

  const formatDate = (val: any) => {
    if (!val) return '-';
    try {
      const d = val.toDate ? val.toDate() : new Date(val);
      if (Number.isNaN(d.getTime())) return String(val);
      return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(d);
    } catch {
      return String(val);
    }
  };

  const formatDeadline = (val?: string) => {
    if (!val) return '-';
    try {
      const d = new Date(`${val}T00:00:00`);
      if (Number.isNaN(d.getTime())) return val;
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(d);
    } catch {
      return val;
    }
  };

  const formatIDR = (num?: number) => {
    if (!num) return 'Rp 0';
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(num);
  };

  const getWhatsAppHref = (phone?: string, orderCode?: string) => {
    const cleanPhone = normalizeWhatsAppNumber(phone);
    if (!cleanPhone) return '';
    if (orderCode) {
      const text = `Halo, mengenai pesanan Anda dengan kode #${orderCode}.`;
      return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
    }
    return `https://wa.me/${cleanPhone}`;
  };

  return (
    <div className="space-y-6">
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={`fixed top-24 left-1/2 -translate-x-1/2 z-[220] px-5 py-2.5 rounded-xl text-xs font-bold shadow-xl ${
              toast.type === 'error'
                ? 'bg-red-500 text-white'
                : 'bg-black text-white dark:bg-white dark:text-black'
            }`}
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h3 className="text-xl font-black text-black dark:text-white flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-emerald-500" />
            Kelola Order Desain Masuk
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Cari berdasarkan kode pemesanan 6 digit, nama, brand, email, nomor WhatsApp, atau layanan.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 sm:flex-none sm:min-w-[230px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              placeholder="Cari #kode / nama / brand..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs text-black dark:text-white outline-none focus:ring-1 focus:ring-black dark:focus:ring-white"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadOrders(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-colors disabled:opacity-60 cursor-pointer shrink-0"
            title="Muat ulang daftar pesanan"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Memuat data order...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="py-16 text-center text-zinc-500 bg-zinc-50 dark:bg-zinc-900/40 rounded-2xl border border-zinc-200/60 dark:border-zinc-800/60">
          <ShoppingCart className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-xs font-semibold">
            {searchTerm.trim()
              ? 'Tidak ada pesanan yang cocok dengan pencarian.'
              : 'Belum ada order pemesanan desain yang masuk.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:gap-4">
          {filteredOrders.map((order) => {
            const waHref = getWhatsAppHref(order.whatsapp, order.orderCode);
            const currentStatus = order.status || 'pending';
            const copyId = `card-${order.id}`;
            const safeDriveUrl = getSafeExternalUrl(order.materiPendukung);
            const safeRefUrl = order.referensiUrl ? resolveImageUrl(order.referensiUrl) : '';

            return (
              <div
                key={order.id}
                className="bg-white dark:bg-[#111111] p-4 sm:p-5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-all shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div
                  className="space-y-2.5 flex-1 min-w-0 cursor-pointer"
                  onClick={() => setSelectedOrder(order)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedOrder(order);
                    }
                  }}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    {order.orderCode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopyCode(order.orderCode, copyId);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 text-[11px] font-mono font-extrabold tracking-widest hover:opacity-85 transition-opacity cursor-pointer"
                        title="Klik untuk menyalin kode pemesanan"
                      >
                        <span>#{order.orderCode}</span>
                        {copiedKey === copyId ? (
                          <Check className="w-3 h-3 text-emerald-400 dark:text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 opacity-75" />
                        )}
                      </button>
                    )}

                    <span className="text-sm sm:text-base font-bold text-black dark:text-white">
                      {order.nama || 'Klien Tanpa Nama'}
                    </span>

                    {order.sosmed && (
                      <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        ({order.sosmed})
                      </span>
                    )}

                    <span
                      className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-md uppercase tracking-wider ${getStatusBadgeClass(
                        currentStatus
                      )}`}
                    >
                      {currentStatus}
                    </span>

                    <span className="text-[11px] text-zinc-400 font-mono flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> {formatDate(order.createdAt)}
                    </span>
                  </div>

                  <div className="text-xs text-zinc-600 dark:text-zinc-300 flex flex-wrap gap-2">
                    <div className="bg-zinc-50 dark:bg-zinc-900/60 px-2.5 py-1 rounded-lg border border-zinc-200/60 dark:border-zinc-800">
                      <span className="text-zinc-400">Layanan:</span>{' '}
                      <strong className="text-black dark:text-white font-semibold">
                        {order.layanan || 'Custom'}
                      </strong>
                      {order.jumlah ? (
                        <span className="text-zinc-500 dark:text-zinc-400">
                          {' '}
                          ({order.jumlah} pcs)
                        </span>
                      ) : null}
                    </div>
                    {order.deadline && (
                      <div className="bg-zinc-50 dark:bg-zinc-900/60 px-2.5 py-1 rounded-lg border border-zinc-200/60 dark:border-zinc-800">
                        <span className="text-zinc-400">Deadline:</span>{' '}
                        <strong className="text-black dark:text-white">
                          {formatDeadline(order.deadline)}
                        </strong>
                      </div>
                    )}
                    {order.totalEstimasi ? (
                      <div className="bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-lg border border-emerald-200/60 dark:border-emerald-800/40">
                        <span className="text-zinc-500 dark:text-zinc-400">Estimasi:</span>{' '}
                        <strong className="text-emerald-600 dark:text-emerald-400 font-bold font-mono">
                          {formatIDR(order.totalEstimasi)}
                        </strong>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {order.whatsapp && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {order.whatsapp}
                      </span>
                    )}
                    {order.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3 h-3" /> {order.email}
                      </span>
                    )}
                    {safeDriveUrl && (
                      <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium">
                        <Link2 className="w-3 h-3" /> Drive/Aset
                      </span>
                    )}
                    {safeRefUrl && (
                      <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium">
                        <ImageIcon className="w-3 h-3" /> Referensi
                      </span>
                    )}
                    {order.materi && (
                      <span className="inline-flex items-center gap-1">
                        <FileText className="w-3 h-3" /> Ada briefing
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-zinc-100 dark:border-zinc-800/60 shrink-0 flex-wrap sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(order)}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-semibold transition-colors cursor-pointer"
                    title="Lihat seluruh detail pesanan"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Detail</span>
                  </button>

                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all active:scale-95 shadow-xs"
                      title="Hubungi klien di WhatsApp"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Chat WA</span>
                    </a>
                  )}

                  <select
                    value={currentStatus}
                    onChange={(e) => handleUpdateStatus(order.id, e.target.value as any)}
                    className="flex-1 sm:flex-none bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold rounded-xl px-3 py-2.5 text-black dark:text-white outline-none cursor-pointer"
                  >
                    <option value="pending">Pending</option>
                    <option value="proses">Diproses</option>
                    <option value="selesai">Selesai</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => handleDelete(order)}
                    className="p-2.5 text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl transition-colors cursor-pointer shrink-0"
                    title="Hapus Order"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Pesanan Lengkap Modal */}
      <AnimatePresence>
        {selectedOrder && (() => {
          const currentStatus = selectedOrder.status || 'pending';
          const waHref = getWhatsAppHref(selectedOrder.whatsapp, selectedOrder.orderCode);
          const safeDriveUrl = getSafeExternalUrl(selectedOrder.materiPendukung);
          const rawRefUrl = String(selectedOrder.referensiUrl || '').trim();
          const resolvedRefUrl = rawRefUrl ? resolveImageUrl(rawRefUrl) : '';
          const openableRefUrl = getSafeExternalUrl(rawRefUrl) || getSafeExternalUrl(resolvedRefUrl);
          const breakdownItems = Array.isArray(selectedOrder.breakdown)
            ? selectedOrder.breakdown
            : [];
          const copyId = `modal-${selectedOrder.id}`;

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[180] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm"
              onClick={() => setSelectedOrder(null)}
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-order-detail-title"
            >
              <motion.div
                initial={{ y: 32, opacity: 0, scale: 0.98 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 32, opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="w-full sm:max-w-2xl max-h-[90dvh] flex flex-col bg-white dark:bg-[#0E0E11] border-t sm:border border-zinc-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
              >
                {/* Header */}
                <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedOrder.orderCode && (
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(selectedOrder.orderCode, copyId)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-mono font-extrabold tracking-widest hover:opacity-85 transition-opacity cursor-pointer"
                          title="Salin kode pemesanan"
                        >
                          <span>KODE #{selectedOrder.orderCode}</span>
                          {copiedKey === copyId ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 opacity-80" />
                          )}
                        </button>
                      )}
                      <span
                        className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-md uppercase tracking-wider ${getStatusBadgeClass(
                          currentStatus
                        )}`}
                      >
                        {currentStatus}
                      </span>
                    </div>
                    <h4
                      id="admin-order-detail-title"
                      className="text-lg font-extrabold text-zinc-950 dark:text-white tracking-tight truncate"
                    >
                      {selectedOrder.nama || 'Klien Tanpa Nama'}
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Masuk: {formatDate(selectedOrder.createdAt)}
                      </span>
                      {selectedOrder.updatedAt && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Update: {formatDate(selectedOrder.updatedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    aria-label="Tutup detail pesanan"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-sm">
                  {/* Data Pemesan */}
                  <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2.5 bg-zinc-50/50 dark:bg-zinc-900/30">
                    <h5 className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" /> Data Pemesan
                    </h5>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                      <div>
                        <dt className="text-zinc-400">Nama Lengkap</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.nama || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Nomor WhatsApp</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.whatsapp || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Email</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5 break-all">
                          {selectedOrder.email || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Brand / Instansi / Sosmed</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5 break-words">
                          {selectedOrder.sosmed || '-'}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  {/* Detail Pesanan */}
                  <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2.5 bg-zinc-50/50 dark:bg-zinc-900/30">
                    <h5 className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" /> Detail Pesanan
                    </h5>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                      <div>
                        <dt className="text-zinc-400">Jenis Layanan</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.layanan || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Kategori</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.kategori || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Jumlah Desain / Slide</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.jumlah ? `${selectedOrder.jumlah} pcs` : '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Deadline</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {formatDeadline(selectedOrder.deadline)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Estimasi Waktu</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.estimasiWaktu || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Perkiraan Budget</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.budget || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Ukuran / Format</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.format || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Gaya Visual</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5">
                          {selectedOrder.gaya || '-'}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-zinc-400">Tujuan Penggunaan</dt>
                        <dd className="font-semibold text-zinc-950 dark:text-white mt-0.5 whitespace-pre-line break-words">
                          {selectedOrder.tujuan || '-'}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  {/* Catatan & Materi */}
                  <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3 bg-zinc-50/50 dark:bg-zinc-900/30">
                    <h5 className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" /> Catatan &amp; Materi
                    </h5>

                    <div className="space-y-1 text-xs">
                      <p className="text-zinc-400">Briefing / Isi Materi</p>
                      <p className="text-zinc-900 dark:text-zinc-100 whitespace-pre-line break-words leading-relaxed bg-white dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800 rounded-xl p-3">
                        {selectedOrder.materi || 'Tidak ada briefing tertulis.'}
                      </p>
                    </div>

                    <div className="space-y-1 text-xs">
                      <p className="text-zinc-400">Link Google Drive / Aset Pendukung</p>
                      {safeDriveUrl ? (
                        <a
                          href={safeDriveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold hover:underline break-all"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>{selectedOrder.materiPendukung}</span>
                        </a>
                      ) : (
                        <p className="text-zinc-600 dark:text-zinc-400">
                          {selectedOrder.materiPendukung || '-'}
                        </p>
                      )}
                    </div>

                    {resolvedRefUrl && (
                      <div className="space-y-2 text-xs">
                        <p className="text-zinc-400">Gambar Referensi</p>
                        <div className="flex items-start gap-3">
                          <img
                            src={resolvedRefUrl}
                            alt="Gambar referensi pesanan"
                            onError={handleImageError}
                            className="w-24 h-24 rounded-xl object-cover border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 shrink-0"
                          />
                          {openableRefUrl && (
                            <a
                              href={openableRefUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/60 font-semibold hover:opacity-90 transition-opacity"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span>Buka Ukuran Penuh</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {selectedOrder.catatan && (
                      <div className="space-y-1 text-xs">
                        <p className="text-zinc-400">Catatan Khusus</p>
                        <p className="text-zinc-900 dark:text-zinc-100 whitespace-pre-line break-words leading-relaxed bg-white dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800 rounded-xl p-3">
                          {selectedOrder.catatan}
                        </p>
                      </div>
                    )}
                  </section>

                  {/* Estimasi Biaya */}
                  <section className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/60 p-4 space-y-2.5 bg-emerald-50/40 dark:bg-emerald-950/20">
                    <h5 className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                      Estimasi Biaya
                    </h5>
                    {breakdownItems.length > 0 && (
                      <div className="space-y-1.5 text-xs">
                        {breakdownItems.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-3 text-zinc-700 dark:text-zinc-300"
                          >
                            <span>{item.label}</span>
                            <span className="font-mono font-semibold text-zinc-950 dark:text-white shrink-0">
                              {formatIDR(item.price)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div
                      className={`flex items-baseline justify-between gap-3 ${
                        breakdownItems.length > 0
                          ? 'pt-2.5 border-t border-emerald-200/80 dark:border-emerald-900/60'
                          : ''
                      }`}
                    >
                      <span className="text-sm font-bold text-zinc-950 dark:text-white">
                        Total Estimasi
                      </span>
                      <span className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-400">
                        {formatIDR(selectedOrder.totalEstimasi)}
                      </span>
                    </div>
                  </section>
                </div>

                {/* Footer Actions */}
                <div className="px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0 bg-white dark:bg-[#0E0E11]">
                  <div className="flex items-center gap-2 flex-1 sm:flex-none">
                    <select
                      value={currentStatus}
                      onChange={(e) =>
                        void handleUpdateStatus(selectedOrder.id, e.target.value as any)
                      }
                      className="bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold rounded-xl px-3 py-2.5 text-black dark:text-white outline-none cursor-pointer"
                    >
                      <option value="pending">Pending</option>
                      <option value="proses">Diproses</option>
                      <option value="selesai">Selesai</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => handleDelete(selectedOrder)}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Chat WA</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(null)}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      <ConfirmModal
        isOpen={!!orderToDelete}
        title="Hapus Riwayat Order?"
        message={`Apakah Anda yakin ingin menghapus data order ${
          orderToDelete?.orderCode ? `#${orderToDelete.orderCode} ` : ''
        }dari "${orderToDelete?.nama || 'Pelanggan'}"? Tindakan ini permanen.`}
        confirmText="Hapus Order"
        cancelText="Batal"
        variant="danger"
        isProcessing={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => !isDeleting && setOrderToDelete(null)}
      />
    </div>
  );
}
