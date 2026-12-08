'use client';

import { useState, useEffect } from "react";
import { X, Printer, MapPin, Phone, Package } from "lucide-react";
import api from "@/lib/api";
import { format, addDays } from "date-fns";

function terbilang(n: number): string {
    const s = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
    let temp = "";
    if (n < 12) {
        temp = " " + s[n];
    } else if (n < 20) {
        temp = terbilang(n - 10) + " belas";
    } else if (n < 100) {
        temp = terbilang(Math.floor(n / 10)) + " puluh" + terbilang(n % 10);
    } else if (n < 200) {
        temp = " seratus" + terbilang(n - 100);
    } else if (n < 1000) {
        temp = terbilang(Math.floor(n / 100)) + " ratus" + terbilang(n % 100);
    } else if (n < 2000) {
        temp = " seribu" + terbilang(n - 1000);
    } else if (n < 1000000) {
        temp = terbilang(Math.floor(n / 1000)) + " ribu" + terbilang(n % 1000);
    } else if (n < 1000000000) {
        temp = terbilang(Math.floor(n / 1000000)) + " juta" + terbilang(n % 1000000);
    } else if (n < 1000000000000) {
        temp = terbilang(Math.floor(n / 1000000000)) + " milyar" + terbilang(n % 1000000000);
    } else if (n < 1000000000000000) {
        temp = terbilang(Math.floor(n / 1000000000000)) + " trilyun" + terbilang(n % 1000000000000);
    }
    return temp.trim();
}

function formatTerbilang(num: number): string {
    if (!num || num <= 0) return "Nol Rupiah";
    const hasil = terbilang(Math.floor(num));
    return hasil.split(" ").filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") + " Rupiah";
}

