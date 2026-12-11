'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import api from '@/lib/api';
import {
  Sparkles,
  TrendingUp,
  TrendingDown,
  Users,
  Wallet,
  Target,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
  Loader2,
  RefreshCw,
  MessageSquare,
  Calendar,
  Info
} from 'lucide-react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
  Legend
} from 'recharts';

export interface LaborProjectionRow {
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

export interface LaborProjectionResponse {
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
    currentMonthBonusPay?: number;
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
  history: LaborProjectionRow[];
  projections: LaborProjectionRow[];
  aiQuota?: {
    used: number;
    limit: number;
    remaining: number;
  };
}

interface LaborProjectionSectionProps {
  onDataLoaded?: (payload: {
    targetPct: number;
    mtdRevenue: number;
    projectedRevenue: number;
    projectedLaborCost: number;
    projectedLaborPct: number | null;
    minRevenueForTarget: number;
    revenueGapToTarget: number;
    activePayrollHeadcount: number;
    avgHistoricalLaborPct: number | null;
    growthRatePct: number;
    projections: { label: string; revenue: number; laborCost: number; laborCostPct: number | null }[];
    aiQuota?: { used: number; limit: number; remaining: number };
  }) => void;
  onAskAdvisor?: (prompt: string) => void;
  externalQuota?: { used: number; limit: number; remaining: number } | null;
  onQuotaChange?: (q: { used: number; limit: number; remaining: number }) => void;
}

const TARGET_STORAGE_KEY = 'aivola_labor_target_pct';
const PRESET_TARGETS = [15, 20, 25, 30];

function formatIDR(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(Math.round(val || 0));
}

function formatCompactIDR(val: number): string {
  const abs = Math.abs(val || 0);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(abs >= 100_000_000 ? 0 : 1)}jt`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}rb`;
  return `${Math.round(val)}`;
}

function evaluateRowWithTarget(row: LaborProjectionRow, targetPct: number): LaborProjectionRow {
  const minRevenueForTarget = targetPct > 0 && row.laborCost > 0
    ? Math.round(row.laborCost / (targetPct / 100))
    : 0;
  const revenueGapToTarget = Math.max(0, minRevenueForTarget - row.revenue);
  let status: LaborProjectionRow['status'] = 'NO_DATA';
  if (row.laborCost === 0) {
    status = 'NO_DATA';
  } else if (row.revenue === 0 && row.laborCost > 0) {
    status = 'CRITICAL';
  } else if (row.laborCostPct !== null && row.laborCostPct <= targetPct) {
    status = 'HEALTHY';
  } else if (row.laborCostPct !== null && row.laborCostPct <= targetPct + 5) {
    status = 'WARNING';
  } else {
    status = 'CRITICAL';
  }
  return {
    ...row,
    minRevenueForTarget,
    revenueGapToTarget,
    status
  };
}

function getSourceLabel(source: string): string {
  switch (source) {
    case 'PAYROLL':
      return 'Payroll (Lunas)';
    case 'PAYROLL_DRAFT':
      return 'Draft Payroll';
    case 'EXPENSE':
      return 'Biaya Gaji';
    case 'BASELINE':
      return 'Estimasi Tim Aktif';
    case 'PROJECTED':
      return 'Proyeksi Tim';
    default:
      return 'Belum Ada Data';
  }
}

