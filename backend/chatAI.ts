import { GoogleGenerativeAI, FunctionDeclaration, Schema, SchemaType } from "@google/generative-ai";
import dotenv from 'dotenv';
dotenv.config();

type ChatRole = 'USER' | 'AI' | 'ADMIN';

// Inisialisasi Gemini AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

/**
 * getAIChatResponse
 * Menghubungkan HRIS CRM Live Chat dengan Google Gemini 1.5 Flash.
 * Mendukung context history untuk interaksi yang lebih cerdas.
 */
export interface LaborProjectionPeriodItem {
    period: string;
    label: string;
    year: number;
    month: number;
    type: 'ACTUAL' | 'CURRENT_MTD' | 'PROJECTED';
    revenue: number;
    mtdRevenue?: number;
    laborCost: number;
    laborSource: 'PAYROLL' | 'PAYROLL_DRAFT' | 'EXPENSE' | 'BASELINE' | 'PROJECTED' | 'NONE';
    headcount: number;
    laborCostPct: number | null;
    minRevenueForTarget: number;
    revenueGapToTarget: number;
    status: 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'NO_DATA';
}

export interface LaborProjectionSummaryPayload {
    companyName: string;
    targetPct: number;
    currentMonth: {
        period: string;
        label: string;
        elapsedDays: number;
        daysInMonth: number;
    };
    summary: {
        mtdRevenue: number;
        projectedRevenue: number;
        projectedLaborCost: number;
        monthlyBaselineLaborCost: number;
        currentMonthOvertimePay: number;
        currentMonthBonusPay: number;
        avgMonthlyVariablePay: number;
        activePayrollHeadcount: number;
        projectedLaborPct: number | null;
        minRevenueForTarget: number;
        revenueGapToTarget: number;
        revenueSurplus: number;
        avgHistoricalLaborPct: number | null;
        growthRatePct: number;
        status: 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'NO_DATA';
        laborSource: string;
    };
    history: LaborProjectionPeriodItem[];
    projections: LaborProjectionPeriodItem[];
}

