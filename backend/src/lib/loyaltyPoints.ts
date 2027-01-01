export interface LoyaltyConfig {
  earnRatio: number;
  redeemValue: number;
  franchiseId: string | null;
}

export interface RedeemCalculationResult {
  pointsUsed: number;
  pointDiscountValue: number;
  remainingAfterPoints: number;
}

const DUMMY_PHONES = new Set(['00000000000', '0000000000', '0']);

export function isRealPhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const trimmed = String(phone).trim();
  if (!trimmed || DUMMY_PHONES.has(trimmed)) return false;
  return true;
}

export function normalizePhoneCandidates(phone: string | null | undefined): string[] {
  if (!isRealPhone(phone)) return [];
  const raw = String(phone).trim();
  const candidates = new Set<string>([raw]);
  if (raw.toUpperCase().startsWith('EMP-')) {
    return Array.from(candidates);
  }
  const digits = raw.replace(/[^0-9+]/g, '');
  if (digits) candidates.add(digits);
  const onlyDigits = raw.replace(/[^0-9]/g, '');
  if (onlyDigits) {
    candidates.add(onlyDigits);
    if (onlyDigits.startsWith('0') && onlyDigits.length >= 9) {
      candidates.add('62' + onlyDigits.slice(1));
      candidates.add('+62' + onlyDigits.slice(1));
    } else if (onlyDigits.startsWith('62') && onlyDigits.length >= 10) {
      candidates.add('0' + onlyDigits.slice(2));
      candidates.add('+' + onlyDigits);
    }
  }
  return Array.from(candidates);
}

export async function getFranchiseIdsForCompany(prismaOrTx: any, companyId: number): Promise<number[]> {
  if (!companyId || isNaN(companyId)) return [];
  const company = await prismaOrTx.company.findUnique({
    where: { id: companyId },
    select: { id: true, franchiseId: true }
  });
  if (!company) return [companyId];
  if (!company.franchiseId || !String(company.franchiseId).trim()) {
    return [company.id];
  }
  const sisters = await prismaOrTx.company.findMany({
    where: {
      franchiseId: { equals: company.franchiseId, mode: 'insensitive' }
    },
    select: { id: true }
  });
  const ids = sisters.map((c: any) => Number(c.id)).filter((id: number) => !isNaN(id));
  if (!ids.includes(company.id)) ids.push(company.id);
  return ids;
}

export async function resolveCompanyLoyaltyConfig(prismaOrTx: any, companyId: number): Promise<LoyaltyConfig> {
  const company = await prismaOrTx.company.findUnique({
    where: { id: companyId },
    select: {
      pointsEarnRatio: true,
      pointsRedeemValue: true,
      franchiseId: true
    }
  });
  if (!company) {
    return { earnRatio: 0, redeemValue: 1, franchiseId: null };
  }

  let earnRatio = Number(company.pointsEarnRatio) || 0;
  let redeemValue = Number(company.pointsRedeemValue) || 0;

  if (company.franchiseId && (earnRatio <= 0 || redeemValue <= 0)) {
    if (earnRatio <= 0) {
      const franchiseEarn = await prismaOrTx.company.findFirst({
        where: {
          franchiseId: { equals: company.franchiseId, mode: 'insensitive' },
          pointsEarnRatio: { gt: 0 }
        },
        select: { pointsEarnRatio: true, pointsRedeemValue: true }
      });
      if (franchiseEarn) {
        earnRatio = Number(franchiseEarn.pointsEarnRatio) || 0;
        if (redeemValue <= 0 && Number(franchiseEarn.pointsRedeemValue) > 0) {
          redeemValue = Number(franchiseEarn.pointsRedeemValue);
        }
      }
    }
    if (redeemValue <= 0) {
      const franchiseRedeem = await prismaOrTx.company.findFirst({
        where: {
          franchiseId: { equals: company.franchiseId, mode: 'insensitive' },
          pointsRedeemValue: { gt: 0 }
        },
        select: { pointsRedeemValue: true }
      });
      if (franchiseRedeem) {
        redeemValue = Number(franchiseRedeem.pointsRedeemValue) || 0;
      }
    }
  }

  return {
    earnRatio: earnRatio > 0 ? earnRatio : 0,
    redeemValue: redeemValue > 0 ? redeemValue : 1,
    franchiseId: company.franchiseId || null
  };
}