export default function LaborProjectionSection({
  onDataLoaded,
  onAskAdvisor,
  externalQuota,
  onQuotaChange
}: LaborProjectionSectionProps) {
  const [targetPct, setTargetPct] = useState<number>(20);
  const [targetInput, setTargetInput] = useState<string>('20');
  const [rawData, setRawData] = useState<LaborProjectionResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [aiAnalyzedTarget, setAiAnalyzedTarget] = useState<number | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  // Restore saved target % preference
  useEffect(() => {
    try {
      const saved = localStorage.getItem(TARGET_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 60) {
          setTargetPct(parsed);
          setTargetInput(String(parsed));
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const fetchProjection = useCallback(async (pct: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/executive/labor-projection', {
        params: { targetPct: pct, months: 6 }
      });
      setRawData(res.data);
      if (res.data?.aiQuota && onQuotaChange) {
        onQuotaChange(res.data.aiQuota);
      }
    } catch (err: any) {
      console.error('Failed to load labor projection:', err);
      setError(err?.response?.data?.error || 'Gagal memuat proyeksi Labor Cost & Omset.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjection(20);
  }, [fetchProjection]);

  const applyTargetPct = (val: number) => {
    const clamped = Math.min(60, Math.max(5, Math.round(val)));
    setTargetPct(clamped);
    setTargetInput(String(clamped));
    try {
      localStorage.setItem(TARGET_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  // Recompute status, minRevenueForTarget, and gaps instantaneously when targetPct changes
  const computed = useMemo(() => {
    if (!rawData) return null;

    const history = rawData.history.map((r) => evaluateRowWithTarget(r, targetPct));
    const projections = rawData.projections.map((r) => evaluateRowWithTarget(r, targetPct));
    const allRows = [...history, ...projections];

    const projRev = rawData.summary.projectedRevenue;
    const projLabor = rawData.summary.projectedLaborCost;
    const projPct = rawData.summary.projectedLaborPct;
    const minRevenueForTarget = targetPct > 0 && projLabor > 0
      ? Math.round(projLabor / (targetPct / 100))
      : 0;
    const revenueGapToTarget = Math.max(0, minRevenueForTarget - projRev);
    const revenueSurplus = Math.max(0, projRev - minRevenueForTarget);

    let status: LaborProjectionRow['status'] = 'NO_DATA';
    if (projLabor === 0) {
      status = 'NO_DATA';
    } else if (projRev === 0 && projLabor > 0) {
      status = 'CRITICAL';
    } else if (projPct !== null && projPct <= targetPct) {
      status = 'HEALTHY';
    } else if (projPct !== null && projPct <= targetPct + 5) {
      status = 'WARNING';
    } else {
      status = 'CRITICAL';
    }

    const maxPct = Math.max(
      targetPct + 15,
      ...allRows.map((r) => (r.laborCostPct !== null ? Math.min(r.laborCostPct, 100) : 0)),
      35
    );

    const chartData = allRows.map((row) => ({
      ...row,
      chartPct: row.laborCostPct !== null ? Math.min(row.laborCostPct, 100) : null,
      displayLabel: row.type === 'PROJECTED' ? `${row.label}*` : row.label
    }));

    return {
      ...rawData,
      targetPct,
      history,
      projections,
      allRows,
      chartData,
      maxPctAxis: Math.ceil(maxPct / 10) * 10,
      summary: {
        ...rawData.summary,
        minRevenueForTarget,
        revenueGapToTarget,
        revenueSurplus,
        status
      }
    };
  }, [rawData, targetPct]);

  // Share latest projection summary with parent (for Aivola Mind Advisor chat context)
  useEffect(() => {
    if (!computed || !onDataLoaded) return;
    onDataLoaded({
      targetPct: computed.targetPct,
      mtdRevenue: computed.summary.mtdRevenue,
      projectedRevenue: computed.summary.projectedRevenue,
      projectedLaborCost: computed.summary.projectedLaborCost,
      projectedLaborPct: computed.summary.projectedLaborPct,
      minRevenueForTarget: computed.summary.minRevenueForTarget,
      revenueGapToTarget: computed.summary.revenueGapToTarget,
      activePayrollHeadcount: computed.summary.activePayrollHeadcount,
      avgHistoricalLaborPct: computed.summary.avgHistoricalLaborPct,
      growthRatePct: computed.summary.growthRatePct,
      projections: computed.projections.map((p) => ({
        label: p.label,
        revenue: p.revenue,
        laborCost: p.laborCost,
        laborCostPct: p.laborCostPct
      }))
    });
  }, [computed, onDataLoaded]);

  const handleAnalyzeAI = async () => {
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const res = await api.post('/executive/labor-projection/analyze', {
        targetPct,
        months: 6
      });
      if (res.data?.data) {
        setRawData(res.data.data);
      } else if (res.data?.quota) {
        setRawData(prev => (prev ? { ...prev, aiQuota: res.data.quota } : prev));
      }
      if (res.data?.quota && onQuotaChange) {
        onQuotaChange(res.data.quota);
      }
      setAiAnalysis(res.data?.analysis || 'Analisa AI berhasil dijalankan.');
      setAiAnalyzedTarget(res.data?.quotaExceeded ? null : targetPct);
    } catch (err: any) {
      console.error('AI Labor Analysis Error:', err);
      setAnalyzeError(err?.response?.data?.error || 'Gagal menjalankan analisa AI. Silakan coba lagi.');
    } finally {
      setAnalyzing(false);
    }
  };

  const renderStatusBadge = (status: LaborProjectionRow['status']) => {
    switch (status) {
      case 'HEALTHY':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="h-3 w-3" />
            Sehat
          </span>
        );
      case 'WARNING':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
            <AlertTriangle className="h-3 w-3" />
            Waspada
          </span>
        );
      case 'CRITICAL':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
            <AlertTriangle className="h-3 w-3" />
            Tinggi
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 border border-slate-200">
            Kosong
          </span>
        );
    }
  };

  if (loading && !computed) {
    return (
      <div className="mb-10 bg-white border border-slate-200 rounded-[2.5rem] p-10 shadow-xl shadow-slate-200/50">
        <div className="flex items-center gap-4">
          <Loader2 className="h-6 w-6 text-blue-600 animate-spin" />
          <div>
            <h3 className="text-lg font-black text-slate-900">Menghitung Proyeksi Labor Cost & Omset...</h3>
            <p className="text-xs text-slate-500 font-medium">Mengambil data aktual penjualan, payroll, dan estimasi tim aktif.</p>
          </div>
        </div>
      </div>
    );
  }

  if (error && !computed) {
    return (
      <div className="mb-10 bg-white border border-rose-200 rounded-[2.5rem] p-8 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <AlertTriangle className="h-6 w-6 text-rose-500 shrink-0" />
          <div>
            <h3 className="text-base font-black text-slate-900">Proyeksi Labor Cost Tidak Dapat Dimuat</h3>
            <p className="text-xs text-slate-500 font-medium">{error}</p>
          </div>
        </div>
        <button
          onClick={() => fetchProjection(targetPct)}
          className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-800 transition-all flex items-center gap-2"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Coba Lagi
        </button>
      </div>
    );
  }

  if (!computed) return null;

  const { summary, currentMonth, chartData, allRows } = computed;
  const ratioColorClass =
    summary.status === 'HEALTHY'
      ? 'text-emerald-600'
      : summary.status === 'WARNING'
        ? 'text-amber-600'
        : summary.status === 'CRITICAL'
          ? 'text-rose-600'
          : 'text-slate-400';

  const isStaleAnalysis = aiAnalysis !== null && aiAnalyzedTarget !== null && aiAnalyzedTarget !== targetPct;

  return (
    <section className="mb-10 space-y-6 animate-in fade-in duration-500">
      {/* Main Container Card */}
      <div className="bg-white border border-slate-200 rounded-[2.5rem] p-6 md:p-10 shadow-xl shadow-slate-200/50">
        {/* Header & Editable Target Labor Cost % Control */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 pb-8 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="px-3 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5">
                <Sparkles className="h-3 w-3" />
                Live ERP Data + AI Projection
              </span>
              <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {currentMonth.label} • Hari ke-{currentMonth.elapsedDays}/{currentMonth.daysInMonth}
              </span>
            </div>
            <h2 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
              Proyeksi Labor Cost <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">vs Omset</span>
            </h2>
            <p className="text-sm text-slate-500 font-medium mt-1">
              Pantau rasio biaya SDM bulanan secara real-time, proyeksi 3 bulan ke depan, dan batas omset minimal agar margin tetap sehat.
            </p>
          </div>

          {/* Target Labor Cost % Controller */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 md:p-5 min-w-[300px] xl:min-w-[380px]">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                <span className="text-xs font-black text-slate-700 uppercase tracking-wider">Target Labor Cost</span>
              </div>
              <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1 shadow-sm">
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={targetInput}
                  onChange={(e) => {
                    setTargetInput(e.target.value);
                    const n = Number(e.target.value);
                    if (Number.isFinite(n) && n >= 5 && n <= 60) {
                      setTargetPct(Math.round(n));
                      try {
                        localStorage.setItem(TARGET_STORAGE_KEY, String(Math.round(n)));
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  onBlur={() => applyTargetPct(Number(targetInput) || 20)}
                  className="w-12 text-right font-black text-sm text-slate-900 focus:outline-none"
                  aria-label="Target Labor Cost Persen"
                />
                <span className="text-xs font-black text-indigo-600">%</span>
              </div>
            </div>

            <input
              type="range"
              min={5}
              max={60}
              step={1}
              value={targetPct}
              onChange={(e) => applyTargetPct(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer mb-3"
              aria-label="Slider Target Labor Cost"
            />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {PRESET_TARGETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyTargetPct(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                      targetPct === preset
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-indigo-300 hover:text-indigo-600'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => fetchProjection(targetPct)}
                disabled={loading}
                title="Refresh data dari server"
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-indigo-600 hover:border-indigo-200 transition-all disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* 4 KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 my-8">
          {/* KPI 1: Projected Revenue */}
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-3xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-black text-slate-500 uppercase tracking-wider">Proyeksi Omset ({currentMonth.label})</span>
              <div className="h-8 w-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div>
              <p className="text-2xl font-black text-slate-900 tracking-tight">{formatIDR(summary.projectedRevenue)}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-500">
                <span>MTD: {formatIDR(summary.mtdRevenue)}</span>
                <span className={`inline-flex items-center gap-0.5 ${summary.growthRatePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {summary.growthRatePct >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {summary.growthRatePct >= 0 ? '+' : ''}{summary.growthRatePct}%/bln
                </span>
              </div>
            </div>
          </div>

          {/* KPI 2: Projected Labor Cost */}
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-3xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-black text-slate-500 uppercase tracking-wider">Proyeksi Labor Cost</span>
              <div className="h-8 w-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                <Users className="h-4 w-4" />
              </div>
            </div>
            <div>
              <p className="text-2xl font-black text-slate-900 tracking-tight">{formatIDR(summary.projectedLaborCost)}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-500">
                <span>{summary.activePayrollHeadcount} karyawan payroll</span>
                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] text-slate-600">
                  {getSourceLabel(summary.laborSource)}
                </span>
              </div>
            </div>
          </div>

          {/* KPI 3: Labor Cost Ratio % */}
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-3xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-black text-slate-500 uppercase tracking-wider">Rasio Labor Cost</span>
              {renderStatusBadge(summary.status)}
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <p className={`text-3xl font-black tracking-tight ${ratioColorClass}`}>
                  {summary.projectedLaborPct !== null ? `${summary.projectedLaborPct}%` : 'N/A'}
                </p>
                <span className="text-xs font-bold text-slate-400">/ target {targetPct}%</span>
              </div>
              <p className="mt-2 text-[11px] font-bold text-slate-500">
                {summary.avgHistoricalLaborPct !== null
                  ? `Rata-rata historis: ${summary.avgHistoricalLaborPct}%`
                  : 'Belum ada histori rasio sebelumnya'}
              </p>
            </div>
          </div>

          {/* KPI 4: Minimum Revenue Target */}
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-3xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-black text-slate-500 uppercase tracking-wider">Target Omset Minimal</span>
              <div className="h-8 w-8 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <Target className="h-4 w-4" />
              </div>
            </div>
            <div>
              <p className="text-2xl font-black text-slate-900 tracking-tight">{formatIDR(summary.minRevenueForTarget)}</p>
              <p className={`mt-2 text-[11px] font-extrabold ${summary.revenueGapToTarget > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {summary.minRevenueForTarget === 0
                  ? 'Set gaji karyawan agar target terhitung'
                  : summary.revenueGapToTarget > 0
                    ? `Butuh +${formatIDR(summary.revenueGapToTarget)} lagi`
                    : `Surplus +${formatIDR(summary.revenueSurplus)} di atas batas`}
              </p>
            </div>
          </div>
        </div>

        {/* Chart + AI Panel Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
          {/* Composed Chart (Omset vs Labor Cost + Ratio % Line) */}
          <div className="xl:col-span-8 bg-slate-50/50 border border-slate-200/80 rounded-3xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
              <div>
                <h3 className="text-base font-black text-slate-900 uppercase tracking-tight">
                  Grafik Historis & Proyeksi 3 Bulan Ke Depan
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  Periode bertanda <span className="font-bold text-indigo-600">*</span> adalah proyeksi otomatis berdasarkan tren omset & tim aktif.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-bold text-slate-500">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
                  Omset
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
                  Labor Cost
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-amber-500" />
                  Rasio %
                </span>
              </div>
            </div>

            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="displayLabel"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 11, fontWeight: 700 }}
                    dy={8}
                  />
                  <YAxis
                    yAxisId="left"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    tickFormatter={(v) => formatCompactIDR(Number(v))}
                    width={58}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, computed.maxPctAxis]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#d97706', fontSize: 11, fontWeight: 700 }}
                    tickFormatter={(v) => `${v}%`}
                    width={42}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const row = payload[0].payload as LaborProjectionRow;
                      return (
                        <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-2xl border border-slate-700 text-xs min-w-[230px] space-y-2">
                          <div className="flex items-center justify-between gap-3 border-b border-slate-700 pb-2">
                            <span className="font-black text-sm">{row.label}</span>
                            <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-bold uppercase">
                              {row.type === 'ACTUAL' ? 'Aktual' : row.type === 'CURRENT_MTD' ? 'Berjalan (Proyeksi)' : 'Proyeksi'}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-400">Omset {row.type === 'CURRENT_MTD' ? '(Proyeksi Full)' : ''}:</span>
                              <span className="font-bold text-blue-300">{formatIDR(row.revenue)}</span>
                            </div>
                            {row.mtdRevenue !== undefined && (
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-400">Omset MTD Aktual:</span>
                                <span className="font-bold text-slate-200">{formatIDR(row.mtdRevenue)}</span>
                              </div>
                            )}
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-400">Labor Cost ({getSourceLabel(row.laborSource)}):</span>
                              <span className="font-bold text-indigo-300">{formatIDR(row.laborCost)}</span>
                            </div>
                            <div className="flex justify-between gap-4 pt-1 border-t border-slate-800">
                              <span className="text-slate-400">Rasio Labor Cost:</span>
                              <span className="font-black text-amber-400">
                                {row.laborCostPct !== null ? `${row.laborCostPct}%` : 'N/A'} (Target {targetPct}%)
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-400">Omset Minimal:</span>
                              <span className="font-bold text-emerald-300">{formatIDR(row.minRevenueForTarget)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '12px' }} />
                  <ReferenceLine
                    yAxisId="right"
                    y={targetPct}
                    stroke="#10b981"
                    strokeDasharray="6 4"
                    strokeWidth={2}
                    label={{
                      value: `Target ${targetPct}%`,
                      position: 'insideTopRight',
                      fill: '#059669',
                      fontSize: 10,
                      fontWeight: 800
                    }}
                  />
                  <Bar yAxisId="left" dataKey="revenue" name="Omset" radius={[8, 8, 0, 0]} maxBarSize={32}>
                    {chartData.map((entry, idx) => (
                      <Cell
                        key={`rev-${idx}`}
                        fill={entry.type === 'PROJECTED' ? '#93c5fd' : '#2563eb'}
                      />
                    ))}
                  </Bar>
                  <Bar yAxisId="left" dataKey="laborCost" name="Labor Cost" radius={[8, 8, 0, 0]} maxBarSize={32}>
                    {chartData.map((entry, idx) => (
                      <Cell
                        key={`lab-${idx}`}
                        fill={entry.type === 'PROJECTED' ? '#a5b4fc' : '#4f46e5'}
                      />
                    ))}
                  </Bar>
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="chartPct"
                    name="Rasio Labor (%)"
                    stroke="#f59e0b"
                    strokeWidth={3}
                    dot={{ r: 4, fill: '#f59e0b', strokeWidth: 2, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* AI Executive Analysis Card */}
          <div className="xl:col-span-4 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 rounded-3xl p-6 text-white shadow-2xl flex flex-col justify-between min-h-[416px]">
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
                    <Sparkles className="h-4 w-4 text-indigo-300" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider">Analisa AI Labor Cost</h3>
                    <p className="text-[10px] font-bold text-indigo-300">Powered by Gemini AI • Target {targetPct}%</p>
                  </div>
                </div>
                {(externalQuota || rawData?.aiQuota) && (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                      (externalQuota || rawData?.aiQuota)!.remaining === 0
                        ? 'bg-rose-500/20 text-rose-200 border-rose-400/30'
                        : 'bg-white/10 text-indigo-200 border-white/15'
                    }`}
                  >
                    Kuota: {(externalQuota || rawData?.aiQuota)!.remaining}/{(externalQuota || rawData?.aiQuota)!.limit} hari ini
                  </span>
                )}
              </div>

              {analyzeError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200 font-medium">
                  {analyzeError}
                </div>
              )}

              {isStaleAnalysis && (
                <div className="mb-3 p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-[11px] text-amber-200 font-semibold flex items-center gap-2">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  Target berubah ke {targetPct}%. Klik perbarui untuk analisa ulang.
                </div>
              )}

              {aiAnalysis ? (
                <div className="bg-white/5 border border-white/10 rounded-2xl p-4 max-h-[260px] overflow-y-auto text-xs text-slate-100 leading-relaxed whitespace-pre-line font-medium">
                  {aiAnalysis}
                </div>
              ) : (
                <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-3">
                  <p className="text-xs text-slate-200 leading-relaxed font-medium">
                    Klik tombol di bawah agar AI menganalisis tren omset, beban gaji bulanan, kapasitas penambahan staf, serta strategi menjaga rasio labor cost di bawah <span className="font-black text-emerald-300">{targetPct}%</span>.
                  </p>
                  <div className="text-[11px] text-slate-400 space-y-1 pt-2 border-t border-white/10">
                    <p>• Baseline gaji aktif: <span className="text-white font-bold">{formatIDR(summary.monthlyBaselineLaborCost)}/bln</span></p>
                    <p>• Lembur approved bulan ini: <span className="text-white font-bold">{formatIDR(summary.currentMonthOvertimePay)}</span></p>
                    <p>• Rata-rata variabel (lembur/bonus): <span className="text-white font-bold">{formatIDR(summary.avgMonthlyVariablePay)}/bln</span></p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={handleAnalyzeAI}
                disabled={analyzing}
                className="w-full py-3.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-indigo-900/50 transition-all active:scale-95 disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Menganalisa Data...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {aiAnalysis ? 'Perbarui Analisa AI' : 'Jalankan Analisa AI'}
                  </>
                )}
              </button>

              {onAskAdvisor && (
                <button
                  type="button"
                  onClick={() =>
                    onAskAdvisor(
                      `Berdasarkan data proyeksi Labor Cost saat ini (target maksimal ${targetPct}%), berikan strategi konkret untuk mengoptimalkan rasio biaya SDM terhadap omset bulan ini dan 3 bulan ke depan.`
                    )
                  }
                  className="w-full py-2.5 px-4 bg-white/10 hover:bg-white/15 border border-white/10 text-indigo-100 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Diskusikan di Aivola Advisor
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Monthly Breakdown Table */}
        <div className="mt-8 border border-slate-200 rounded-3xl overflow-hidden">
          <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-xs font-black text-slate-700 uppercase tracking-widest">
              Rincian Bulanan: Historis, Berjalan & Proyeksi 3 Bulan
            </h3>
            <span className="text-[11px] text-slate-500 font-semibold">
              Sumber omset sesuai Laporan Laba Rugi (Accrual) • Target rasio: ≤ {targetPct}%
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  <th className="py-3.5 px-5">Periode</th>
                  <th className="py-3.5 px-4">Tipe</th>
                  <th className="py-3.5 px-4 text-right">Omset</th>
                  <th className="py-3.5 px-4 text-right">Labor Cost</th>
                  <th className="py-3.5 px-4 text-right">Rasio %</th>
                  <th className="py-3.5 px-4 text-right">Omset Minimal ({targetPct}%)</th>
                  <th className="py-3.5 px-5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {allRows.map((row) => {
                  const rowBg =
                    row.type === 'CURRENT_MTD'
                      ? 'bg-blue-50/40'
                      : row.type === 'PROJECTED'
                        ? 'bg-indigo-50/30'
                        : 'bg-white hover:bg-slate-50/70';

                  return (
                    <tr key={row.period} className={`${rowBg} transition-colors`}>
                      <td className="py-3.5 px-5 font-black text-slate-900 whitespace-nowrap">
                        {row.label}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.type === 'ACTUAL' && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">
                            Aktual
                          </span>
                        )}
                        {row.type === 'CURRENT_MTD' && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[10px] font-black uppercase">
                            Berjalan (Proyeksi)
                          </span>
                        )}
                        {row.type === 'PROJECTED' && (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[10px] font-black uppercase">
                            Proyeksi
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900 whitespace-nowrap">
                        <div>{formatIDR(row.revenue)}</div>
                        {row.mtdRevenue !== undefined && (
                          <div className="text-[10px] text-slate-400 font-semibold">
                            MTD: {formatIDR(row.mtdRevenue)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900 whitespace-nowrap">
                        <div>{formatIDR(row.laborCost)}</div>
                        <div className="text-[10px] text-slate-400 font-semibold">
                          {getSourceLabel(row.laborSource)}{row.headcount > 0 ? ` • ${row.headcount} org` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-black whitespace-nowrap">
                        <span
                          className={
                            row.status === 'HEALTHY'
                              ? 'text-emerald-600'
                              : row.status === 'WARNING'
                                ? 'text-amber-600'
                                : row.status === 'CRITICAL'
                                  ? 'text-rose-600'
                                  : 'text-slate-400'
                          }
                        >
                          {row.laborCostPct !== null ? `${row.laborCostPct}%` : 'N/A'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-600 whitespace-nowrap">
                        <div>{formatIDR(row.minRevenueForTarget)}</div>
                        {row.revenueGapToTarget > 0 && row.laborCost > 0 && (
                          <div className="text-[10px] text-rose-500 font-bold">
                            Gap -{formatIDR(row.revenueGapToTarget)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-center whitespace-nowrap">
                        {renderStatusBadge(row.status)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