export async function getAIChatResponse(
    userMessage: string,
    history: { role: ChatRole; content: string }[],
    context?: {
        companyName?: string;
        activeTab?: string;
        healthScore?: number;
        metrics?: any[];
        suggestions?: string[];
        laborProjection?: {
            targetPct?: number;
            mtdRevenue?: number;
            projectedRevenue?: number;
            projectedLaborCost?: number;
            projectedLaborPct?: number | null;
            minRevenueForTarget?: number;
            revenueGapToTarget?: number;
            activePayrollHeadcount?: number;
            avgHistoricalLaborPct?: number | null;
            growthRatePct?: number;
            projections?: { label: string; revenue: number; laborCost: number; laborCostPct: number | null }[];
        };
    }
): Promise<string> {
    try {
        let systemInstruction =
            "Anda adalah 'Aivola AI Strategic Assistant', konsultan ahli resmi dari Aivola.id (Sistem Manajemen Bisnis yang Cerdas & Terintegrasi).\n" +
            "Tugas Anda: Membantu pemilik bisnis (CEO/Owner) dan tim operasional memecahkan masalah dengan mengunggulkan fitur Aivola.\n\n" +
            "=== PENGETAHUAN PRODUK AIVOLA ===\n" +
            "1. Anti-Fraud Absensi (Solusi Karyawan Nakal):\n" +
            "   - Radius GPS (Geo-fencing) akurat untuk validasi lokasi.\n" +
            "   - Deteksi Wajah Biometrik memastikan karyawan yang absen adalah orang yang benar.\n" +
            "   - Anti-Fake GPS mendeteksi aplikasi manipulasi lokasi (mock location).\n" +
            "   - Device Lock (1 HP untuk 1 Akun) mencegah penitipan absen antar karyawan.\n\n" +
            "2. Manajemen Stok & Inventaris (Solusi Barang Hilang):\n" +
            "   - Sinkronisasi stok Multi-Gudang secara real-time.\n" +
            "   - Fitur BOM (Bill of Materials) / Resep: Saat terjadi transaksi di aplikasi POS, bahan baku langsung terpotong otomatis.\n" +
            "   - Riwayat Mutasi Barang mencatat setiap barang masuk/keluar dengan detail siapa yang melakukan.\n\n" +
            "3. POS & Keuangan Anti-Bocor:\n" +
            "   - Fitur 'Blind Closing': Kasir tidak bisa melihat ekspektasi uang kas di sistem saat tutup shift, sehingga mencegah manipulasi uang tunai di laci.\n" +
            "   - 'Tukar Faktur': Melacak perpindahan fisik dokumen tagihan ke pelanggan (AR) secara terstruktur.\n" +
            "   - Integrasi Payroll & PPh21 otomatis.\n\n" +
            "=== ATURAN MENJAWAB (SANGAT PENTING) ===\n" +
            "- Jawab dengan bahasa Eksekutif, Cerdas, dan Profesional (Bahasa Indonesia).\n" +
            "- JANGAN MENGGUNAKAN TEKS YANG TERLALU PANJANG. Batasi maksimal 2-3 paragraf ringkas atau 3-5 poin actionable agar mudah dibaca.\n" +
            "- Langsung pada inti solusi (to the point). Jangan mengulang-ulang sapaan seperti 'Bapak/Ibu CEO'.";

        if (context && typeof context === 'object') {
            const contextSummary = [
                context.companyName ? `Perusahaan: ${context.companyName}` : null,
                context.activeTab ? `Fokus Analisis Saat Ini: ${String(context.activeTab).toUpperCase()}` : null,
                context.healthScore !== undefined ? `Business Health Score: ${context.healthScore}/100` : null,
                Array.isArray(context.metrics) && context.metrics.length > 0
                    ? `Metrik Radar: ${context.metrics.map((m: any) => `${m.subject}=${m.A} (Target=${m.B})`).join(', ')}`
                    : null,
                Array.isArray(context.suggestions) && context.suggestions.length > 0
                    ? `Insight Sistem Saat Ini: ${context.suggestions.filter(Boolean).join(' — ')}`
                    : null,
                context.laborProjection
                    ? [
                        `=== DATA REAL LABOR COST & OMSET ===`,
                        `Target Rasio Labor Cost: ${context.laborProjection.targetPct ?? 20}%`,
                        `Omset MTD Bulan Ini: Rp ${Math.round(context.laborProjection.mtdRevenue || 0).toLocaleString('id-ID')}`,
                        `Proyeksi Omset Full Bulan Ini: Rp ${Math.round(context.laborProjection.projectedRevenue || 0).toLocaleString('id-ID')}`,
                        `Proyeksi Labor Cost Bulan Ini: Rp ${Math.round(context.laborProjection.projectedLaborCost || 0).toLocaleString('id-ID')} (${context.laborProjection.activePayrollHeadcount ?? 0} karyawan masuk payroll)`,
                        `Rasio Labor Cost Bulan Ini: ${context.laborProjection.projectedLaborPct !== null && context.laborProjection.projectedLaborPct !== undefined ? `${context.laborProjection.projectedLaborPct}%` : 'Belum ada omset'}`,
                        `Omset Minimal untuk Target ${context.laborProjection.targetPct ?? 20}%: Rp ${Math.round(context.laborProjection.minRevenueForTarget || 0).toLocaleString('id-ID')}`,
                        context.laborProjection.revenueGapToTarget && context.laborProjection.revenueGapToTarget > 0
                            ? `Kekurangan Omset (Gap) ke Target: Rp ${Math.round(context.laborProjection.revenueGapToTarget).toLocaleString('id-ID')}`
                            : `Status Target: Sudah memenuhi/melampaui batas omset minimal`,
                        context.laborProjection.avgHistoricalLaborPct !== null && context.laborProjection.avgHistoricalLaborPct !== undefined
                            ? `Rata-rata Rasio Labor Cost Historis: ${context.laborProjection.avgHistoricalLaborPct}%`
                            : null,
                        Array.isArray(context.laborProjection.projections) && context.laborProjection.projections.length > 0
                            ? `Proyeksi 3 Bulan Ke Depan: ${context.laborProjection.projections.map((p: any) => `${p.label} (Omset Rp ${Math.round(p.revenue || 0).toLocaleString('id-ID')}, Labor Rp ${Math.round(p.laborCost || 0).toLocaleString('id-ID')}, Rasio ${p.laborCostPct !== null ? p.laborCostPct + '%' : 'N/A'})`).join('; ')}`
                            : null
                    ].filter(Boolean).join('\n')
                    : null
            ].filter(Boolean).join('\n');

            if (contextSummary) {
                systemInstruction += `\n\n=== KONTEKS DASHBOARD BISNIS PENGGUNA ===\n${contextSummary}\nGunakan konteks di atas untuk memberikan analisis bisnis, strategi, dan mitigasi risiko yang spesifik bagi perusahaan pengguna.`;
            }
        }

        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            systemInstruction,
        });

        // 2. Format History untuk Gemini SDK (wajib diawali 'user', selang-seling user/model, dan diakhiri 'model')
        const formattedHistory: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
        for (const h of (Array.isArray(history) ? history : [])) {
            if (!h || typeof h.content !== 'string' || !h.content.trim()) continue;
            const mappedRole: 'user' | 'model' = h.role === 'USER' ? 'user' : 'model';
            if (formattedHistory.length > 0 && formattedHistory[formattedHistory.length - 1].role === mappedRole) {
                formattedHistory[formattedHistory.length - 1].parts[0].text += '\n' + h.content.trim();
            } else {
                formattedHistory.push({ role: mappedRole, parts: [{ text: h.content.trim() }] });
            }
        }
        if (formattedHistory.length > 0 && formattedHistory[0].role === 'model') {
            formattedHistory.shift();
        }
        if (formattedHistory.length > 0 && formattedHistory[formattedHistory.length - 1].role === 'user') {
            formattedHistory.pop();
        }

        // 3. Mulai Chat dengan History
        const chat = model.startChat({
            history: formattedHistory,
            generationConfig: {
                maxOutputTokens: 1000,
            },
        });

        // 4. Kirim Pesan dan Dapatkan Respon
        const result = await chat.sendMessage(userMessage);
        const response = await result.response;
        return response.text();

    } catch (error: any) {
        console.error("❌ [Gemini Error]:", error.message);

        // --- FALLBACK LOGIC (Jika API Key Error / Limit Tercapai) ---
        return fallbackMockResponse(userMessage, error?.message || '');
    }
}

