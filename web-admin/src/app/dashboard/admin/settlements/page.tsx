"use client";

import { useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import api from "@/lib/api";
import * as XLSX from "xlsx";
import {
    Wallet,
    Download,
    RefreshCw,
    Building2,
    TrendingUp,
    Receipt,
    Calendar,
    Search,
    ShieldAlert,
    ArrowUpRight,
    CheckCircle2,
    X,
} from "lucide-react";

interface TenantSettlementRow {
    companyId: number;
    companyName: string;
    midtransAccountMode: string;
    txCount: number;
    grossPaidByCustomers: number;
    merchantGrossSales: number;
    estMdrQris: number;
    merchantNetPayout: number;
    aivolaPlatformFee: number;
    estMdrOnFee: number;
    estAivolaNetProfit: number;
}

interface RecentTxRow {
    id: number;
    companyId: number;
    branchId: number | null;
    invoiceNumber: string;
    date: string;
    totalAmount: number;
    platformFee: number;
    paymentMethod: string;
    paymentReference: string | null;
    branch?: { id: number; name: string } | null;
}

interface SettlementResponse {
    totals: {
        txCount: number;
        grossPaidByCustomers: number;
        merchantGrossSales: number;
        estMdrQris: number;
        merchantNetPayout: number;
        aivolaPlatformFee: number;
        estMdrOnFee: number;
        estAivolaNetProfit: number;
    };
    tenants: TenantSettlementRow[];
    recentTransactions: RecentTxRow[];
}

const formatRupiah = (n: number) =>
    "Rp " + Math.round(Number(n) || 0).toLocaleString("id-ID");

const toLocalYMD = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
};

