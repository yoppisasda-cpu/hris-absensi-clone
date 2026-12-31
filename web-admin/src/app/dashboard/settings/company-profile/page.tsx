'use client';

import { useEffect, useState } from 'react';
import DashboardLayout from "@/components/layout/DashboardLayout";
import api from '@/lib/api';
import { Building2, Save, MapPin, Navigation, Loader2, Shield, QrCode } from 'lucide-react';
import { compressImage } from '@/lib/imageCompression';

interface Company {
    id: number;
    name: string;
    address: string | null;
    logoUrl: string | null;
    qrisUrl?: string | null;
    paymentInstructions?: string | null;
    picName: string | null;
    picPhone: string | null;
    longitude: number | null;
    latitude: number | null;
    radius: number | null;
    integrationApiKey: string | null;
    isApiEnabled: boolean;
    lateDeductionRate?: number;
    absenceDeductionType?: string;
    absenceDeductionRate?: number;
    sickLeaveDeductionRate?: number;
    photoRetentionDays?: number;
    workDaysPerMonth?: number;
    lateGracePeriod?: number;
    mealAllowanceType?: string;
    transportAllowanceType?: string;
    waApiKey?: string | null;
    waGatewayUrl?: string | null;
    waProspectTemplate?: string | null;
    timezone: string;
    addons: string[];
    primaryColor: string | null;
    secondaryColor: string | null;
    posBlindClosing: boolean;
    kdsEnabled?: boolean;
    globalTaxRate: number;
    openTime: string | null;
    closeTime: string | null;
    isOpenManual: boolean;
    defaultCashAccountId?: number | null;
    defaultQrisAccountId?: number | null;
    defaultTransferAccountId?: number | null;
    posCashAccountId?: number | null;
    posQrisAccountId?: number | null;
    posTransferAccountId?: number | null;
    posEdcAccountId?: number | null;
    paymentGateway?: string | null;
    midtransAccountMode?: string | null;
    midtransMode?: string | null;
    hasMidtransServerKey?: boolean;
    midtransServerKeyMasked?: string | null;
    hasMidtransClientKey?: boolean;
    midtransClientKeyMasked?: string | null;
    midtransPlatformAvailable?: boolean;
    midtransPlatformIsProduction?: boolean;
    platformFeeEnabled?: boolean;
    platformFeeType?: string | null;
    platformFeeValue?: number | null;
    platformFeeMax?: number | null;
    xenditMode?: string | null;
    hasXenditSecretKey?: boolean;
    xenditSecretKeyMasked?: string | null;
    hasXenditWebhookToken?: boolean;
    xenditWebhookTokenMasked?: string | null;
    xenditPlatformAvailable?: boolean;
}