export function calculateEarnedPoints(netAmount: number, earnRatio: number): number {
  const amount = Number(netAmount) || 0;
  const ratio = Number(earnRatio) || 0;
  if (ratio <= 0 || amount < ratio) return 0;
  return Math.floor(amount / ratio);
}

export function calculateRedeemPoints(params: {
  requestedPoints: number;
  availablePoints: number;
  remainingAmount: number;
  redeemValue: number;
}): RedeemCalculationResult {
  const safeRedeemValue = params.redeemValue > 0 ? Number(params.redeemValue) : 1;
  const remaining = Math.max(0, Math.round(Number(params.remainingAmount) || 0));
  const requested = Math.max(0, Math.floor(Number(params.requestedPoints) || 0));
  const available = Math.max(0, Math.floor(Number(params.availablePoints) || 0));

  if (requested <= 0 || available <= 0 || remaining <= 0) {
    return {
      pointsUsed: 0,
      pointDiscountValue: 0,
      remainingAfterPoints: remaining
    };
  }

  const maxPointsForBill = Math.floor(remaining / safeRedeemValue);
  const pointsUsed = Math.max(0, Math.min(requested, available, maxPointsForBill));
  const pointDiscountValue = Math.min(remaining, Math.round(pointsUsed * safeRedeemValue));
  const remainingAfterPoints = Math.max(0, remaining - pointDiscountValue);

  return {
    pointsUsed,
    pointDiscountValue,
    remainingAfterPoints
  };
}

export async function syncCustomerPointsAcrossFranchise(
  tx: any,
  tenantId: number,
  customerId: number,
  phone: string | null | undefined,
  newBalance: number
): Promise<void> {
  const phoneCandidates = normalizePhoneCandidates(phone);
  if (phoneCandidates.length === 0) return;
  const franchiseIds = await getFranchiseIdsForCompany(tx, tenantId);
  if (franchiseIds.length <= 1) return;

  await tx.customer.updateMany({
    where: {
      companyId: { in: franchiseIds },
      phone: { in: phoneCandidates },
      id: { not: customerId }
    },
    data: {
      points: Math.max(0, newBalance),
      isMember: true
    }
  });
}

export async function awardSaleLoyaltyPoints(
  tx: any,
  params: {
    tenantId: number;
    customerId: number | null | undefined;
    saleId?: number | null;
    saleAmount: number;
    invoiceNumber: string;
  }
): Promise<{ earnedPoints: number; newBalance: number | null }> {
  const { tenantId, customerId, saleId, saleAmount, invoiceNumber } = params;
  if (!customerId || saleAmount <= 0) return { earnedPoints: 0, newBalance: null };

  const customer = await tx.customer.findUnique({
    where: { id: customerId },
    select: { id: true, email: true, phone: true, points: true, companyId: true }
  });
  if (!customer) return { earnedPoints: 0, newBalance: null };
  if ((customer.email || '').toLowerCase() === 'guest@aivola.local') return { earnedPoints: 0, newBalance: null };

  const loyaltyConfig = await resolveCompanyLoyaltyConfig(tx, tenantId);
  const earnedPoints = calculateEarnedPoints(saleAmount, loyaltyConfig.earnRatio);
  if (earnedPoints <= 0) return { earnedPoints: 0, newBalance: null };

  // Idempotency guard: jangan pernah dobel kasih poin untuk invoice yang sama
  const existingEarn = await tx.pointHistory.findFirst({
    where: {
      customerId: customer.id,
      type: 'EARN',
      description: { contains: invoiceNumber }
    },
    select: { id: true }
  });
  if (existingEarn) return { earnedPoints: 0, newBalance: Math.max(0, Math.floor(Number(customer.points) || 0)) };

  const updatedCust = await tx.customer.update({
    where: { id: customer.id },
    data: {
      points: { increment: earnedPoints },
      totalSpent: { increment: Number(saleAmount) },
      isMember: true
    },
    select: { id: true, phone: true, points: true }
  });

  await tx.pointHistory.create({
    data: {
      customerId: customer.id,
      amount: earnedPoints,
      type: 'EARN',
      description: `Poin dari pesanan ${invoiceNumber}`
    }
  });

  if (saleId) {
    await tx.sale.update({
      where: { id: saleId },
      data: { pointsEarned: earnedPoints }
    }).catch(() => {});
  }

  const newBalance = Math.max(0, Math.floor(Number(updatedCust.points) || 0));
  await syncCustomerPointsAcrossFranchise(
    tx,
    tenantId,
    customer.id,
    updatedCust.phone,
    newBalance
  );

  return { earnedPoints, newBalance };
}

