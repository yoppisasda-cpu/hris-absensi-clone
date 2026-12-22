'use client';

import { useState, useEffect } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Calendar, Download, TrendingUp, TrendingDown, FileText, Printer } from "lucide-react";
import api from "@/lib/api";
import { toast } from "react-hot-toast";

const fmtRp = (val: number) =>
    (val ?? 0).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export default function ProfitLossPage() {
    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [month, setMonth] = useState(new Date().getMonth() + 1);
    const [year, setYear] = useState(new Date().getFullYear());
    const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
    const [branches, setBranches] = useState<any[]>([]);

    const fetchReport = async () => {
        setLoading(true);
        try {
            const res = await api.get(`/finance/reports/profit-loss?month=${month}&year=${year}&branchId=${selectedBranchId}`);
            setData(res.data);
        } catch (error) {
            console.error("Gagal mengambil laporan Laba Rugi", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const init = async () => {
            try {
                const resBranches = await api.get('/branches');
                setBranches(resBranches.data);
            } catch (error) {
                console.error("Gagal load cabang", error);
            }
        };
        init();
    }, []);

    useEffect(() => {
        fetchReport();
    }, [month, year, selectedBranchId]);

    const months = [
        "Januari", "Februari", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];

    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: 6 }, (_, i) => currentYear + 1 - i);

    const handleExport = async () => {
        const toastId = toast.loading('Menyiapkan file Excel...');
        try {
            const response = await api.get(`/finance/reports/profit-loss/export?month=${month}&year=${year}&branchId=${selectedBranchId}`, { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `Laba_Rugi_${month}_${year}.xlsx`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            toast.success('Laporan berhasil diunduh.', { id: toastId });
        } catch (error) {
            console.error("Gagal mengekspor data", error);
            toast.error("Gagal mengunduh laporan Excel", { id: toastId });
        }
    };

    if (loading && !data) {
        return (
            <DashboardLayout>
                <div className="flex h-[60vh] items-center justify-center">
                    <div className="flex flex-col items-center gap-3">
                        <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-emerald-600"></div>
                        <p className="text-sm font-bold text-slate-500 italic">Menghitung Laba Rugi...</p>
                    </div>
                </div>
            </DashboardLayout>
        );
    }

    const totalRev = Number(data?.revenue?.total) || 0;
    const fmtPct = (amount: number | undefined | null, base: number = totalRev) => {
        if (!base || base <= 0) return '-';
        const pct = ((Number(amount) || 0) / base) * 100;
        return `${pct.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    };

    const getFnbCogsRatioNote = (cogsName: string, cogsAmount: number): string | null => {
        const revCats = data?.revenue?.categories || {};
        if (cogsName === 'HPP Makanan' && Number(revCats['Penjualan Makanan']) > 0) {
            return `${fmtPct(cogsAmount, Number(revCats['Penjualan Makanan']))} dr Penj. Makanan`;
        }
        if (cogsName === 'HPP Minuman' && Number(revCats['Penjualan Minuman']) > 0) {
            return `${fmtPct(cogsAmount, Number(revCats['Penjualan Minuman']))} dr Penj. Minuman`;
        }
        if (cogsName === 'HPP Lainnya' && Number(revCats['Penjualan Lainnya']) > 0) {
            return `${fmtPct(cogsAmount, Number(revCats['Penjualan Lainnya']))} dr Penj. Lainnya`;
        }
        return null;
    };

    return (
        <DashboardLayout>
            <div className="mb-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-black text-white tracking-tight flex items-center gap-3">
                        Laporan Laba / Rugi
                    </h1>
                    <p className="mt-1 text-sm text-slate-400 font-medium">Ringkasan performa keuangan perusahaan periode {months[month-1]} {year}.</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                    <button
                        onClick={() => window.print()}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-all shadow-sm active:scale-95"
                    >
                        <Printer className="h-4 w-4" /> Cetak
                    </button>
                    <button
                        onClick={handleExport}
                        className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-100 hover:bg-emerald-700 active:scale-95 transition-all"
                    >
                        <Download className="h-4 w-4" /> Export Excel
                    </button>
                </div>
            </div>

            <div className="mb-8 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white dark:bg-slate-800 p-4 shadow-sm">
                <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-sm font-black uppercase tracking-tight text-slate-900 dark:text-white">Periode:</span>
                </div>
                <select
                    value={month}
                    onChange={(e) => setMonth(parseInt(e.target.value))}
                    className="rounded-lg border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                    {months.map((m, i) => (
                        <option key={i} value={i + 1}>{m}</option>
                    ))}
                </select>
                <select
                    value={year}
                    onChange={(e) => setYear(parseInt(e.target.value))}
                    className="rounded-lg border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                    {years.map(y => (
                        <option key={y} value={y}>{y}</option>
                    ))}
                </select>
                <div className="h-6 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block"></div>
                <select
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="rounded-lg border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                    <option value="all">Semua Cabang (Global)</option>
                    {branches.map(b => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                </select>
                {loading && <div className="ml-2 h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600"></div>}
            </div>

            <div className="printable-content">
                {/* Summary Grid */}
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-4 mb-8">
                    <div className="rounded-2xl border border-slate-700 bg-slate-900/50 p-5 shadow-sm border-l-4 border-l-emerald-500">
                        <div className="flex items-center justify-between mb-1">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total Pendapatan</p>
                            {totalRev > 0 && <span className="text-[10px] font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">100,0%</span>}
                        </div>
                        <p className="text-xl font-black text-white italic">Rp {fmtRp(data?.revenue.total)}</p>
                    </div>
                    <div className="rounded-2xl border border-slate-700 bg-slate-900/50 p-5 shadow-sm border-l-4 border-l-red-500">
                        <div className="flex items-center justify-between mb-1">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total HPP (Bahan)</p>
                            {totalRev > 0 && <span className="text-[10px] font-black text-red-400 bg-red-500/10 px-2 py-0.5 rounded-full">{fmtPct(data?.cogs.total)}</span>}
                        </div>
                        <p className="text-xl font-black text-red-500 italic">Rp {fmtRp(data?.cogs.total)}</p>
                    </div>
                    <div className="rounded-2xl border border-slate-700 bg-slate-900/50 p-5 shadow-sm border-l-4 border-l-blue-500">
                        <div className="flex items-center justify-between mb-1">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Beban Operasional</p>
                            {totalRev > 0 && <span className="text-[10px] font-black text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full">{fmtPct(data?.opex.total)}</span>}
                        </div>
                        <p className="text-xl font-black text-blue-500 italic">Rp {fmtRp(data?.opex.total)}</p>
                    </div>
                    <div className={`rounded-2xl border border-slate-700 p-5 shadow-sm border-l-4 ${data?.netProfit >= 0 ? 'bg-emerald-900/30 border-l-emerald-600' : 'bg-red-900/30 border-l-red-600'}`}>
                        <div className="flex items-center justify-between mb-1">
                            <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest">Laba Bersih</p>
                            {totalRev > 0 && (
                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${data?.netProfit >= 0 ? 'text-emerald-300 bg-emerald-500/20' : 'text-red-300 bg-red-500/20'}`}>
                                    Margin {fmtPct(data?.netProfit)}
                                </span>
                            )}
                        </div>
                        <p className={`text-xl font-black italic ${data?.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            Rp {fmtRp(data?.netProfit)}
                        </p>
                    </div>
                </div>

                {/* Detailed Report Table */}
                <div className="rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden mb-12">
                    <div className="bg-slate-900 px-6 py-4 flex items-center justify-between">
                        <h2 className="text-sm font-black text-white uppercase tracking-[0.2em] flex items-center gap-2">
                            <FileText className="h-4 w-4 text-emerald-400" /> Rincian Laporan Operasional
                        </h2>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nominal &amp; % thd Omzet</span>
                    </div>

                    <table className="w-full border-collapse text-left">
                        <thead>
                            <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                <th className="px-6 py-2.5">Keterangan</th>
                                <th className="px-6 py-2.5 text-right">Nominal (Rp)</th>
                                <th className="px-6 py-2.5 text-right w-28">% Omzet</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 italic">
                            {/* Section I: Pendapatan Bersih */}
                            <tr className="bg-slate-50/80 not-italic">
                                <td className="px-6 py-3 font-black text-slate-900 uppercase tracking-widest text-[11px]">I. Pendapatan Bersih</td>
                                <td className="px-6 py-3 text-right"></td>
                                <td className="px-6 py-3 text-right"></td>
                            </tr>
                            {Object.entries(data?.revenue.categories || {}).map(([name, amount]: [string, any]) => (
                                <tr key={name} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-10 py-3 text-sm font-semibold text-slate-600">{name}</td>
                                    <td className="px-6 py-3 text-right text-sm font-bold text-slate-900">Rp {fmtRp(amount)}</td>
                                    <td className="px-6 py-3 text-right text-xs font-bold text-slate-500 not-italic font-mono">{fmtPct(amount)}</td>
                                </tr>
                            ))}
                            {(data?.revenue.taxCollected || 0) > 0 && (
                                <tr className="hover:bg-slate-50 transition-colors italic">
                                    <td className="px-10 py-3 text-sm font-semibold text-red-500/80">
                                        PPN Keluaran (Dikeluarkan)
                                    </td>
                                    <td className="px-6 py-3 text-right text-sm font-bold text-red-600">(Rp {fmtRp(data?.revenue.taxCollected)})</td>
                                    <td className="px-6 py-3 text-right text-xs font-bold text-red-500/80 not-italic font-mono">{fmtPct(data?.revenue.taxCollected)}</td>
                                </tr>
                            )}
                            <tr className="not-italic bg-emerald-50/30">
                                <td className="px-6 py-4 font-bold text-emerald-700 text-sm">TOTAL PENDAPATAN BERSIH</td>
                                <td className="px-6 py-4 text-right font-black text-emerald-700 text-base underline decoration-double">Rp {fmtRp(data?.revenue.total)}</td>
                                <td className="px-6 py-4 text-right font-black text-emerald-700 text-sm font-mono">{totalRev > 0 ? '100,0%' : '-'}</td>
                            </tr>

                            <tr className="h-4 bg-white border-none"><td></td><td></td><td></td></tr>

                            {/* Section II: HPP */}
                            <tr className="bg-slate-50/80 not-italic">
                                <td className="px-6 py-3 font-black text-slate-900 uppercase tracking-widest text-[11px]">II. Beban Pokok Penjualan (HPP)</td>
                                <td className="px-6 py-3 text-right"></td>
                                <td className="px-6 py-3 text-right"></td>
                            </tr>
                            {Object.entries(data?.cogs.categories || {}).map(([name, amount]: [string, any]) => {
                                const ratioNote = getFnbCogsRatioNote(name, Number(amount) || 0);
                                return (
                                    <tr key={name} className="hover:bg-slate-50 transition-colors">
                                        <td className="px-10 py-3 text-sm font-semibold text-slate-600 font-mono tracking-tighter text-red-500/80">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span>{name}</span>
                                                {ratioNote && (
                                                    <span className="not-italic font-sans text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200/80">
                                                        {ratioNote}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-3 text-right text-sm font-bold text-red-600">(Rp {fmtRp(amount)})</td>
                                        <td className="px-6 py-3 text-right text-xs font-bold text-red-500 not-italic font-mono">{fmtPct(amount)}</td>
                                    </tr>
                                );
                            })}
                            <tr className="not-italic bg-red-50/20">
                                <td className="px-6 py-4 font-bold text-red-700 text-sm italic">TOTAL HARGA POKOK PENJUALAN (HPP)</td>
                                <td className="px-6 py-4 text-right font-black text-red-700 text-base">(Rp {fmtRp(data?.cogs.total)})</td>
                                <td className="px-6 py-4 text-right font-black text-red-700 text-sm font-mono">{fmtPct(data?.cogs.total)}</td>
                            </tr>

                            {/* Gross Profit Row */}
                            <tr className="bg-slate-900 not-italic">
                                <td className="px-6 py-5 font-black text-white text-base tracking-tight uppercase">LABA KOTOR (GROSS PROFIT)</td>
                                <td className="px-6 py-5 text-right font-black text-emerald-400 text-xl italic underline">Rp {fmtRp(data?.grossProfit)}</td>
                                <td className="px-6 py-5 text-right font-black text-emerald-300 text-base font-mono">{fmtPct(data?.grossProfit)}</td>
                            </tr>

                            <tr className="h-4 bg-white border-none"><td></td><td></td><td></td></tr>

                            {/* Section III: General OpEx */}
                            <tr className="bg-slate-50/80 not-italic">
                                <td className="px-6 py-3 font-black text-slate-900 uppercase tracking-widest text-[11px]">III. Beban Operasional</td>
                                <td className="px-6 py-3 text-right"></td>
                                <td className="px-6 py-3 text-right"></td>
                            </tr>
                            {Object.entries(data?.opex.categories || {}).map(([name, amount]: [string, any]) => (
                                <tr key={name} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-10 py-3 text-sm font-semibold text-slate-600 font-mono tracking-tighter text-blue-500/80">{name}</td>
                                    <td className="px-6 py-3 text-right text-sm font-bold text-blue-600">(Rp {fmtRp(amount)})</td>
                                    <td className="px-6 py-3 text-right text-xs font-bold text-blue-500 not-italic font-mono">{fmtPct(amount)}</td>
                                </tr>
                            ))}
                            <tr className="not-italic bg-blue-50/20">
                                <td className="px-6 py-4 font-bold text-blue-700 text-sm">TOTAL BEBAN OPERASIONAL</td>
                                <td className="px-6 py-4 text-right font-black text-blue-700 text-base underline">(Rp {fmtRp(data?.opex.total)})</td>
                                <td className="px-6 py-4 text-right font-black text-blue-700 text-sm font-mono">{fmtPct(data?.opex.total)}</td>
                            </tr>

                            {/* Operating Profit Row */}
                            <tr className="bg-slate-100 not-italic">
                                <td className="px-6 py-4 font-bold text-slate-900 text-sm uppercase">LABA / (RUGI) OPERASIONAL</td>
                                <td className={`px-6 py-4 text-right font-black text-sm italic ${data?.operatingProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                    Rp {fmtRp(data?.operatingProfit)}
                                </td>
                                <td className={`px-6 py-4 text-right font-black text-sm font-mono ${data?.operatingProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                    {fmtPct(data?.operatingProfit)}
                                </td>
                            </tr>

                            <tr className="h-4 bg-white border-none"><td></td><td></td><td></td></tr>

                            {/* Section IV: Non-Operational */}
                            <tr className="bg-slate-50/80 not-italic">
                                <td className="px-6 py-3 font-black text-slate-900 uppercase tracking-widest text-[11px]">IV. Pendapatan & Beban Lain-lain (Non-Operasional)</td>
                                <td className="px-6 py-3 text-right"></td>
                                <td className="px-6 py-3 text-right"></td>
                            </tr>
                            {Object.entries(data?.nonOperational.categories || {}).map(([name, amount]: [string, any]) => (
                                <tr key={name} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-10 py-3 text-sm font-semibold text-slate-600 font-mono tracking-tighter text-amber-600/80">{name}</td>
                                    <td className={`px-6 py-3 text-right text-sm font-bold ${amount >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                        {amount >= 0 ? `Rp ${fmtRp(amount)}` : `(Rp ${fmtRp(Math.abs(amount))})`}
                                    </td>
                                    <td className={`px-6 py-3 text-right text-xs font-bold not-italic font-mono ${amount >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                        {fmtPct(amount)}
                                    </td>
                                </tr>
                            ))}
                            <tr className="not-italic bg-amber-50/20">
                                <td className="px-6 py-4 font-bold text-amber-700 text-sm">TOTAL PENDAPATAN / BIAYA LAIN-LAIN</td>
                                <td className={`px-6 py-4 text-right font-black text-amber-700 text-base ${data?.nonOperational.total >= 0 ? '' : 'italic'}`}>
                                    {data?.nonOperational.total >= 0 ? `Rp ${fmtRp(data?.nonOperational.total)}` : `(Rp ${fmtRp(Math.abs(data?.nonOperational.total))})`}
                                </td>
                                <td className="px-6 py-4 text-right font-black text-amber-700 text-sm font-mono">{fmtPct(data?.nonOperational.total)}</td>
                            </tr>

                            {/* EBITDA Row */}
                            <tr className="bg-slate-200 not-italic">
                                <td className="px-6 py-4 font-black text-slate-900 text-sm uppercase">LABA BERSIH SEBELUM BUNGA, PAJAK DAN PENYUSUTAN (EBITDA)</td>
                                <td className={`px-6 py-4 text-right font-black text-base italic ${data?.ebitda >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                    Rp {fmtRp(data?.ebitda)}
                                </td>
                                <td className={`px-6 py-4 text-right font-black text-sm font-mono ${data?.ebitda >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                    {fmtPct(data?.ebitda)}
                                </td>
                            </tr>

                            <tr className="h-4 bg-white border-none"><td></td><td></td><td></td></tr>

                            {/* Section V: Depreciation & Amortization */}
                            <tr className="bg-slate-50/80 not-italic">
                                <td className="px-6 py-3 font-black text-slate-900 uppercase tracking-widest text-[11px]">V. Beban Penyusutan & Amortisasi</td>
                                <td className="px-6 py-3 text-right"></td>
                                <td className="px-6 py-3 text-right"></td>
                            </tr>
                            {Object.entries(data?.depreciation.categories || {}).map(([name, amount]: [string, any]) => (
                                <tr key={name} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-10 py-3 text-sm font-semibold text-slate-600 font-mono tracking-tighter text-purple-500/80">{name}</td>
                                    <td className="px-6 py-3 text-right text-sm font-bold text-purple-600">(Rp {fmtRp(amount)})</td>
                                    <td className="px-6 py-3 text-right text-xs font-bold text-purple-500 not-italic font-mono">{fmtPct(amount)}</td>
                                </tr>
                            ))}
                            <tr className="not-italic bg-purple-50/20">
                                <td className="px-6 py-4 font-bold text-purple-700 text-sm">TOTAL BIAYA PENYUSUTAN DAN AMORTISASI</td>
                                <td className="px-6 py-4 text-right font-black text-purple-700 text-base underline">(Rp {fmtRp(data?.depreciation.total)})</td>
                                <td className="px-6 py-4 text-right font-black text-purple-700 text-sm font-mono">{fmtPct(data?.depreciation.total)}</td>
                            </tr>

                            <tr className="h-8 bg-white border-none"><td></td><td></td><td></td></tr>

                            {/* Net Profit Row */}
                            <tr className={`not-italic border-t-4 ${data?.netProfit >= 0 ? 'bg-emerald-600 border-t-emerald-800' : 'bg-red-600 border-t-red-800'}`}>
                                <td className="px-6 py-6 font-black text-white text-xl tracking-wider uppercase flex items-center gap-3">
                                    {data?.netProfit >= 0 ? <TrendingUp className="h-6 w-6" /> : <TrendingDown className="h-6 w-6" />}
                                    LABA / (RUGI) BERSIH PERIODE INI
                                </td>
                                <td className="px-6 py-6 text-right font-black text-white text-2xl drop-shadow-lg shadow-black italic">
                                    Rp {fmtRp(data?.netProfit)}
                                </td>
                                <td className="px-6 py-6 text-right font-black text-white/95 text-lg font-mono">
                                    {fmtPct(data?.netProfit)}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-8 border-t border-slate-200">
                <div className="flex items-center gap-4 text-xs font-bold text-slate-400">
                    <p>© 2026 aivola.id - Professional Finance System</p>
                    <span className="h-4 w-[1px] bg-slate-200"></span>
                    <p>Waktu Print: {new Date().toLocaleString()}</p>
                </div>
                <div className="flex gap-2">
                    <div className="h-3 w-3 rounded-full bg-emerald-500"></div>
                    <div className="h-3 w-3 rounded-full bg-blue-500"></div>
                    <div className="h-3 w-3 rounded-full bg-red-500"></div>
                </div>
            </div>
        </DashboardLayout>
    );
}