export default function CompanyProfilePage() {
    const [company, setCompany] = useState<Company | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [message, setMessage] = useState({ type: '', text: '' });
    const [formData, setFormData] = useState({
        name: '',
        address: '',
        picName: '',
        picPhone: '',
        latitude: '',
        longitude: '',
        radius: '',
        photoRetentionDays: '30',
        waApiKey: '',
        waGatewayUrl: '',
        waProspectTemplate: '',
        timezone: 'Asia/Jakarta',
        primaryColor: '#3B82F6',
        secondaryColor: '#1E293B',
        posBlindClosing: false,
        kdsEnabled: false,
        globalTaxRate: 0,
        deliveryNoteTerms: '',
        paymentInstructions: '',
        openTime: '08:00',
        closeTime: '22:00',
        isOpenManual: true,
        allowDineIn: true,
        allowPickUp: true,
        allowDelivery: true,
        allowOnlineOrder: true,
        allowPreOrder: false,
        allowCashPayment: true,
        allowBankTransfer: true,
        allowQrisPayment: true,
        defaultCashAccountId: '' as string | number,
        defaultQrisAccountId: '' as string | number,
        defaultTransferAccountId: '' as string | number,
        posCashAccountId: '' as string | number,
        posQrisAccountId: '' as string | number,
        posTransferAccountId: '' as string | number,
        posEdcAccountId: '' as string | number,
        paymentGateway: 'MIDTRANS',
        midtransAccountMode: 'AIVOLA',
        midtransMode: 'SANDBOX',
        midtransServerKey: '',
        midtransClientKey: '',
        platformFeeEnabled: true,
        platformFeeType: 'FLAT',
        platformFeeValue: '1000',
        platformFeeMax: ''
    });
    const [isTestingMidtrans, setIsTestingMidtrans] = useState(false);
    const [midtransTestResult, setMidtransTestResult] = useState<{ ok: boolean; text: string } | null>(null);
    const [accounts, setAccounts] = useState<any[]>([]);
    const [payrollData, setPayrollData] = useState({
        lateDeductionRate: '50000',
        absenceDeductionType: 'PRO_RATA',
        absenceDeductionRate: '0',
        sickLeaveDeductionRate: '0',
        workDaysPerMonth: '25',
        lateGracePeriod: '0',
        mealAllowanceType: 'MONTHLY',
        transportAllowanceType: 'MONTHLY'
    });
    const [isSavingPayroll, setIsSavingPayroll] = useState(false);
    const [userRole, setUserRole] = useState<string | null>(null);
    const [apiReqStatus, setApiReqStatus] = useState<any>(null);
    const [isRequestingApi, setIsRequestingApi] = useState(false);

    const fetchCompany = async () => {
        try {
            setIsLoading(true);
            const response = await api.get('/companies/my');
            setCompany(response.data);

            // Check API Request Status
            try {
                const reqStatus = await api.get('/integrations/my-status');
                setApiReqStatus(reqStatus.data.request);
            } catch (e) {
                console.log("No API request yet");
            }

            try {
                const accRes = await api.get('/finance/accounts');
                setAccounts(accRes.data || []);
            } catch (e) {
                console.log("No accounts yet");
            }

            setFormData({
                name: response.data.name || '',
                address: response.data.address || '',
                picName: response.data.picName || '',
                picPhone: response.data.picPhone || '',
                latitude: response.data.latitude?.toString() || '',
                longitude: response.data.longitude?.toString() || '',
                radius: response.data.radius?.toString() || '100',
                photoRetentionDays: response.data.photoRetentionDays?.toString() || '30',
                waApiKey: response.data.waApiKey || '',
                waGatewayUrl: response.data.waGatewayUrl || '',
                waProspectTemplate: response.data.waProspectTemplate || '',
                timezone: response.data.timezone || 'Asia/Jakarta',
                primaryColor: response.data.primaryColor || '#3B82F6',
                secondaryColor: response.data.secondaryColor || '#1E293B',
                posBlindClosing: response.data.posBlindClosing || false,
                kdsEnabled: response.data.kdsEnabled || false,
                globalTaxRate: response.data.globalTaxRate || 0,
                deliveryNoteTerms: response.data.deliveryNoteTerms || '',
                paymentInstructions: response.data.paymentInstructions || '',
                openTime: response.data.openTime || '08:00',
                closeTime: response.data.closeTime || '22:00',
                isOpenManual: response.data.isOpenManual ?? true,
                allowDineIn: response.data.allowDineIn ?? true,
                allowPickUp: response.data.allowPickUp ?? true,
                allowDelivery: response.data.allowDelivery ?? true,
                allowOnlineOrder: response.data.allowOnlineOrder ?? true,
                allowPreOrder: response.data.allowPreOrder ?? false,
                allowCashPayment: response.data.allowCashPayment ?? true,
                allowBankTransfer: response.data.allowBankTransfer ?? true,
                allowQrisPayment: response.data.allowQrisPayment ?? true,
                defaultCashAccountId: response.data.defaultCashAccountId || '',
                defaultQrisAccountId: response.data.defaultQrisAccountId || '',
                defaultTransferAccountId: response.data.defaultTransferAccountId || '',
                posCashAccountId: response.data.posCashAccountId || '',
                posQrisAccountId: response.data.posQrisAccountId || '',
                posTransferAccountId: response.data.posTransferAccountId || '',
                posEdcAccountId: response.data.posEdcAccountId || '',
                paymentGateway: response.data.paymentGateway === 'STATIC' ? 'STATIC' : 'MIDTRANS',
                midtransAccountMode: response.data.midtransAccountMode || 'AIVOLA',
                midtransMode: response.data.midtransMode || 'SANDBOX',
                midtransServerKey: '',
                midtransClientKey: '',
                platformFeeEnabled: response.data.platformFeeEnabled ?? true,
                platformFeeType: response.data.platformFeeType || 'FLAT',
                platformFeeValue: (response.data.platformFeeValue ?? 1000).toString(),
                platformFeeMax: response.data.platformFeeMax != null ? response.data.platformFeeMax.toString() : '',
            });
            setPayrollData({
                lateDeductionRate: response.data.lateDeductionRate?.toString() || '50000',
                absenceDeductionType: response.data.absenceDeductionType || 'PRO_RATA',
                absenceDeductionRate: response.data.absenceDeductionRate?.toString() || '0',
                sickLeaveDeductionRate: response.data.sickLeaveDeductionRate?.toString() || '0',
                workDaysPerMonth: response.data.workDaysPerMonth?.toString() || '25',
                lateGracePeriod: response.data.lateGracePeriod?.toString() || '0',
                mealAllowanceType: response.data.mealAllowanceType || 'MONTHLY',
                transportAllowanceType: response.data.transportAllowanceType || 'MONTHLY'
            });
        } catch (err) {
            console.error(err);
            setMessage({ type: 'error', text: 'Gagal mengambil data perusahaan.' });
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchCompany();
        const role = (localStorage.getItem('userRole') || '').toUpperCase();
        setUserRole(role || null);
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setMessage({ type: '', text: '' });

        if (formData.paymentGateway === 'MIDTRANS' && userRole === 'SUPERADMIN' && formData.midtransAccountMode === 'CUSTOM') {
            const sk = formData.midtransServerKey.trim();
            if (!sk && !company?.hasMidtransServerKey) {
                setMessage({ type: 'error', text: 'Mode Midtrans Custom membutuhkan Server Key. Masukkan Server Key Midtrans terlebih dahulu.' });
                alert('Mode Midtrans Custom membutuhkan Server Key.');
                return;
            }
            if (sk && !sk.startsWith('SB-Mid-server-') && !sk.startsWith('Mid-server-')) {
                setMessage({ type: 'error', text: 'Format Midtrans Server Key harus diawali SB-Mid-server- atau Mid-server-.' });
                alert('Format Midtrans Server Key tidak valid.');
                return;
            }
            if (sk && formData.midtransMode === 'SANDBOX' && sk.startsWith('Mid-server-')) {
                setMessage({ type: 'error', text: 'Server Key Production tidak cocok dengan mode Sandbox.' });
                alert('Server Key Production tidak cocok dengan mode Sandbox. Pilih mode Production atau pakai key Sandbox.');
                return;
            }
            if (sk && formData.midtransMode === 'PRODUCTION' && sk.startsWith('SB-Mid-server-')) {
                setMessage({ type: 'error', text: 'Server Key Sandbox tidak cocok dengan mode Production.' });
                alert('Server Key Sandbox tidak cocok dengan mode Production. Pilih mode Sandbox atau pakai key Production.');
                return;
            }
        }

        setIsSaving(true);

        try {
            await api.patch('/companies/my', {
                name: formData.name,
                address: formData.address,
                picName: formData.picName,
                picPhone: formData.picPhone,
                latitude: formData.latitude ? parseFloat(formData.latitude) : null,
                longitude: formData.longitude ? parseFloat(formData.longitude) : null,
                radius: formData.radius ? parseInt(formData.radius, 10) : 100,
                photoRetentionDays: formData.photoRetentionDays ? parseInt(formData.photoRetentionDays, 10) : 30,
                waApiKey: formData.waApiKey,
                waGatewayUrl: formData.waGatewayUrl,
                waProspectTemplate: formData.waProspectTemplate,
                timezone: formData.timezone,
                primaryColor: formData.primaryColor,
                secondaryColor: formData.secondaryColor,
                posBlindClosing: formData.posBlindClosing,
                kdsEnabled: formData.kdsEnabled,
                globalTaxRate: formData.globalTaxRate,
                deliveryNoteTerms: formData.deliveryNoteTerms,
                paymentInstructions: formData.paymentInstructions,
                openTime: formData.openTime,
                closeTime: formData.closeTime,
                isOpenManual: formData.isOpenManual,
                allowDineIn: formData.allowDineIn,
                allowPickUp: formData.allowPickUp,
                allowDelivery: formData.allowDelivery,
                allowOnlineOrder: formData.allowOnlineOrder,
                allowPreOrder: formData.allowPreOrder,
                allowCashPayment: formData.allowCashPayment,
                allowBankTransfer: formData.allowBankTransfer,
                allowQrisPayment: formData.allowQrisPayment,
                defaultCashAccountId: formData.defaultCashAccountId ? Number(formData.defaultCashAccountId) : null,
                defaultQrisAccountId: formData.defaultQrisAccountId ? Number(formData.defaultQrisAccountId) : null,
                defaultTransferAccountId: formData.defaultTransferAccountId ? Number(formData.defaultTransferAccountId) : null,
                posCashAccountId: formData.posCashAccountId ? Number(formData.posCashAccountId) : null,
                posQrisAccountId: formData.posQrisAccountId ? Number(formData.posQrisAccountId) : null,
                posTransferAccountId: formData.posTransferAccountId ? Number(formData.posTransferAccountId) : null,
                posEdcAccountId: formData.posEdcAccountId ? Number(formData.posEdcAccountId) : null,
                paymentGateway: formData.paymentGateway,
                ...(userRole === 'SUPERADMIN' ? {
                    midtransAccountMode: formData.midtransAccountMode,
                    midtransMode: formData.midtransMode,
                    midtransServerKey: formData.midtransServerKey,
                    midtransClientKey: formData.midtransClientKey,
                    platformFeeEnabled: formData.platformFeeEnabled,
                    platformFeeType: formData.platformFeeType,
                    platformFeeValue: formData.platformFeeValue ? Number(formData.platformFeeValue) : 0,
                    platformFeeMax: formData.platformFeeMax ? Number(formData.platformFeeMax) : null,
                } : {}),
            });
            setMessage({ type: 'success', text: 'Profil perusahaan berhasil diperbarui!' });
            fetchCompany();
        } catch (err: any) {
            console.error(err);
            const serverMsg = err?.response?.data?.error;
            setMessage({ type: 'error', text: serverMsg || 'Gagal memperbarui profil perusahaan.' });
            if (serverMsg) alert(serverMsg);
        } finally {
            setIsSaving(false);
        }
    };

    const handleSavePayroll = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSavingPayroll(true);
        setMessage({ type: '', text: '' });

        try {
            await api.patch('/companies/my/payroll-settings', {
                lateDeductionRate: parseFloat(payrollData.lateDeductionRate),
                absenceDeductionType: payrollData.absenceDeductionType,
                absenceDeductionRate: parseFloat(payrollData.absenceDeductionRate),
                sickLeaveDeductionRate: parseFloat(payrollData.sickLeaveDeductionRate),
                workDaysPerMonth: parseInt(payrollData.workDaysPerMonth, 10),
                lateGracePeriod: parseInt(payrollData.lateGracePeriod, 10),
                mealAllowanceType: payrollData.mealAllowanceType,
                transportAllowanceType: payrollData.transportAllowanceType
            });
            setMessage({ type: 'success', text: 'Aturan potongan gaji berhasil diperbarui!' });
            fetchCompany();
        } catch (err) {
            console.error(err);
            setMessage({ type: 'error', text: 'Gagal memperbarui aturan gaji.' });
        } finally {
            setIsSavingPayroll(false);
        }
    };

    const handleGenerateApiKey = async () => {
        if (!confirm("PENTING: Generate ulang API Key akan membuat aplikasi yang sebelumnya terhubung tidak bisa menarik data lagi sebelum kuncinya diperbarui. Lanjutkan?")) return;

        try {
            const res = await api.post('/companies/my/api-key');
            setCompany(prev => prev ? { ...prev, integrationApiKey: res.data.apiKey } : null);
            alert("API Key berhasil di-generate ulang!");
        } catch (error: any) {
            alert(error.response?.data?.message || "Gagal meng-generate API Key.");
        }
    };

    const handleRequestApi = async () => {
        const note = prompt("Catatan (Opsional): Untuk apa Anda memerlukan integrasi ini? (Misal: Integrasi Mesin Pabrik)");
        setIsRequestingApi(true);
        try {
            await api.post('/integrations/request', { note });
            alert("Permintaan berhasil dikirim. Tim kami akan segera meninjau dan menghubungi Anda.");
            fetchCompany();
        } catch (error: any) {
            alert(error.response?.data?.error || "Gagal mengirim permintaan.");
        } finally {
            setIsRequestingApi(false);
        }
    };

    const handleCopyApiKey = () => {
        if (company?.integrationApiKey) {
            navigator.clipboard.writeText(company.integrationApiKey);
            alert("API Key berhasil disalin!");
        }
    };

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Validate file type
        if (!file.type.startsWith('image/')) {
            alert('Format file tidak didukung! Harap upload file gambar (JPG, PNG, dll).');
            return;
        }

        try {
            setIsSaving(true);
            // Otomatis kompresi logo ke WebP beresolusi optimal (max 600px)
            const compressedLogo = await compressImage(file, { maxWidth: 600, maxHeight: 600, quality: 0.85 });

            const formData = new FormData();
            formData.append('logo', compressedLogo);

            const res = await api.patch('/companies/my/logo', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setCompany(prev => prev ? { ...prev, logoUrl: res.data.logoUrl } : null);
            alert("Logo berhasil dioptimasi & diperbarui!");
        } catch (error) {
            console.error(error);
            alert("Gagal mengupload logo.");
        } finally {
            setIsSaving(false);
            e.target.value = '';
        }
    };

    const handleQrisUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            alert('Format file tidak didukung! Harap upload file gambar (JPG, PNG, dll).');
            return;
        }

        try {
            setIsSaving(true);
            // Otomatis kompresi gambar QRIS (max 800px)
            const compressedQris = await compressImage(file, { maxWidth: 800, maxHeight: 800, quality: 0.9 });

            const formData = new FormData();
            formData.append('qris', compressedQris);

            const res = await api.patch('/companies/my/qris', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setCompany(prev => prev ? { ...prev, qrisUrl: res.data.qrisUrl } : null);
            alert("QRIS berhasil diperbarui!");
        } catch (error) {
            console.error(error);
            alert("Gagal mengupload QRIS.");
        } finally {
            setIsSaving(false);
            e.target.value = '';
        }
    };

    return (
        <DashboardLayout>
            <div className="mb-8 flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
                        <div className="p-2 bg-blue-600 rounded-lg shadow-lg shadow-blue-200">
                            <Building2 className="h-6 w-6 text-white" />
                        </div>
                        Profil Bisnis & Identitas
                    </h1>
                    <p className="text-slate-500 mt-2 font-medium">Kustomisasi identitas perusahaan dan pengaturan operasional pusat.</p>
                </div>
            </div>

            {isLoading ? (
                <div className="flex h-96 items-center justify-center">
                    <div className="flex flex-col items-center gap-4">
                        <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
                        <p className="text-slate-400 font-medium animate-pulse">Memuat data perusahaan...</p>
                    </div>
                </div>
            ) : (
                <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8 pb-20">
                    {/* Left Column: Logo & Important Stats */}
                    <div className="lg:col-span-1 space-y-6">
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-200/50 overflow-hidden sticky top-8">
                            <div className="p-8 flex flex-col items-center text-center">
                                <div className="relative group cursor-pointer w-32 h-32 mb-6">
                                    <div className="w-full h-full rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden bg-slate-50 group-hover:border-blue-400 transition-colors">
                                        {company?.logoUrl ? (
                                            <img src={company.logoUrl} alt="Logo" className="w-full h-full object-contain p-2" />
                                        ) : (
                                            <Building2 className="h-12 w-12 text-slate-300" />
                                        )}
                                    </div>
                                    <label className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl cursor-pointer">
                                        <span className="text-white text-xs font-bold uppercase tracking-wider">Ubah Logo</span>
                                        <input type="file" className="hidden" accept="image/*" onChange={handleLogoUpload} />
                                    </label>
                                </div>
                                <h3 className="font-bold text-slate-900 text-lg">{formData.name || 'Nama Perusahaan'}</h3>
                                <p className="text-xs text-slate-400 mt-1 uppercase font-bold tracking-widest leading-none">ID Perusahaan: #{company?.id}</p>

                                <div className="w-full h-px bg-slate-100 my-6"></div>

                                <div className="w-full flex flex-col items-center">
                                    <p className="text-sm font-bold text-slate-700 mb-3">QRIS Pembayaran Statis</p>
                                    <div className="relative group cursor-pointer w-48 h-48 mb-2">
                                        <div className="w-full h-full rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden bg-slate-50 group-hover:border-blue-400 transition-colors">
                                            {company?.qrisUrl ? (
                                                <img src={company.qrisUrl} alt="QRIS" className="w-full h-full object-contain p-2" />
                                            ) : (
                                                <div className="text-center text-slate-400 p-4">
                                                    <QrCode className="h-10 w-10 mx-auto mb-2 opacity-50" />
                                                    <span className="text-xs font-medium">Belum ada QRIS</span>
                                                </div>
                                            )}
                                        </div>
                                        <label className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl cursor-pointer">
                                            <span className="text-white text-xs font-bold uppercase tracking-wider">Ubah QRIS</span>
                                            <input type="file" className="hidden" accept="image/*" onChange={handleQrisUpload} />
                                        </label>
                                    </div>
                                    <p className="text-[10px] text-slate-400 text-center px-4 leading-tight">Digunakan oleh AI Kasir WhatsApp saat menagih pesanan.</p>
                                </div>

                                <div className="w-full h-px bg-slate-100 my-6"></div>

                                <div className="w-full space-y-4">
                                    <div className="flex items-center justify-between text-sm">
                                        <span className="text-slate-500">Status</span>
                                        <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-[10px] font-black uppercase">Aktif</span>
                                    </div>
                                    <div className="flex items-center justify-between text-sm">
                                        <span className="text-slate-500">Integrasi POS</span>
                                        <span className={`px-2 py-0.5 ${company?.integrationApiKey ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'} rounded-full text-[10px] font-black uppercase`}>
                                            {company?.integrationApiKey ? 'Aktif' : 'Nonaktif'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-slate-50 p-4 border-t border-slate-100 italic">
                                <p className="text-[10px] text-slate-400 text-center uppercase tracking-tight font-bold">Terakhir diperbarui: {new Date().toLocaleDateString('id-ID')}</p>
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Forms */}
                    <div className="lg:col-span-2 space-y-8">
                        {message.text && (
                            <div className={`p-4 rounded-xl text-sm font-bold flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-300 ${message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100 shadow-sm' : 'bg-rose-50 text-rose-700 border border-rose-100 shadow-sm'}`}>
                                <div className={`h-2 w-2 rounded-full ${message.type === 'success' ? 'bg-emerald-500' : 'bg-rose-500'}`}></div>
                                {message.text}
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-200/50 overflow-hidden">
                            <div className="px-8 py-5 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center justify-between">
                                <h2 className="font-extrabold text-slate-800 tracking-tight text-lg">Detail Identitas Dasar</h2>
                                <span className="text-[10px] font-black bg-blue-50 text-blue-600 px-2 py-1 rounded-md uppercase">Wajib Diisi</span>
                            </div>
                            <div className="p-8 space-y-6">
                                <div>
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Nama Bisnis / Instansi</label>
                                    <input
                                        required
                                        type="text"
                                        value={formData.name}
                                        onChange={e => setFormData({ ...formData, name: e.target.value })}
                                        className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300 placeholder:font-normal"
                                        placeholder="Contoh: PT Aivola Digital Indonesia"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Alamat Lengkap Pusat</label>
                                    <textarea
                                        rows={3}
                                        value={formData.address}
                                        onChange={e => setFormData({ ...formData, address: e.target.value })}
                                        className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300 placeholder:font-normal"
                                        placeholder="Jl. Raya Utama No. 123, Jakarta"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Catatan Surat Jalan / DO</label>
                                    <textarea
                                        rows={4}
                                        value={formData.deliveryNoteTerms}
                                        onChange={e => setFormData({ ...formData, deliveryNoteTerms: e.target.value })}
                                        className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300 placeholder:font-normal"
                                        placeholder="1. Kendaraan dalam keadaan bersih&#10;2. Kondisi barang baik..."
                                    />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-50">
                                    <div>
                                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Nama PIC / Owner</label>
                                        <input
                                            type="text"
                                            value={formData.picName}
                                            onChange={e => setFormData({ ...formData, picName: e.target.value })}
                                            className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300"
                                            placeholder="Nama Penanggung Jawab"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">WA / Telepon PIC</label>
                                        <div className="relative">
                                            <span className="absolute left-4 top-3 text-slate-400 font-bold">+62</span>
                                            <input
                                                type="text"
                                                value={formData.picPhone}
                                                onChange={e => setFormData({ ...formData, picPhone: e.target.value })}
                                                className="w-full rounded-xl border border-slate-200 py-3 pl-14 pr-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300"
                                                placeholder="8123XXX"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="pt-6 border-t border-slate-100">
                                    <div className="flex items-center gap-2 mb-6">
                                        <div className="h-6 w-1 bg-indigo-500 rounded-full"></div>
                                        <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Identitas Visual (Branding)</h3>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Warna Utama (Primary)</label>
                                            <div className="flex gap-2">
                                                <input
                                                    type="color"
                                                    value={formData.primaryColor}
                                                    onChange={e => setFormData({ ...formData, primaryColor: e.target.value })}
                                                    className="h-11 w-11 rounded-lg border border-slate-200 cursor-pointer"
                                                />
                                                <input
                                                    type="text"
                                                    value={formData.primaryColor}
                                                    onChange={e => setFormData({ ...formData, primaryColor: e.target.value })}
                                                    className="flex-grow rounded-xl border border-slate-200 py-3 px-4 text-sm font-mono font-bold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300"
                                                    placeholder="#3B82F6"
                                                />
                                            </div>
                                            <p className="mt-1.5 text-[10px] text-slate-400 font-medium italic">* Digunakan untuk tombol dan elemen utama di aplikasi.</p>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Warna Latar (Secondary)</label>
                                            <div className="flex gap-2">
                                                <input
                                                    type="color"
                                                    value={formData.secondaryColor}
                                                    onChange={e => setFormData({ ...formData, secondaryColor: e.target.value })}
                                                    className="h-11 w-11 rounded-lg border border-slate-200 cursor-pointer"
                                                />
                                                <input
                                                    type="text"
                                                    value={formData.secondaryColor}
                                                    onChange={e => setFormData({ ...formData, secondaryColor: e.target.value })}
                                                    className="flex-grow rounded-xl border border-slate-200 py-3 px-4 text-sm font-mono font-bold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300"
                                                    placeholder="#1E293B"
                                                />
                                            </div>
                                            <p className="mt-1.5 text-[10px] text-slate-400 font-medium italic">* Digunakan untuk warna background aplikasi mobile.</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="pt-6 border-t border-slate-100">
                                    <div className="flex items-center gap-2 mb-4">
                                        <div className="h-6 w-1 bg-green-500 rounded-full"></div>
                                        <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Informasi Pembayaran</h3>
                                    </div>
                                    <div className="w-full">
                                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Instruksi Pembayaran (Untuk AI Kasir)</label>
                                        <textarea
                                            value={formData.paymentInstructions || ''}
                                            onChange={e => setFormData({ ...formData, paymentInstructions: e.target.value })}
                                            className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm text-slate-700 transition-all focus:ring-4 focus:ring-green-500/10 focus:border-green-500 outline-none hover:border-slate-300 min-h-[80px]"
                                            placeholder="Contoh: transfer ke rekening BCA 12345678 a.n Perusahaan dan kirim bukti transfer..."
                                        ></textarea>
                                        <p className="mt-1.5 text-[10px] text-slate-400 font-medium italic">* Akan disertakan oleh AI saat menagih pesanan pelanggan di WhatsApp.</p>
                                    </div>
                                </div>

                                <div className="pt-6 border-t border-slate-100">
                                    <div className="flex items-center gap-2 mb-4">
                                        <div className="h-6 w-1 bg-amber-500 rounded-full"></div>
                                        <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Geo-Fence & Retensi Data</h3>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div className="space-y-4">
                                            <label className="block text-xs font-black text-slate-400 uppercase tracking-widest">Titik Koordinat (Maps)</label>
                                            <div className="flex gap-2">
                                                <input
                                                    required
                                                    type="number"
                                                    step="any"
                                                    value={formData.latitude}
                                                    onChange={e => setFormData({ ...formData, latitude: e.target.value })}
                                                    className="w-full rounded-xl border border-slate-200 py-3 px-4 text-xs font-mono font-bold text-slate-700 focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all"
                                                    placeholder="Lat"
                                                />
                                                <input
                                                    required
                                                    type="number"
                                                    step="any"
                                                    value={formData.longitude}
                                                    onChange={e => setFormData({ ...formData, longitude: e.target.value })}
                                                    className="w-full rounded-xl border border-slate-200 py-3 px-4 text-xs font-mono font-bold text-slate-700 focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all"
                                                    placeholder="Long"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-4">
                                            <label className="block text-xs font-black text-slate-400 uppercase tracking-widest">Radius & Retensi</label>
                                            <div className="flex gap-2">
                                                <div className="relative flex-grow">
                                                    <input
                                                        required
                                                        type="number"
                                                        value={formData.radius}
                                                        onChange={e => setFormData({ ...formData, radius: e.target.value })}
                                                        className="w-full rounded-xl border border-slate-200 py-3 px-4 pr-10 text-xs font-bold text-slate-700 focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all"
                                                        placeholder="100"
                                                    />
                                                    <span className="absolute right-3 top-3 text-[10px] text-slate-400 font-black">M</span>
                                                </div>
                                                <div className="relative flex-grow">
                                                    <input
                                                        required
                                                        type="number"
                                                        value={formData.photoRetentionDays}
                                                        onChange={e => setFormData({ ...formData, photoRetentionDays: e.target.value })}
                                                        className="w-full rounded-xl border border-slate-200 py-3 px-4 pr-10 text-xs font-bold text-slate-700 focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all"
                                                        placeholder="30"
                                                    />
                                                    <span className="absolute right-3 top-3 text-[10px] text-slate-400 font-black">D</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <p className="mt-4 text-[11px] text-slate-400 font-medium italic">* Titik koordinat adalah titik pusat di mana karyawan diperbolehkan melakukan absen masuk (clock-in).</p>
                                </div>

                                <div className="pt-6 border-t border-slate-100">
                                    <div className="flex items-center justify-between mb-4">
                                        <div className="flex items-center gap-2">
                                            <div className="h-6 w-1 bg-blue-500 rounded-full"></div>
                                            <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Regional & Waktu Internasional</h3>
                                        </div>
                                        <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded border border-blue-100">Supports IANA Timezones 🌍</span>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Zona Waktu Operasional</label>
                                            <select
                                                value={formData.timezone}
                                                onChange={e => setFormData({ ...formData, timezone: e.target.value })}
                                                className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none hover:border-slate-300 bg-white"
                                            >
                                                <optgroup label="Indonesia (Utama)">
                                                    <option value="Asia/Jakarta">WIB - Jakarta (GMT+7)</option>
                                                    <option value="Asia/Makassar">WITA - Makassar (GMT+8)</option>
                                                    <option value="Asia/Jayapura">WIT - Jayapura (GMT+9)</option>
                                                </optgroup>
                                                <optgroup label="Dunia (Pilihan Lengkap)">
                                                    {Intl.supportedValuesOf('timeZone').map((tz) => (
                                                        <option key={tz} value={tz}>
                                                            {tz.replace(/_/g, ' ')}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            </select>
                                            <p className="mt-2 text-[10px] text-slate-400 font-medium italic">
                                                * Zona waktu ini menentukan kapan hari dimulai (00:00) untuk perhitungan absen harian dan status "Sedang Bekerja".
                                            </p>
                                        </div>
                                        <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                                            <h4 className="text-[10px] font-black text-blue-800 uppercase tracking-widest mb-2">Tips Global</h4>
                                            <p className="text-[11px] text-blue-600 leading-relaxed font-medium">
                                                Jika Anda memiliki cabang di luar negeri, sistem akan otomatis menyesuaikan perhitungan keterlambatan dan jam pulang berdasarkan zona waktu yang Anda pilih di sini.
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* --- SECTION WHATSAPP --- */}
                                <div className="pt-8 border-t border-slate-100">
                                    <div className="flex items-center gap-2 mb-6">
                                        <div className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]"></div>
                                        <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">WhatsApp Gateway (Wablas)</h3>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Domain / Server Wablas</label>
                                            <input
                                                type="text"
                                                value={formData.waGatewayUrl}
                                                onChange={e => setFormData({ ...formData, waGatewayUrl: e.target.value })}
                                                className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none hover:border-slate-300"
                                                placeholder="Contoh: https://solo.wablas.com"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">API Key Wablas (Token)</label>
                                            <input
                                                type="password"
                                                value={formData.waApiKey}
                                                onChange={e => setFormData({ ...formData, waApiKey: e.target.value })}
                                                className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none hover:border-slate-300"
                                                placeholder="Masukkan Token Wablas"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Template Pesan Penawaran (WA)</label>
                                        <textarea
                                            value={formData.waProspectTemplate}
                                            onChange={e => setFormData({ ...formData, waProspectTemplate: e.target.value })}
                                            rows={3}
                                            className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none hover:border-slate-300"
                                            placeholder="Gunakan {{name}} untuk menyapa nama prospek..."
                                        />
                                        <p className="mt-2 text-[10px] text-slate-400 italic">
                                            * Kosongkan jika ingin menggunakan sistem WhatsApp default Aivola.
                                        </p>
                                    </div>
                                </div>

                                <div className="pt-8 border-t border-slate-100">
                                    <div className="flex items-center gap-2 mb-6">
                                        <div className="h-6 w-1 bg-violet-500 rounded-full"></div>
                                        <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Jam Operasional Toko</h3>
                                    </div>
                                    <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 flex items-center justify-between mb-6">
                                        <div className="flex items-center gap-4">
                                            <div className={`h-12 w-12 rounded-xl flex items-center justify-center shadow-sm border ${formData.isOpenManual ? 'bg-emerald-100 text-emerald-600 border-emerald-200' : 'bg-rose-100 text-rose-600 border-rose-200'}`}>
                                                {formData.isOpenManual ? <span className="font-bold text-lg">ON</span> : <span className="font-bold text-lg">OFF</span>}
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-slate-800">Toko Sedang Buka? (Tutup Paksa Manual)</h4>
                                                <p className="text-xs text-slate-500 max-w-sm mt-0.5">Matikan saklar ini jika Anda ingin menutup toko secara darurat, terlepas dari jam operasional.</p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, isOpenManual: !formData.isOpenManual })}
                                            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-all focus:outline-none ${formData.isOpenManual ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                        >
                                            <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${formData.isOpenManual ? 'translate-x-6' : 'translate-x-1'}`} />
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Jam Buka</label>
                                            <input
                                                type="time"
                                                value={formData.openTime}
                                                onChange={e => setFormData({ ...formData, openTime: e.target.value })}
                                                className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-violet-500/10 focus:border-violet-500 outline-none hover:border-slate-300"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1.5 ml-1">Jam Tutup</label>
                                            <input
                                                type="time"
                                                value={formData.closeTime}
                                                onChange={e => setFormData({ ...formData, closeTime: e.target.value })}
                                                className="w-full rounded-xl border border-slate-200 py-3 px-4 text-sm font-semibold text-slate-700 transition-all focus:ring-4 focus:ring-violet-500/10 focus:border-violet-500 outline-none hover:border-slate-300"
                                            />
                                        </div>
                                    </div>
                                    <p className="mt-4 text-[10px] text-slate-400 italic">
                                        * Jam ini akan membatasi pemesanan melalui aplikasi Aivola GO jika pelanggan mencoba memesan di luar jam ini.
                                    </p>
                                </div>

                                {company?.addons?.includes('AIVOLA_GO') && (
                                    <>
                                        {/* PENGATURAN METODE PENGAMBILAN AIVOLA GO */}
                                        <div className="pt-8 border-t border-slate-100">
                                            <div className="flex items-center gap-2 mb-6">
                                                <div className="h-6 w-1 bg-amber-500 rounded-full"></div>
                                                <h3 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest">Metode Pesanan (Aivola GO)</h3>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                {/* Dine-In */}
                                                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 flex flex-col justify-between items-start gap-4">
                                                    <div>
                                                        <h4 className="font-bold text-slate-800 text-sm">Dine-in</h4>
                                                        <p className="text-[10px] text-slate-500 mt-1">Terima makan di tempat.</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, allowDineIn: !formData.allowDineIn })}
                                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowDineIn ? 'bg-amber-500' : 'bg-slate-300'}`}
                                                    >
                                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowDineIn ? 'translate-x-6' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>

                                                {/* Pick-up */}
                                                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 flex flex-col justify-between items-start gap-4">
                                                    <div>
                                                        <h4 className="font-bold text-slate-800 text-sm">Pick-up</h4>
                                                        <p className="text-[10px] text-slate-500 mt-1">Terima pesanan ambil sendiri.</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, allowPickUp: !formData.allowPickUp })}
                                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowPickUp ? 'bg-amber-500' : 'bg-slate-300'}`}
                                                    >
                                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowPickUp ? 'translate-x-6' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>

                                                {/* Delivery */}
                                                <div className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-colors">
                                                    <div>
                                                        <h4 className="text-sm font-bold text-slate-800">Aktifkan Pengantaran (Delivery)</h4>
                                                        <p className="text-[10px] text-slate-500 mt-0.5">Menerima pesanan yang diantar oleh kurir toko/ojol</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, allowDelivery: !formData.allowDelivery })}
                                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowDelivery ? 'bg-amber-500' : 'bg-slate-300'}`}
                                                    >
                                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowDelivery ? 'translate-x-6' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="pt-8 border-t border-slate-100">
                                            <div className="flex items-center gap-2 mb-6">
                                                <div className="h-6 w-1 bg-teal-500 rounded-full"></div>
                                                <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Aivola GO (Online Ordering)</h3>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div className="flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors">
                                                    <div>
                                                        <h4 className="text-sm font-bold text-slate-800">Aktifkan Pesanan Instan</h4>
                                                        <p className="text-[10px] text-slate-500 mt-0.5">Terima pesanan online langsung bayar (Masuk Penjualan)</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, allowOnlineOrder: !formData.allowOnlineOrder })}
                                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowOnlineOrder ? 'bg-teal-500' : 'bg-slate-300'}`}
                                                    >
                                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowOnlineOrder ? 'translate-x-6' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>
                                                <div className="flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors">
                                                    <div>
                                                        <h4 className="text-sm font-bold text-slate-800">Aktifkan Pre-Order (PO)</h4>
                                                        <p className="text-[10px] text-slate-500 mt-0.5">Terima pesanan PO untuk H+1 (Masuk Pesanan Penjualan)</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, allowPreOrder: !formData.allowPreOrder })}
                                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowPreOrder ? 'bg-teal-500' : 'bg-slate-300'}`}
                                                    >
                                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowPreOrder ? 'translate-x-6' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="pt-8 border-t border-slate-100">
                                            <div className="flex items-center gap-2 mb-4">
                                                <div className="h-6 w-1 bg-emerald-500 rounded-full"></div>
                                                <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Metode Pembayaran (Aivola GO)</h3>
                                            </div>
                                            <p className="text-xs text-slate-500 mb-4">Pilih opsi metode pembayaran yang tersedia untuk pelanggan saat memesan mandiri di aplikasi Aivola GO.</p>
                                            <div className="space-y-3">
                                                <div className="p-3.5 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors flex items-center justify-between">
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-8 w-8 bg-slate-100 rounded-lg flex items-center justify-center text-slate-600">💵</div>
                                                        <div>
                                                            <h4 className="text-sm font-bold text-slate-800">
                                                                {formData.paymentGateway === 'MIDTRANS' ? 'Izinkan Bayar di Kasir (Dine-in)' : 'Bayar di Kasir (Tunai)'}
                                                            </h4>
                                                            <p className="text-[10px] text-slate-500 mt-0.5">
                                                                {formData.paymentGateway === 'MIDTRANS'
                                                                    ? 'Pelanggan Dine-in / Scan QR Meja boleh memilih bayar di kasir. Matikan jika ingin 100% wajib bayar online.'
                                                                    : 'Pelanggan memesan mandiri via Aivola GO lalu membayar langsung di kasir'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, allowCashPayment: !formData.allowCashPayment })}
                                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowCashPayment ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                    >
                                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowCashPayment ? 'translate-x-6' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>

                                                {formData.paymentGateway === 'MIDTRANS' ? (
                                                    <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-100 rounded-xl px-3.5 py-2.5">
                                                        Pembayaran non-tunai (<b>QRIS dinamis, VA Bank &amp; E-Wallet</b>) otomatis tersedia di halaman checkout <b>Midtrans</b>. Opsi Transfer/QRIS manual hanya tampil jika Anda memilih mode <b>QRIS Statis / Manual</b> di bawah.
                                                    </p>
                                                ) : (
                                                    <>
                                                        <div className="p-3.5 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors flex items-center justify-between">
                                                            <div className="flex items-center gap-3">
                                                                <div className="h-8 w-8 bg-blue-100 rounded-lg flex items-center justify-center text-blue-600">🏦</div>
                                                                <div>
                                                                    <h4 className="text-sm font-bold text-slate-800">Transfer Bank &amp; EDC</h4>
                                                                    <p className="text-[10px] text-slate-500 mt-0.5">Pelanggan dapat memilih opsi transfer rekening bank manual saat memesan</p>
                                                                </div>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => setFormData({ ...formData, allowBankTransfer: !formData.allowBankTransfer })}
                                                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowBankTransfer ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                            >
                                                                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowBankTransfer ? 'translate-x-6' : 'translate-x-1'}`} />
                                                            </button>
                                                        </div>

                                                        <div className="p-3.5 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors flex items-center justify-between">
                                                            <div className="flex items-center gap-3">
                                                                <div className="h-8 w-8 bg-orange-100 rounded-lg flex items-center justify-center text-orange-600">📱</div>
                                                                <div>
                                                                    <h4 className="text-sm font-bold text-slate-800">QRIS</h4>
                                                                    <p className="text-[10px] text-slate-500 mt-0.5">Pelanggan membayar scan barcode QRIS statis di aplikasi</p>
                                                                </div>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => setFormData({ ...formData, allowQrisPayment: !formData.allowQrisPayment })}
                                                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all focus:outline-none ${formData.allowQrisPayment ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                            >
                                                                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.allowQrisPayment ? 'translate-x-6' : 'translate-x-1'}`} />
                                                            </button>
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        </div>

                                        {/* PENGATURAN PAYMENT GATEWAY (MIDTRANS / XENDIT / QRIS STATIS) */}
                                        <div className="pt-8 border-t border-slate-100">
                                            <div className="flex items-center justify-between mb-4">
                                                <div className="flex items-center gap-2">
                                                    <div className="h-6 w-1 bg-indigo-600 rounded-full"></div>
                                                    <div>
                                                        <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Integrasi Payment Gateway (Multi-Cabang)</h3>
                                                        <p className="text-xs text-slate-500 mt-0.5">Pilih penyedia pembayaran online (QRIS dinamis, VA Bank, GoPay, ShopeePay, OVO, DANA) untuk semua cabang Anda.</p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Pilih Gateway Utama */}
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                                                {[
                                                    {
                                                        id: 'MIDTRANS',
                                                        icon: '💳',
                                                        title: 'Midtrans — Pembayaran Online Otomatis',
                                                        desc: '1 akun pusat untuk semua cabang. QRIS dinamis, VA Bank & E-Wallet otomatis lunas.',
                                                        badge: 'Rekomendasi • Multi-Cabang'
                                                    },
                                                    {
                                                        id: 'STATIC',
                                                        icon: '📷',
                                                        title: 'QRIS Statis / Manual',
                                                        desc: 'Tampilkan gambar QRIS statis di atas dan verifikasi pembayaran secara manual.',
                                                        badge: 'Tanpa Gateway'
                                                    }
                                                ].map(gw => {
                                                    const active = formData.paymentGateway === gw.id;
                                                    return (
                                                        <div
                                                            key={gw.id}
                                                            onClick={() => {
                                                                setFormData({ ...formData, paymentGateway: gw.id });
                                                                setMidtransTestResult(null);
                                                            }}
                                                            className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${active
                                                                ? 'border-indigo-600 bg-indigo-50/40 shadow-sm'
                                                                : 'border-slate-200 hover:border-slate-300 bg-white'
                                                                }`}
                                                        >
                                                            <div className="flex items-start justify-between gap-2">
                                                                <div className="flex items-center gap-2">
                                                                    <span className="text-lg">{gw.icon}</span>
                                                                    <h4 className="font-bold text-slate-800 text-xs">{gw.title}</h4>
                                                                </div>
                                                                <div className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${active ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300'}`}>
                                                                    {active && <span className="h-1.5 w-1.5 rounded-full bg-white"></span>}
                                                                </div>
                                                            </div>
                                                            <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">{gw.desc}</p>
                                                            <span className={`inline-block mt-2.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>
                                                                {gw.badge}
                                                            </span>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* KONFIGURASI MIDTRANS */}
                                            {formData.paymentGateway === 'MIDTRANS' && (
                                                <div className="space-y-4">
                                                    {(() => {
                                                        const isAivolaMode = formData.midtransAccountMode !== 'CUSTOM';
                                                        const typedKey = formData.midtransServerKey.trim();
                                                        const savedMasked = company?.midtransServerKeyMasked || '';
                                                        const effectivePrefix = typedKey || savedMasked;
                                                        const hasCustomKey = !!typedKey || !!company?.hasMidtransServerKey;
                                                        const modeMismatch =
                                                            !isAivolaMode &&
                                                            hasCustomKey &&
                                                            ((formData.midtransMode === 'PRODUCTION' && effectivePrefix.startsWith('SB-')) ||
                                                                (formData.midtransMode === 'SANDBOX' && effectivePrefix.startsWith('Mid-')));
                                                        const aivolaReady = isAivolaMode && !!company?.midtransPlatformAvailable;
                                                        const customReady = !isAivolaMode && hasCustomKey && !modeMismatch;
                                                        const ready = aivolaReady || customReady;

                                                        const feeLabel = formData.platformFeeEnabled
                                                            ? (formData.platformFeeType === 'PERCENTAGE'
                                                                ? `${formData.platformFeeValue || 0}%${formData.platformFeeMax ? ` (maks Rp ${Number(formData.platformFeeMax).toLocaleString('id-ID')})` : ''}`
                                                                : `Rp ${Number(formData.platformFeeValue || 1000).toLocaleString('id-ID')}/transaksi`)
                                                            : 'Rp 0 (Gratis)';

                                                        return (
                                                            <div className={`p-3.5 rounded-xl border text-xs leading-relaxed ${ready ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                                                                {aivolaReady ? (
                                                                    <span>
                                                                        <b>✓ Midtrans Aivola aktif otomatis ({company?.midtransPlatformIsProduction ? 'Production / Live' : 'Sandbox'}).</b> Mitra tidak perlu daftar akun Midtrans sendiri — seluruh cabang langsung mendukung QRIS dinamis, VA Bank &amp; E-Wallet. Biaya Layanan Aplikasi <b>{feeLabel}</b> dibayar pelanggan; MDR standar QRIS (0,7%) dipotong saat pencairan dana (settlement) mitra.
                                                                    </span>
                                                                ) : customReady ? (
                                                                    <span>
                                                                        <b>✓ Midtrans Custom ({formData.midtransMode === 'PRODUCTION' ? 'Production / Live' : 'Sandbox'}) aktif.</b> Semua cabang otomatis menggunakan akun Midtrans custom ini dan setiap transaksi ditandai nama cabangnya.
                                                                    </span>
                                                                ) : modeMismatch ? (
                                                                    <span>
                                                                        <b>⚠ Key tidak cocok dengan mode {formData.midtransMode === 'PRODUCTION' ? 'Production' : 'Sandbox'}.</b> Masukkan Server Key {formData.midtransMode === 'PRODUCTION' ? 'Production (Mid-server-...)' : 'Sandbox (SB-Mid-server-...)'} di bawah lalu klik Simpan.
                                                                    </span>
                                                                ) : isAivolaMode ? (
                                                                    <span>
                                                                        <b>⚠ Akun Midtrans Aivola belum dikonfigurasi di server.</b> Pasang env <code className="font-mono font-bold">MIDTRANS_SERVER_KEY</code> di Railway agar aktif otomatis untuk seluruh mitra. Sampai aktif, pelanggan melihat QRIS statis.
                                                                    </span>
                                                                ) : (
                                                                    <span>
                                                                        <b>⚠ Midtrans Custom belum aktif.</b> Masukkan <b>Server Key</b> Midtrans di bawah lalu klik Simpan.
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* Panel Kontrol Khusus Superadmin: Pilih Akun Aivola vs Custom + Atur Biaya Layanan Aivola */}
                                                    {userRole === 'SUPERADMIN' && (
                                                        <div className="bg-slate-50 border border-indigo-200/80 rounded-2xl p-5 space-y-5">
                                                            <div className="flex items-center justify-between flex-wrap gap-2">
                                                                <span className="text-sm font-black text-indigo-700">🛡️ Kontrol Superadmin — Midtrans &amp; Revenue Aivola</span>
                                                                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700">Hanya tampil untuk Superadmin</span>
                                                            </div>

                                                            {/* Pilih Sumber Akun Midtrans */}
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                                <div
                                                                    onClick={() => {
                                                                        setFormData({ ...formData, midtransAccountMode: 'AIVOLA' });
                                                                        setMidtransTestResult(null);
                                                                    }}
                                                                    className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${formData.midtransAccountMode !== 'CUSTOM'
                                                                        ? 'border-indigo-600 bg-white shadow-sm'
                                                                        : 'border-slate-200 bg-white/60 hover:border-slate-300'
                                                                        }`}
                                                                >
                                                                    <div className="flex items-center justify-between">
                                                                        <span className="font-bold text-xs text-slate-800">⚡ Akun Midtrans Aivola (Default)</span>
                                                                        <div className={`h-4 w-4 rounded-full border-2 flex items-center justify-center ${formData.midtransAccountMode !== 'CUSTOM' ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300'}`}>
                                                                            {formData.midtransAccountMode !== 'CUSTOM' && <span className="h-1.5 w-1.5 rounded-full bg-white"></span>}
                                                                        </div>
                                                                    </div>
                                                                    <p className="text-[11px] text-slate-500 mt-1">Otomatis pakai <code className="font-mono">MIDTRANS_SERVER_KEY</code> pusat milik Aivola. Mitra tidak perlu isi API Key.</p>
                                                                </div>

                                                                <div
                                                                    onClick={() => {
                                                                        setFormData({ ...formData, midtransAccountMode: 'CUSTOM' });
                                                                        setMidtransTestResult(null);
                                                                    }}
                                                                    className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${formData.midtransAccountMode === 'CUSTOM'
                                                                        ? 'border-indigo-600 bg-white shadow-sm'
                                                                        : 'border-slate-200 bg-white/60 hover:border-slate-300'
                                                                        }`}
                                                                >
                                                                    <div className="flex items-center justify-between">
                                                                        <span className="font-bold text-xs text-slate-800">🏢 Akun Midtrans Klien (Custom)</span>
                                                                        <div className={`h-4 w-4 rounded-full border-2 flex items-center justify-center ${formData.midtransAccountMode === 'CUSTOM' ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300'}`}>
                                                                            {formData.midtransAccountMode === 'CUSTOM' && <span className="h-1.5 w-1.5 rounded-full bg-white"></span>}
                                                                        </div>
                                                                    </div>
                                                                    <p className="text-[11px] text-slate-500 mt-1">Khusus klien Enterprise yang ingin settlement langsung ke akun Midtrans sendiri.</p>
                                                                </div>
                                                            </div>

                                                            {/* Pengaturan Biaya Layanan Aplikasi (Platform Fee Aivola) */}
                                                            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                                                                <div className="flex items-center justify-between">
                                                                    <div>
                                                                        <span className="text-xs font-black text-slate-700 uppercase tracking-wider">💰 Biaya Layanan Aplikasi (Revenue Aivola)</span>
                                                                        <p className="text-[11px] text-slate-500">Ditambahkan di checkout pelanggan untuk pesanan online &amp; dipisahkan dari omzet mitra.</p>
                                                                    </div>
                                                                    <label className="relative inline-flex items-center cursor-pointer">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={formData.platformFeeEnabled}
                                                                            onChange={e => setFormData({ ...formData, platformFeeEnabled: e.target.checked })}
                                                                            className="sr-only peer"
                                                                        />
                                                                        <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                                                                    </label>
                                                                </div>

                                                                {formData.platformFeeEnabled && (
                                                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                                                                        <div>
                                                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">Tipe Biaya</label>
                                                                            <select
                                                                                value={formData.platformFeeType}
                                                                                onChange={e => setFormData({ ...formData, platformFeeType: e.target.value })}
                                                                                className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs font-bold text-slate-700 bg-white outline-none focus:border-indigo-500"
                                                                            >
                                                                                <option value="FLAT">Flat (Rp / Transaksi)</option>
                                                                                <option value="PERCENTAGE">Persentase (%)</option>
                                                                            </select>
                                                                        </div>
                                                                        <div>
                                                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
                                                                                {formData.platformFeeType === 'PERCENTAGE' ? 'Persentase (%)' : 'Nominal (Rp)'}
                                                                            </label>
                                                                            <input
                                                                                type="number"
                                                                                min="0"
                                                                                step={formData.platformFeeType === 'PERCENTAGE' ? '0.1' : '500'}
                                                                                value={formData.platformFeeValue}
                                                                                onChange={e => setFormData({ ...formData, platformFeeValue: e.target.value })}
                                                                                className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs font-bold text-slate-700 bg-white outline-none focus:border-indigo-500"
                                                                                placeholder="1000"
                                                                            />
                                                                        </div>
                                                                        {formData.platformFeeType === 'PERCENTAGE' && (
                                                                            <div>
                                                                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">Batas Maksimal (Rp)</label>
                                                                                <input
                                                                                    type="number"
                                                                                    min="0"
                                                                                    step="500"
                                                                                    value={formData.platformFeeMax}
                                                                                    onChange={e => setFormData({ ...formData, platformFeeMax: e.target.value })}
                                                                                    className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs font-bold text-slate-700 bg-white outline-none focus:border-indigo-500"
                                                                                    placeholder="Contoh: 5000"
                                                                                />
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Form API Key hanya jika memilih CUSTOM */}
                                                            {formData.midtransAccountMode === 'CUSTOM' && (
                                                                <div className="space-y-4 pt-2 border-t border-indigo-100">
                                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                                        <span className="text-xs font-black text-slate-700 uppercase tracking-wider">Konfigurasi Key Midtrans Custom</span>
                                                                        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setFormData({ ...formData, midtransMode: 'SANDBOX' });
                                                                                    setMidtransTestResult(null);
                                                                                }}
                                                                                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${formData.midtransMode === 'SANDBOX'
                                                                                    ? 'bg-amber-500 text-white shadow-sm'
                                                                                    : 'text-slate-600 hover:bg-slate-100'
                                                                                    }`}
                                                                            >
                                                                                🧪 Sandbox (Test)
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setFormData({ ...formData, midtransMode: 'PRODUCTION' });
                                                                                    setMidtransTestResult(null);
                                                                                }}
                                                                                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${formData.midtransMode === 'PRODUCTION'
                                                                                    ? 'bg-emerald-600 text-white shadow-sm'
                                                                                    : 'text-slate-600 hover:bg-slate-100'
                                                                                    }`}
                                                                            >
                                                                                🚀 Production (Live)
                                                                            </button>
                                                                        </div>
                                                                    </div>

                                                                    <div>
                                                                        <label className="block text-xs font-black text-slate-600 uppercase tracking-wider mb-1.5 ml-1">
                                                                            Midtrans Server Key *
                                                                        </label>
                                                                        <input
                                                                            type="password"
                                                                            value={formData.midtransServerKey}
                                                                            onChange={e => setFormData({ ...formData, midtransServerKey: e.target.value })}
                                                                            className="w-full rounded-xl border border-slate-200 py-2.5 px-4 text-xs font-mono text-slate-700 bg-white focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none"
                                                                            placeholder={
                                                                                company?.hasMidtransServerKey
                                                                                    ? `Tersimpan: ${company.midtransServerKeyMasked} (kosongkan jika tidak diganti)`
                                                                                    : formData.midtransMode === 'PRODUCTION'
                                                                                        ? 'Mid-server-...'
                                                                                        : 'SB-Mid-server-...'
                                                                            }
                                                                        />
                                                                    </div>

                                                                    <div>
                                                                        <label className="block text-xs font-black text-slate-600 uppercase tracking-wider mb-1.5 ml-1">
                                                                            Midtrans Client Key (Opsional)
                                                                        </label>
                                                                        <input
                                                                            type="password"
                                                                            value={formData.midtransClientKey}
                                                                            onChange={e => setFormData({ ...formData, midtransClientKey: e.target.value })}
                                                                            className="w-full rounded-xl border border-slate-200 py-2.5 px-4 text-xs font-mono text-slate-700 bg-white focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none"
                                                                            placeholder={
                                                                                company?.hasMidtransClientKey
                                                                                    ? `Tersimpan: ${company.midtransClientKeyMasked} (kosongkan jika tidak diganti)`
                                                                                    : formData.midtransMode === 'PRODUCTION'
                                                                                        ? 'Mid-client-...'
                                                                                        : 'SB-Mid-client-...'
                                                                            }
                                                                        />
                                                                    </div>
                                                                </div>
                                                            )}

                                                            <div className="flex flex-wrap items-center gap-3">
                                                                <button
                                                                    type="button"
                                                                    disabled={isTestingMidtrans}
                                                                    onClick={async () => {
                                                                        setIsTestingMidtrans(true);
                                                                        setMidtransTestResult(null);
                                                                        try {
                                                                            const res = await api.post('/payments/midtrans/test', {
                                                                                midtransAccountMode: formData.midtransAccountMode,
                                                                                midtransMode: formData.midtransMode,
                                                                                midtransServerKey: formData.midtransServerKey
                                                                            });
                                                                            setMidtransTestResult({ ok: true, text: res.data?.message || 'Koneksi Midtrans berhasil!' });
                                                                        } catch (err: any) {
                                                                            setMidtransTestResult({
                                                                                ok: false,
                                                                                text: err?.response?.data?.error || 'Gagal menguji koneksi Midtrans.'
                                                                            });
                                                                        } finally {
                                                                            setIsTestingMidtrans(false);
                                                                        }
                                                                    }}
                                                                    className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition-colors"
                                                                >
                                                                    {isTestingMidtrans ? 'Menguji Koneksi...' : '🔌 Tes Koneksi Midtrans'}
                                                                </button>
                                                                {midtransTestResult && (
                                                                    <span className={`text-xs font-bold ${midtransTestResult.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                                                                        {midtransTestResult.ok ? '✓ ' : '✗ '}{midtransTestResult.text}
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <div className="p-3 bg-white border border-slate-200 rounded-xl">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <div className="min-w-0 overflow-x-auto">
                                                                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block">Payment Notification URL (Webhook Midtrans)</span>
                                                                        <span className="text-xs font-mono font-bold text-slate-700 select-all whitespace-nowrap">https://api.aivola.id/api/payments/midtrans/webhook</span>
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            navigator.clipboard.writeText('https://api.aivola.id/api/payments/midtrans/webhook');
                                                                            alert('URL Webhook Midtrans berhasil disalin!');
                                                                        }}
                                                                        className="px-3 py-1.5 shrink-0 text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                                                                    >
                                                                        Salin URL
                                                                    </button>
                                                                </div>
                                                                <p className="text-[10px] text-slate-400 mt-2">
                                                                    Paste URL ini 1 kali di <b>Dashboard Midtrans Aivola &gt; Settings &gt; Configuration &gt; Payment Notification URL</b>.
                                                                </p>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* MODE QRIS STATIS */}
                                            {formData.paymentGateway === 'STATIC' && (
                                                <div className="p-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-700 text-xs">
                                                    <b>📷 Mode QRIS Statis / Manual aktif.</b> Pelanggan Aivola GO akan melihat gambar QRIS statis &amp; daftar rekening bank perusahaan Anda, dan kasir memverifikasi pembayaran secara manual.
                                                </div>
                                            )}
                                        </div>
                                    </>
                                )}

                                <div className="pt-8 border-t border-slate-100">
                                    <div className="flex items-center gap-2 mb-6">
                                        <div className="h-6 w-1 bg-rose-500 rounded-full"></div>

                                        <h3 className="text-sm font-extrabold text-slate-800 tracking-tight uppercase tracking-widest">Sistem Kasir (POS)</h3>
                                    </div>
                                    <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            <div className="h-12 w-12 bg-rose-100 rounded-xl flex items-center justify-center text-rose-600 shadow-sm border border-rose-200">
                                                <Shield className="h-6 w-6" />
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-slate-800">Blind Closing (Tutup Kasir Buta)</h4>
                                                <p className="text-xs text-slate-500 max-w-sm mt-0.5">Sembunyikan target uang dari kasir saat tutup shift. Kasir wajib hitung manual tanpa tahu nominal sistem.</p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, posBlindClosing: !formData.posBlindClosing })}
                                            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-all focus:outline-none ${formData.posBlindClosing ? 'bg-rose-500' : 'bg-slate-300'}`}
                                        >
                                            <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${formData.posBlindClosing ? 'translate-x-6' : 'translate-x-1'}`} />
                                        </button>
                                    </div>
                                    <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 mt-4 flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            <div className="h-12 w-12 bg-amber-100 rounded-xl flex items-center justify-center text-amber-600 shadow-sm border border-amber-200">
                                                <span className="font-black text-base">KDS</span>
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-slate-800">Kitchen Display System (KDS) & Layar Antrean (OSD)</h4>
                                                <p className="text-xs text-slate-500 max-w-sm mt-0.5">Aktifkan monitor pesanan dapur (KDS) dan layar panggilan antrean. Secara default dimatikan untuk menghemat resource sistem.</p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, kdsEnabled: !formData.kdsEnabled })}
                                            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-all focus:outline-none ${formData.kdsEnabled ? 'bg-amber-500' : 'bg-slate-300'}`}
                                        >
                                            <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${formData.kdsEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
                                        </button>
                                    </div>
                                    <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 mt-4 flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            <div className="h-12 w-12 bg-emerald-100 rounded-xl flex items-center justify-center text-emerald-600 shadow-sm border border-emerald-200">
                                                <span className="font-black text-xl">%</span>
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-slate-800">Pajak Transaksi Kasir (Global Tax)</h4>
                                                <p className="text-xs text-slate-500 max-w-sm mt-0.5">Semua transaksi kasir akan otomatis ditambahkan pajak sebesar persentase ini. Isi 0 jika tanpa pajak.</p>
                                            </div>
                                        </div>
                                        <div className="relative w-24">
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={formData.globalTaxRate}
                                                onChange={e => setFormData({ ...formData, globalTaxRate: parseFloat(e.target.value) || 0 })}
                                                className="w-full rounded-xl border border-slate-200 py-3 pl-4 pr-8 text-sm font-bold text-slate-700 transition-all focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none text-center"
                                            />
                                            <span className="absolute right-3 top-3.5 text-slate-400 font-bold">%</span>
                                        </div>
                                    </div>

                                    {/* PENGATURAN REKENING METODE PEMBAYARAN KASIR (POS) */}
                                    <div className="mt-8 pt-6 border-t border-slate-200/80">
                                        <div className="flex items-center gap-2 mb-2">
                                            <div className="h-5 w-1.5 bg-blue-600 rounded-full"></div>
                                            <h4 className="text-sm font-black text-slate-800 uppercase tracking-widest">Pengaturan Rekening Pembayaran Kasir (POS)</h4>
                                        </div>
                                        <p className="text-xs text-slate-500 mb-5 leading-relaxed">
                                            Pilih rekening kas atau bank tujuan default saat kasir menyelesaikan penjualan di aplikasi POS Kasir. Saat kasir memilih metode pembayaran (Tunai, QRIS, Transfer, atau EDC), dana transaksi otomatis diarahkan ke rekening yang Anda tentukan di bawah.
                                        </p>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            {/* Tunai Kasir */}
                                            <div className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-emerald-300 transition-all space-y-2.5 shadow-sm">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-base shadow-sm">💵</div>
                                                    <div>
                                                        <h5 className="text-xs font-black text-slate-800 uppercase tracking-wide">Kas Tunai Kasir</h5>
                                                        <p className="text-[11px] text-slate-400">Penerimaan Uang Tunai / Laci Kasir</p>
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Rekening Tujuan Tunai</label>
                                                    <select
                                                        value={formData.posCashAccountId || ''}
                                                        onChange={(e) => setFormData({ ...formData, posCashAccountId: e.target.value })}
                                                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 bg-white font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                                    >
                                                        <option value="">Otomatis (Kasir / Akun Kas Pertama)</option>
                                                        {accounts.map(acc => (
                                                            <option key={acc.id} value={acc.id}>
                                                                {acc.name} ({acc.type === 'CASH' ? 'Kas' : 'Bank'})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            {/* QRIS Kasir */}
                                            <div className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-orange-300 transition-all space-y-2.5 shadow-sm">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-9 w-9 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-base shadow-sm">📱</div>
                                                    <div>
                                                        <h5 className="text-xs font-black text-slate-800 uppercase tracking-wide">QRIS Kasir</h5>
                                                        <p className="text-[11px] text-slate-400">Penerimaan Scan QRIS di Meja Kasir</p>
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Rekening Tujuan QRIS</label>
                                                    <select
                                                        value={formData.posQrisAccountId || ''}
                                                        onChange={(e) => setFormData({ ...formData, posQrisAccountId: e.target.value })}
                                                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 bg-white font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                                    >
                                                        <option value="">Otomatis (Akun QRIS / Bank Pertama)</option>
                                                        {accounts.map(acc => (
                                                            <option key={acc.id} value={acc.id}>
                                                                {acc.name} ({acc.type === 'CASH' ? 'Kas' : 'Bank'})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            {/* Transfer Bank Kasir */}
                                            <div className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-blue-300 transition-all space-y-2.5 shadow-sm">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-9 w-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-base shadow-sm">🏦</div>
                                                    <div>
                                                        <h5 className="text-xs font-black text-slate-800 uppercase tracking-wide">Transfer Bank Kasir</h5>
                                                        <p className="text-[11px] text-slate-400">Penerimaan Transfer Bank Langsung</p>
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Rekening Tujuan Transfer</label>
                                                    <select
                                                        value={formData.posTransferAccountId || ''}
                                                        onChange={(e) => setFormData({ ...formData, posTransferAccountId: e.target.value })}
                                                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 bg-white font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                                    >
                                                        <option value="">Otomatis (Akun Bank Pertama)</option>
                                                        {accounts.map(acc => (
                                                            <option key={acc.id} value={acc.id}>
                                                                {acc.name} ({acc.type === 'CASH' ? 'Kas' : 'Bank'})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            {/* EDC Kasir */}
                                            <div className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-purple-300 transition-all space-y-2.5 shadow-sm">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-9 w-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-base shadow-sm">💳</div>
                                                    <div>
                                                        <h5 className="text-xs font-black text-slate-800 uppercase tracking-wide">Mesin EDC / Kartu</h5>
                                                        <p className="text-[11px] text-slate-400">Penerimaan Kartu Debit / Kredit</p>
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Rekening Tujuan Mesin EDC</label>
                                                    <select
                                                        value={formData.posEdcAccountId || ''}
                                                        onChange={(e) => setFormData({ ...formData, posEdcAccountId: e.target.value })}
                                                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 bg-white font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                                    >
                                                        <option value="">Otomatis (Akun Bank Pertama)</option>
                                                        {accounts.map(acc => (
                                                            <option key={acc.id} value={acc.id}>
                                                                {acc.name} ({acc.type === 'CASH' ? 'Kas' : 'Bank'})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="pt-8 flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={isSaving}
                                        className="group relative flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-8 py-3.5 rounded-xl text-sm font-black shadow-xl shadow-blue-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:translate-y-0 overflow-hidden"
                                    >
                                        <div className="absolute inset-0 bg-white/10 translate-y-full group-hover:translate-y-0 transition-transform duration-300"></div>
                                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                                        SIMPAN IDENTITAS BISNIS
                                    </button>
                                </div>
                            </div>
                        </form>

                        {/* Payroll Settings Section - Revamped */}
                        <div className="bg-slate-900 rounded-2xl border border-slate-800 shadow-2xl overflow-hidden group">
                            <div className="px-8 py-5 bg-slate-800/50 border-b border-slate-800 flex items-center justify-between">
                                <h2 className="font-extrabold text-white tracking-tight text-lg">Konfigurasi & Aturan Payroll</h2>
                                <div className="h-2 w-2 rounded-full bg-blue-500 animate-pulse"></div>
                            </div>
                            <form onSubmit={handleSavePayroll} className="p-8 space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Denda Telat (Harian)</label>
                                        <div className="relative">
                                            <span className="absolute left-4 top-3.5 text-blue-400 font-black text-sm">Rp</span>
                                            <input
                                                required
                                                type="number"
                                                value={payrollData.lateDeductionRate}
                                                onChange={e => setPayrollData({ ...payrollData, lateDeductionRate: e.target.value })}
                                                className="w-full rounded-xl bg-slate-800 border border-slate-700 py-3.5 pl-12 pr-4 text-sm font-black text-white focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                                placeholder="50000"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Tipe Potongan Mangkir</label>
                                        <select
                                            value={payrollData.absenceDeductionType}
                                            onChange={e => setPayrollData({ ...payrollData, absenceDeductionType: e.target.value })}
                                            className="w-full rounded-xl bg-slate-800 border border-slate-700 py-3.5 px-4 text-sm font-black text-white focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all appearance-none cursor-pointer"
                                        >
                                            <option value="PRO_RATA">🚀 PROPORSIONAL (GAJI/HARI)</option>
                                            <option value="FIXED_AMOUNT">💰 NOMINAL TETAP PER HARI</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Hari Kerja Per Bulan (Standard)</label>
                                        <div className="relative">
                                            <input
                                                required
                                                type="number"
                                                value={payrollData.workDaysPerMonth}
                                                onChange={e => setPayrollData({ ...payrollData, workDaysPerMonth: e.target.value })}
                                                className="w-full rounded-xl bg-slate-800 border border-slate-700 py-3.5 px-4 text-sm font-black text-white focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                                placeholder="25"
                                            />
                                            <span className="absolute right-4 top-3.5 text-slate-500 font-bold text-xs uppercase">Hari</span>
                                        </div>
                                        <p className="mt-1.5 text-[10px] text-slate-500 italic">Digunakan untuk menghitung gaji harian (Gaji Pokok / Hari Kerja).</p>
                                    </div>

                                    <div>
                                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Toleransi Telat (Grace Period)</label>
                                        <div className="relative">
                                            <input
                                                required
                                                type="number"
                                                value={payrollData.lateGracePeriod}
                                                onChange={e => setPayrollData({ ...payrollData, lateGracePeriod: e.target.value })}
                                                className="w-full rounded-xl bg-slate-800 border border-slate-700 py-3.5 px-4 text-sm font-black text-white focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                                placeholder="0"
                                            />
                                            <span className="absolute right-4 top-3.5 text-slate-500 font-bold text-xs uppercase">Menit</span>
                                        </div>
                                        <p className="mt-1.5 text-[10px] text-slate-500 italic">Karyawan tidak dianggap telat jika masuk dalam rentang menit ini.</p>
                                    </div>

                                    <div>
                                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Mode Uang Makan</label>
                                        <select
                                            value={payrollData.mealAllowanceType}
                                            onChange={e => setPayrollData({ ...payrollData, mealAllowanceType: e.target.value })}
                                            className="w-full rounded-xl bg-slate-800 border border-slate-700 py-3.5 px-4 text-sm font-black text-white focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all appearance-none cursor-pointer"
                                        >
                                            <option value="MONTHLY">📅 BULANAN (FLAT PER BULAN)</option>
                                            <option value="DAILY">📆 HARIAN (TARIF × HARI HADIR)</option>
                                        </select>
                                        <p className="mt-1.5 text-[10px] text-slate-500 italic">Mode Harian mengalikan tarif uang makan karyawan dengan jumlah hari hadir (dan Hari Kerja Standar di Proyeksi Labor Cost).</p>
                                    </div>

                                    <div>
                                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Mode Uang Transport</label>
                                        <select
                                            value={payrollData.transportAllowanceType}
                                            onChange={e => setPayrollData({ ...payrollData, transportAllowanceType: e.target.value })}
                                            className="w-full rounded-xl bg-slate-800 border border-slate-700 py-3.5 px-4 text-sm font-black text-white focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all appearance-none cursor-pointer"
                                        >
                                            <option value="MONTHLY">📅 BULANAN (FLAT PER BULAN)</option>
                                            <option value="DAILY">📆 HARIAN (TARIF × HARI HADIR)</option>
                                        </select>
                                        <p className="mt-1.5 text-[10px] text-slate-500 italic">Mode Harian mengalikan tarif transport karyawan dengan jumlah hari hadir (tidak masuk = tidak dapat transport hari itu).</p>
                                    </div>
                                </div>

                                <div className="flex justify-end pt-4">
                                    <button
                                        type="submit"
                                        disabled={isSavingPayroll}
                                        className="bg-white hover:bg-slate-100 text-slate-900 px-6 py-3 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95 disabled:opacity-50"
                                    >
                                        {isSavingPayroll ? <Loader2 className="h-3 w-3 animate-spin text-slate-900" /> : <Save className="h-3 w-3" />}
                                        <span className="ml-2">UPDATE ATURAN PAYROLL</span>
                                    </button>
                                </div>
                            </form>
                        </div>


                        {/* Integration Section */}
                        <div className="bg-gradient-to-br from-indigo-600 to-blue-700 rounded-2xl p-1 shadow-2xl shadow-blue-500/20">
                            <div className="bg-slate-900 rounded-[14px] p-8">
                                <div className="flex items-start justify-between mb-8">
                                    <div>
                                        <h2 className="text-white font-extrabold text-xl tracking-tight">Kunci Integrasi Metrik</h2>
                                        <p className="text-blue-100/60 text-xs mt-1 font-medium italic">Rahasia. Hubungkan HRIS dengan sistem POS/Kasir eksternal.</p>
                                    </div>
                                    <div className="bg-blue-500/20 p-2.5 rounded-xl border border-blue-500/30">
                                        <span className="text-xl">🛠️</span>
                                    </div>
                                </div>

                                {company?.isApiEnabled ? (
                                    <div className="space-y-4">
                                        {company?.integrationApiKey ? (
                                            <div className="bg-slate-800/50 rounded-xl border border-slate-700/50 p-2 flex items-center group">
                                                <input
                                                    type="text"
                                                    readOnly
                                                    value={company?.integrationApiKey || 'API Key belum dibuat...'}
                                                    className="flex-grow bg-transparent px-4 py-3 text-sm font-mono font-bold text-blue-400 outline-none"
                                                />
                                                <button
                                                    onClick={handleCopyApiKey}
                                                    className="bg-slate-700 hover:bg-slate-600 text-white px-4 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors mr-2 shadow-lg"
                                                >
                                                    Copy
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="bg-blue-600/10 border border-blue-600/20 rounded-xl p-6 text-center mb-4">
                                                <p className="text-blue-400 text-xs font-bold mb-3 uppercase tracking-wider">🎉 Akses Telah Disetujui!</p>
                                                <p className="text-slate-400 text-[10px] mb-4">Akses API Anda sudah aktif. Silakan buat kunci rahasia pertama Anda untuk mulai integrasi.</p>
                                                <button
                                                    onClick={handleGenerateApiKey}
                                                    className="w-full bg-blue-600 hover:bg-blue-500 text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
                                                >
                                                    Generate Kunci API Pertama
                                                </button>
                                            </div>
                                        )}
                                        {company?.integrationApiKey && (
                                            <button
                                                onClick={handleGenerateApiKey}
                                                className="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 py-3.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all border border-slate-700"
                                            >
                                                Generate Ulang Kunci Rahasia
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="text-center py-4">
                                        {apiReqStatus?.status === 'PENDING' ? (
                                            <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-6 text-center">
                                                <div className="h-12 w-12 bg-amber-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                                                    <Loader2 className="h-6 w-6 text-amber-500 animate-spin" />
                                                </div>
                                                <h3 className="text-amber-500 font-black text-sm uppercase tracking-widest">Menunggu Approval</h3>
                                                <p className="text-slate-400 text-xs mt-2">Permintaan Anda sedang ditinjau oleh Admin Aivola. Kami akan menghubungi Anda segera.</p>
                                            </div>
                                        ) : (
                                            <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-8">
                                                <p className="text-slate-400 text-sm mb-6 font-medium">Buka akses API untuk menghubungkan Aivola dengan aplikasi eksternal (Pabrik, POS, IoT).</p>
                                                <button
                                                    onClick={handleRequestApi}
                                                    disabled={isRequestingApi}
                                                    className="w-full bg-blue-600 hover:bg-blue-500 text-white py-4 rounded-xl text-xs font-black uppercase tracking-widest transition-all shadow-xl shadow-blue-600/30 active:scale-[0.98] flex items-center justify-center gap-3"
                                                >
                                                    {isRequestingApi ? <Loader2 className="h-4 w-4 animate-spin" /> : "🚀 Request Akses Integrasi"}
                                                </button>
                                                <p className="text-[10px] text-slate-500 mt-4 italic">* Layanan ini mungkin memerlukan biaya tambahan sesuai paket langganan.</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </DashboardLayout>
    );
}