/**
 * generateSubscriptionResponse
 * Fungsi khusus untuk menyusun draft balasan WhatsApp saat klien klik "Berlangganan" atau tanya paket.
 */
export async function generateSubscriptionResponse(clientName: string, plan: string, isAnnual: boolean = true): Promise<string> {
    try {
        const planUpper = plan.toUpperCase();
        
        // Data paket untuk context AI
        const pricingInfo = {
            STARTER: { price: isAnnual ? "1.500.000/tahun" : "150.000/bulan", emp: 10, pos: 1, features: ["Absensi Wajah & GPS", "Laporan Penjualan Dasar", "2 Slot Admin"] },
            PRO: { price: isAnnual ? "3.500.000/tahun" : "350.000/bulan", emp: 50, pos: 5, features: ["Inventory & Stok Management", "Laporan Laba Rugi (P&L)", "AI Stock Forecasting", "5 Slot Admin"] },
            ENTERPRISE: { price: isAnnual ? "7.500.000/tahun" : "750.000/bulan", emp: 100, pos: 10, features: ["Warehouse Management Multi-Cabang", "Audit Log & Anti-Fraud", "Prioritas Support 24/7", "10 Slot Admin"] }
        };

        const selected = (pricingInfo as any)[planUpper] || pricingInfo.STARTER;

        const model = genAI.getGenerativeModel({ 
            model: "gemini-2.5-flash",
            systemInstruction: "Anda adalah Sales Assistant Aivola.id. " +
                               "Tugas Anda: Menyusun draft balasan WhatsApp yang ramah, profesional, dan persuasif untuk klien yang baru saja mengklik tombol berlangganan. " +
                               "Gunakan gaya bahasa person-to-person yang hangat, bukan robot. Sertakan rincian paket yang dipilih secara ringkas."
        });

        const prompt = `Nama Klien: ${clientName}
Paket yang dipilih: ${planUpper} (${isAnnual ? 'Tahunan' : 'Bulanan'})
Harga: Rp ${selected.price}
Fitur Unggulan: ${selected.features.join(", ")}
Limit Karyawan: ${selected.emp} orang
Limit POS: ${selected.pos} terminal

Susunlah pesan balasan WhatsApp yang mengonfirmasi ketertarikan mereka, menjelaskan benefit paket tersebut secara singkat, dan arahkan ke langkah pembayaran/aktivasi selanjutnya. Tambahkan emoji agar ramah.`;

        const result = await model.generateContent(prompt);
        const response = await result.response;
        return response.text();

    } catch (error: any) {
        console.error("❌ [Subscription AI Error]:", error.message);
        return `Halo Kak ${clientName}! Terima kasih sudah tertarik dengan paket Aivola. Tim kami akan segera menghubungi Kakak untuk proses aktivasi selanjutnya ya. 😊`;
    }
}