export default function AdminMidtransSettlementsPage() {
    const [userRole, setUserRole] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [data, setData] = useState<SettlementResponse | null>(null);

    // Default: Bulan Ini
    const today = new Date();
    const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const [startDate, setStartDate] = useState<string>(toLocalYMD(firstOfMonth));
    const [endDate, setEndDate] = useState<string>(toLocalYMD(today));
    const [activePreset, setActivePreset] = useState<"today" | "7d" | "month" | "all" | "custom">("month");
    const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
    const [txSearch, setTxSearch] = useState<string>("");

    useEffect(() => {
        const role = (localStorage.getItem("userRole") || "").toUpperCase();
        setUserRole(role);
    }, []);

    const fetchSettlements = async (opts?: { start?: string; end?: string; cid?: string }) => {
        const s = opts?.start !== undefined ? opts.start : startDate;
        const e = opts?.end !== undefined ? opts.end : endDate;
        const c = opts?.cid !== undefined ? opts.cid : selectedCompanyId;

        if (s && e && s > e) {
            setErrorMsg("Tanggal mulai tidak boleh lebih besar dari tanggal akhir.");
            return;
        }

        setLoading(true);
        setErrorMsg(null);
        try {
            const params = new URLSearchParams();
            if (s) params.set("startDate", s);
            if (e) params.set("endDate", e);
            if (c) params.set("companyId", c);
            const qs = params.toString();
            const res = await api.get(`/admin/settlements/midtrans${qs ? `?${qs}` : ""}`);
            setData(res.data);
        } catch (err: any) {
            console.error("Failed to fetch Midtrans settlements:", err);
            setErrorMsg(err?.response?.data?.error || "Gagal memuat rekap settlement Midtrans.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (userRole === "SUPERADMIN") {
            fetchSettlements();
        } else if (userRole !== null) {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userRole]);

    const applyPreset = (preset: "today" | "7d" | "month" | "all") => {
        const now = new Date();
        let s = "";
        let e = toLocalYMD(now);
        if (preset === "today") {
            s = toLocalYMD(now);
        } else if (preset === "7d") {
            const d7 = new Date(now);
            d7.setDate(now.getDate() - 6);
            s = toLocalYMD(d7);
        } else if (preset === "month") {
            s = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), 1));
        } else {
            s = "";
            e = "";
        }
        setActivePreset(preset);
        setStartDate(s);
        setEndDate(e);
        fetchSettlements({ start: s, end: e });
    };

    const tenantNameMap = useMemo(() => {
        const map = new Map<number, string>();
        for (const t of data?.tenants || []) {
            map.set(t.companyId, t.companyName);
        }
        return map;
    }, [data]);

    const filteredTransactions = useMemo(() => {
        const list = data?.recentTransactions || [];
        const q = txSearch.trim().toLowerCase();
        if (!q) return list;
        return list.filter((tx) => {
            const tenantName = (tenantNameMap.get(tx.companyId) || "").toLowerCase();
            const branchName = (tx.branch?.name || "pusat").toLowerCase();
            return (
                tx.invoiceNumber.toLowerCase().includes(q) ||
                tenantName.includes(q) ||
                branchName.includes(q) ||
                (tx.paymentReference || "").toLowerCase().includes(q) ||
                (tx.paymentMethod || "").toLowerCase().includes(q)
            );
        });
    }, [data, txSearch, tenantNameMap]);

    const handleExportExcel = () => {
        if (!data) return;

        const periodLabel = startDate || endDate ? `${startDate || "awal"}_sd_${endDate || "sekarang"}` : "semua_periode";

        // Sheet 1: Rekap Pencairan per Tenant
        const summaryRows: Array<Record<string, string | number>> = data.tenants.map((t, idx) => ({
            No: idx + 1,
            "ID Tenant": t.companyId,
            "Nama Tenant": t.companyName,
            "Mode Midtrans": t.midtransAccountMode,
            "Jumlah Transaksi": t.txCount,
            "Total Masuk Midtrans (Rp)": t.grossPaidByCustomers,
            "Omzet Kotor Mitra (Rp)": t.merchantGrossSales ?? t.merchantNetPayout,
            "Potongan MDR 0.7% (Rp)": t.estMdrQris,
            "Hak Pencairan Mitra (Rp)": t.merchantNetPayout,
            "Biaya Layanan Aivola (Rp)": t.aivolaPlatformFee,
            "Est. MDR atas Fee (Rp)": t.estMdrOnFee ?? 0,
            "Est. Profit Bersih Aivola (Rp)": t.estAivolaNetProfit,
        }));

        summaryRows.push({
            No: "",
            "ID Tenant": "",
            "Nama Tenant": "GRAND TOTAL",
            "Mode Midtrans": "-",
            "Jumlah Transaksi": data.totals.txCount,
            "Total Masuk Midtrans (Rp)": data.totals.grossPaidByCustomers,
            "Omzet Kotor Mitra (Rp)": data.totals.merchantGrossSales ?? data.totals.merchantNetPayout,
            "Potongan MDR 0.7% (Rp)": data.totals.estMdrQris,
            "Hak Pencairan Mitra (Rp)": data.totals.merchantNetPayout,
            "Biaya Layanan Aivola (Rp)": data.totals.aivolaPlatformFee,
            "Est. MDR atas Fee (Rp)": data.totals.estMdrOnFee ?? 0,
            "Est. Profit Bersih Aivola (Rp)": data.totals.estAivolaNetProfit,
        });

        // Sheet 2: Detail Transaksi
        const detailRows = filteredTransactions.map((tx, idx) => {
            const omzet = Number(tx.totalAmount || 0);
            const fee = Number(tx.platformFee || 0);
            const mdr = Math.round(omzet * 0.007);
            const netMitra = Math.max(0, omzet - mdr);
            return {
                No: idx + 1,
                Tanggal: new Date(tx.date).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }),
                "No. Invoice": tx.invoiceNumber,
                "ID Tenant": tx.companyId,
                "Nama Tenant": tenantNameMap.get(tx.companyId) || `Tenant #${tx.companyId}`,
                Cabang: tx.branch?.name || "Pusat",
                Metode: tx.paymentMethod,
                "Ref Midtrans": tx.paymentReference || "-",
                "Omzet Kotor Mitra (Rp)": omzet,
                "Potongan MDR 0.7% (Rp)": mdr,
                "Net Pencairan Mitra (Rp)": netMitra,
                "Biaya Layanan Aivola (Rp)": fee,
                "Total Dibayar Pelanggan (Rp)": omzet + fee,
            };
        });

        const wb = XLSX.utils.book_new();
        const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
        wsSummary["!cols"] = [
            { wch: 5 },
            { wch: 11 },
            { wch: 28 },
            { wch: 14 },
            { wch: 16 },
            { wch: 24 },
            { wch: 22 },
            { wch: 22 },
            { wch: 24 },
            { wch: 24 },
            { wch: 20 },
            { wch: 26 },
        ];
        XLSX.utils.book_append_sheet(wb, wsSummary, "Rekap Pencairan Mitra");

        const wsDetail = XLSX.utils.json_to_sheet(detailRows);
        wsDetail["!cols"] = [
            { wch: 5 },
            { wch: 20 },
            { wch: 24 },
            { wch: 11 },
            { wch: 26 },
            { wch: 18 },
            { wch: 12 },
            { wch: 28 },
            { wch: 22 },
            { wch: 20 },
            { wch: 22 },
            { wch: 22 },
            { wch: 24 },
        ];
        XLSX.utils.book_append_sheet(wb, wsDetail, "Detail Transaksi");

        XLSX.writeFile(wb, `Settlement_Midtrans_Aivola_${periodLabel}.xlsx`);
    };

    return (
        <DashboardLayout>
            <div className="space-y-6 pb-12">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold uppercase tracking-wider mb-2">
                            <Wallet className="h-3.5 w-3.5" />
                            Control SaaS • Superadmin Finance
                        </div>
                        <h1 className="text-2xl font-black text-white tracking-tight">
                            Rekap Settlement Midtrans &amp; Revenue Aivola
                        </h1>
                        <p className="text-sm text-slate-400 mt-1">
                            Rincian pencairan dana per tenant (omzet mitra dikurangi MDR standar QRIS 0,7%) terpisah dari pendapatan Biaya Layanan Aplikasi Aivola.
                        </p>
                    </div>

                    {userRole === "SUPERADMIN" && (
                        <div className="flex items-center gap-2.5">
                            <button
                                type="button"
                                onClick={() => fetchSettlements()}
                                disabled={loading}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-colors disabled:opacity-50"
                            >
                                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                                Muat Ulang
                            </button>
                            <button
                                type="button"
                                onClick={handleExportExcel}
                                disabled={loading || !data || data.tenants.length === 0}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 transition-colors disabled:opacity-50"
                            >
                                <Download className="h-4 w-4" />
                                Export Excel (.xlsx)
                            </button>
                        </div>
                    )}
                </div>

                {/* Access Denied Guard */}
                {userRole !== null && userRole !== "SUPERADMIN" ? (
                    <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-8 text-center">
                        <ShieldAlert className="h-12 w-12 text-rose-400 mx-auto mb-3" />
                        <h2 className="text-lg font-bold text-white">Akses Terbatas (Superadmin Only)</h2>
                        <p className="text-sm text-slate-300 mt-1">
                            Halaman rekap pencairan Midtrans multi-tenant hanya dapat diakses oleh Superadmin Aivola.
                        </p>
                    </div>
                ) : (
                    <>
                        {/* Filter Bar */}
                        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5 mr-1">
                                        <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                                        Periode:
                                    </span>
                                    {[
                                        { id: "today", label: "Hari Ini" },
                                        { id: "7d", label: "7 Hari Terakhir" },
                                        { id: "month", label: "Bulan Ini" },
                                        { id: "all", label: "Semua Waktu" },
                                    ].map((p) => (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => applyPreset(p.id as any)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                                activePreset === p.id
                                                    ? "bg-indigo-600 text-white border-indigo-500 shadow-sm shadow-indigo-500/20"
                                                    : "bg-slate-800 hover:bg-indigo-600/80 text-slate-200 hover:text-white border-slate-700"
                                            }`}
                                        >
                                            {p.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        type="date"
                                        value={startDate}
                                        onChange={(e) => {
                                            setStartDate(e.target.value);
                                            setActivePreset("custom");
                                        }}
                                        className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white [color-scheme:dark] focus:border-indigo-500 outline-none"
                                    />
                                    <span className="text-xs text-slate-500">s/d</span>
                                    <input
                                        type="date"
                                        value={endDate}
                                        onChange={(e) => {
                                            setEndDate(e.target.value);
                                            setActivePreset("custom");
                                        }}
                                        className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white [color-scheme:dark] focus:border-indigo-500 outline-none"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => fetchSettlements()}
                                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
                                    >
                                        Terapkan
                                    </button>
                                    {selectedCompanyId && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedCompanyId("");
                                                fetchSettlements({ cid: "" });
                                            }}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold"
                                        >
                                            Filter Tenant #{selectedCompanyId}
                                            <X className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {errorMsg && (
                            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300 font-medium">
                                {errorMsg}
                            </div>
                        )}

                        {/* KPI Summary Cards */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                            <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4">
                                <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
                                    <span>Transaksi Lunas</span>
                                    <Receipt className="h-4 w-4 text-sky-400" />
                                </div>
                                <div className="text-2xl font-black text-white mt-2">
                                    {(data?.totals.txCount ?? 0).toLocaleString("id-ID")}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-1">
                                    Dari {(data?.tenants.length ?? 0)} tenant aktif
                                </p>
                            </div>

                            <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4">
                                <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
                                    <span>Total Masuk Midtrans</span>
                                    <ArrowUpRight className="h-4 w-4 text-blue-400" />
                                </div>
                                <div className="text-xl font-black text-white mt-2">
                                    {formatRupiah(data?.totals.grossPaidByCustomers ?? 0)}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-1">Omzet mitra + biaya layanan</p>
                            </div>

                            <div className="rounded-2xl bg-emerald-950/50 border border-emerald-500/30 p-4">
                                <div className="flex items-center justify-between text-xs text-emerald-300 font-bold">
                                    <span>Hak Pencairan Mitra</span>
                                    <Building2 className="h-4 w-4 text-emerald-400" />
                                </div>
                                <div className="text-xl font-black text-emerald-300 mt-2">
                                    {formatRupiah(data?.totals.merchantNetPayout ?? 0)}
                                </div>
                                <p className="text-[11px] text-emerald-400/80 mt-1">
                                    Omzet {formatRupiah(data?.totals.merchantGrossSales ?? data?.totals.merchantNetPayout ?? 0)} − MDR 0,7% ({formatRupiah(data?.totals.estMdrQris ?? 0)})
                                </p>
                            </div>

                            <div className="rounded-2xl bg-indigo-950/50 border border-indigo-500/30 p-4">
                                <div className="flex items-center justify-between text-xs text-indigo-300 font-bold">
                                    <span>Biaya Layanan Aivola</span>
                                    <Wallet className="h-4 w-4 text-indigo-400" />
                                </div>
                                <div className="text-xl font-black text-indigo-300 mt-2">
                                    {formatRupiah(data?.totals.aivolaPlatformFee ?? 0)}
                                </div>
                                <p className="text-[11px] text-indigo-400/80 mt-1">Gross revenue platform</p>
                            </div>

                            <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4">
                                <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
                                    <span>Est. Profit Bersih Aivola</span>
                                    <TrendingUp className="h-4 w-4 text-amber-400" />
                                </div>
                                <div
                                    className={`text-xl font-black mt-2 ${
                                        (data?.totals.estAivolaNetProfit ?? 0) >= 0
                                            ? "text-amber-300"
                                            : "text-rose-400"
                                    }`}
                                >
                                    {formatRupiah(data?.totals.estAivolaNetProfit ?? 0)}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-1">
                                    Setelah est. MDR atas fee: {formatRupiah(data?.totals.estMdrOnFee ?? 0)}
                                </p>
                            </div>
                        </div>

                        {/* Tabel 1: Rekap per Tenant */}
                        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
                                <div>
                                    <h2 className="text-sm font-extrabold text-white uppercase tracking-wider">
                                        Rekap Pencairan per Tenant (Mitra)
                                    </h2>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        Klik nama tenant untuk menyaring detail transaksinya.
                                    </p>
                                </div>
                                <span className="text-xs font-bold text-slate-400">
                                    {data?.tenants.length ?? 0} Tenant
                                </span>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                                            <th className="px-4 py-3">Tenant / Perusahaan</th>
                                            <th className="px-4 py-3">Mode</th>
                                            <th className="px-4 py-3 text-right">Trx</th>
                                            <th className="px-4 py-3 text-right">Masuk Midtrans</th>
                                            <th className="px-4 py-3 text-right">Omzet Mitra</th>
                                            <th className="px-4 py-3 text-right text-rose-400">MDR 0,7%</th>
                                            <th className="px-4 py-3 text-right text-emerald-400">Hak Pencairan Mitra</th>
                                            <th className="px-4 py-3 text-right text-indigo-400">Fee Aivola</th>
                                            <th className="px-4 py-3 text-right text-amber-300">Est. Net Aivola</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/70 text-xs">
                                        {loading ? (
                                            <tr>
                                                <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                                                    Memuat data settlement Midtrans...
                                                </td>
                                            </tr>
                                        ) : !data || data.tenants.length === 0 ? (
                                            <tr>
                                                <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                                                    Belum ada transaksi Midtrans lunas pada periode ini.
                                                </td>
                                            </tr>
                                        ) : (
                                            data.tenants.map((row) => (
                                                <tr
                                                    key={row.companyId}
                                                    onClick={() => {
                                                        const nextCid =
                                                            selectedCompanyId === String(row.companyId)
                                                                ? ""
                                                                : String(row.companyId);
                                                        setSelectedCompanyId(nextCid);
                                                        fetchSettlements({ cid: nextCid });
                                                    }}
                                                    className={`cursor-pointer transition-colors ${
                                                        selectedCompanyId === String(row.companyId)
                                                            ? "bg-indigo-500/15"
                                                            : "hover:bg-slate-800/50"
                                                    }`}
                                                >
                                                    <td className="px-4 py-3.5">
                                                        <div className="font-bold text-white">{row.companyName}</div>
                                                        <div className="text-[10px] text-slate-500 font-mono">
                                                            ID Tenant: #{row.companyId}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3.5">
                                                        <span
                                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                                row.midtransAccountMode === "CUSTOM"
                                                                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                                                    : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                                                            }`}
                                                        >
                                                            {row.midtransAccountMode}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3.5 text-right font-bold text-slate-200">
                                                        {row.txCount.toLocaleString("id-ID")}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-right text-slate-300 font-medium">
                                                        {formatRupiah(row.grossPaidByCustomers)}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-right text-slate-200 font-semibold">
                                                        {formatRupiah(row.merchantGrossSales ?? row.merchantNetPayout)}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-right text-rose-400 font-semibold">
                                                        -{formatRupiah(row.estMdrQris)}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-right font-black text-emerald-400">
                                                        {formatRupiah(row.merchantNetPayout)}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-right font-bold text-indigo-300">
                                                        {formatRupiah(row.aivolaPlatformFee)}
                                                    </td>
                                                    <td
                                                        className={`px-4 py-3.5 text-right font-bold ${
                                                            row.estAivolaNetProfit >= 0
                                                                ? "text-amber-300"
                                                                : "text-rose-400"
                                                        }`}
                                                    >
                                                        {formatRupiah(row.estAivolaNetProfit)}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                    {data && data.tenants.length > 0 && (
                                        <tfoot>
                                            <tr className="bg-slate-950/90 border-t border-slate-700 text-xs font-black text-white">
                                                <td className="px-4 py-3.5" colSpan={2}>
                                                    GRAND TOTAL
                                                </td>
                                                <td className="px-4 py-3.5 text-right">
                                                    {data.totals.txCount.toLocaleString("id-ID")}
                                                </td>
                                                <td className="px-4 py-3.5 text-right">
                                                    {formatRupiah(data.totals.grossPaidByCustomers)}
                                                </td>
                                                <td className="px-4 py-3.5 text-right text-slate-200">
                                                    {formatRupiah(data.totals.merchantGrossSales ?? data.totals.merchantNetPayout)}
                                                </td>
                                                <td className="px-4 py-3.5 text-right text-rose-400">
                                                    -{formatRupiah(data.totals.estMdrQris)}
                                                </td>
                                                <td className="px-4 py-3.5 text-right text-emerald-400">
                                                    {formatRupiah(data.totals.merchantNetPayout)}
                                                </td>
                                                <td className="px-4 py-3.5 text-right text-indigo-300">
                                                    {formatRupiah(data.totals.aivolaPlatformFee)}
                                                </td>
                                                <td
                                                    className={`px-4 py-3.5 text-right ${
                                                        data.totals.estAivolaNetProfit >= 0
                                                            ? "text-amber-300"
                                                            : "text-rose-400"
                                                    }`}
                                                >
                                                    {formatRupiah(data.totals.estAivolaNetProfit)}
                                                </td>
                                            </tr>
                                        </tfoot>
                                    )}
                                </table>
                            </div>
                        </div>

                        {/* Tabel 2: Detail Transaksi */}
                        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                <div>
                                    <h2 className="text-sm font-extrabold text-white uppercase tracking-wider">
                                        Detail Transaksi Midtrans (100 Terbaru)
                                    </h2>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        Cocokkan dengan kolom Order ID / Custom Field di Dashboard Midtrans.
                                    </p>
                                </div>
                                <div className="relative w-full sm:w-72">
                                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={txSearch}
                                        onChange={(e) => setTxSearch(e.target.value)}
                                        placeholder="Cari invoice, tenant, cabang, ref..."
                                        className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 outline-none"
                                    />
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                                            <th className="px-4 py-3">Waktu (WIB)</th>
                                            <th className="px-4 py-3">Invoice</th>
                                            <th className="px-4 py-3">Tenant &amp; Cabang</th>
                                            <th className="px-4 py-3">Metode</th>
                                            <th className="px-4 py-3">Ref Midtrans</th>
                                            <th className="px-4 py-3 text-right">Omzet Mitra</th>
                                            <th className="px-4 py-3 text-right text-rose-400">MDR 0,7%</th>
                                            <th className="px-4 py-3 text-right text-emerald-400">Net Mitra</th>
                                            <th className="px-4 py-3 text-right">Fee Aivola</th>
                                            <th className="px-4 py-3 text-right">Total Pelanggan</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/70 text-xs">
                                        {loading ? (
                                            <tr>
                                                <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                                                    Memuat rincian transaksi...
                                                </td>
                                            </tr>
                                        ) : filteredTransactions.length === 0 ? (
                                            <tr>
                                                <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                                                    Tidak ada transaksi yang cocok.
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredTransactions.map((tx) => {
                                                const omzet = Number(tx.totalAmount || 0);
                                                const fee = Number(tx.platformFee || 0);
                                                const mdr = Math.round(omzet * 0.007);
                                                const netMitra = Math.max(0, omzet - mdr);
                                                const gross = omzet + fee;
                                                return (
                                                    <tr key={tx.id} className="hover:bg-slate-800/40">
                                                        <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                                                            {new Date(tx.date).toLocaleString("id-ID", {
                                                                timeZone: "Asia/Jakarta",
                                                                day: "2-digit",
                                                                month: "short",
                                                                year: "numeric",
                                                                hour: "2-digit",
                                                                minute: "2-digit",
                                                            })}
                                                        </td>
                                                        <td className="px-4 py-3 font-mono font-bold text-sky-400 whitespace-nowrap">
                                                            {tx.invoiceNumber}
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            <div className="font-semibold text-white">
                                                                {tenantNameMap.get(tx.companyId) || `Tenant #${tx.companyId}`}
                                                            </div>
                                                            <div className="text-[10px] text-slate-400">
                                                                Cabang: {tx.branch?.name || "Pusat"}
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                                                                <CheckCircle2 className="h-3 w-3" />
                                                                {tx.paymentMethod}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3 font-mono text-[11px] text-slate-400 max-w-[180px] truncate">
                                                            {tx.paymentReference || "-"}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-semibold text-slate-200 whitespace-nowrap">
                                                            {formatRupiah(omzet)}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-semibold text-rose-400 whitespace-nowrap">
                                                            -{formatRupiah(mdr)}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-bold text-emerald-400 whitespace-nowrap">
                                                            {formatRupiah(netMitra)}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-semibold text-indigo-300 whitespace-nowrap">
                                                            {formatRupiah(fee)}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-bold text-white whitespace-nowrap">
                                                            {formatRupiah(gross)}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </DashboardLayout>
    );
}