export async function revertSaleLoyaltyPoints(
  tx: any,
  tenantId: number,
  invoiceNumber: string
): Promise<void> {
  const pointHistories = await tx.pointHistory.findMany({
    where: { description: { contains: invoiceNumber } }
  });
  for (const ph of pointHistories) {
    if (ph.type === 'EARN') {
      const curCust = await tx.customer.findUnique({
        where: { id: ph.customerId },
        select: { id: true, phone: true, points: true }
      });
      if (curCust) {
        const nextPts = Math.max(0, (Number(curCust.points) || 0) - Number(ph.amount || 0));
        await tx.customer.update({
          where: { id: curCust.id },
          data: { points: nextPts }
        });
        await syncCustomerPointsAcrossFranchise(tx, tenantId, curCust.id, curCust.phone, nextPts);
      }
    } else if (ph.type === 'REDEEM') {
      const refundedCust = await tx.customer.update({
        where: { id: ph.customerId },
        data: { points: { increment: ph.amount } },
        select: { id: true, phone: true, points: true }
      });
      if (refundedCust?.phone) {
        await syncCustomerPointsAcrossFranchise(
          tx,
          tenantId,
          refundedCust.id,
          refundedCust.phone,
          Number(refundedCust.points) || 0
        );
      }
    }
  }
  await tx.pointHistory.deleteMany({
    where: { description: { contains: invoiceNumber } }
  });
}

export async function resolveScopedCustomerForTenant(
  prismaOrTx: any,
  params: {
    baseCustomer: any;
    tenantId: number | null | undefined;
    createIfMissing?: boolean;
  }
): Promise<{ customer: any | null; franchiseIds: number[]; isSameFranchise: boolean }> {
  const { baseCustomer, tenantId, createIfMissing = false } = params;
  if (!baseCustomer) {
    return { customer: null, franchiseIds: [], isSameFranchise: false };
  }
  const effectiveTenantId = tenantId && !isNaN(tenantId) && tenantId > 0 ? tenantId : baseCustomer.companyId;
  const franchiseIds = await getFranchiseIdsForCompany(prismaOrTx, effectiveTenantId);
  const isSameFranchise = franchiseIds.includes(baseCustomer.companyId);

  if (isSameFranchise) {
    // Jika ada profil sister di franchise dengan poin lebih tinggi saat saldo 0, sinkronkan
    const phoneCandidates = normalizePhoneCandidates(baseCustomer.phone);
    if (franchiseIds.length > 1 && phoneCandidates.length > 0 && (Number(baseCustomer.points) || 0) === 0) {
      const sisterWithPoints = await prismaOrTx.customer.findFirst({
        where: {
          companyId: { in: franchiseIds },
          phone: { in: phoneCandidates },
          points: { gt: 0 }
        },
        select: { points: true }
      });
      if (sisterWithPoints && Number(sisterWithPoints.points) > 0) {
        const synced = await prismaOrTx.customer.update({
          where: { id: baseCustomer.id },
          data: { points: sisterWithPoints.points, isMember: true }
        });
        return { customer: synced, franchiseIds, isSameFranchise: true };
      }
    }
    return { customer: baseCustomer, franchiseIds, isSameFranchise: true };
  }

  // Merchant tujuan di luar grup franchise akun dasar: cari profil khusus di grup franchise tujuan
  const phoneCandidates = normalizePhoneCandidates(baseCustomer.phone);
  const orConditions: any[] = [];
  if (phoneCandidates.length > 0) {
    orConditions.push({ phone: { in: phoneCandidates } });
  }
  if (baseCustomer.email && String(baseCustomer.email).trim() && String(baseCustomer.email).toLowerCase() !== 'guest@aivola.local') {
    orConditions.push({ email: { equals: String(baseCustomer.email).trim(), mode: 'insensitive' } });
  }

  let scopedCustomer = orConditions.length > 0
    ? await prismaOrTx.customer.findFirst({
        where: {
          companyId: { in: franchiseIds },
          OR: orConditions
        },
        orderBy: { points: 'desc' }
      })
    : null;

  if (!scopedCustomer && createIfMissing) {
    scopedCustomer = await prismaOrTx.customer.create({
      data: {
        companyId: effectiveTenantId,
        name: baseCustomer.name,
        email: baseCustomer.email || null,
        phone: baseCustomer.phone || null,
        isMember: true,
        isActive: true,
        points: 0
      }
    });
  }

  return { customer: scopedCustomer, franchiseIds, isSameFranchise: false };
}