function formatPercent(pct: number): string {
    const rounded = Math.round(pct * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

export default function DpProformaModal({
    isOpen,
    onClose,
    orderId
}: {
    isOpen: boolean;
    onClose: () => void;
    orderId: number;
}) {
    const [order, setOrder] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [dpDueDate, setDpDueDate] = useState<string>('');

    useEffect(() => {
        if (isOpen && orderId) {
            fetchOrderDetail();
        }
    }, [isOpen, orderId]);

    const fetchOrderDetail = async () => {
        setLoading(true);
        setOrder(null);
        try {
            const res = await api.get(`/sales/orders/${orderId}`);
            const data = res.data;
            setOrder(data);
            const baseDate = data?.date ? new Date(data.date) : new Date();
            setDpDueDate(format(addDays(baseDate, 7), 'yyyy-MM-dd'));
        } catch (error) {
            console.error("Gagal mengambil detail Sales Order untuk Tagihan DP", error);
            setOrder(null);
        } finally {
            setLoading(false);
        }
    };

    const handlePrint = () => {
        const printContent = document.getElementById('printable-dp-proforma');
        if (!printContent || !order) return;

        const printWindow = window.open('', '_blank', 'width=1000,height=800');
        if (!printWindow) {
            alert("Gagal membuka jendela cetak. Pastikan pop-up blocker dimatikan.");
            return;
        }

        const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
            .map(style => style.outerHTML)
            .join('\n');

        const safeOrderNumber = String(order.orderNumber || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        printWindow.document.write(`
            <html>
                <head>
                    <title>Invoice Tagihan DP - ${safeOrderNumber}</title>
                    ${styles}
                    <style>
                        @page {
                            size: A4 portrait;
                            margin: 8mm 10mm;
                        }
                        @media print {
                            body {
                                -webkit-print-color-adjust: exact !important;
                                print-color-adjust: exact !important;
                            }
                        }
                        body {
                            background: white !important;
                            color: black !important;
                            padding: 0 !important;
                            margin: 0 !important;
                            height: auto !important;
                            overflow: visible !important;
                            visibility: visible !important;
                            -webkit-print-color-adjust: exact !important;
                            print-color-adjust: exact !important;
                        }
                        body * {
                            visibility: visible !important;
                        }
                        #printable-dp-proforma {
                            display: block !important;
                            width: 100% !important;
                            max-width: none !important;
                            box-shadow: none !important;
                            border: none !important;
                            max-height: none !important;
                            overflow: visible !important;
                            position: static !important;
                            margin: 0 !important;
                            padding: 0 !important;
                        }
                        table {
                            page-break-inside: auto;
                        }
                        tr {
                            page-break-inside: avoid;
                            page-break-after: auto;
                        }
                        thead {
                            display: table-header-group;
                        }
                        tfoot {
                            display: table-footer-group;
                        }
                        .print-hidden, .print\\:hidden, #dp-proforma-controls, #dp-proforma-controls *, .screen-only, .screen-only * {
                            display: none !important;
                            visibility: hidden !important;
                        }
                        .print-only {
                            display: inline !important;
                            visibility: visible !important;
                        }
                    </style>
                </head>
                <body>
                    <div id="printable-dp-proforma" class="printable-content">
                        ${printContent.innerHTML}
                    </div>
                    <script>
                        window.onload = function() {
                            setTimeout(function() {
                                window.print();
                                window.close();
                            }, 500);
                        };
                    </script>
                </body>
            </html>
        `);
        printWindow.document.close();
    };

    if (!isOpen) return null;

    const totalAmt = Number(order?.totalAmount || 0);
    const taxAmt = Number(order?.taxAmount || 0);
    const subtotalAmt = Number(order?.subtotal || 0) > 0
        ? Number(order.subtotal)
        : Math.max(0, Math.round((totalAmt - taxAmt) * 100) / 100);
    const dpAmt = Math.min(totalAmt, Math.max(0, Number(order?.dpAmount || 0)));
    const remainingAfterDp = Math.max(0, Math.round((totalAmt - dpAmt) * 100) / 100);
    const dpPct = totalAmt > 0 && dpAmt > 0 ? formatPercent((dpAmt / totalAmt) * 100) : '';

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 print:static print:p-0 print:block print:w-full print:h-auto print:overflow-visible">
            {/* Backdrop */}
            <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-md print:hidden" onClick={onClose} />

            {/* Modal Stack: Controls directly above printable sheet */}
            <div className="relative z-[110] w-full max-w-3xl flex flex-col gap-3 max-h-[95vh] print:max-h-none print:max-w-none print:block">
                {/* Action Bar */}
                <div id="dp-proforma-controls" className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/95 border border-white/10 rounded-2xl px-4 py-2.5 shadow-2xl print:hidden">
                    <div className="flex items-center gap-2.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 animate-pulse" />
                        <span className="text-[10px] font-black uppercase tracking-widest text-white">
                            Tagihan Uang Muka / DP Awal (Proforma)
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handlePrint}
                            disabled={loading || !order}
                            className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg active:scale-95"
                        >
                            <Printer className="h-4 w-4 stroke-[2.5px]" /> Cetak Tagihan DP
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="h-9 w-9 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-white/10 rounded-xl flex items-center justify-center transition-all active:scale-95"
                            title="Tutup"
                        >
                            <X className="h-4 w-4 stroke-[2.5px]" />
                        </button>
                    </div>
                </div>

                {/* Printable Card */}
                <div id="printable-dp-proforma" className="printable-content bg-white w-full rounded-[2.5rem] border border-slate-200 relative overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 flex flex-col flex-1 min-h-0 print:max-h-none print:shadow-none print:rounded-none print:border-none print:block print:overflow-visible">
                    <div className="overflow-y-auto p-6 md:p-8 print:p-0 print:overflow-visible no-scrollbar print:block">
                        {loading ? (
                            <div className="flex flex-col items-center justify-center py-20 animate-pulse">
                                <div className="h-16 w-16 border-4 border-slate-200 border-t-slate-950 rounded-full animate-spin mb-6"></div>
                                <p className="text-slate-500 font-black italic uppercase tracking-widest text-[10px]">Memuat Tagihan DP...</p>
                            </div>
                        ) : order ? (
                            <div className="flex flex-col gap-4 print:gap-2 text-slate-950">
                                {/* Branding Section */}
                                <div className="flex flex-col md:flex-row justify-between items-start gap-4 print:gap-2 relative z-10">
                                    <div className="space-y-1.5 print:space-y-1">
                                        <div className="flex items-center gap-3">
                                            <div className="h-10 w-10 md:h-12 md:w-12 print:h-10 print:w-10 border border-slate-200 rounded-xl flex items-center justify-center shadow-sm overflow-hidden bg-white shrink-0">
                                                {order.company?.logoUrl ? (
                                                    <img
                                                        src={order.company.logoUrl}
                                                        alt="Company Logo"
                                                        className="h-full w-full object-contain"
                                                    />
                                                ) : (
                                                    <div className="h-full w-full bg-slate-950 flex items-center justify-center print:bg-black">
                                                        <Package className="h-5 w-5 text-white" />
                                                    </div>
                                                )}
                                            </div>
                                            <div>
                                                <h1 className="text-lg md:text-xl print:text-lg font-black italic text-slate-950 leading-none tracking-tighter uppercase print:text-black">
                                                    {order.company?.name || 'Aivola Merchant'}
                                                </h1>
                                                <p className="text-[8px] font-black uppercase tracking-[0.3em] text-slate-500 mt-0.5 italic">Solusi Bisnis Cerdas</p>
                                            </div>
                                        </div>
                                        <div className="space-y-0.5 pl-13 md:pl-15 print:pl-13">
                                            <div className="flex items-center gap-2 text-slate-500 text-[9.5px] print:text-[8.5px] font-black uppercase tracking-wider italic print:text-black/60">
                                                <MapPin className="h-3 w-3 shrink-0" />
                                                <span>{order.company?.address || 'Jl. Raya Digital No. 123, Indonesia'}</span>
                                            </div>
                                            <div className="flex items-center gap-2 text-slate-500 text-[9.5px] print:text-[8.5px] font-black uppercase tracking-wider italic print:text-black/60">
                                                <Phone className="h-3 w-3 shrink-0" />
                                                <span>{order.company?.picPhone || '+62 812 3456 789'}</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-left md:text-right space-y-1">
                                        <div className="text-base md:text-lg print:text-base font-black uppercase tracking-widest text-slate-950 print:text-black">
                                            INVOICE UANG MUKA (DP)
                                        </div>
                                        <span className="inline-block px-2.5 py-0.5 rounded-full text-[9px] print:text-[8px] font-black uppercase tracking-widest bg-amber-100 text-amber-800 border border-amber-300 print:bg-white print:text-black print:border-black">
                                            MENUNGGU PEMBAYARAN DP
                                        </span>
                                    </div>
                                </div>

                                {/* Header Meta Section */}
                                <div className="border-t border-b border-slate-200 py-3 print:py-1.5 relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8 print:gap-4 print:border-black">
                                    {/* Customer Info */}
                                    <div className="space-y-1.5 print:space-y-0.5">
                                        <h3 className="text-[9px] print:text-[8px] font-black uppercase tracking-[0.25em] text-slate-400 print:text-black/50">Detail Pelanggan / Outlet</h3>
                                        <div className="grid grid-cols-4 gap-x-2 text-[10px] print:text-[9px] leading-tight">
                                            <span className="font-black text-slate-500 uppercase tracking-wider print:text-black/60 col-span-1">OUTLET:</span>
                                            <span className="font-extrabold text-slate-950 uppercase col-span-3 print:text-black">
                                                {order.customer?.name || 'UMUM / GUEST'}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-x-2 text-[10px] print:text-[9px] leading-tight">
                                            <span className="font-black text-slate-500 uppercase tracking-wider print:text-black/60 col-span-1">PIC / TLP:</span>
                                            <span className="font-bold text-slate-950 col-span-3 print:text-black">
                                                {(() => {
                                                    const pic = (order.customer?.picName || '').trim();
                                                    const phone = (order.customer?.phone || '').trim();
                                                    if (pic && phone) return `${pic} / ${phone}`;
                                                    return pic || phone || '-';
                                                })()}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-x-2 text-[10px] print:text-[9px] leading-tight">
                                            <span className="font-black text-slate-500 uppercase tracking-wider print:text-black/60 col-span-1">BILL TO:</span>
                                            <span className="text-slate-600 col-span-3 print:text-black leading-snug">
                                                {order.customer?.address || 'Tidak ada alamat terdaftar'}
                                            </span>
                                        </div>
                                    </div>

                                    {/* DP Invoice Meta */}
                                    <div className="space-y-1.5 print:space-y-0.5 md:pl-6 md:border-l border-slate-100 print:border-black/10 print:pl-4">
                                        <h3 className="text-[9px] print:text-[8px] font-black uppercase tracking-[0.25em] text-slate-400 print:text-black/50">Detail Tagihan DP</h3>
                                        <div className="grid grid-cols-4 gap-x-2 text-[10px] print:text-[9px] leading-tight">
                                            <span className="font-black text-slate-500 uppercase tracking-wider print:text-black/60 col-span-2">NO. TAGIHAN DP:</span>
                                            <span className="font-black text-slate-950 col-span-2 print:text-black">
                                                #DP-{order.orderNumber}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-x-2 text-[10px] print:text-[9px] leading-tight">
                                            <span className="font-black text-slate-500 uppercase tracking-wider print:text-black/60 col-span-2">PO NO.:</span>
                                            <span className="font-black text-slate-950 col-span-2 print:text-black">
                                                {order.orderNumber}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-x-2 text-[10px] print:text-[9px] leading-tight">
                                            <span className="font-black text-slate-500 uppercase tracking-wider print:text-black/60 col-span-2">TANGGAL PO:</span>
                                            <span className="font-bold text-slate-950 col-span-2 print:text-black">
                                                {order.date ? format(new Date(order.date), 'dd/MM/yyyy') : '-'}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-x-2 text-[10px] print:text-[9px] leading-tight items-center">
                                            <span className="font-black text-rose-500 uppercase tracking-wider print:text-black/60 col-span-2">JATUH TEMPO DP:</span>
                                            <div className="col-span-2 flex items-center">
                                                <input
                                                    type="date"
                                                    value={dpDueDate}
                                                    onChange={(e) => setDpDueDate(e.target.value)}
                                                    className="font-extrabold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded px-1.5 py-0.5 focus:outline-none focus:border-rose-500 screen-only print:hidden text-[10px]"
                                                />
                                                <span className="print-only font-extrabold text-rose-600 print:text-black">
                                                    {dpDueDate ? (() => {
                                                        const [year, month, day] = dpDueDate.split('-').map(Number);
                                                        return format(new Date(year, month - 1, day), 'dd/MM/yyyy');
                                                    })() : '-'}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Items Table */}
                                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm relative z-10 print:border-black print:rounded-none">
                                    <table className="w-full text-left">
                                        <thead className="bg-slate-50 text-[8.5px] print:text-[8px] font-black uppercase text-slate-950 tracking-[0.15em] border-b border-slate-200 print:bg-white print:text-black">
                                            <tr>
                                                <th className="px-4 py-1.5 print:px-2 print:py-1 text-slate-950 font-black">Nama Produk</th>
                                                <th className="px-4 py-1.5 print:px-2 print:py-1 text-center text-slate-950 font-black">Jumlah</th>
                                                <th className="px-4 py-1.5 print:px-2 print:py-1 text-right text-slate-950 font-black">Harga Satuan</th>
                                                <th className="px-4 py-1.5 print:px-2 print:py-1 text-right text-slate-950 font-black">Total (IDR)</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 italic print:divide-black/20 text-slate-950">
                                            {(order.items || []).map((item: any, idx: number) => {
                                                const productName = item.product?.name || `Produk #${item.productId}`;
                                                const unitLabel = item.unit || item.product?.purchaseUnit || item.product?.unit || 'Pcs';
                                                return (
                                                    <tr key={item.id || idx} className="group hover:bg-slate-50 transition-colors print:text-black">
                                                        <td className="px-4 py-1.5 print:px-2 print:py-0.5">
                                                            <p className="font-black text-slate-950 text-[10.5px] print:text-[9px] uppercase tracking-tighter print:text-black leading-tight">
                                                                {productName}
                                                            </p>
                                                        </td>
                                                        <td className="px-4 py-1.5 print:px-2 print:py-0.5 text-center">
                                                            <span className="font-black text-slate-950 text-[10.5px] print:text-[9px] print:text-black leading-tight">
                                                                {item.quantity}
                                                            </span>
                                                            <span className="ml-1.5 text-[8.5px] print:text-[7.5px] text-slate-500 font-black uppercase tracking-widest print:text-black/60">
                                                                {unitLabel}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-1.5 print:px-2 print:py-0.5 text-right font-black text-slate-500 text-[10.5px] print:text-[9px] tracking-widest print:text-black leading-tight">
                                                            {Number(item.price || 0).toLocaleString('id-ID')}
                                                        </td>
                                                        <td className="px-4 py-1.5 print:px-2 print:py-0.5 text-right font-black text-slate-950 text-[10.5px] print:text-[9px] tracking-widest print:text-black leading-tight">
                                                            {Number(item.total || 0).toLocaleString('id-ID')}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Summary Totals */}
                                <div className="flex flex-col md:flex-row justify-between items-start gap-4 print:gap-3 relative z-10">
                                    <div className="flex-1 space-y-2.5 print:space-y-1 w-full">
                                        <div className="space-y-1 print:space-y-0.5">
                                            <h4 className="text-[9px] print:text-[8px] font-black text-slate-400 uppercase tracking-widest print:text-black/50">
                                                Terbilang (Tagihan Uang Muka / DP)
                                            </h4>
                                            <p className="text-[10.5px] print:text-[9px] font-bold text-slate-900 italic bg-slate-50 border border-slate-100 rounded-xl p-2.5 print:p-1.5 leading-snug print:bg-white print:border-black/10 print:text-black">
                                                "{formatTerbilang(dpAmt)}"
                                            </p>
                                        </div>
                                        <div className="space-y-1 print:space-y-0.5">
                                            <h4 className="text-[9px] print:text-[8px] font-black text-slate-400 uppercase tracking-widest print:text-black/50">
                                                Catatan Transaksi
                                            </h4>
                                            <div className="text-[10px] print:text-[8.5px] font-medium text-slate-700 bg-slate-50/50 border border-dashed border-slate-200 rounded-xl p-2.5 print:p-1.5 leading-snug print:bg-white print:border-black/10 print:text-black space-y-1">
                                                <p>
                                                    Tagihan Uang Muka (DP{dpPct ? ` ${dpPct}%` : ''}) untuk PO {order.orderNumber}.
                                                    {remainingAfterDp > 0 && ` Sisa pelunasan sebesar Rp ${remainingAfterDp.toLocaleString('id-ID')} akan ditagihkan pada Invoice Final.`}
                                                </p>
                                                {order.notes && (
                                                    <p className="text-slate-500 print:text-black/80">{order.notes}</p>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="w-full md:w-80 print:w-64 space-y-2 print:space-y-1">
                                        <div className="flex justify-between items-center text-slate-500 text-[9.5px] print:text-[8.5px] font-black uppercase tracking-widest italic print:text-black">
                                            <span>Subtotal</span>
                                            <span className="text-slate-950 font-black">
                                                Rp {subtotalAmt.toLocaleString('id-ID')}
                                            </span>
                                        </div>
                                        <div className="flex justify-between items-center text-slate-500 text-[9.5px] print:text-[8.5px] font-black uppercase tracking-widest italic print:text-black">
                                            <span>Pajak ({order.taxRate || 0}%)</span>
                                            <span className={`font-black ${(order.taxRate || 0) > 0 ? 'text-amber-600' : 'text-slate-950'}`}>
                                                Rp {taxAmt.toLocaleString('id-ID')}
                                            </span>
                                        </div>
                                        <div className="h-[1px] bg-slate-200 my-1 print:my-0.5 print:bg-black"></div>
                                        <div className="flex justify-between items-center text-slate-700 text-[10px] print:text-[9px] font-black uppercase tracking-wider print:text-black">
                                            <span>Total Nilai PO</span>
                                            <span>Rp {totalAmt.toLocaleString('id-ID')}</span>
                                        </div>
                                        <div className="p-3 px-4 print:p-1.5 print:px-3 bg-white border-2 border-slate-950 rounded-xl text-slate-950 shadow-sm print:border-black print:border-2">
                                            <p className="text-[7.5px] font-black uppercase tracking-[0.2em] mb-0.5 print:text-black">
                                                Tagihan Uang Muka (DP{dpPct ? ` ${dpPct}%` : ''})
                                            </p>
                                            <div className="flex justify-between items-end">
                                                <span className="text-[9.5px] print:text-[8.5px] font-black opacity-50 print:text-black">Rp</span>
                                                <span className="text-lg print:text-base font-black italic tracking-tighter print:text-black">
                                                    {dpAmt.toLocaleString('id-ID')}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="flex justify-between items-center text-slate-600 text-[9.5px] print:text-[8.5px] font-black uppercase tracking-wider print:text-black">
                                            <span>Sisa Pelunasan Setelah DP</span>
                                            <span>Rp {remainingAfterDp.toLocaleString('id-ID')}</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Footer & Bank Accounts */}
                                <div className="flex flex-col sm:flex-row justify-between items-end pt-3 mt-3 print:pt-1.5 print:mt-1.5 border-t border-slate-200 relative z-10 print:border-black">
                                    <div className="text-[6.5px] font-bold text-slate-400 uppercase tracking-[0.15em] print:text-black/50 space-y-0.5">
                                        <p>ID SISTEM: AIVOLA_CORE_V1</p>
                                        <p>WAKTU: {new Date().toLocaleDateString('id-ID')} // {new Date().toLocaleTimeString('id-ID')}</p>
                                    </div>

                                    {order.bankAccounts && order.bankAccounts.length > 0 && (
                                        <div className="flex flex-col gap-1.5 mt-3 sm:mt-0 print:mt-0">
                                            {order.bankAccounts.map((acc: any) => (
                                                <div key={acc.id} className="p-2 px-3 print:p-1.5 print:px-2 bg-white rounded-xl border border-slate-200 flex flex-col shadow-sm print:border-black print:bg-white print:border w-[240px] print:w-[200px]">
                                                    <div>
                                                        <span className="text-[8.5px] print:text-[7.5px] font-black text-slate-500 uppercase tracking-[0.1em] print:text-black">{acc.bankName}</span>
                                                        <p className="text-[13px] print:text-[11px] font-extrabold text-slate-950 tracking-widest print:text-black mt-0.5 leading-none">{acc.accountNumber}</p>
                                                    </div>
                                                    <p className="text-[8.5px] print:text-[7.5px] font-black text-slate-500 uppercase tracking-wider mt-1.5 print:mt-1 print:text-black">a.n. {acc.name}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div className="text-center w-40 mt-4 sm:mt-0 print:mt-0">
                                        <div className="h-8 print:h-6"></div>
                                        <div className="h-[1px] bg-slate-200 w-full mb-1.5 print:mb-1 print:bg-black"></div>
                                        <p className="text-[9px] print:text-[8px] font-black text-slate-950 uppercase tracking-[0.2em] print:text-black">FINANCE</p>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="text-center py-24">
                                <p className="text-rose-500 font-black italic uppercase tracking-[0.5em] text-sm">DATA_KOSONG_EXCEPTION</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <style dangerouslySetInnerHTML={{__html: `
                .print-only { display: none !important; }
                @media print {
                    .print-only { display: inline !important; }
                    .screen-only { display: none !important; }
                }
            `}} />
        </div>
    );
}