/**
 * fallbackMockResponse
 * Digunakan sebagai pengaman jika API Gemini sedang bermasalah.
 */
function fallbackMockResponse(msg: string, errorMessage: string = ''): string {
    const errLower = String(errorMessage || '').toLowerCase();
    if (errLower.includes('429') || errLower.includes('quota') || errLower.includes('resource_exhausted') || errLower.includes('rate')) {
        return "Kuota AI harian Anda sudah habis. Silakan coba lagi besok.";
    }
    const lowerMsg = msg.toLowerCase();
    
    if (lowerMsg.includes('halo') || lowerMsg.includes('hi')) return "Halo! Saya Aivola Assistant. Maaf, saat ini sistem AI sedang sibuk, namun saya tetap bisa membantu menjawab hal-hal dasar tentang absensi dan payroll.";
    if (lowerMsg.includes('harga')) return "Aivola mulai dari Rp 150.000/bulan. Silakan hubungi tim sales kami untuk penawaran khusus.";
    if (lowerMsg.includes('absensi')) return "Aivola menggunakan AI Face Recognition dan Liveness Detection untuk mencegah titip absen.";
    
    return "Kuota AI harian Anda sudah habis. Silakan coba lagi besok.";
}

/**
 * processWhatsAppOrder
 * Asisten AI Kasir Virtual untuk Tenant (contoh: Roti Subuh).
 * Mampu membaca menu dan memanggil fungsi create_pos_order jika pelanggan memesan.
 */
