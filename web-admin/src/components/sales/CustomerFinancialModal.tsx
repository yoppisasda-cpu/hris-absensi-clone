'use client';

import { useState, useEffect } from "react";
import {
    X, Wallet, ArrowDownRight, ArrowUpRight,
    Receipt, FileText, Plus, Scissors,
    RefreshCw, Download, CreditCard, CheckCircle2
} from "lucide-react";
import api from "@/lib/api";

interface CustomerFinancialModalProps {
    isOpen: boolean;
    onClose: () => void;
    customer: any;
    onSuccess?: () => void;
}

export default function CustomerFinancialModal({
    isOpen,
    onClose,
    customer,
    onSuccess
}: CustomerFinancialModalProps) {
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [financialData, setFinancialData] = useState<any>(null);
    const [activeTab, setActiveTab] = useState<'SUMMARY' | 'DEPOSIT' | 'USE_DEPOSIT'>('SUMMARY');

    // Form Kelola Deposit (Setor / Refund)
    const [depositAction, setDepositAction] = useState<'DEPOSIT' | 'DEPOSIT_REFUND'>('DEPOSIT');
    const [depositAmount, setDepositAmount] = useState<number | ''>('');
    const [depositAccountId, setDepositAccountId] = useState<string>('');
    const [depositRef, setDepositRef] = useState('');
    const [depositNotes, setDepositNotes] = useState('');

    // Form Potong Deposit ke Tagihan (DEPOSIT_USED)
    const [selectedSaleId, setSelectedSaleId] = useState<string>('');
    const [useDepositAmount, setUseDepositAmount] = useState<number | ''>('');
    const [useDepositNotes, setUseDepositNotes] = useState('');

    useEffect(() => {
        if (isOpen && customer?.id) {
            fetchFinancials();
        }
    }, [isOpen, customer?.id]);

    const fetchFinancials = async () => {
        try {
            setLoading(true);
            const res = await api.get(`/customers/${customer.id}/financials`);
            setFinancialData(res.data);

            if (res.data?.accounts?.length > 0 && !depositAccountId) {
                setDepositAccountId(String(res.data.accounts[0].id));
            }
            if (res.data?.unpaidSales?.length > 0) {
                const firstSale = res.data.unpaidSales[0];
                setSelectedSaleId(String(firstSale.id));
                const sisa = Math.max(0, (firstSale.totalAmount || 0) - (firstSale.paidAmount || 0));
                const maxUse = Math.min(sisa, res.data?.depositBalance || 0);
                setUseDepositAmount(maxUse > 0 ? Math.round(maxUse) : '');
            } else {
                setSelectedSaleId('');
                setUseDepositAmount('');
            }
        } catch (error) {
            console.error("Gagal mengambil data finansial customer B2B", error);
        } finally {
            setLoading(false);
        }
    };

    const handleExport = async () => {
        try {
            setExporting(true);
            const response = await api.get(`/customers/${customer.id}/financials/export`, {
                responseType: 'blob'
            });
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            const safeName = (customer?.name || 'Customer_B2B').replace(/[^a-zA-Z0-9_-]/g, '_');
            link.setAttribute('download', `Buku_Finansial_B2B_${safeName}_${new Date().toISOString().split('T')[0]}.xlsx`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error("Gagal mengekspor buku finansial customer B2B", error);
            alert("Gagal mengunduh file Excel Buku Finansial Customer B2B");
        } finally {
            setExporting(false);
        }
    };

    const handleDepositSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!depositAmount || Number(depositAmount) <= 0) {
            alert("Nominal harus lebih dari 0");
            return;
        }
        if (!depositAccountId) {
            alert("Pilih akun Kas/Bank terlebih dahulu");
            return;
        }

        try {
            setSubmitting(true);
            await api.post(`/customers/${customer.id}/transactions`, {
                type: depositAction,
                amount: Number(depositAmount),
                paymentMethod: 'TRANSFER',
                financialAccountId: Number(depositAccountId),
                referenceNumber: depositRef || null,
                notes: depositNotes || null,
                date: new Date().toISOString()
            });

            alert(
                depositAction === 'DEPOSIT'
                    ? "Setoran deposit customer B2B berhasil dicatat"
                    : "Pengembalian (refund) deposit customer berhasil dicatat"
            );
            setDepositAmount('');
            setDepositRef('');
            setDepositNotes('');
            await fetchFinancials();
            if (onSuccess) onSuccess();
            setActiveTab('SUMMARY');
        } catch (error: any) {
            alert(error.response?.data?.error || "Gagal memproses transaksi deposit customer");
        } finally {
            setSubmitting(false);
        }
    };

    const handleUseDepositSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedSaleId) {
            alert("Pilih invoice tagihan yang akan dipotong deposit");
            return;
        }
        if (!useDepositAmount || Number(useDepositAmount) <= 0) {
            alert("Nominal potong deposit harus lebih dari 0");
            return;
        }

        try {
            setSubmitting(true);
            await api.post(`/customers/${customer.id}/transactions`, {
                type: 'DEPOSIT_USED',
                amount: Number(useDepositAmount),
                paymentMethod: 'POTONG_DEPOSIT',
                saleId: Number(selectedSaleId),
                notes: useDepositNotes || null,
                date: new Date().toISOString()
            });

            alert("Pemotongan deposit terhadap tagihan invoice berhasil dicatat");
            setUseDepositNotes('');
            await fetchFinancials();
            if (onSuccess) onSuccess();
            setActiveTab('SUMMARY');
        } catch (error: any) {
            alert(error.response?.data?.error || "Gagal memproses potong deposit");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSelectSale = (saleIdStr: string) => {
        setSelectedSaleId(saleIdStr);
        const found = financialData?.unpaidSales?.find((s: any) => String(s.id) === saleIdStr);
        if (found) {
            const sisa = Math.max(0, (found.totalAmount || 0) - (found.paidAmount || 0));
            const maxUse = Math.min(sisa, financialData?.depositBalance || 0);
            setUseDepositAmount(maxUse > 0 ? Math.round(maxUse) : '');
        }
    };

    const jumpToUseDeposit = (sale: any) => {
        setSelectedSaleId(String(sale.id));
        const sisa = Math.max(0, (sale.totalAmount || 0) - (sale.paidAmount || 0));
        const maxUse = Math.min(sisa, financialData?.depositBalance || 0);
        setUseDepositAmount(maxUse > 0 ? Math.round(maxUse) : '');
        setActiveTab('USE_DEPOSIT');
    };

    if (!isOpen) return null;

    const depositBalance = financialData?.depositBalance || 0;
    const receivableBalance = financialData?.receivableBalance || 0;
    const activeContractsCount = (financialData?.contracts || []).filter((c: any) => c.status === 'ACTIVE').length;
    const selectedSaleObj = financialData?.unpaidSales?.find((s: any) => String(s.id) === selectedSaleId);
    const selectedSaleRemaining = selectedSaleObj
        ? Math.max(0, (selectedSaleObj.totalAmount || 0) - (selectedSaleObj.paidAmount || 0))
        : 0;
    const maxDeductibleForSelected = Math.min(depositBalance, selectedSaleRemaining);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-white">

                {/* MODAL HEADER */}
                <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                            <Wallet className="h-6 w-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h2 className="text-xl font-black uppercase tracking-tight text-white">{customer?.name}</h2>
                                <span className="px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                                    KLIEN B2B {activeContractsCount > 0 ? `• ${activeContractsCount} KONTRAK AKTIF` : ''}
                                </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1">Buku Finansial Customer B2B: Gabungan Saldo Deposit, Piutang Tempo & Plafon Kontrak</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={handleExport}
                            disabled={exporting || loading}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/30 transition-all flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
                            title="Export Buku Finansial Customer B2B ke Excel"
                        >
                            <Download size={14} className={exporting ? "animate-bounce" : ""} />
                            {exporting ? "Mengunduh..." : "Export Excel"}
                        </button>
                        <button
                            onClick={onClose}
                            className="p-2 rounded-xl text-slate-500 hover:text-white hover:bg-slate-800 transition-all"
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* 3 FINANCIAL SUMMARY CARDS */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-6 bg-slate-950/30 border-b border-slate-800 shrink-0">
                    {/* 1. SALDO DEPOSIT CUSTOMER */}
                    <div className="bg-slate-900/90 border border-emerald-500/20 p-4 rounded-2xl relative overflow-hidden">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black text-emerald-400 uppercase tracking-widest">Saldo Deposit Customer</span>
                            <ArrowDownRight className="h-4 w-4 text-emerald-400" />
                        </div>
                        <p className="text-2xl font-black text-white">
                            Rp {depositBalance.toLocaleString('id-ID')}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1 italic">Uang muka / titipan dana klien B2B</p>
                    </div>

                    {/* 2. PIUTANG TEMPO BERJALAN */}
                    <div className="bg-slate-900/90 border border-rose-500/20 p-4 rounded-2xl relative overflow-hidden">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black text-rose-400 uppercase tracking-widest">Piutang Tagihan Tempo</span>
                            <ArrowUpRight className="h-4 w-4 text-rose-400" />
                        </div>
                        <p className="text-2xl font-black text-rose-400">
                            Rp {receivableBalance.toLocaleString('id-ID')}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1 italic">
                            {financialData?.unpaidSales?.length || 0} invoice belum lunas
                        </p>
                    </div>

                    {/* 3. PLAFON & KREDIT KONTRAK */}
                    <div className="bg-slate-900/90 border border-indigo-500/20 p-4 rounded-2xl relative overflow-hidden">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">Plafon Kredit Kontrak</span>
                            <CreditCard className="h-4 w-4 text-indigo-400" />
                        </div>
                        <p className="text-xl font-black text-indigo-300">
                            {financialData?.hasUnlimitedCredit
                                ? 'Tanpa Batas (Unlimited)'
                                : `Rp ${(financialData?.totalCreditLimit || 0).toLocaleString('id-ID')}`}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1 italic">
                            Terpakai: Rp {(financialData?.totalUsedCredit || 0).toLocaleString('id-ID')}
                        </p>
                    </div>
                </div>

                {/* NAVIGATION TABS */}
                <div className="flex items-center border-b border-slate-800 bg-slate-900 px-6 gap-2 overflow-x-auto">
                    <button
                        onClick={() => setActiveTab('SUMMARY')}
                        className={`py-3.5 px-4 text-xs font-black uppercase tracking-wider border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                            activeTab === 'SUMMARY'
                                ? 'border-amber-400 text-amber-400'
                                : 'border-transparent text-slate-400 hover:text-white'
                        }`}
                    >
                        <FileText size={15} /> Riwayat Mutasi & Tagihan
                    </button>
                    <button
                        onClick={() => setActiveTab('DEPOSIT')}
                        className={`py-3.5 px-4 text-xs font-black uppercase tracking-wider border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                            activeTab === 'DEPOSIT'
                                ? 'border-emerald-400 text-emerald-400'
                                : 'border-transparent text-slate-400 hover:text-white'
                        }`}
                    >
                        <Plus size={15} /> Kelola Deposit (Setor / Refund)
                    </button>
                    <button
                        onClick={() => setActiveTab('USE_DEPOSIT')}
                        className={`py-3.5 px-4 text-xs font-black uppercase tracking-wider border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                            activeTab === 'USE_DEPOSIT'
                                ? 'border-indigo-400 text-indigo-400'
                                : 'border-transparent text-slate-400 hover:text-white'
                        }`}
                    >
                        <Scissors size={15} /> Potong Deposit ke Tagihan
                    </button>
                </div>

                {/* TAB CONTENT CONTAINER */}
                <div className="flex-1 overflow-y-auto p-6">
                    {loading ? (
                        <div className="flex items-center justify-center p-12 text-slate-500 font-bold text-sm">
                            <RefreshCw className="animate-spin mr-2" size={18} /> Memuat data finansial customer B2B...
                        </div>
                    ) : (
                        <>
                            {/* TAB 1: RIWAYAT MUTASI & DAFTAR TAGIHAN BELUM LUNAS */}
                            {activeTab === 'SUMMARY' && (
                                <div className="space-y-6">
                                    {/* Section A: Riwayat Mutasi Deposit */}
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">Riwayat Mutasi Deposit Customer</h3>
                                            <button
                                                onClick={fetchFinancials}
                                                className="text-xs text-amber-400 hover:underline flex items-center gap-1 font-bold"
                                            >
                                                <RefreshCw size={12} /> Segarkan
                                            </button>
                                        </div>

                                        {financialData?.transactions?.length === 0 ? (
                                            <div className="text-center py-10 border border-dashed border-slate-800 rounded-2xl text-slate-500 text-xs font-bold uppercase tracking-wider">
                                                Belum ada mutasi deposit untuk customer B2B ini.
                                            </div>
                                        ) : (
                                            <div className="overflow-x-auto border border-slate-800 rounded-2xl">
                                                <table className="w-full text-left text-xs">
                                                    <thead className="bg-slate-950/80 text-slate-400 uppercase font-black tracking-wider text-[10px]">
                                                        <tr>
                                                            <th className="px-4 py-3">Tanggal</th>
                                                            <th className="px-4 py-3">Jenis Transaksi</th>
                                                            <th className="px-4 py-3 text-right">Nominal</th>
                                                            <th className="px-4 py-3">Metode & Akun</th>
                                                            <th className="px-4 py-3">Referensi / Catatan</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-800/60 font-medium">
                                                        {financialData?.transactions?.map((tx: any) => {
                                                            const isAdd = tx.type === 'DEPOSIT';
                                                            return (
                                                                <tr key={tx.id} className="hover:bg-slate-800/30 transition-colors">
                                                                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                                                                        {new Date(tx.date || tx.createdAt).toLocaleDateString('id-ID', {
                                                                            day: '2-digit', month: 'short', year: 'numeric'
                                                                        })}
                                                                    </td>
                                                                    <td className="px-4 py-3">
                                                                        <span className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${
                                                                            tx.type === 'DEPOSIT'
                                                                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                                                                : tx.type === 'DEPOSIT_REFUND'
                                                                                ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                                                                                : 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/30'
                                                                        }`}>
                                                                            {tx.type === 'DEPOSIT' && 'Terima Deposit'}
                                                                            {tx.type === 'DEPOSIT_REFUND' && 'Refund Deposit'}
                                                                            {tx.type === 'DEPOSIT_USED' && 'Potong Tagihan'}
                                                                        </span>
                                                                    </td>
                                                                    <td className={`px-4 py-3 text-right font-bold whitespace-nowrap ${
                                                                        isAdd ? 'text-emerald-400' : 'text-amber-300'
                                                                    }`}>
                                                                        {isAdd ? '+' : '-'} Rp {Number(tx.amount || 0).toLocaleString('id-ID')}
                                                                    </td>
                                                                    <td className="px-4 py-3 text-slate-300">
                                                                        {tx.paymentMethod === 'POTONG_DEPOSIT' ? (
                                                                            <span className="text-indigo-300 font-bold">
                                                                                Potong Inv {tx.sale?.invoiceNumber || tx.referenceNumber || ''}
                                                                            </span>
                                                                        ) : (
                                                                            <span>{tx.financialAccount?.name || tx.paymentMethod || 'Kas/Bank'}</span>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-4 py-3 text-slate-400 max-w-xs truncate" title={tx.notes || tx.referenceNumber || '-'}>
                                                                        {tx.notes || tx.referenceNumber || '-'}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>

                                    {/* Section B: Daftar Tagihan Piutang Belum Lunas */}
                                    <div className="space-y-3 pt-2 border-t border-slate-800/80">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                                                <Receipt size={15} className="text-rose-400" />
                                                Tagihan Piutang Belum Lunas ({financialData?.unpaidSales?.length || 0})
                                            </h3>
                                        </div>

                                        {financialData?.unpaidSales?.length === 0 ? (
                                            <div className="text-center py-8 border border-dashed border-slate-800 rounded-2xl text-emerald-400/80 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2">
                                                <CheckCircle2 size={15} /> Semua tagihan invoice customer ini sudah lunas.
                                            </div>
                                        ) : (
                                            <div className="overflow-x-auto border border-slate-800 rounded-2xl">
                                                <table className="w-full text-left text-xs">
                                                    <thead className="bg-slate-950/80 text-slate-400 uppercase font-black tracking-wider text-[10px]">
                                                        <tr>
                                                            <th className="px-4 py-3">No. Invoice</th>
                                                            <th className="px-4 py-3">Tanggal</th>
                                                            <th className="px-4 py-3 text-right">Total</th>
                                                            <th className="px-4 py-3 text-right">Sisa Piutang</th>
                                                            <th className="px-4 py-3 text-center">Aksi</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-800/60 font-medium">
                                                        {financialData?.unpaidSales?.map((s: any) => {
                                                            const sisa = Math.max(0, (s.totalAmount || 0) - (s.paidAmount || 0));
                                                            return (
                                                                <tr key={s.id} className="hover:bg-slate-800/30 transition-colors">
                                                                    <td className="px-4 py-3 font-bold text-white">
                                                                        {s.invoiceNumber}
                                                                        {s.poNumber && <span className="block text-[10px] text-slate-500 font-normal">PO: {s.poNumber}</span>}
                                                                    </td>
                                                                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                                                                        {new Date(s.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                                        {s.dueDate && (
                                                                            <span className="block text-[10px] text-amber-400">
                                                                                JT: {new Date(s.dueDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-4 py-3 text-right text-slate-300 whitespace-nowrap">
                                                                        Rp {Number(s.totalAmount || 0).toLocaleString('id-ID')}
                                                                    </td>
                                                                    <td className="px-4 py-3 text-right font-black text-rose-400 whitespace-nowrap">
                                                                        Rp {sisa.toLocaleString('id-ID')}
                                                                    </td>
                                                                    <td className="px-4 py-3 text-center">
                                                                        <button
                                                                            type="button"
                                                                            disabled={depositBalance <= 0}
                                                                            onClick={() => jumpToUseDeposit(s)}
                                                                            className="px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/30 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                                                            title={depositBalance <= 0 ? 'Saldo deposit kosong' : 'Potong saldo deposit untuk melunasi tagihan ini'}
                                                                        >
                                                                            Potong Deposit
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* TAB 2: KELOLA DEPOSIT (TERIMA SETORAN / REFUND) */}
                            {activeTab === 'DEPOSIT' && (
                                <form onSubmit={handleDepositSubmit} className="space-y-6 max-w-xl mx-auto py-2">
                                    <div className="flex gap-4 p-1 bg-slate-950 rounded-2xl border border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => setDepositAction('DEPOSIT')}
                                            className={`flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                depositAction === 'DEPOSIT'
                                                    ? 'bg-emerald-600 text-white shadow-lg'
                                                    : 'text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            Terima Deposit Baru (Kas Masuk)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDepositAction('DEPOSIT_REFUND')}
                                            className={`flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                                                depositAction === 'DEPOSIT_REFUND'
                                                    ? 'bg-rose-600 text-white shadow-lg'
                                                    : 'text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            Refund Deposit (Kas Keluar)
                                        </button>
                                    </div>

                                    {depositAction === 'DEPOSIT_REFUND' && (
                                        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between text-xs">
                                            <span className="text-amber-300 font-bold">
                                                Saldo Deposit Tersedia: Rp {depositBalance.toLocaleString('id-ID')}
                                            </span>
                                            {depositBalance > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setDepositAmount(Math.round(depositBalance))}
                                                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 font-black uppercase text-[10px] hover:bg-amber-500/30"
                                                >
                                                    Refund Semua
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    <div className="space-y-4">
                                        <div>
                                            <label className="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">
                                                Nominal (Rp) *
                                            </label>
                                            <input
                                                type="number"
                                                required
                                                min="1"
                                                max={depositAction === 'DEPOSIT_REFUND' ? depositBalance : undefined}
                                                placeholder="Contoh: 10000000"
                                                value={depositAmount}
                                                onChange={(e) => setDepositAmount(e.target.value ? Number(e.target.value) : '')}
                                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-lg font-bold text-white focus:border-emerald-500 outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">
                                                {depositAction === 'DEPOSIT' ? 'Akun Kas / Bank Penerima *' : 'Akun Kas / Bank Sumber Refund *'}
                                            </label>
                                            <select
                                                required
                                                value={depositAccountId}
                                                onChange={(e) => setDepositAccountId(e.target.value)}
                                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm font-bold text-white focus:border-emerald-500 outline-none"
                                            >
                                                <option value="">-- Pilih Akun Kas / Bank --</option>
                                                {financialData?.accounts?.map((acc: any) => (
                                                    <option key={acc.id} value={acc.id}>
                                                        {acc.name} (Saldo: Rp {Number(acc.balance || 0).toLocaleString('id-ID')})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">
                                                No. Referensi / Bukti Transfer
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="Contoh: TRF-BCA-202612"
                                                value={depositRef}
                                                onChange={(e) => setDepositRef(e.target.value)}
                                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500 outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">
                                                Keterangan / Catatan
                                            </label>
                                            <textarea
                                                rows={2}
                                                placeholder="Contoh: Uang muka kontrak suplai bulan Desember"
                                                value={depositNotes}
                                                onChange={(e) => setDepositNotes(e.target.value)}
                                                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-white focus:border-emerald-500 outline-none"
                                            />
                                        </div>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={submitting || (depositAction === 'DEPOSIT_REFUND' && depositBalance <= 0)}
                                        className={`w-full py-4 rounded-2xl font-black uppercase tracking-wider text-white shadow-xl transition-all disabled:opacity-50 ${
                                            depositAction === 'DEPOSIT'
                                                ? 'bg-emerald-600 hover:bg-emerald-500'
                                                : 'bg-rose-600 hover:bg-rose-500'
                                        }`}
                                    >
                                        {submitting
                                            ? 'Memproses...'
                                            : depositAction === 'DEPOSIT'
                                            ? 'Simpan Penerimaan Deposit'
                                            : 'Simpan Pengembalian (Refund) Deposit'}
                                    </button>
                                </form>
                            )}

                            {/* TAB 3: POTONG DEPOSIT KE TAGIHAN / INVOICE */}
                            {activeTab === 'USE_DEPOSIT' && (
                                <form onSubmit={handleUseDepositSubmit} className="space-y-6 max-w-xl mx-auto py-2">
                                    <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-between">
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-indigo-300">Saldo Deposit Tersedia</p>
                                            <p className="text-xl font-black text-white mt-0.5">Rp {depositBalance.toLocaleString('id-ID')}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Total Piutang Aktif</p>
                                            <p className="text-xl font-black text-rose-400 mt-0.5">Rp {receivableBalance.toLocaleString('id-ID')}</p>
                                        </div>
                                    </div>

                                    {depositBalance <= 0 ? (
                                        <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400 font-semibold">
                                            Saldo deposit customer saat ini Rp 0. Silakan catat penerimaan deposit terlebih dahulu di tab <span className="text-emerald-400 font-bold">Kelola Deposit</span>.
                                        </div>
                                    ) : financialData?.unpaidSales?.length === 0 ? (
                                        <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 text-center text-xs text-emerald-400 font-semibold">
                                            Tidak ada tagihan piutang yang belum lunas untuk customer ini.
                                        </div>
                                    ) : (
                                        <div className="space-y-4">
                                            <div>
                                                <label className="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">
                                                    Pilih Invoice Tagihan Piutang *
                                                </label>
                                                <select
                                                    required
                                                    value={selectedSaleId}
                                                    onChange={(e) => handleSelectSale(e.target.value)}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm font-bold text-white focus:border-indigo-500 outline-none"
                                                >
                                                    <option value="">-- Pilih Invoice --</option>
                                                    {financialData?.unpaidSales?.map((s: any) => {
                                                        const sisa = Math.max(0, (s.totalAmount || 0) - (s.paidAmount || 0));
                                                        return (
                                                            <option key={s.id} value={s.id}>
                                                                {s.invoiceNumber} — Sisa Rp {sisa.toLocaleString('id-ID')} ({new Date(s.date).toLocaleDateString('id-ID')})
                                                            </option>
                                                        );
                                                    })}
                                                </select>
                                            </div>

                                            <div>
                                                <div className="flex items-center justify-between mb-2">
                                                    <label className="block text-xs font-black uppercase tracking-wider text-slate-400">
                                                        Nominal Potong Deposit (Rp) *
                                                    </label>
                                                    {maxDeductibleForSelected > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setUseDepositAmount(Math.round(maxDeductibleForSelected))}
                                                            className="text-[10px] font-black uppercase tracking-wider text-indigo-300 hover:text-indigo-200 underline"
                                                        >
                                                            Pakai Maksimal (Rp {maxDeductibleForSelected.toLocaleString('id-ID')})
                                                        </button>
                                                    )}
                                                </div>
                                                <input
                                                    type="number"
                                                    required
                                                    min="1"
                                                    max={maxDeductibleForSelected}
                                                    placeholder="Masukkan nominal potong deposit..."
                                                    value={useDepositAmount}
                                                    onChange={(e) => setUseDepositAmount(e.target.value ? Number(e.target.value) : '')}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-lg font-bold text-white focus:border-indigo-500 outline-none"
                                                />
                                                {selectedSaleObj && useDepositAmount !== '' && (
                                                    <p className="text-[11px] text-slate-400 mt-1.5">
                                                        {Number(useDepositAmount) >= selectedSaleRemaining - 0.01
                                                            ? '✓ Tagihan invoice ini akan otomatis berstatus LUNAS (PAID) & limit kredit kontrak dipulihkan.'
                                                            : `Sisa piutang invoice setelah dipotong: Rp ${Math.max(0, selectedSaleRemaining - Number(useDepositAmount)).toLocaleString('id-ID')} (Partially Paid).`}
                                                    </p>
                                                )}
                                            </div>

                                            <div>
                                                <label className="block text-xs font-black uppercase tracking-wider text-slate-400 mb-2">
                                                    Catatan (Opsional)
                                                </label>
                                                <textarea
                                                    rows={2}
                                                    placeholder="Contoh: Potong deposit sesuai kesepakatan akhir bulan"
                                                    value={useDepositNotes}
                                                    onChange={(e) => setUseDepositNotes(e.target.value)}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-white focus:border-indigo-500 outline-none"
                                                />
                                            </div>

                                            <button
                                                type="submit"
                                                disabled={submitting || !selectedSaleId || !useDepositAmount}
                                                className="w-full py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 font-black uppercase tracking-wider text-white shadow-xl transition-all disabled:opacity-50"
                                            >
                                                {submitting ? 'Memproses...' : 'Konfirmasi Potong Deposit ke Tagihan'}
                                            </button>
                                        </div>
                                    )}
                                </form>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
