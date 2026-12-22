"use client";

import React, { useState, useEffect } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Plus, Search, ChevronRight, CheckCircle, Package, Truck, FileText, ArrowRight, Pencil, Trash2, Printer, ArrowDown, ArrowUp, RotateCcw, X, Wallet } from "lucide-react";
import { useFeatures } from "@/lib/FeatureContext";
import api from "@/lib/api";
import CreateSalesOrderModal from "@/components/sales/CreateSalesOrderModal";
import InvoiceModal from "@/components/sales/InvoiceModal";
import DeliveryNoteModal from "@/components/sales/DeliveryNoteModal";
import DpProformaModal from "@/components/sales/DpProformaModal";

const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0
    }).format(amount);
};
import toast from "react-hot-toast";

export default function SalesOrdersPage() {
  const { hasFeature } = useFeatures();
  const d = new Date();
  const [month, setMonth] = useState(d.getMonth() + 1);
  const [year, setYear] = useState(d.getFullYear());

  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  
  const [selectedSaleId, setSelectedSaleId] = useState<number | null>(null);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [isDeliveryNoteModalOpen, setIsDeliveryNoteModalOpen] = useState(false);
  const [dpProformaOrderId, setDpProformaOrderId] = useState<number | null>(null);
  const [isDpProformaModalOpen, setIsDpProformaModalOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [searchQuery, setSearchQuery] = useState("");
  const [accounts, setAccounts] = useState<any[]>([]);
  const [convertingOrder, setConvertingOrder] = useState<any | null>(null);
  const [convertSubmitting, setConvertSubmitting] = useState(false);
  const [convertForm, setConvertForm] = useState({
    dueDate: "",
    dpAmount: "",
    dpPercent: "",
    dpPaymentMethod: "CASH_TRANSFER" as "CASH_TRANSFER" | "POTONG_DEPOSIT",
    dpAccountId: "",
    dpDate: new Date().toISOString().split("T")[0]
  });

  const filteredOrders = orders.filter((order) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      order.orderNumber?.toLowerCase().includes(q) ||
      order.customer?.name?.toLowerCase().includes(q)
    );
  });

  const sortedOrders = [...filteredOrders].sort((a, b) => {
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    return sortOrder === "desc" ? dateB - dateA : dateA - dateB;
  });

  useEffect(() => {
    fetchOrders();
  }, [month, year]);

  useEffect(() => {
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      const res = await api.get("/finance/accounts");
      const loaded = res.data || [];
      setAccounts(loaded);
      if (loaded.length > 0) {
        setConvertForm((prev) => prev.dpAccountId ? prev : { ...prev, dpAccountId: loaded[0].id.toString() });
      }
    } catch (error) {
      console.error("Failed to fetch financial accounts:", error);
    }
  };

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/sales/orders?month=${month}&year=${year}`);
      setOrders(res.data);
    } catch (error) {
      console.error("Failed to fetch sales orders:", error);
      toast.error("Gagal memuat data pesanan B2B");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (id: number, newStatus: string) => {
    try {
      await api.patch(`/sales/orders/${id}/status`, { status: newStatus });
      toast.success(`Status diubah menjadi ${newStatus}`);
      fetchOrders();
    } catch (error) {
      toast.error("Gagal mengubah status pesanan");
    }
  };

  const openConvertModal = (order: any) => {
    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 30);
    const defaultDateStr = defaultDate.toISOString().split("T")[0];
    const plannedDp = Number(order.dpAmount || 0);
    const totalAmt = Number(order.totalAmount || 0);
    const custDeposit = Number(order.customerDepositBalance || 0);

    setConvertForm({
      dueDate: defaultDateStr,
      dpAmount: plannedDp > 0 ? Math.round(plannedDp).toString() : "",
      dpPercent: plannedDp > 0 && totalAmt > 0 ? String(Math.round((plannedDp / totalAmt) * 10000) / 100) : "",
      dpPaymentMethod: plannedDp > 0 && custDeposit >= plannedDp ? "POTONG_DEPOSIT" : "CASH_TRANSFER",
      dpAccountId: accounts.length > 0 ? accounts[0].id.toString() : "",
      dpDate: new Date().toISOString().split("T")[0]
    });
    fetchAccounts();
    setConvertingOrder(order);
  };

  const handleConfirmConvertToInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingOrder) return;
    const parsedDp = Math.max(0, parseFloat(convertForm.dpAmount || "0") || 0);
    if (parsedDp > convertingOrder.totalAmount + 0.01) {
      return toast.error("Nominal DP tidak boleh melebihi total tagihan");
    }
    if (parsedDp > 0 && convertForm.dpPaymentMethod === "CASH_TRANSFER" && !convertForm.dpAccountId) {
      return toast.error("Pilih akun Kas/Bank penerima DP");
    }
    if (parsedDp > 0 && convertForm.dpPaymentMethod === "POTONG_DEPOSIT" && parsedDp > Number(convertingOrder.customerDepositBalance || 0) + 0.01) {
      return toast.error("Nominal DP melebihi saldo deposit customer");
    }

    try {
      setConvertSubmitting(true);
      const res = await api.post(`/sales/orders/${convertingOrder.id}/convert`, {
        dueDate: convertForm.dueDate,
        dpAmount: parsedDp,
        dpPaymentMethod: convertForm.dpPaymentMethod,
        dpAccountId: parsedDp > 0 && convertForm.dpPaymentMethod === "CASH_TRANSFER" ? convertForm.dpAccountId : null,
        dpDate: convertForm.dpDate
      });
      toast.success(res.data.message || "Berhasil dikonversi ke Invoice");
      setConvertingOrder(null);
      fetchOrders();
    } catch (error: any) {
      toast.error(error.response?.data?.error || "Gagal mengonversi pesanan");
    } finally {
      setConvertSubmitting(false);
    }
  };

  const handleRevertInvoice = async (id: number) => {
    if (!confirm("Apakah Anda yakin ingin membatalkan Invoice ini?\n\nStok barang yang sudah terpotong akan dikembalikan ke gudang, dan pesanan ini akan kembali berstatus PO (Dikemas) agar dapat diedit.")) return;
    try {
      const res = await api.post(`/sales/orders/${id}/revert-invoice`);
      toast.success(res.data.message || "Berhasil membatalkan invoice");
      fetchOrders();
    } catch (error: any) {
      toast.error(error.response?.data?.error || "Gagal membatalkan invoice");
    }
  };

  const handleDeleteOrder = async (id: number) => {
    if (!confirm("Apakah Anda yakin ingin menghapus pesanan (PO) ini? Tindakan ini tidak dapat dibatalkan.")) return;
    try {
      await api.delete(`/sales/orders/${id}`);
      toast.success("Pesanan berhasil dihapus");
      fetchOrders();
    } catch (error: any) {
      toast.error(error.response?.data?.error || "Gagal menghapus pesanan");
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return <span className="px-3 py-1.5 text-[8px] font-black uppercase tracking-widest text-amber-400 bg-amber-400/10 rounded-xl border border-amber-400/20">Menunggu Approval</span>;
      case "APPROVED":
        return <span className="px-3 py-1.5 text-[8px] font-black uppercase tracking-widest text-indigo-400 bg-indigo-400/10 rounded-xl border border-indigo-400/20">Disetujui</span>;
      case "PREPARING":
        return <span className="px-3 py-1.5 text-[8px] font-black uppercase tracking-widest text-orange-400 bg-orange-400/10 rounded-xl border border-orange-400/20">Dikemas</span>;
      case "SHIPPED":
        return <span className="px-3 py-1.5 text-[8px] font-black uppercase tracking-widest text-purple-400 bg-purple-400/10 rounded-xl border border-purple-400/20">Dalam Pengiriman</span>;
      case "INVOICED":
        return <span className="px-3 py-1.5 text-[8px] font-black uppercase tracking-widest text-emerald-400 bg-emerald-400/10 rounded-xl border border-emerald-400/20">Ditagihkan (Invoice)</span>;
      case "CANCELLED":
        return <span className="px-3 py-1.5 text-[8px] font-black uppercase tracking-widest text-rose-400 bg-rose-400/10 rounded-xl border border-rose-400/20">Dibatalkan</span>;
      default:
        return <span className="px-3 py-1.5 text-[8px] font-black uppercase tracking-widest text-slate-400 bg-slate-400/10 rounded-xl border border-slate-400/20">{status}</span>;
    }
  };

  const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() + 1 - i);

  if (!hasFeature("CRM") && !hasFeature("INVENTORY")) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <Package className="h-16 w-16 text-slate-755 mb-4 animate-pulse" />
        <h2 className="text-xl font-black italic uppercase tracking-widest text-white">Akses Ditolak</h2>
        <p className="text-slate-500 font-bold uppercase tracking-widest text-[9px] mt-2 max-w-sm">Anda membutuhkan modul Penjualan & Inventaris untuk mengakses B2B Sales Orders.</p>
      </div>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-6 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-300 print:hidden">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-slate-900/50 p-8 rounded-[2.5rem] shadow-2xl border border-slate-800 backdrop-blur-xl">
          <div>
            <h1 className="text-2xl font-black italic uppercase tracking-widest text-white leading-none">B2B Sales Orders (PO)</h1>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] mt-3 italic">B2B Procurement Tracking & Fulfillment Vector</p>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="CARI NOMOR PO ATAU PELANGGAN..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl py-3 pl-11 pr-4 text-[10px] font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all italic tracking-widest uppercase"
              />
            </div>
            <div className="flex items-center gap-3 w-full sm:w-auto text-[10px] uppercase tracking-widest font-bold text-slate-300">
                <select
                    value={month}
                    onChange={(e) => setMonth(parseInt(e.target.value))}
                    className="bg-slate-950/50 border border-white/10 rounded-2xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                >
                    {months.map((m, i) => (
                        <option key={i} value={i + 1}>{m}</option>
                    ))}
                </select>
                <select
                    value={year}
                    onChange={(e) => setYear(parseInt(e.target.value))}
                    className="bg-slate-950/50 border border-white/10 rounded-2xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                >
                    {years.map(y => (
                        <option key={y} value={y}>{y}</option>
                    ))}
                </select>
            </div>
            <button
              onClick={() => {
                setSelectedOrderId(null);
                setIsModalOpen(true);
              }}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-widest italic transition-all shadow-lg shadow-indigo-600/20 border border-white/10 active:scale-95 w-full sm:w-auto justify-center"
            >
              <Plus className="h-4 w-4 stroke-[3px]" />
              <span>Buat Pesanan (PO)</span>
            </button>
          </div>
        </div>

        {/* Orders List */}
        <div className="bg-slate-900/40 rounded-[2.5rem] border border-white/5 shadow-2xl overflow-hidden backdrop-blur-2xl">
          <div className="p-6 border-b border-white/5 flex justify-between items-center bg-slate-950/30">
            <h2 className="font-black italic tracking-widest text-white uppercase text-[10px]">Daftar Pesanan</h2>
          </div>
          {loading ? (
            <div className="p-12 text-center text-slate-500 font-bold uppercase tracking-widest text-[10px] italic">Memuat data...</div>
          ) : orders.length === 0 ? (
            <div className="p-12 text-center flex flex-col items-center">
              <div className="bg-slate-950 p-4 rounded-3xl border border-white/5 mb-4 text-slate-600 shadow-inner">
                <FileText className="h-8 w-8" />
              </div>
              <h3 className="text-xs font-black italic tracking-widest text-white uppercase">Belum Ada Pesanan</h3>
              <p className="text-slate-500 text-[9px] uppercase font-bold tracking-widest max-w-sm mt-2">Pesanan (PO) baru dari pelanggan B2B akan muncul di sini.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-950 text-[9px] font-black uppercase text-slate-500 tracking-[0.2em] border-b border-white/5 italic">
                  <tr>
                    <th 
                      className="px-8 py-5 cursor-pointer hover:text-white transition-colors group"
                      onClick={() => setSortOrder(prev => prev === "desc" ? "asc" : "desc")}
                    >
                      <div className="flex items-center gap-2">
                        <span>Nomor PO / Tanggal</span>
                        <div className="bg-white/5 p-1 rounded">
                          {sortOrder === "desc" ? (
                            <ArrowDown className="w-3 h-3" />
                          ) : (
                            <ArrowUp className="w-3 h-3" />
                          )}
                        </div>
                      </div>
                    </th>
                    <th className="px-8 py-5">Pelanggan</th>
                    <th className="px-8 py-5 text-right">Total Tagihan</th>
                    <th className="px-8 py-5">Status</th>
                    <th className="px-8 py-5 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 italic">
                  {sortedOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-white/5 transition-colors">
                      <td className="px-8 py-5">
                        <div className="font-black text-white text-[11px] uppercase tracking-tighter">{order.orderNumber}</div>
                        <div className="text-[10px] font-bold text-slate-500 mt-1.5">{new Date(order.date).toLocaleDateString('id-ID')}</div>
                      </td>
                      <td className="px-8 py-5">
                        <div className="font-black text-slate-300 text-[11px] uppercase">{order.customer?.name}</div>
                        <div className="text-[10px] font-bold text-slate-500 mt-1.5">{order.items?.length || 0} item dipesan</div>
                      </td>
                      <td className="px-8 py-5 text-right">
                        <div className="font-black text-white text-[11px] tracking-widest">{formatCurrency(order.totalAmount)}</div>
                        {order.taxRate > 0 && (
                          <div className="text-[10px] text-amber-500 font-bold mt-1">
                            PPN {order.taxRate}% (+{formatCurrency(order.taxAmount)})
                          </div>
                        )}
                        {order.status !== 'INVOICED' && Number(order.dpAmount || 0) > 0 && (
                          <div className="text-[10px] text-emerald-400 font-bold mt-1">
                            Rencana DP: {formatCurrency(Number(order.dpAmount))}
                          </div>
                        )}
                        {order.status === 'INVOICED' && order.saleSummary && (
                          <div className="mt-1">
                            {order.saleSummary.status === 'PAID' ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[9px] font-black uppercase">
                                Lunas
                              </span>
                            ) : Number(order.saleSummary.paidAmount || 0) > 0 ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-black">
                                DP/Bayar: {formatCurrency(Number(order.saleSummary.paidAmount))} • Sisa {formatCurrency(Math.max(0, Number(order.saleSummary.totalAmount) - Number(order.saleSummary.paidAmount)))}
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 text-[9px] font-black uppercase">
                                Belum Bayar
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-8 py-5">
                        {getStatusBadge(order.status)}
                      </td>
                      <td className="px-8 py-5 text-center">
                        <div className="flex items-center justify-center gap-2.5">
                          {order.status === 'PENDING' && (
                            <>
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'APPROVED')}
                                className="p-2.5 bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 rounded-xl transition-all border border-indigo-500/20 active:scale-90"
                                title="Setujui Pesanan"
                              >
                                <CheckCircle className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedOrderId(order.id);
                                  setIsModalOpen(true);
                                }}
                                className="p-2.5 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 rounded-xl transition-all border border-blue-500/20 active:scale-90"
                                title="Edit Pesanan"
                              >
                                <Pencil className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                              <button
                                onClick={() => handleDeleteOrder(order.id)}
                                className="p-2.5 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 rounded-xl transition-all border border-rose-500/20 active:scale-90"
                                title="Hapus Pesanan"
                              >
                                <Trash2 className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                            </>
                          )}
                          {order.status === 'APPROVED' && (
                            <>
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'PREPARING')}
                                className="p-2.5 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 rounded-xl transition-all border border-amber-500/20 active:scale-90"
                                title="Bungkus / Kemas"
                              >
                                <Package className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedOrderId(order.id);
                                  setIsModalOpen(true);
                                }}
                                className="p-2.5 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 rounded-xl transition-all border border-blue-500/20 active:scale-90"
                                title="Edit Pesanan"
                              >
                                <Pencil className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                              <button
                                onClick={() => handleDeleteOrder(order.id)}
                                className="p-2.5 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 rounded-xl transition-all border border-rose-500/20 active:scale-90"
                                title="Hapus Pesanan"
                              >
                                <Trash2 className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                            </>
                          )}
                          {order.status === 'PREPARING' && (
                            <>
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'SHIPPED')}
                                className="p-2.5 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 rounded-xl transition-all border border-purple-500/20 active:scale-90"
                                title="Kirim Pesanan"
                              >
                                <Truck className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedOrderId(order.id);
                                  setIsModalOpen(true);
                                }}
                                className="p-2.5 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 rounded-xl transition-all border border-blue-500/20 active:scale-90"
                                title="Edit Pesanan"
                              >
                                <Pencil className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                              <button
                                onClick={() => handleDeleteOrder(order.id)}
                                className="p-2.5 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 rounded-xl transition-all border border-rose-500/20 active:scale-90"
                                title="Hapus Pesanan"
                              >
                                <Trash2 className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                            </>
                          )}
                          {order.status === 'SHIPPED' && (
                            <>
                              <button
                                onClick={() => {
                                  setSelectedOrderId(order.id);
                                  setIsDeliveryNoteModalOpen(true);
                                }}
                                className="px-3.5 py-2 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 font-black rounded-xl text-[9px] uppercase tracking-widest flex items-center gap-1.5 transition-all border border-amber-500/20 active:scale-95"
                                title="Cetak Surat Jalan Pengiriman"
                              >
                                <Truck className="w-3.5 h-3.5 stroke-[3.5px]" />
                                <span>Surat Jalan</span>
                              </button>
                              <button
                                onClick={() => handleDeleteOrder(order.id)}
                                className="p-2.5 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 rounded-xl transition-all border border-rose-500/20 active:scale-90"
                                title="Hapus Pesanan"
                              >
                                <Trash2 className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                            </>
                          )}
                          {order.status !== 'INVOICED' && order.status !== 'CANCELLED' && Number(order.dpAmount || 0) > 0 && (
                            <button
                              onClick={() => {
                                setDpProformaOrderId(order.id);
                                setIsDpProformaModalOpen(true);
                              }}
                              className="px-3.5 py-2 bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 font-black rounded-xl text-[9px] uppercase tracking-widest flex items-center gap-1.5 transition-all border border-cyan-500/20 active:scale-95"
                              title="Cetak Invoice Tagihan DP Awal (Proforma)"
                            >
                              <FileText className="w-3.5 h-3.5 stroke-[3px]" />
                              <span>Tagihan DP</span>
                            </button>
                          )}
                          {(order.status === 'SHIPPED' || order.status === 'APPROVED' || order.status === 'PREPARING') && (
                            <button
                              onClick={() => openConvertModal(order)}
                              className="px-3.5 py-2 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 font-black rounded-xl text-[9px] uppercase tracking-widest flex items-center gap-1.5 transition-all border border-emerald-500/20 active:scale-95"
                              title="Konversi ke Invoice (dengan opsi DP) & Potong Stok"
                            >
                              <span>Tagih</span>
                              <ArrowRight className="w-3.5 h-3.5 stroke-[3px]" />
                            </button>
                          )}
                          {order.status === 'INVOICED' && (
                            <>
                              <button
                                onClick={() => {
                                  setSelectedSaleId(order.saleId);
                                  setIsInvoiceModalOpen(true);
                                }}
                                className="px-3.5 py-2 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 font-black rounded-xl text-[9px] uppercase tracking-widest flex items-center gap-1.5 transition-all border border-emerald-500/20 active:scale-95"
                                title="Cetak/Lihat Invoice"
                              >
                                <Printer className="w-3.5 h-3.5 stroke-[3.5px]" />
                                <span>Invoice</span>
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedOrderId(order.id);
                                  setIsDeliveryNoteModalOpen(true);
                                }}
                                className="px-3.5 py-2 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 font-black rounded-xl text-[9px] uppercase tracking-widest flex items-center gap-1.5 transition-all border border-amber-500/20 active:scale-95"
                                title="Cetak Surat Jalan Pengiriman"
                              >
                                <Truck className="w-3.5 h-3.5 stroke-[3.5px]" />
                                <span>Surat Jalan</span>
                              </button>
                              <button
                                onClick={() => handleRevertInvoice(order.id)}
                                className="p-2.5 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20 rounded-xl transition-all border border-orange-500/20 active:scale-90"
                                title="Batalkan Invoice & Edit PO"
                              >
                                <RotateCcw className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                              <button
                                onClick={() => handleDeleteOrder(order.id)}
                                className="p-2.5 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 rounded-xl transition-all border border-rose-500/20 active:scale-90"
                                title="Hapus Pesanan"
                              >
                                <Trash2 className="w-4 h-4 stroke-[2.5px]" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <CreateSalesOrderModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedOrderId(null);
          }}
          onSuccess={fetchOrders}
          orderId={selectedOrderId}
        />

        {selectedSaleId && (
            <InvoiceModal
              isOpen={isInvoiceModalOpen}
              onClose={() => {
                setIsInvoiceModalOpen(false);
                setSelectedSaleId(null);
              }}
              saleId={selectedSaleId}
            />
        )}

        {selectedOrderId && (
            <DeliveryNoteModal
              isOpen={isDeliveryNoteModalOpen}
              onClose={() => {
                setIsDeliveryNoteModalOpen(false);
                setSelectedOrderId(null);
              }}
              orderId={selectedOrderId}
            />
        )}

        {dpProformaOrderId && (
            <DpProformaModal
              isOpen={isDpProformaModalOpen}
              onClose={() => {
                setIsDpProformaModalOpen(false);
                setDpProformaOrderId(null);
              }}
              orderId={dpProformaOrderId}
            />
        )}

        {/* Modal Konversi ke Invoice & Pengaturan DP */}
        {convertingOrder && (() => {
          const total = Number(convertingOrder.totalAmount || 0);
          const parsedDp = Math.max(0, parseFloat(convertForm.dpAmount || "0") || 0);
          const sisa = Math.max(0, total - Math.min(parsedDp, total));
          const custDeposit = Number(convertingOrder.customerDepositBalance || 0);

          return (
            <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md" onClick={() => !convertSubmitting && setConvertingOrder(null)} />
              <div className="relative bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden text-white animate-in zoom-in-95 duration-200">
                <div className="px-6 py-5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-widest text-white">Konversi ke Invoice & DP</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {convertingOrder.orderNumber} • {convertingOrder.customer?.name}
                    </p>
                  </div>
                  <button onClick={() => setConvertingOrder(null)} className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleConfirmConvertToInvoice} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
                  <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Tagihan PO</p>
                      <p className="text-xl font-black text-white mt-0.5">{formatCurrency(total)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">Sisa Piutang</p>
                      <p className="text-xl font-black text-amber-300 mt-0.5">{formatCurrency(sisa)}</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                      Tanggal Jatuh Tempo Invoice *
                    </label>
                    <input
                      type="date"
                      required
                      value={convertForm.dueDate}
                      onChange={(e) => setConvertForm({ ...convertForm, dueDate: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm font-bold text-white outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* Section DP */}
                  <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                        Uang Muka / DP Diterima (Opsional)
                      </label>
                      <div className="flex items-center gap-1.5">
                        {[
                          { label: "0%", pct: 0 },
                          { label: "30%", pct: 30 },
                          { label: "50%", pct: 50 },
                          { label: "100%", pct: 100 }
                        ].map((opt) => (
                          <button
                            key={opt.pct}
                            type="button"
                            onClick={() => setConvertForm({
                              ...convertForm,
                              dpPercent: opt.pct === 0 ? "" : String(opt.pct),
                              dpAmount: opt.pct === 0 ? "" : Math.round((total * opt.pct) / 100).toString()
                            })}
                            className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-emerald-600/30 border border-slate-700 text-[10px] font-black text-slate-300 hover:text-emerald-300 transition-all"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="relative col-span-1">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          placeholder="Persen"
                          value={convertForm.dpPercent}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "") {
                              setConvertForm({ ...convertForm, dpPercent: "", dpAmount: "" });
                              return;
                            }
                            const pctVal = Math.max(0, Math.min(100, parseFloat(raw) || 0));
                            setConvertForm({
                              ...convertForm,
                              dpPercent: raw,
                              dpAmount: pctVal > 0 ? Math.round((total * pctVal) / 100).toString() : ""
                            });
                          }}
                          className="w-full bg-slate-950 border border-emerald-500/30 rounded-xl pl-3 pr-7 py-2.5 text-base font-black text-emerald-300 outline-none focus:border-emerald-400 text-right"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-emerald-500 pointer-events-none">%</span>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={total}
                        placeholder="Nominal Rp (0 jika tanpa DP)"
                        value={convertForm.dpAmount}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const num = parseFloat(raw);
                          const nextPct = (!raw || isNaN(num) || num <= 0 || total <= 0)
                            ? ""
                            : String(Math.round((Math.min(num, total) / total) * 10000) / 100);
                          setConvertForm({ ...convertForm, dpAmount: raw, dpPercent: nextPct });
                        }}
                        className="col-span-2 w-full bg-slate-950 border border-emerald-500/30 rounded-xl px-4 py-2.5 text-base font-black text-emerald-300 outline-none focus:border-emerald-400"
                      />
                    </div>

                    {parsedDp > 0 && (
                      <div className="space-y-3 pt-2 border-t border-emerald-500/20">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setConvertForm({ ...convertForm, dpPaymentMethod: "CASH_TRANSFER" })}
                            className={`p-2.5 rounded-xl border text-left text-[11px] font-bold transition-all ${
                              convertForm.dpPaymentMethod === "CASH_TRANSFER"
                                ? "bg-emerald-600/20 border-emerald-500 text-emerald-300"
                                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                            }`}
                          >
                            Transfer / Tunai (Kas/Bank)
                          </button>
                          <button
                            type="button"
                            disabled={custDeposit <= 0}
                            onClick={() => setConvertForm({ ...convertForm, dpPaymentMethod: "POTONG_DEPOSIT" })}
                            className={`p-2.5 rounded-xl border text-left text-[11px] font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                              convertForm.dpPaymentMethod === "POTONG_DEPOSIT"
                                ? "bg-indigo-600/20 border-indigo-500 text-indigo-300"
                                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                            }`}
                          >
                            <span className="flex items-center gap-1"><Wallet className="w-3.5 h-3.5" /> Potong Deposit</span>
                            <span className="block text-[9px] font-normal text-slate-400 mt-0.5">
                              Saldo: {formatCurrency(custDeposit)}
                            </span>
                          </button>
                        </div>

                        {convertForm.dpPaymentMethod === "CASH_TRANSFER" && (
                          <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
                              Akun Kas / Bank Penerima DP *
                            </label>
                            <select
                              required
                              value={convertForm.dpAccountId}
                              onChange={(e) => setConvertForm({ ...convertForm, dpAccountId: e.target.value })}
                              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-none focus:border-emerald-500"
                            >
                              <option value="">-- Pilih Akun Kas / Bank --</option>
                              {accounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name} (Saldo: {formatCurrency(Number(acc.balance || 0))})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
                            Tanggal Pembayaran DP
                          </label>
                          <input
                            type="date"
                            value={convertForm.dpDate}
                            onChange={(e) => setConvertForm({ ...convertForm, dpDate: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Stok barang akan terpotong otomatis saat dikonversi. Jika ada DP, status invoice otomatis menjadi <strong className="text-amber-300">Terbayar Sebagian (DP)</strong> atau <strong className="text-emerald-300">Lunas</strong>.
                  </p>

                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      disabled={convertSubmitting}
                      onClick={() => setConvertingOrder(null)}
                      className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={convertSubmitting}
                      className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black uppercase tracking-wider text-white shadow-lg disabled:opacity-50"
                    >
                      {convertSubmitting ? "Memproses..." : "Terbitkan Invoice"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}
      </div>
    </DashboardLayout>
  );
}