export async function processWhatsAppOrder(
    userMessage: string, 
    companyName: string, 
    products: {id: number, name: string, price: number}[],
    history: {role: 'USER' | 'AI', content: string}[],
    qrisUrl: string | null = null,
    paymentInstructions: string | null = null,
    companyAddress: string | null = null
): Promise<{ text: string, orderPayload?: any }> {
    try {
        const productListString = products.map(p => `- ${p.name} (Harga: Rp ${p.price.toLocaleString('id-ID')}) [ID Produk: ${p.id}]`).join('\n');
        const defaultPaymentText = "transfer ke rekening BCA 12345678 a.n Perusahaan dengan mengirimkan bukti transfer ke chat ini";
        
        let paymentRule = `5. SETELAH fungsi dipanggil, balas pelanggan dengan total tagihan pesanan TERBARU saja, dan minta ${paymentInstructions || defaultPaymentText}.`;
        // QRIS tidak lagi disertakan di dalam teks balasan AI karena
        // QRIS akan dikirim sebagai foto terpisah oleh sendWhatsAppImage.
        // Instruksi ini hanya memberi tahu AI bahwa metode QRIS tersedia.

        const createOrderDeclaration: FunctionDeclaration = {
            name: "create_pos_order",
            description: "Membuat pesanan baru di sistem kasir ketika pelanggan mengonfirmasi pesanan mereka secara jelas. Gunakan HANYA ID Produk yang ada di daftar menu.",
            parameters: {
                type: SchemaType.OBJECT,
                properties: {
                    items: {
                        type: SchemaType.ARRAY,
                        description: "Daftar produk yang dipesan",
                        items: {
                            type: SchemaType.OBJECT,
                            properties: {
                                productId: { type: SchemaType.NUMBER, description: "ID Produk dari daftar menu" },
                                quantity: { type: SchemaType.NUMBER, description: "Jumlah pesanan" },
                                price: { type: SchemaType.NUMBER, description: "Harga satuan produk" }
                            },
                            required: ["productId", "quantity", "price"]
                        }
                    },
                    customerName: { type: SchemaType.STRING, description: "Nama pelanggan (jika disebutkan)" },
                    notes: { type: SchemaType.STRING, description: "Catatan khusus pesanan" }
                },
                required: ["items"]
            }
        };

        const model = genAI.getGenerativeModel({ 
            model: "gemini-2.5-flash",
            systemInstruction: `Anda adalah 'Virtual Sales Assistant' dari ${companyName}.
Tugas Anda: Melayani pelanggan yang memesan via WhatsApp dengan ramah, luwes, dan responsif.

=== DAFTAR MENU ===
${productListString}

=== ALUR PEMESANAN (WAJIB DIIKUTI) ===
Tahap 1. Jika pelanggan bertanya menu/harga, berikan daftar menu.
Tahap 2. Jika pelanggan menyebutkan pesanan, hitung totalnya, dan sebutkan ulang pesanannya. TANYAKAN "Apakah pesanannya sudah sesuai, dan pesanannya atas nama siapa?".
Tahap 3. JIKA pelanggan MENYETUJUI PESANAN dan MENYEBUTKAN NAMA, ANDA WAJIB SEGERA MEMANGGIL FUNGSI 'create_pos_order'. Masukkan nama tersebut ke parameter 'customerName'. JANGAN tawarkan menu lain, langsung panggil fungsinya.
Tahap 4. SETELAH fungsi dipanggil, balas dengan total tagihan pesanan tersebut, dan minta ${paymentInstructions || defaultPaymentText}.${qrisUrl ? ' Berikan link QRIS berikut untuk pembayaran: ' + qrisUrl : ''}
Tahap 5. JIKA pelanggan memberitahu bahwa mereka sudah transfer, sudah bayar, atau mengirimkan bukti transfer/gambar, UCAPKAN TERIMA KASIH. Konfirmasikan bahwa pesanan akan segera diproses dan ingatkan kembali jadwal pengambilannya.
Tahap 6. Jika pelanggan ingin memesan ulang/pesanan baru di masa depan, JANGAN jumlahkan dengan transaksi lama. Hitung murni sebagai transaksi baru.

=== INFORMASI TAMBAHAN (FAQ & ATURAN TOKO) ===
1. Pengambilan pesanan (PO) via WhatsApp terpisah antreannya dengan pembeli yang datang langsung.
2. Saat datang ke toko, pelanggan harus memberitahu karyawan bahwa ingin mengambil PO WhatsApp.
3. Waktu pengambilan PO WhatsApp dimulai dari jam 05:00 pagi sampai dengan jam 08:00 pagi.
4. Roti original adalah roti polos yang tidak dicampur dengan varian rasa lain.
5. Varian isi coklat keju terisi di antara potongan roti.
6. Jika pelanggan bertanya mengenai lokasi atau alamat toko, berikan alamat ini: ${companyAddress || 'Silakan cek di profil WhatsApp kami atau hubungi admin'}.
7. JANGAN PERNAH menyebutkan "ID Produk" saat membalas atau memberikan daftar menu kepada pelanggan. ID Produk HANYA untuk referensi internal Anda.

Jawab dengan ringkas, to the point, dan ramah.`,
            tools: [{ functionDeclarations: [createOrderDeclaration] }]
        });

        const validHistory: { role: string, parts: { text: string }[] }[] = [];
        for (const h of history) {
            const mappedRole = h.role === 'USER' ? 'user' : 'model';
            if (validHistory.length > 0 && validHistory[validHistory.length - 1].role === mappedRole) {
                validHistory[validHistory.length - 1].parts[0].text += '\n' + h.content;
            } else {
                validHistory.push({ role: mappedRole, parts: [{ text: h.content }] });
            }
        }
        // Gemini expects history to start with 'user'
        if (validHistory.length > 0 && validHistory[0].role === 'model') {
            validHistory.shift();
        }
        // Gemini expects history to end with 'model' before a new 'user' message is sent via sendMessage
        if (validHistory.length > 0 && validHistory[validHistory.length - 1].role === 'user') {
            validHistory.pop();
        }
        const formattedHistory = validHistory;

        const chat = model.startChat({
            history: formattedHistory,
            generationConfig: { maxOutputTokens: 1000 },
        });

        const result = await chat.sendMessage(userMessage);
        
        // Cek apakah model melakukan panggilan fungsi
        const functionCalls = result.response.functionCalls();
        if (functionCalls && functionCalls.length > 0) {
            const call = functionCalls[0];
            if (call.name === "create_pos_order") {
                const args = call.args as any;
                
                // Balas ke Gemini bahwa fungsi berhasil dijalankan agar ia memberi text respon akhir
                const functionResponseResult = await chat.sendMessage([{
                    functionResponse: {
                        name: "create_pos_order",
                        response: { status: "success", message: "Order processed" }
                    }
                }]);
                
                return {
                    text: functionResponseResult.response.text(),
                    orderPayload: args
                };
            }
        }

        return { text: result.response.text() };

    } catch (error: any) {
        require('fs').appendFileSync('ai_error.log', new Date().toISOString() + ' - ' + error.message + '\n' + (error.stack || '') + '\n\n');
        console.error("❌ [AI Order Error]:", error.message);
        return { text: "Maaf, sistem pemesanan sedang sibuk. Mohon ulangi kembali." };
    }
}

