import crypto from 'crypto';
import axios from 'axios';
import type { Express, Request, Response, RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';

export interface MidtransCompanyFields {
  paymentGateway?: string | null;
  midtransAccountMode?: string | null;
  midtransMode?: string | null;
  midtransServerKey?: string | null;
  midtransClientKey?: string | null;
  platformFeeEnabled?: boolean | null;
  platformFeeType?: string | null;
  platformFeeValue?: number | null;
  platformFeeMax?: number | null;
  xenditMode?: string | null;
  xenditSecretKey?: string | null;
}

export interface ResolvedMidtransConfig {
  serverKey: string;
  clientKey: string | null;
  isProduction: boolean;
  isPlatformAccount: boolean;
  snapUrl: string;
  coreUrl: string;
}

// AIVOLA (default) -> pakai 1 akun Midtrans global milik Aivola di env MIDTRANS_SERVER_KEY (mitra tidak perlu daftar/isi key)
// CUSTOM           -> hanya pakai key milik klien enterprise; jika kosong NONAKTIF (tidak fallback ke akun Aivola)
export const resolveMidtransConfig = (company: MidtransCompanyFields | null): ResolvedMidtransConfig | null => {
  if (!company) return null;
  const accountMode = (company.midtransAccountMode || 'AIVOLA').toUpperCase();

  if (accountMode === 'CUSTOM') {
    const serverKey = company.midtransServerKey?.trim() || '';
    if (!serverKey) return null;
    const isSandboxKey = serverKey.startsWith('SB-');
    const isProduction = !isSandboxKey && company.midtransMode === 'PRODUCTION';
    return {
      serverKey,
      clientKey: company.midtransClientKey?.trim() || null,
      isProduction,
      isPlatformAccount: false,
      snapUrl: isProduction
        ? 'https://app.midtrans.com/snap/v1/transactions'
        : 'https://app.sandbox.midtrans.com/snap/v1/transactions',
      coreUrl: isProduction
        ? 'https://api.midtrans.com'
        : 'https://api.sandbox.midtrans.com'
    };
  }

  const envServerKey = process.env.MIDTRANS_SERVER_KEY?.trim() || '';
  if (!envServerKey) return null;
  const isSandboxKey = envServerKey.startsWith('SB-');
  const isProduction = !isSandboxKey && process.env.MIDTRANS_IS_PRODUCTION !== 'false';
  return {
    serverKey: envServerKey,
    clientKey: process.env.MIDTRANS_CLIENT_KEY?.trim() || null,
    isProduction,
    isPlatformAccount: true,
    snapUrl: isProduction
      ? 'https://app.midtrans.com/snap/v1/transactions'
      : 'https://app.sandbox.midtrans.com/snap/v1/transactions',
    coreUrl: isProduction
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com'
  };
};

// Hitung Biaya Layanan Aplikasi (Platform Fee Aivola) — default Rp 1.000 per transaksi online
export const calculatePlatformFee = (
  company: MidtransCompanyFields | null,
  orderAmount: number,
  isOnlineGatewayActive: boolean
): number => {
  if (!isOnlineGatewayActive || orderAmount <= 0) return 0;
  if (company?.platformFeeEnabled === false) return 0;
  const feeType = (company?.platformFeeType || 'FLAT').toUpperCase();
  const feeVal = Number(company?.platformFeeValue ?? 1000);
  if (!Number.isFinite(feeVal) || feeVal <= 0) return 0;

  if (feeType === 'PERCENTAGE') {
    let fee = Math.round(orderAmount * (feeVal / 100));
    const maxCap = company?.platformFeeMax != null ? Number(company.platformFeeMax) : null;
    if (maxCap && Number.isFinite(maxCap) && maxCap > 0 && fee > maxCap) {
      fee = Math.round(maxCap);
    }
    return Math.max(0, fee);
  }
  return Math.max(0, Math.round(feeVal));
};

export const resolveActiveGateway = (
  company: MidtransCompanyFields | null,
  resolveXenditSecret: (c: { xenditMode?: string | null; xenditSecretKey?: string | null } | null) => string | null
): 'MIDTRANS' | 'XENDIT' | 'STATIC' => {
  if (!company) return 'STATIC';
  const gw = (company.paymentGateway || 'MIDTRANS').toUpperCase();
  if (gw === 'STATIC') return 'STATIC';
  if (gw === 'MIDTRANS') {
    return resolveMidtransConfig(company) ? 'MIDTRANS' : 'STATIC';
  }
  return resolveXenditSecret(company) ? 'XENDIT' : 'STATIC';
};

// Midtrans order_id hanya mengizinkan alfanumerik dan - _ ~ . (maks 50 karakter, TIDAK boleh '/').
// Encode '/' -> '~' agar 100% lossless & bisa di-decode balik di webhook (contoh: SLS/2026/12/ID1-8PUT <-> SLS~2026~12~ID1-8PUT).
export const encodeMidtransOrderId = (invoiceNumber: string): string => {
  return String(invoiceNumber || '')
    .trim()
    .replace(/\//g, '~')
    .replace(/[^A-Za-z0-9\-_~.]/g, '_')
    .slice(0, 50);
};

export const decodeMidtransOrderId = (orderId: string): string => {
  return String(orderId || '').trim().replace(/~/g, '/');
};

export const createMidtransSnapTransaction = async (params: {
  company: MidtransCompanyFields & { name?: string | null };
  tenantId: number;
  branch?: { id: number; name: string } | null;
  invoiceNumber: string;
  orderAmount: number;
  customerName?: string | null;
  customerEmail?: string | null;
}): Promise<{ invoiceUrl: string | null; platformFee: number }> => {
  const midtransCfg = resolveMidtransConfig(params.company);
  const orderAmountRounded = Math.round(Number(params.orderAmount) || 0);
  const platformFee = calculatePlatformFee(params.company, orderAmountRounded, true);
  const grossAmount = orderAmountRounded + platformFee;

  if (!midtransCfg || grossAmount < 1) {
    return { invoiceUrl: null, platformFee: 0 };
  }

  console.log(
    `[MIDTRANS] Creating Snap (${midtransCfg.isPlatformAccount ? 'AIVOLA' : 'CUSTOM'} / ${
      midtransCfg.isProduction ? 'PRODUCTION' : 'SANDBOX'
    }) Tenant: ${params.company.name || params.tenantId}, Branch: ${params.branch?.name || 'Pusat'}, Order: ${
      params.invoiceNumber
    }, Total: ${orderAmountRounded} + Fee: ${platformFee}`
  );

  const rawEmail = typeof params.customerEmail === 'string' ? params.customerEmail.trim() : '';
  const safeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : 'customer@aivola.id';
  const safeName = (params.customerName || 'Pelanggan Aivola').trim().slice(0, 50) || 'Pelanggan Aivola';

  const itemDetails: Array<{ id: string; price: number; quantity: number; name: string }> = [
    {
      id: 'ORDER',
      price: orderAmountRounded,
      quantity: 1,
      name: `Pesanan ${params.company.name || 'Aivola'}`.slice(0, 50)
    }
  ];
  if (platformFee > 0) {
    itemDetails.push({
      id: 'PLATFORM-FEE',
      price: platformFee,
      quantity: 1,
      name: 'Biaya Layanan Aplikasi'
    });
  }

  const midtransOrderId = encodeMidtransOrderId(params.invoiceNumber);

  try {
    const midtransRes = await axios.post(
      midtransCfg.snapUrl,
      {
        transaction_details: {
          order_id: midtransOrderId,
          gross_amount: grossAmount
        },
        item_details: itemDetails,
        customer_details: {
          first_name: safeName,
          email: safeEmail
        },
        custom_field1: `Tenant: ${params.company.name || `#${params.tenantId}`}`.slice(0, 250),
        custom_field2: `Cabang: ${params.branch?.name || 'Pusat'}`.slice(0, 250),
        custom_field3: `C${params.tenantId}:B${params.branch?.id || 0}:FEE${platformFee}`,
        callbacks: {
          finish: 'https://order.aivola.id/'
        }
      },
      {
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(midtransCfg.serverKey + ':').toString('base64')}`
        },
        timeout: 15000
      }
    );

    const invoiceUrl = midtransRes.data?.redirect_url || null;
    return { invoiceUrl, platformFee: invoiceUrl ? platformFee : 0 };
  } catch (err: any) {
    console.error('[MIDTRANS ERROR]:', err.response?.data || err.message);
    return { invoiceUrl: null, platformFee: 0 };
  }
};

export const registerMidtransRoutes = (
  app: Express,
  prisma: PrismaClient,
  tenantMiddleware: RequestHandler,
  io: any,
  branchSockets: Map<string, string>
) => {
  // 1. Test Koneksi Midtrans Server Key (mendukung AIVOLA env & CUSTOM)
  app.post('/api/payments/midtrans/test', tenantMiddleware, async (req: Request, res: Response) => {
    try {
      const userRole = String((req as any).userRole || '').toUpperCase();
      if (!['SUPERADMIN', 'OWNER', 'ADMIN', 'MANAGER', 'FINANCE'].includes(userRole)) {
        return res.status(403).json({ ok: false, error: 'Akses ditolak: hanya Admin/Owner yang dapat menguji konfigurasi Midtrans.' });
      }
      const tenantId = Number((req as any).tenantId);
      const isSuperAdmin = userRole === 'SUPERADMIN';
      const inputAccountMode = isSuperAdmin && typeof req.body.midtransAccountMode === 'string'
        ? req.body.midtransAccountMode.trim().toUpperCase()
        : undefined;
      const inputServerKey = isSuperAdmin && typeof req.body.midtransServerKey === 'string'
        ? req.body.midtransServerKey.trim()
        : '';
      const inputMode = isSuperAdmin && typeof req.body.midtransMode === 'string'
        ? req.body.midtransMode.trim().toUpperCase()
        : undefined;

      const company = await prisma.company.findUnique({
        where: { id: tenantId },
        select: { midtransAccountMode: true, midtransMode: true, midtransServerKey: true }
      });

      const effectiveAccountMode = inputAccountMode || (company?.midtransAccountMode || 'AIVOLA').toUpperCase();
      let effectiveKey = '';
      let isProduction = false;

      if (effectiveAccountMode === 'CUSTOM') {
        effectiveKey = inputServerKey || company?.midtransServerKey?.trim() || '';
        if (!effectiveKey) {
          return res.status(400).json({ ok: false, error: 'Server Key Midtrans Custom belum diisi.' });
        }
        if (!effectiveKey.startsWith('SB-Mid-server-') && !effectiveKey.startsWith('Mid-server-')) {
          return res.status(400).json({ ok: false, error: 'Format Server Key tidak valid (harus diawali SB-Mid-server- atau Mid-server-).' });
        }
        const effectiveMode = inputMode || (company?.midtransMode || 'SANDBOX').toUpperCase();
        if (effectiveMode === 'SANDBOX' && !effectiveKey.startsWith('SB-')) {
          return res.status(400).json({ ok: false, error: 'Mode Sandbox tetapi key yang dimasukkan adalah Production Key.' });
        }
        if (effectiveMode === 'PRODUCTION' && effectiveKey.startsWith('SB-')) {
          return res.status(400).json({ ok: false, error: 'Mode Production tetapi key yang dimasukkan adalah Sandbox Key.' });
        }
        isProduction = !effectiveKey.startsWith('SB-') && effectiveMode === 'PRODUCTION';
      } else {
        effectiveKey = process.env.MIDTRANS_SERVER_KEY?.trim() || '';
        if (!effectiveKey) {
          return res.status(400).json({ ok: false, error: 'Akun Midtrans Aivola (MIDTRANS_SERVER_KEY) belum dipasang di environment server Railway.' });
        }
        isProduction = !effectiveKey.startsWith('SB-') && process.env.MIDTRANS_IS_PRODUCTION !== 'false';
      }

      const coreUrl = isProduction ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
      const response = await axios.get(`${coreUrl}/v2/AIVOLA-PING-CHECK-000/status`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${Buffer.from(effectiveKey + ':').toString('base64')}`
        },
        timeout: 10000,
        validateStatus: () => true
      });

      if (response.status === 401 || response.data?.status_code === '401') {
        return res.status(400).json({
          ok: false,
          error: `Server Key Midtrans (${effectiveAccountMode} / ${isProduction ? 'Production' : 'Sandbox'}) ditolak. Periksa kembali key Anda.`
        });
      }

      if (response.status === 404 || response.status === 200 || response.data?.status_code === '404') {
        return res.json({
          ok: true,
          accountMode: effectiveAccountMode,
          environment: isProduction ? 'PRODUCTION' : 'SANDBOX',
          message: `Koneksi Midtrans ${effectiveAccountMode === 'AIVOLA' ? 'Aivola' : 'Custom'} (${isProduction ? 'Production' : 'Sandbox'}) BERHASIL terverifikasi!`
        });
      }

      return res.status(400).json({
        ok: false,
        error: response.data?.status_message || `Respon Midtrans tidak terduga (HTTP ${response.status})`
      });
    } catch (error: any) {
      console.error('[MIDTRANS TEST ERROR]:', error.message);
      return res.status(500).json({ ok: false, error: 'Gagal menghubungi server Midtrans: ' + error.message });
    }
  });

  // 2. Laporan Rekap Settlement Mitra & Revenue Biaya Layanan Aivola (Superadmin Only)
  app.get('/api/admin/settlements/midtrans', tenantMiddleware, async (req: Request, res: Response) => {
    try {
      const userRole = String((req as any).userRole || '').toUpperCase();
      if (userRole !== 'SUPERADMIN') {
        return res.status(403).json({ error: 'Akses ditolak: khusus Superadmin Aivola.' });
      }
      const { startDate, endDate, companyId } = req.query;
      const where: any = {
        status: { in: ['PAID', 'COMPLETED'] },
        OR: [{ platformFee: { gt: 0 } }, { notes: { contains: '[MIDTRANS]' } }]
      };
      if (companyId !== undefined && companyId !== '') {
        const parsedCid = Number(companyId);
        if (!Number.isInteger(parsedCid) || parsedCid <= 0) {
          return res.status(400).json({ error: 'Parameter companyId tidak valid.' });
        }
        where.companyId = parsedCid;
      }
      if (startDate || endDate) {
        where.date = {};
        if (startDate) {
          const sd = new Date(`${String(startDate).trim()}T00:00:00+07:00`);
          if (isNaN(sd.getTime())) return res.status(400).json({ error: 'Format startDate tidak valid (YYYY-MM-DD).' });
          where.date.gte = sd;
        }
        if (endDate) {
          const ed = new Date(`${String(endDate).trim()}T23:59:59.999+07:00`);
          if (isNaN(ed.getTime())) return res.status(400).json({ error: 'Format endDate tidak valid (YYYY-MM-DD).' });
          where.date.lte = ed;
        }
      }

      const sales = await prisma.sale.findMany({
        where,
        select: {
          id: true,
          companyId: true,
          branchId: true,
          invoiceNumber: true,
          date: true,
          totalAmount: true,
          platformFee: true,
          paymentMethod: true,
          paymentReference: true,
          branch: { select: { id: true, name: true } }
        },
        orderBy: { date: 'desc' }
      });

      const uniqueCompanyIds = Array.from(new Set(sales.map(s => s.companyId)));
      const companyRecords = uniqueCompanyIds.length > 0
        ? await prisma.company.findMany({
            where: { id: { in: uniqueCompanyIds } },
            select: { id: true, name: true, midtransAccountMode: true }
          })
        : [];
      const companyMap = new Map(companyRecords.map(c => [c.id, c]));

      const summaryByTenant: Record<number, {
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
      }> = {};

      let grandTotalTx = 0;
      let grandTotalCustomerPaid = 0;
      let grandTotalMerchantGross = 0;
      let grandTotalMerchantMdr = 0;
      let grandTotalMerchantPayout = 0;
      let grandTotalPlatformFee = 0;
      let grandTotalFeeMdr = 0;

      for (const s of sales) {
        const merchantAmt = Number(s.totalAmount || 0);
        const feeAmt = Number(s.platformFee || 0);
        const grossPaid = merchantAmt + feeAmt;
        // Opsi 2: MDR standar QRIS 0,7% ditanggung mitra (dipotong saat pencairan dana);
        // Aivola hanya menanggung est. MDR 0,7% atas porsi Biaya Layanan Aplikasi (Rp 1.000 -> ~Rp 7).
        const merchantMdr = Math.max(0, Math.round(merchantAmt * 0.007));
        const merchantNet = Math.max(0, merchantAmt - merchantMdr);
        const feeMdr = Math.max(0, Math.round(feeAmt * 0.007));
        const comp = companyMap.get(s.companyId);

        grandTotalTx += 1;
        grandTotalCustomerPaid += grossPaid;
        grandTotalMerchantGross += merchantAmt;
        grandTotalMerchantMdr += merchantMdr;
        grandTotalMerchantPayout += merchantNet;
        grandTotalPlatformFee += feeAmt;
        grandTotalFeeMdr += feeMdr;

        if (!summaryByTenant[s.companyId]) {
          summaryByTenant[s.companyId] = {
            companyId: s.companyId,
            companyName: comp?.name || `Tenant #${s.companyId}`,
            midtransAccountMode: comp?.midtransAccountMode || 'AIVOLA',
            txCount: 0,
            grossPaidByCustomers: 0,
            merchantGrossSales: 0,
            estMdrQris: 0,
            merchantNetPayout: 0,
            aivolaPlatformFee: 0,
            estMdrOnFee: 0,
            estAivolaNetProfit: 0
          };
        }
        const row = summaryByTenant[s.companyId];
        row.txCount += 1;
        row.grossPaidByCustomers += grossPaid;
        row.merchantGrossSales += merchantAmt;
        row.estMdrQris += merchantMdr;
        row.merchantNetPayout += merchantNet;
        row.aivolaPlatformFee += feeAmt;
        row.estMdrOnFee += feeMdr;
        row.estAivolaNetProfit = row.aivolaPlatformFee - row.estMdrOnFee;
      }

      res.json({
        totals: {
          txCount: grandTotalTx,
          grossPaidByCustomers: grandTotalCustomerPaid,
          merchantGrossSales: grandTotalMerchantGross,
          estMdrQris: grandTotalMerchantMdr,
          merchantNetPayout: grandTotalMerchantPayout,
          aivolaPlatformFee: grandTotalPlatformFee,
          estMdrOnFee: grandTotalFeeMdr,
          estAivolaNetProfit: grandTotalPlatformFee - grandTotalFeeMdr
        },
        tenants: Object.values(summaryByTenant),
        recentTransactions: sales.slice(0, 100)
      });
    } catch (error: any) {
      console.error('[SETTLEMENT REPORT ERROR]:', error.message);
      res.status(500).json({ error: 'Gagal memuat rekap settlement Midtrans.' });
    }
  });

  // 3. Webhook Notifikasi Pembayaran dari Midtrans
  app.post('/api/payments/midtrans/webhook', async (req: Request, res: Response) => {
    try {
      const {
        order_id,
        status_code,
        gross_amount,
        signature_key,
        transaction_status,
        fraud_status,
        payment_type,
        transaction_id
      } = req.body || {};

      console.log(`[MIDTRANS WEBHOOK] order_id=${order_id}, status=${transaction_status}, fraud=${fraud_status}, type=${payment_type}`);

      if (!order_id || !status_code || !gross_amount || !signature_key) {
        return res.status(400).json({ error: 'Payload webhook Midtrans tidak lengkap' });
      }

      const rawOrderId = String(order_id);
      let sale = await prisma.sale.findUnique({
        where: { invoiceNumber: rawOrderId }
      });
      if (!sale && rawOrderId.includes('~')) {
        sale = await prisma.sale.findUnique({
          where: { invoiceNumber: decodeMidtransOrderId(rawOrderId) }
        });
      }

      if (!sale) {
        console.warn(`[MIDTRANS WEBHOOK] Sale not found for order_id: ${order_id}`);
        return res.status(200).json({ message: 'Sale not found but acknowledged' });
      }

      const company = await prisma.company.findUnique({
        where: { id: sale.companyId },
        select: {
          id: true,
          midtransAccountMode: true,
          midtransMode: true,
          midtransServerKey: true,
          defaultQrisAccountId: true,
          defaultTransferAccountId: true,
          posQrisAccountId: true
        }
      });

      const resolvedMidtrans = resolveMidtransConfig(company);
      const serverKey = resolvedMidtrans?.serverKey || '';
      if (!serverKey) {
        console.error(`[MIDTRANS WEBHOOK] Server key belum dikonfigurasi untuk tenant ${sale.companyId} (mode: ${company?.midtransAccountMode || 'AIVOLA'})`);
        return res.status(403).json({ error: 'Midtrans server key not configured' });
      }

      // Portal Midtrans baru memisahkan Signature Secret Key dari Server Key (multi server keys).
      // Verifikasi menerima Signature Secret Key (MIDTRANS_SIGNATURE_KEY) ATAU Server Key.
      const candidateSecrets: string[] = [];
      if (resolvedMidtrans?.isPlatformAccount) {
        const envSigKey = process.env.MIDTRANS_SIGNATURE_KEY?.trim() || '';
        if (envSigKey) candidateSecrets.push(envSigKey);
      }
      candidateSecrets.push(serverKey);

      const sigBuf = Buffer.from(String(signature_key).toLowerCase(), 'utf8');
      const isSignatureValid = candidateSecrets.some((secret) => {
        const expectedSignature = crypto
          .createHash('sha512')
          .update(`${order_id}${status_code}${gross_amount}${secret}`)
          .digest('hex');
        const expBuf = Buffer.from(expectedSignature.toLowerCase(), 'utf8');
        return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
      });

      if (!isSignatureValid) {
        console.error(`[MIDTRANS WEBHOOK] Signature tidak valid untuk order ${order_id} (tenant ${sale.companyId})`);
        return res.status(403).json({ error: 'Invalid Midtrans signature' });
      }

      const normalizeMidtransMethod = (paymentType: any): string => {
        const ptLower = String(paymentType || '').toLowerCase();
        if (ptLower.includes('bank_transfer') || ptLower.includes('echannel') || ptLower.includes('permata') || ptLower.includes('cstore')) {
          return 'TRANSFER';
        }
        if (ptLower.includes('credit_card')) {
          return 'EDC';
        }
        return 'QRIS';
      };

      const terminalStatuses = ['PAID', 'COMPLETED', 'REFUNDED', 'CANCELLED', 'VOID'];

      const applyMidtransSettlement = async (opts: {
        sale: any;
        company: any;
        normalizedMethod: string;
        paymentType: any;
        transactionId: any;
        grossAmount: any;
        sourceLabel: string;
      }): Promise<{ ok: boolean; error?: string }> => {
        const { sale: s, company: comp, normalizedMethod, paymentType, transactionId, grossAmount, sourceLabel } = opts;
        const paidGross = Number(grossAmount);
        const expectedGross = Math.round(Number(s.totalAmount || 0) + Number((s as any).platformFee || 0));
        if (!Number.isFinite(paidGross) || Math.abs(paidGross - expectedGross) > 1) {
          console.error(`[${sourceLabel}] Gross amount mismatch for ${s.invoiceNumber}: received=${grossAmount}, expected=${expectedGross}`);
          return { ok: false, error: 'Gross amount mismatch' };
        }

        let didTransitionToPaid = false;
        await prisma.$transaction(async (tx) => {
          const freshSale = await tx.sale.findUnique({ where: { id: s.id } });
          if (!freshSale || terminalStatuses.includes(freshSale.status)) return;

          const candidateAccountIds = (
            normalizedMethod === 'TRANSFER'
              ? [comp?.defaultTransferAccountId, comp?.defaultQrisAccountId, comp?.posQrisAccountId, freshSale.accountId]
              : [comp?.defaultQrisAccountId, comp?.posQrisAccountId, comp?.defaultTransferAccountId, freshSale.accountId]
          ).filter((id): id is number => typeof id === 'number' && id > 0);

          let targetAccountId: number | null = null;
          for (const candId of candidateAccountIds) {
            const ownedAcc = await tx.financialAccount.findFirst({
              where: { id: candId, companyId: freshSale.companyId },
              select: { id: true }
            });
            if (ownedAcc) {
              targetAccountId = ownedAcc.id;
              break;
            }
          }

          if (!targetAccountId) {
            const fallbackAcc = await tx.financialAccount.findFirst({
              where: { companyId: freshSale.companyId, type: 'BANK' },
              select: { id: true }
            }) || await tx.financialAccount.findFirst({
              where: { companyId: freshSale.companyId },
              select: { id: true }
            });
            targetAccountId = fallbackAcc?.id || null;
          }

          const methodTag = `[Metode: ${normalizedMethod}]`;
          const refTag = transactionId ? `[Ref: ${String(transactionId).trim()}]` : '';
          let updatedNotes = freshSale.notes || '';
          if (!updatedNotes.includes('[Metode:')) {
            updatedNotes = updatedNotes ? `${updatedNotes} ${methodTag}` : methodTag;
          }
          if (refTag && !updatedNotes.includes('[Ref:')) {
            updatedNotes = `${updatedNotes} ${refTag}`;
          }

          await tx.sale.update({
            where: { id: freshSale.id },
            data: {
              status: 'PAID',
              paidAmount: Number(freshSale.totalAmount),
              paymentMethod: normalizedMethod,
              paymentReference: transactionId ? String(transactionId).trim() : freshSale.paymentReference,
              accountId: targetAccountId || freshSale.accountId,
              notes: updatedNotes,
              updatedAt: new Date()
            }
          });
          didTransitionToPaid = true;

          if (freshSale.status === 'PENDING' && freshSale.customerId) {
            const earnedPoints = Math.floor(Number(freshSale.totalAmount) / 1000);
            if (earnedPoints > 0) {
              await tx.customer.update({
                where: { id: freshSale.customerId },
                data: { points: { increment: earnedPoints }, totalSpent: { increment: Number(freshSale.totalAmount) } }
              });
              await tx.pointHistory.create({
                data: {
                  customerId: freshSale.customerId,
                  amount: earnedPoints,
                  type: 'EARN',
                  description: `Poin dari pesanan ${freshSale.invoiceNumber}`
                }
              });
            }
          }

          if (targetAccountId) {
            const existingIncome = await tx.income.findFirst({
              where: { companyId: freshSale.companyId, description: { contains: freshSale.invoiceNumber } }
            });
            if (!existingIncome) {
              await tx.financialAccount.update({
                where: { id: targetAccountId },
                data: { balance: { increment: Number(freshSale.totalAmount) } }
              });
              const category = await tx.incomeCategory.upsert({
                where: { companyId_name: { companyId: freshSale.companyId, name: 'Penjualan POS' } },
                update: {},
                create: { companyId: freshSale.companyId, name: 'Penjualan POS' }
              });
              await tx.income.create({
                data: {
                  companyId: freshSale.companyId,
                  branchId: freshSale.branchId || null,
                  accountId: targetAccountId,
                  categoryId: category.id,
                  amount: Number(freshSale.totalAmount),
                  receivedFrom: `Pelanggan Online (${freshSale.invoiceNumber})`,
                  description: `Pesanan Online #${freshSale.invoiceNumber} (Midtrans ${paymentType || normalizedMethod})`
                }
              });
            }
          }
        });

        if (didTransitionToPaid) {
          const paidBroadcast = {
            id: s.id,
            saleId: s.id,
            invoiceNumber: s.invoiceNumber,
            status: 'PAID',
            paymentMethod: normalizedMethod,
            paymentGateway: 'MIDTRANS',
            branchId: s.branchId
          };
          io.to(`company_${s.companyId}`).emit('mobile_order_status_updated', paidBroadcast);
          if (s.branchId) {
            io.to(`branch_${s.branchId}`).emit('mobile_order_status_updated', paidBroadcast);
            const socketId = branchSockets.get(s.branchId.toString());
            if (socketId) io.to(socketId).emit('order_status_updated', paidBroadcast);
          }
          console.log(`[${sourceLabel}] Sale ${s.invoiceNumber} (Branch ${s.branchId || 'Pusat'}) marked as PAID.`);
        }
        return { ok: true };
      };

      const applyMidtransCancellation = async (opts: {
        sale: any;
        transactionStatus: any;
        sourceLabel: string;
      }): Promise<void> => {
        const { sale: s, transactionStatus, sourceLabel } = opts;
        let didCancel = false;
        await prisma.$transaction(async (tx) => {
          const freshSale = await tx.sale.findUnique({
            where: { id: s.id },
            include: { SaleItem: true }
          });
          if (!freshSale || freshSale.status !== 'PENDING') return;

          await tx.sale.update({
            where: { id: freshSale.id },
            data: { status: 'CANCELLED', updatedAt: new Date() }
          });
          didCancel = true;

          const pointHistories = await tx.pointHistory.findMany({
            where: { description: { contains: freshSale.invoiceNumber } }
          });
          for (const ph of pointHistories) {
            if (ph.type === 'REDEEM') {
              await tx.customer.update({
                where: { id: ph.customerId },
                data: { points: { increment: ph.amount } }
              });
            } else if (ph.type === 'EARN') {
              await tx.customer.update({
                where: { id: ph.customerId },
                data: { points: { decrement: ph.amount } }
              });
            }
          }
          await tx.pointHistory.deleteMany({ where: { description: { contains: freshSale.invoiceNumber } } });

          for (const item of freshSale.SaleItem) {
            if (!item.productId) continue;
            const qty = parseFloat(item.quantity as any);
            if (!qty || qty <= 0) continue;

            await tx.$executeRawUnsafe(
              `UPDATE "Product" SET "stock" = "stock" + $1, "updatedAt" = NOW() WHERE "id" = $2 AND "companyId" = $3`,
              qty,
              item.productId,
              freshSale.companyId
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "StockTransaction" ("productId", "type", "quantity", "reference", "date") VALUES ($1, 'IN', $2, $3, NOW())`,
              item.productId,
              qty,
              `Pembatalan Midtrans (${transactionStatus}) Inv ${freshSale.invoiceNumber}`
            );

            const recipes: any[] = await tx.$queryRawUnsafe(
              `SELECT pr.*, p."recipeYield" FROM "ProductRecipe" pr JOIN "Product" p ON pr."productId" = p.id WHERE pr."productId" = $1`,
              item.productId
            );
            if (recipes.length > 0) {
              const yieldVal = parseFloat(recipes[0].recipeYield) || 1;
              for (const recipe of recipes) {
                const totalMaterialNeeded = (parseFloat(recipe.quantity) / yieldVal) * qty;
                await tx.$executeRawUnsafe(
                  `UPDATE "Product" SET "stock" = "stock" + $1, "updatedAt" = NOW() WHERE "id" = $2`,
                  totalMaterialNeeded,
                  recipe.materialId
                );
                await tx.$executeRawUnsafe(
                  `INSERT INTO "StockTransaction" ("productId", "type", "quantity", "reference", "date") VALUES ($1, 'IN', $2, $3, NOW())`,
                  recipe.materialId,
                  totalMaterialNeeded,
                  `Pembatalan Midtrans (BOM) Inv ${freshSale.invoiceNumber}`
                );
              }
            }
          }
        });

        if (didCancel) {
          const cancelBroadcast = {
            id: s.id,
            saleId: s.id,
            invoiceNumber: s.invoiceNumber,
            status: 'CANCELLED',
            paymentGateway: 'MIDTRANS',
            branchId: s.branchId
          };
          io.to(`company_${s.companyId}`).emit('mobile_order_status_updated', cancelBroadcast);
          if (s.branchId) {
            io.to(`branch_${s.branchId}`).emit('mobile_order_status_updated', cancelBroadcast);
            const socketId = branchSockets.get(s.branchId.toString());
            if (socketId) io.to(socketId).emit('order_status_updated', cancelBroadcast);
          }
          console.log(`[${sourceLabel}] Sale ${s.invoiceNumber} marked as CANCELLED (${transactionStatus}) with stock & points restored.`);
        }
      };

      const isPaid =
        transaction_status === 'settlement' ||
        (transaction_status === 'capture' && fraud_status !== 'challenge' && fraud_status !== 'deny');
      const isCancelled = ['cancel', 'deny', 'expire'].includes(String(transaction_status || '').toLowerCase());
      const normalizedMethod = normalizeMidtransMethod(payment_type);

      if (isPaid && ['CANCELLED', 'VOID'].includes(sale.status)) {
        console.warn(`[MIDTRANS WEBHOOK WARNING] Settlement received for already ${sale.status} sale ${order_id} (tenant ${sale.companyId}). Manual review/refund required.`);
        return res.status(200).json({ message: 'Sale already cancelled/void; acknowledged for manual review' });
      }

      if (isPaid && !terminalStatuses.includes(sale.status)) {
        const resSettlement = await applyMidtransSettlement({
          sale,
          company,
          normalizedMethod,
          paymentType: payment_type,
          transactionId: transaction_id,
          grossAmount: gross_amount,
          sourceLabel: 'MIDTRANS WEBHOOK'
        });
        if (!resSettlement.ok) {
          return res.status(400).json({ error: resSettlement.error || 'Settlement failed' });
        }
      } else if (isCancelled && sale.status === 'PENDING') {
        await applyMidtransCancellation({
          sale,
          transactionStatus: transaction_status,
          sourceLabel: 'MIDTRANS WEBHOOK'
        });
      }

      return res.status(200).json({ message: 'Midtrans webhook processed' });
    } catch (error: any) {
      console.error('[MIDTRANS WEBHOOK ERROR]:', error.message);
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  // 4. Cek & Sinkronisasi Status Pembayaran Midtrans secara Real-Time (dipakai Aivola GO auto-polling & tombol Cek Status)
  app.get('/api/payments/midtrans/status', async (req: Request, res: Response) => {
    try {
      const rawInvoice = typeof req.query.invoiceNumber === 'string' ? req.query.invoiceNumber.trim() : '';
      const parsedCompanyId = Number(req.query.companyId);
      if (!rawInvoice || !Number.isInteger(parsedCompanyId) || parsedCompanyId <= 0) {
        return res.status(400).json({ error: 'Parameter invoiceNumber dan companyId wajib diisi.' });
      }

      let sale = await prisma.sale.findFirst({
        where: { invoiceNumber: rawInvoice, companyId: parsedCompanyId }
      });
      if (!sale && rawInvoice.includes('~')) {
        sale = await prisma.sale.findFirst({
          where: { invoiceNumber: decodeMidtransOrderId(rawInvoice), companyId: parsedCompanyId }
        });
      }
      if (!sale) {
        return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      }

      if (sale.status === 'PAID' || sale.status === 'COMPLETED') {
        return res.json({
          paid: true,
          cancelled: false,
          status: sale.status,
          invoiceNumber: sale.invoiceNumber,
          paymentMethod: sale.paymentMethod
        });
      }
      if (['CANCELLED', 'VOID', 'REFUNDED'].includes(sale.status)) {
        return res.json({
          paid: false,
          cancelled: true,
          status: sale.status,
          invoiceNumber: sale.invoiceNumber
        });
      }

      // Pesanan non-Midtrans (misal Bayar di Kasir / QRIS Statis) -> langsung kembalikan status DB aktual
      if (!String(sale.notes || '').includes('[MIDTRANS]')) {
        return res.json({
          paid: false,
          cancelled: false,
          status: sale.status,
          invoiceNumber: sale.invoiceNumber,
          paymentMethod: sale.paymentMethod
        });
      }

      // Masih PENDING -> cek real-time ke Midtrans Core API
      const company = await prisma.company.findUnique({
        where: { id: sale.companyId },
        select: {
          id: true,
          midtransAccountMode: true,
          midtransMode: true,
          midtransServerKey: true,
          defaultQrisAccountId: true,
          defaultTransferAccountId: true,
          posQrisAccountId: true
        }
      });

      const resolvedMidtrans = resolveMidtransConfig(company);
      if (!resolvedMidtrans) {
        return res.json({
          paid: false,
          cancelled: false,
          status: sale.status,
          midtransStatus: 'not_configured',
          invoiceNumber: sale.invoiceNumber
        });
      }

      const encodedOrderId = encodeMidtransOrderId(sale.invoiceNumber);
      const statusRes = await axios.get(`${resolvedMidtrans.coreUrl}/v2/${encodedOrderId}/status`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${Buffer.from(resolvedMidtrans.serverKey + ':').toString('base64')}`
        },
        timeout: 8000,
        validateStatus: () => true
      });

      const mtData = statusRes.data || {};
      if (statusRes.status === 404 || mtData.status_code === '404') {
        return res.json({
          paid: false,
          cancelled: false,
          status: sale.status,
          midtransStatus: 'not_started',
          invoiceNumber: sale.invoiceNumber
        });
      }

      const txStatus = String(mtData.transaction_status || '').toLowerCase();
      const fraudStatus = String(mtData.fraud_status || '').toLowerCase();
      const isPaid = txStatus === 'settlement' || (txStatus === 'capture' && fraudStatus !== 'challenge' && fraudStatus !== 'deny');
      const isCancelled = ['cancel', 'deny', 'expire'].includes(txStatus);

      if (isPaid) {
        const ptLower = String(mtData.payment_type || '').toLowerCase();
        let normalizedMethod = 'QRIS';
        if (ptLower.includes('bank_transfer') || ptLower.includes('echannel') || ptLower.includes('permata') || ptLower.includes('cstore')) {
          normalizedMethod = 'TRANSFER';
        } else if (ptLower.includes('credit_card')) {
          normalizedMethod = 'EDC';
        }

        const paidGross = Number(mtData.gross_amount);
        const expectedGross = Math.round(Number(sale.totalAmount || 0) + Number((sale as any).platformFee || 0));
        if (Number.isFinite(paidGross) && Math.abs(paidGross - expectedGross) <= 1) {
          const terminalStatuses = ['PAID', 'COMPLETED', 'REFUNDED', 'CANCELLED', 'VOID'];
          let didTransition = false;
          await prisma.$transaction(async (tx) => {
            const freshSale = await tx.sale.findUnique({ where: { id: sale!.id } });
            if (!freshSale || terminalStatuses.includes(freshSale.status)) return;

            const candidateAccountIds = (
              normalizedMethod === 'TRANSFER'
                ? [company?.defaultTransferAccountId, company?.defaultQrisAccountId, company?.posQrisAccountId, freshSale.accountId]
                : [company?.defaultQrisAccountId, company?.posQrisAccountId, company?.defaultTransferAccountId, freshSale.accountId]
            ).filter((id): id is number => typeof id === 'number' && id > 0);

            let targetAccountId: number | null = null;
            for (const candId of candidateAccountIds) {
              const ownedAcc = await tx.financialAccount.findFirst({
                where: { id: candId, companyId: freshSale.companyId },
                select: { id: true }
              });
              if (ownedAcc) {
                targetAccountId = ownedAcc.id;
                break;
              }
            }
            if (!targetAccountId) {
              const fallbackAcc = await tx.financialAccount.findFirst({
                where: { companyId: freshSale.companyId, type: 'BANK' },
                select: { id: true }
              }) || await tx.financialAccount.findFirst({
                where: { companyId: freshSale.companyId },
                select: { id: true }
              });
              targetAccountId = fallbackAcc?.id || null;
            }

            const methodTag = `[Metode: ${normalizedMethod}]`;
            const refTag = mtData.transaction_id ? `[Ref: ${String(mtData.transaction_id).trim()}]` : '';
            let updatedNotes = freshSale.notes || '';
            if (!updatedNotes.includes('[Metode:')) {
              updatedNotes = updatedNotes ? `${updatedNotes} ${methodTag}` : methodTag;
            }
            if (refTag && !updatedNotes.includes('[Ref:')) {
              updatedNotes = `${updatedNotes} ${refTag}`;
            }

            await tx.sale.update({
              where: { id: freshSale.id },
              data: {
                status: 'PAID',
                paidAmount: Number(freshSale.totalAmount),
                paymentMethod: normalizedMethod,
                paymentReference: mtData.transaction_id ? String(mtData.transaction_id).trim() : freshSale.paymentReference,
                accountId: targetAccountId || freshSale.accountId,
                notes: updatedNotes,
                updatedAt: new Date()
              }
            });
            didTransition = true;

            if (freshSale.status === 'PENDING' && freshSale.customerId) {
              const earnedPoints = Math.floor(Number(freshSale.totalAmount) / 1000);
              if (earnedPoints > 0) {
                await tx.customer.update({
                  where: { id: freshSale.customerId },
                  data: { points: { increment: earnedPoints }, totalSpent: { increment: Number(freshSale.totalAmount) } }
                });
                await tx.pointHistory.create({
                  data: {
                    customerId: freshSale.customerId,
                    amount: earnedPoints,
                    type: 'EARN',
                    description: `Poin dari pesanan ${freshSale.invoiceNumber}`
                  }
                });
              }
            }

            if (targetAccountId) {
              const existingIncome = await tx.income.findFirst({
                where: { companyId: freshSale.companyId, description: { contains: freshSale.invoiceNumber } }
              });
              if (!existingIncome) {
                await tx.financialAccount.update({
                  where: { id: targetAccountId },
                  data: { balance: { increment: Number(freshSale.totalAmount) } }
                });
                const category = await tx.incomeCategory.upsert({
                  where: { companyId_name: { companyId: freshSale.companyId, name: 'Penjualan POS' } },
                  update: {},
                  create: { companyId: freshSale.companyId, name: 'Penjualan POS' }
                });
                await tx.income.create({
                  data: {
                    companyId: freshSale.companyId,
                    branchId: freshSale.branchId || null,
                    accountId: targetAccountId,
                    categoryId: category.id,
                    amount: Number(freshSale.totalAmount),
                    receivedFrom: `Pelanggan Online (${freshSale.invoiceNumber})`,
                    description: `Pesanan Online #${freshSale.invoiceNumber} (Midtrans ${mtData.payment_type || normalizedMethod})`
                  }
                });
              }
            }
          });

          if (didTransition) {
            const paidBroadcast = {
              id: sale.id,
              saleId: sale.id,
              invoiceNumber: sale.invoiceNumber,
              status: 'PAID',
              paymentMethod: normalizedMethod,
              paymentGateway: 'MIDTRANS',
              branchId: sale.branchId
            };
            io.to(`company_${sale.companyId}`).emit('mobile_order_status_updated', paidBroadcast);
            if (sale.branchId) {
              io.to(`branch_${sale.branchId}`).emit('mobile_order_status_updated', paidBroadcast);
              const socketId = branchSockets.get(sale.branchId.toString());
              if (socketId) io.to(socketId).emit('order_status_updated', paidBroadcast);
            }
            console.log(`[MIDTRANS STATUS SYNC] Sale ${sale.invoiceNumber} marked as PAID via status check.`);
          }

          return res.json({
            paid: true,
            cancelled: false,
            status: 'PAID',
            midtransStatus: txStatus,
            invoiceNumber: sale.invoiceNumber,
            paymentMethod: normalizedMethod
          });
        }
      }

      if (isCancelled) {
        let didCancel = false;
        await prisma.$transaction(async (tx) => {
          const freshSale = await tx.sale.findUnique({
            where: { id: sale!.id },
            include: { SaleItem: true }
          });
          if (!freshSale || freshSale.status !== 'PENDING') return;

          await tx.sale.update({
            where: { id: freshSale.id },
            data: { status: 'CANCELLED', updatedAt: new Date() }
          });
          didCancel = true;

          const pointHistories = await tx.pointHistory.findMany({
            where: { description: { contains: freshSale.invoiceNumber } }
          });
          for (const ph of pointHistories) {
            if (ph.type === 'REDEEM') {
              await tx.customer.update({ where: { id: ph.customerId }, data: { points: { increment: ph.amount } } });
            } else if (ph.type === 'EARN') {
              await tx.customer.update({ where: { id: ph.customerId }, data: { points: { decrement: ph.amount } } });
            }
          }
          await tx.pointHistory.deleteMany({ where: { description: { contains: freshSale.invoiceNumber } } });

          for (const item of freshSale.SaleItem) {
            if (!item.productId) continue;
            const qty = parseFloat(item.quantity as any);
            if (!qty || qty <= 0) continue;
            await tx.$executeRawUnsafe(
              `UPDATE "Product" SET "stock" = "stock" + $1, "updatedAt" = NOW() WHERE "id" = $2 AND "companyId" = $3`,
              qty, item.productId, freshSale.companyId
            );
            await tx.$executeRawUnsafe(
              `INSERT INTO "StockTransaction" ("productId", "type", "quantity", "reference", "date") VALUES ($1, 'IN', $2, $3, NOW())`,
              item.productId, qty, `Pembatalan Midtrans (${txStatus}) Inv ${freshSale.invoiceNumber}`
            );
            const recipes: any[] = await tx.$queryRawUnsafe(
              `SELECT pr.*, p."recipeYield" FROM "ProductRecipe" pr JOIN "Product" p ON pr."productId" = p.id WHERE pr."productId" = $1`,
              item.productId
            );
            if (recipes.length > 0) {
              const yieldVal = parseFloat(recipes[0].recipeYield) || 1;
              for (const recipe of recipes) {
                const totalMaterialNeeded = (parseFloat(recipe.quantity) / yieldVal) * qty;
                await tx.$executeRawUnsafe(
                  `UPDATE "Product" SET "stock" = "stock" + $1, "updatedAt" = NOW() WHERE "id" = $2`,
                  totalMaterialNeeded, recipe.materialId
                );
                await tx.$executeRawUnsafe(
                  `INSERT INTO "StockTransaction" ("productId", "type", "quantity", "reference", "date") VALUES ($1, 'IN', $2, $3, NOW())`,
                  recipe.materialId, totalMaterialNeeded, `Pembatalan Midtrans (BOM) Inv ${freshSale.invoiceNumber}`
                );
              }
            }
          }
        });
        if (didCancel) {
          const cancelBroadcast = {
            id: sale.id,
            saleId: sale.id,
            invoiceNumber: sale.invoiceNumber,
            status: 'CANCELLED',
            paymentGateway: 'MIDTRANS',
            branchId: sale.branchId
          };
          io.to(`company_${sale.companyId}`).emit('mobile_order_status_updated', cancelBroadcast);
          if (sale.branchId) {
            io.to(`branch_${sale.branchId}`).emit('mobile_order_status_updated', cancelBroadcast);
            const socketId = branchSockets.get(sale.branchId.toString());
            if (socketId) io.to(socketId).emit('order_status_updated', cancelBroadcast);
          }
        }
        return res.json({
          paid: false,
          cancelled: true,
          status: 'CANCELLED',
          midtransStatus: txStatus,
          invoiceNumber: sale.invoiceNumber
        });
      }

      return res.json({
        paid: false,
        cancelled: false,
        status: sale.status,
        midtransStatus: txStatus || 'pending',
        invoiceNumber: sale.invoiceNumber
      });
    } catch (error: any) {
      console.error('[MIDTRANS STATUS ERROR]:', error.message);
      return res.status(500).json({ error: 'Gagal memeriksa status pembayaran.' });
    }
  });
};