export async function resolveAuthenticatedCustomer(
  req: any,
  prisma: any,
  options?: { createIfMissing?: boolean }
): Promise<{ customer: any | null; baseCustomer: any | null; user: any | null; franchiseIds: number[]; sisterCustomerIds: number[] }> {
  const userId = Number(req.userId);
  const userRole = String(req.userRole || '');
  const tenantId = Number(req.tenantId);

  if (!userId || isNaN(userId)) {
    return { customer: null, baseCustomer: null, user: null, franchiseIds: [], sisterCustomerIds: [] };
  }

  let baseCustomer: any = null;
  let user: any = null;

  if (userRole === 'CUSTOMER') {
    baseCustomer = await prisma.customer.findUnique({ where: { id: userId } });
  } else {
    user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return { customer: null, baseCustomer: null, user: null, franchiseIds: [], sisterCustomerIds: [] };
    }
    const empPhone = `EMP-${user.id}`;
    // Prioritaskan profil loyalty karyawan (EMP-{userId}) yang juga dipakai POS & Hybrid Aivola GO
    baseCustomer = await prisma.customer.findFirst({
      where: {
        OR: [
          { phone: empPhone },
          ...(user.email ? [{ email: { equals: user.email, mode: 'insensitive' } }] : [])
        ]
      },
      orderBy: [
        { points: 'desc' },
        { id: 'asc' }
      ]
    });

    if (!baseCustomer && options?.createIfMissing) {
      baseCustomer = await prisma.customer.create({
        data: {
          companyId: user.companyId,
          name: user.name,
          email: user.email,
          phone: empPhone,
          isMember: true,
          isActive: true,
          points: 0
        }
      });
    }
  }

  if (!baseCustomer) {
    return { customer: null, baseCustomer: null, user, franchiseIds: [], sisterCustomerIds: [] };
  }

  const scoped = await resolveScopedCustomerForTenant(prisma, {
    baseCustomer,
    tenantId: !isNaN(tenantId) && tenantId > 0 ? tenantId : baseCustomer.companyId,
    createIfMissing: options?.createIfMissing
  });

  const activeCustomer = scoped.customer;
  const sisterCustomerIds: number[] = [];
  if (activeCustomer) {
    sisterCustomerIds.push(activeCustomer.id);
    const phoneCandidates = normalizePhoneCandidates(activeCustomer.phone);
    if (scoped.franchiseIds.length > 1 && phoneCandidates.length > 0) {
      const sisters = await prisma.customer.findMany({
        where: {
          companyId: { in: scoped.franchiseIds },
          phone: { in: phoneCandidates }
        },
        select: { id: true }
      });
      for (const s of sisters) {
        if (!sisterCustomerIds.includes(s.id)) {
          sisterCustomerIds.push(s.id);
        }
      }
    }
  }

  return {
    customer: activeCustomer,
    baseCustomer,
    user,
    franchiseIds: scoped.franchiseIds,
    sisterCustomerIds
  };
}
