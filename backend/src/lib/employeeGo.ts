import { Express, Request, Response, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { resolveCompanyLoyaltyConfig } from './loyaltyPoints';

export const EMPLOYEE_LAUNCH_TTL_SECONDS = 15 * 60; // 15 menit (token sekali pakai di URL)
export const EMPLOYEE_SESSION_TTL_SECONDS = 2 * 60 * 60; // 2 jam (sesi aktif di Aivola GO)

export interface EmployeeGoSessionPayload {
  type: 'AIVOLA_GO_EMP_SESSION';
  userId: number;
  employeeCompanyId: number;
  franchiseCompanyIds: number[];
  name: string;
  iat?: number;
  exp?: number;
}

function getPrimarySecret(): string {
  return process.env.JWT_SECRET || 'supersecret_hris_key_123';
}

function verifyLaunchToken(token: string): any {
  const primary = getPrimarySecret();
  try {
    return jwt.verify(token, primary);
  } catch (err) {
    // Fallback dev secret used by legacy /api/employee/qr when JWT_SECRET is unset
    if (!process.env.JWT_SECRET) {
      return jwt.verify(token, 'supersecretkey');
    }
    throw err;
  }
}

export function verifyEmployeeGoSession(
  token: string | undefined | null,
  forTenantId?: number
): EmployeeGoSessionPayload | null {
  if (!token || typeof token !== 'string' || !token.trim()) return null;
  try {
    const decoded = jwt.verify(token.trim(), getPrimarySecret()) as any;
    if (!decoded || decoded.type !== 'AIVOLA_GO_EMP_SESSION') return null;
    const franchiseIds: number[] = Array.isArray(decoded.franchiseCompanyIds)
      ? decoded.franchiseCompanyIds.map((id: any) => Number(id)).filter((id: number) => !isNaN(id))
      : [Number(decoded.employeeCompanyId)].filter((id: number) => !isNaN(id));

    if (forTenantId !== undefined && !franchiseIds.includes(Number(forTenantId))) {
      return null;
    }

    return {
      type: 'AIVOLA_GO_EMP_SESSION',
      userId: Number(decoded.userId),
      employeeCompanyId: Number(decoded.employeeCompanyId),
      franchiseCompanyIds: franchiseIds,
      name: String(decoded.name || 'Karyawan'),
      iat: decoded.iat,
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

export async function verifyActiveEmployeeGoSession(
  prisma: any,
  token: string | undefined | null,
  forTenantId?: number
): Promise<EmployeeGoSessionPayload | null> {
  const session = verifyEmployeeGoSession(token, forTenantId);
  if (!session) return null;
  try {
    const activeUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, companyId: true },
    });
    if (!activeUser || activeUser.companyId !== session.employeeCompanyId) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export async function ensureEmployeeCustomer(
  prisma: any,
  targetCompanyId: number,
  userId: number,
  employeeName: string,
  franchiseCompanyIds: number[]
): Promise<any> {
  const employeePhone = `EMP-${userId}`;
  let customer = await prisma.customer.findFirst({
    where: {
      companyId: targetCompanyId,
      phone: employeePhone,
    },
  });

  if (!customer) {
    let initialPoints = 0;
    if (franchiseCompanyIds.length > 1) {
      const sisterCustomer = await prisma.customer.findFirst({
        where: {
          companyId: { in: franchiseCompanyIds },
          phone: employeePhone,
          points: { gt: 0 },
        },
        select: { points: true },
      });
      initialPoints = sisterCustomer?.points || 0;
    }

    customer = await prisma.customer.create({
      data: {
        companyId: targetCompanyId,
        name: `${employeeName} (Karyawan)`,
        phone: employeePhone,
        isMember: true,
        points: initialPoints,
      },
    });
  } else {
    const updateData: any = {};
    if (!customer.isMember) {
      updateData.isMember = true;
    }
    if (customer.points === 0 && franchiseCompanyIds.length > 1) {
      const sisterWithPoints = await prisma.customer.findFirst({
        where: {
          companyId: { in: franchiseCompanyIds },
          phone: employeePhone,
          points: { gt: 0 },
        },
        select: { points: true },
      });
      if (sisterWithPoints && sisterWithPoints.points > 0) {
        updateData.points = sisterWithPoints.points;
      }
    }
    if (Object.keys(updateData).length > 0) {
      customer = await prisma.customer.update({
        where: { id: customer.id },
        data: updateData,
      });
    }
  }

  return customer;
}

export async function fetchActiveEmployeeVouchers(
  prisma: any,
  targetCompanyId: number,
  franchiseCompanyIds: number[]
): Promise<any[]> {
  const now = new Date();
  const dateFilter = [
    { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
    { OR: [{ validUntil: null }, { validUntil: { gte: now } }] },
  ];

  let vouchers = await prisma.voucher.findMany({
    where: {
      companyId: targetCompanyId,
      isActive: true,
      targetAudience: 'EMPLOYEE',
      discountType: { not: 'STORED_VALUE' },
      AND: dateFilter,
    },
    orderBy: { createdAt: 'desc' },
  });

  let available = vouchers.filter((v: any) => v.quota === 0 || v.usedCount < v.quota);

  // Fallback warisan franchise jika outlet cabang/sister belum punya voucher karyawan lokal
  if (available.length === 0 && franchiseCompanyIds.length > 1) {
    vouchers = await prisma.voucher.findMany({
      where: {
        companyId: { in: franchiseCompanyIds },
        isActive: true,
        targetAudience: 'EMPLOYEE',
        discountType: { not: 'STORED_VALUE' },
        AND: dateFilter,
      },
      orderBy: { createdAt: 'desc' },
    });
    available = vouchers.filter((v: any) => v.quota === 0 || v.usedCount < v.quota);
  }

  return available;
}

export function registerEmployeeGoRoutes(
  app: Express,
  prisma: any,
  tenantMiddleware: RequestHandler,
  getFranchiseCompanyIds: (tenantId: number, txClient?: any) => Promise<number[]>
) {
  // 1. Mobile App karyawan meminta launch token singkat (15 menit) untuk membuka order.aivola.id
  app.get('/api/employee/aivola-go-token', tenantMiddleware, async (req: Request, res: Response) => {
    try {
      const tenantId = Number((req as any).tenantId);
      const userId = Number((req as any).userId);

      if (!userId || !tenantId || isNaN(userId) || isNaN(tenantId)) {
        return res.status(401).json({ error: 'Sesi karyawan tidak valid' });
      }

      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, companyId: true },
      });

      if (!user) {
        return res.status(404).json({ error: 'Akun karyawan tidak ditemukan' });
      }

      const token = jwt.sign(
        {
          type: 'AIVOLA_GO_EMP_LAUNCH',
          userId: user.id,
          companyId: user.companyId,
          name: user.name,
        },
        getPrimarySecret(),
        { expiresIn: EMPLOYEE_LAUNCH_TTL_SECONDS }
      );

      res.json({
        token,
        companyId: tenantId || user.companyId,
        employeeName: user.name,
        expiresInSeconds: EMPLOYEE_LAUNCH_TTL_SECONDS,
        sessionDurationSeconds: EMPLOYEE_SESSION_TTL_SECONDS,
      });
    } catch (error: any) {
      console.error('[EmployeeGo] launch token error:', error.message);
      res.status(500).json({ error: 'Gagal membuat token diskon karyawan' });
    }
  });

  // 2. Aivola GO menukar launch token (15 menit) menjadi sesi belanja karyawan (2 jam)
  app.post('/api/public/aivola-go/employee-session', async (req: Request, res: Response) => {
    try {
      const { token, merchantId } = req.body || {};
      if (!token || typeof token !== 'string') {
        return res.status(400).json({ error: 'Token karyawan diperlukan' });
      }

      let decoded: any;
      try {
        decoded = verifyLaunchToken(token);
      } catch {
        return res.status(401).json({ error: 'Tautan diskon karyawan sudah kedaluwarsa. Silakan buka ulang dari aplikasi Aivola.' });
      }

      if (decoded.type !== 'AIVOLA_GO_EMP_LAUNCH' && decoded.type !== 'EMPLOYEE_DISCOUNT') {
        return res.status(400).json({ error: 'Tipe token karyawan tidak valid' });
      }

      const user = await prisma.user.findUnique({
        where: { id: Number(decoded.userId) },
        select: { id: true, name: true, companyId: true },
      });

      if (!user) {
        return res.status(404).json({ error: 'Akun karyawan tidak ditemukan atau tidak aktif' });
      }

      const franchiseCompanyIds = await getFranchiseCompanyIds(user.companyId);
      const parsedMerchantId = merchantId ? Number(merchantId) : null;
      const targetCompanyId =
        parsedMerchantId && !isNaN(parsedMerchantId) && franchiseCompanyIds.includes(parsedMerchantId)
          ? parsedMerchantId
          : user.companyId;

      const customer = await ensureEmployeeCustomer(
        prisma,
        targetCompanyId,
        user.id,
        user.name,
        franchiseCompanyIds
      );

      const employeeVouchers = await fetchActiveEmployeeVouchers(
        prisma,
        targetCompanyId,
        franchiseCompanyIds
      );

      const sessionToken = jwt.sign(
        {
          type: 'AIVOLA_GO_EMP_SESSION',
          userId: user.id,
          employeeCompanyId: user.companyId,
          franchiseCompanyIds,
          name: user.name,
        },
        getPrimarySecret(),
        { expiresIn: EMPLOYEE_SESSION_TTL_SECONDS }
      );

      const expiresAt = new Date(Date.now() + EMPLOYEE_SESSION_TTL_SECONDS * 1000).toISOString();
      const loyaltyCfg = await resolveCompanyLoyaltyConfig(prisma, targetCompanyId);

      res.json({
        success: true,
        sessionToken,
        expiresAt,
        expiresInSeconds: EMPLOYEE_SESSION_TTL_SECONDS,
        employeeName: user.name,
        employeeCompanyId: user.companyId,
        franchiseCompanyIds,
        customerId: customer.id,
        customerPoints: Math.max(0, Math.floor(Number(customer.points) || 0)),
        pointsEarnRatio: loyaltyCfg.earnRatio,
        pointsRedeemValue: loyaltyCfg.redeemValue,
        employeeVouchers,
      });
    } catch (error: any) {
      console.error('[EmployeeGo] session exchange error:', error.message);
      res.status(500).json({ error: 'Gagal mengaktifkan sesi diskon karyawan' });
    }
  });

  // 3. Ambil saldo poin karyawan terbaru (disinkronkan dengan grup franchise) untuk keranjang Aivola GO
  app.get('/api/public/aivola-go/employee-points', async (req: Request, res: Response) => {
    try {
      const rawSession = req.headers['x-employee-session'] as string;
      const merchantIdParam = req.query.merchantId ? Number(req.query.merchantId) : undefined;
      const session = await verifyActiveEmployeeGoSession(
        prisma,
        rawSession,
        merchantIdParam && !isNaN(merchantIdParam) ? merchantIdParam : undefined
      );
      if (!session) {
        return res.status(401).json({ error: 'Sesi karyawan tidak aktif' });
      }
      const targetCompanyId =
        merchantIdParam && !isNaN(merchantIdParam) && session.franchiseCompanyIds.includes(merchantIdParam)
          ? merchantIdParam
          : session.employeeCompanyId;

      const customer = await ensureEmployeeCustomer(
        prisma,
        targetCompanyId,
        session.userId,
        session.name,
        session.franchiseCompanyIds
      );

      const loyaltyCfg = await resolveCompanyLoyaltyConfig(prisma, targetCompanyId);

      res.json({
        customerId: customer.id,
        points: Math.max(0, Math.floor(Number(customer.points) || 0)),
        pointsEarnRatio: loyaltyCfg.earnRatio,
        pointsRedeemValue: loyaltyCfg.redeemValue,
      });
    } catch (error: any) {
      console.error('[EmployeeGo] fetch points error:', error.message);
      res.status(500).json({ error: 'Gagal mengambil saldo poin karyawan' });
    }
  });

  // 4. Riwayat poin karyawan (gabungan transaksi POS Kasir + Aivola GO lintas cabang dalam 1 franchise)
  app.get('/api/public/aivola-go/employee-points/history', async (req: Request, res: Response) => {
    try {
      const rawSession = req.headers['x-employee-session'] as string;
      const merchantIdParam = req.query.merchantId ? Number(req.query.merchantId) : undefined;
      const session = await verifyActiveEmployeeGoSession(
        prisma,
        rawSession,
        merchantIdParam && !isNaN(merchantIdParam) ? merchantIdParam : undefined
      );
      if (!session) {
        return res.status(401).json({ error: 'Sesi karyawan tidak aktif' });
      }
      const employeePhone = `EMP-${session.userId}`;
      const sisterCustomers = await prisma.customer.findMany({
        where: {
          companyId: { in: session.franchiseCompanyIds },
          phone: employeePhone,
        },
        select: { id: true },
      });
      const customerIds = sisterCustomers.map((c: any) => c.id);
      if (customerIds.length === 0) {
        return res.json([]);
      }
      const history = await prisma.pointHistory.findMany({
        where: { customerId: { in: customerIds } },
        orderBy: { createdAt: 'desc' },
      });
      res.json(history);
    } catch (error: any) {
      console.error('[EmployeeGo] fetch points history error:', error.message);
      res.status(500).json({ error: 'Gagal mengambil riwayat poin karyawan' });
    }
  });
}