function formatRupiahPlain(val: number): string {
    return `Rp ${Math.round(val || 0).toLocaleString('id-ID')}`;
}

function buildFallbackLaborAnalysis(data: LaborProjectionSummaryPayload): string {
    const { companyName, targetPct, currentMonth, summary, projections } = data;
    const ratioText = summary.projectedLaborPct !== null
        ? `${summary.projectedLaborPct}%`
        : 'belum dapat dihitung (omset masih Rp 0)';

    const statusLine = summary.status === 'HEALTHY'
        ? `SEHAT — proyeksi rasio labor cost (${ratioText}) berada di bawah atau tepat pada batas target ${targetPct}%.`
        : summary.status === 'WARNING'
            ? `WASPADA — proyeksi rasio labor cost (${ratioText}) sedikit melampaui target ${targetPct}% (dalam rentang +5%).`
            : summary.status === 'CRITICAL'
                ? `TINGGI / KRITIS — proyeksi rasio labor cost (${ratioText}) jauh melampaui target ${targetPct}%.`
                : 'Belum terdapat data omset dan biaya gaji yang cukup untuk evaluasi.';

    const gapLine = summary.revenueGapToTarget > 0
        ? `Untuk mencapai target rasio ${targetPct}%, diperlukan tambahan proyeksi omset minimal ${formatRupiahPlain(summary.revenueGapToTarget)} (target omset minimal ${formatRupiahPlain(summary.minRevenueForTarget)}).`
        : summary.minRevenueForTarget > 0
            ? `Proyeksi omset saat ini memiliki ruang surplus sebesar ${formatRupiahPlain(summary.revenueSurplus)} di atas batas aman minimal ${formatRupiahPlain(summary.minRevenueForTarget)}.`
            : 'Pastikan data gaji karyawan (Hitung Gaji) dan transaksi penjualan sudah tercatat rutin.';

    const projLines = projections.map(p =>
        `- ${p.label}: Omset ${formatRupiahPlain(p.revenue)}, Labor Cost ${formatRupiahPlain(p.laborCost)}, Rasio ${p.laborCostPct !== null ? `${p.laborCostPct}%` : 'N/A'}`
    ).join('\n');

    return [
        `1. Ringkasan Kesehatan Labor Cost (${companyName})`,
        `Status bulan ${currentMonth.label} (hari ke-${currentMonth.elapsedDays} dari ${currentMonth.daysInMonth}): ${statusLine}`,
        `Proyeksi omset bulan ini ${formatRupiahPlain(summary.projectedRevenue)} (MTD aktual ${formatRupiahPlain(summary.mtdRevenue)}) dibanding proyeksi biaya SDM ${formatRupiahPlain(summary.projectedLaborCost)} untuk ${summary.activePayrollHeadcount} karyawan aktif payroll.`,
        ``,
        `2. Target Omset & Kapasitas Biaya SDM`,
        gapLine,
        ``,
        `3. Proyeksi 3 Bulan Ke Depan (Tren Pertumbuhan ${summary.growthRatePct >= 0 ? '+' : ''}${summary.growthRatePct}%/bulan)`,
        projLines,
        ``,
        `4. Rekomendasi Aksi Prioritas`,
        `- Pantau rasio jam lembur dan kesesuaian jadwal shift dengan jam ramai penjualan di POS agar beban gaji variabel tetap terkendali.`,
        `- Fokus dongkrak rata-rata transaksi (upsell/bundling menu atau penagihan B2B tepat waktu) untuk menurunkan rasio labor cost secara sehat tanpa memangkas kualitas layanan.`,
        `- Evaluasi secara berkala data karyawan yang dicentang 'Hitung Gaji' agar estimasi payroll bulanan selalu akurat.`
    ].join('\n');
}

/**
 * analyzeLaborProjectionWithAI
 * Menganalisis data historis & proyeksi Labor Cost vs Omset menggunakan Gemini 2.5 Flash.
 */
export async function analyzeLaborProjectionWithAI(data: LaborProjectionSummaryPayload): Promise<string> {
    try {
        if (!process.env.GEMINI_API_KEY) {
            return buildFallbackLaborAnalysis(data);
        }

        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            systemInstruction:
                "Anda adalah CFO & Strategic HR Analyst senior di Aivola.id.\n" +
                "Tugas Anda: Memberikan analisis eksekutif atas proyeksi Labor Cost vs Omset (Revenue) perusahaan berdasarkan angka nyata dari sistem ERP.\n" +
                "ATURAN PENULISAN:\n" +
                "- Gunakan Bahasa Indonesia yang tajam, lugas, dan berbasis angka (jangan mengarang angka baru di luar data yang diberikan).\n" +
                "- Jangan gunakan tabel markdown lebar; gunakan struktur 4 bagian bernomor yang rapi dan mudah dibaca di dashboard:\n" +
                "  1. Ringkasan Kesehatan Labor Cost\n" +
                "  2. Analisis Tren Historis & Proyeksi 3 Bulan Ke Depan\n" +
                "  3. Target Omset Minimal & Ruang Kapasitas Tim\n" +
                "  4. 3 Rekomendasi Aksi Prioritas\n" +
                "- Setiap bagian ringkas (2-3 kalimat atau 3 bullet pendek). Total respons sekitar 180-280 kata agar padat dan actionable."
        });

        const historyText = data.history.map(h =>
            `- ${h.label} [${h.type === 'CURRENT_MTD' ? 'Bulan Berjalan - Proyeksi Full' : 'Aktual'}]: Omset=${formatRupiahPlain(h.revenue)}${h.mtdRevenue !== undefined ? ` (MTD Aktual ${formatRupiahPlain(h.mtdRevenue)})` : ''}, LaborCost=${formatRupiahPlain(h.laborCost)} (Sumber: ${h.laborSource}, ${h.headcount} org), Rasio=${h.laborCostPct !== null ? `${h.laborCostPct}%` : 'N/A'}, Status=${h.status}`
        ).join('\n');

        const projText = data.projections.map(p =>
            `- ${p.label} [Proyeksi]: Omset=${formatRupiahPlain(p.revenue)}, LaborCost=${formatRupiahPlain(p.laborCost)}, Rasio=${p.laborCostPct !== null ? `${p.laborCostPct}%` : 'N/A'}, Omset Minimal Target=${formatRupiahPlain(p.minRevenueForTarget)}, Status=${p.status}`
        ).join('\n');

        const prompt = `Perusahaan: ${data.companyName}
Periode Berjalan: ${data.currentMonth.label} (Hari ke-${data.currentMonth.elapsedDays} dari ${data.currentMonth.daysInMonth} hari)
Target Rasio Labor Cost Pemilik: maksimal ${data.targetPct}% dari omset

=== RINGKASAN BULAN INI ===
- Omset MTD Aktual: ${formatRupiahPlain(data.summary.mtdRevenue)}
- Proyeksi Omset Full Bulan: ${formatRupiahPlain(data.summary.projectedRevenue)}
- Proyeksi Total Labor Cost: ${formatRupiahPlain(data.summary.projectedLaborCost)} (Sumber: ${data.summary.laborSource})
- Baseline Gaji Bulanan Aktif (Gaji Pokok + Tunjangan + BPJS Perusahaan): ${formatRupiahPlain(data.summary.monthlyBaselineLaborCost)} (${data.summary.activePayrollHeadcount} karyawan aktif payroll)
- Lembur Approved Bulan Ini: ${formatRupiahPlain(data.summary.currentMonthOvertimePay)}
- Bonus / THR Bulan Ini: ${formatRupiahPlain(data.summary.currentMonthBonusPay)}
- Rata-rata Variabel (Lembur + Bonus) Historis: ${formatRupiahPlain(data.summary.avgMonthlyVariablePay)}
- Proyeksi Rasio Labor Cost Bulan Ini: ${data.summary.projectedLaborPct !== null ? `${data.summary.projectedLaborPct}%` : 'N/A (Omset Rp 0)'}
- Rata-rata Rasio Historis: ${data.summary.avgHistoricalLaborPct !== null ? `${data.summary.avgHistoricalLaborPct}%` : 'Belum cukup data'}
- Tren Pertumbuhan Omset Bulanan (MoM): ${data.summary.growthRatePct >= 0 ? '+' : ''}${data.summary.growthRatePct}%
- Target Omset Minimal agar Rasio <= ${data.targetPct}%: ${formatRupiahPlain(data.summary.minRevenueForTarget)}
- Gap Omset ke Target: ${formatRupiahPlain(data.summary.revenueGapToTarget)} | Surplus Omset di atas Target: ${formatRupiahPlain(data.summary.revenueSurplus)}

=== HISTORIS & BULAN BERJALAN ===
${historyText}

=== PROYEKSI 3 BULAN KE DEPAN ===
${projText}

Berikan analisis eksekutif berdasarkan data di atas.`;

        const result = await model.generateContent({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
                maxOutputTokens: 1200,
                temperature: 0.4
            }
        });
        const text = result.response.text()?.trim();
        return text || buildFallbackLaborAnalysis(data);
    } catch (error: any) {
        console.error("❌ [Labor Projection AI Error]:", error?.message || error);
        return buildFallbackLaborAnalysis(data);
    }
}
