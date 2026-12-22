'use client';

import { useEffect, useState } from 'react';
import DashboardLayout from "@/components/layout/DashboardLayout";
import api from '@/lib/api';
import { FileSpreadsheet, Download, Calendar, User, Clock, Search, Smile, Meh, Frown, AlertCircle, TrendingUp, ShieldCheck, ShieldAlert, Shield, Printer, X, Plus, Pencil, Trash2, UserX, CheckCircle2 } from 'lucide-react';
import * as XLSX from 'xlsx';

interface Attendance {
    id: number;
    userId: number;
    clockIn: string;
    clockOut: string | null;
    lat: number | null;
    lng: number | null;
    clockOutLat: number | null;
    clockOutLng: number | null;
    user: {
        name: string;
        email: string;
    };
    photoUrl: string | null;
    clockOutPhotoUrl: string | null;
    mood: string | null;
    moodScore: number | null;
    faceSimilarityScore: number | null;
    isFaceVerified: boolean;
    fraudScore: number | null;
    isSuspicious: boolean;
    deviceId: string | null;
    status: 'PRESENT' | 'LATE' | 'ABSENT' | 'LEAVE' | 'SICK';
    lateMinutes: number | null;
    earlyCheckOutMinutes: number | null;
    isLeave?: boolean;
    leaveRequestId?: number;
    leaveStartDate?: string;
    leaveEndDate?: string;
    leaveType?: string;
    leaveReason?: string;
}

interface EmployeeSummary {
    id: number;
    name: string;
    email: string;
    role?: string;
    division?: string | null;
    jobTitle?: string | null;
    isActive?: boolean;
    isAttendanceExempt?: boolean;
    includeInPayroll?: boolean;
    branch?: { id: number; name: string } | null;
    shift?: { id: number; name?: string; startTime?: string; endTime?: string } | null;
}

export default function AttendancePage() {
    const [attendances, setAttendances] = useState<Attendance[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedPhoto, setSelectedPhoto] = useState<{ url: string, title: string } | null>(null);
    const [selectedDate, setSelectedDate] = useState<string>(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()));
    const [exportStartDate, setExportStartDate] = useState<string>(() => {
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
        return `${today.substring(0, 7)}-01`;
    });
    const [exportEndDate, setExportEndDate] = useState<string>(() =>
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
    );
    const [isExportingRange, setIsExportingRange] = useState(false);
    const [isExportingDaily, setIsExportingDaily] = useState(false);
    const [activeTab, setActiveTab] = useState<'RECORDED' | 'NOT_CLOCKED_IN'>('RECORDED');

    // Manual / Edit Attendance Modal State
    const [employees, setEmployees] = useState<EmployeeSummary[]>([]);
    const [isLoadingEmployees, setIsLoadingEmployees] = useState(true);
    const [employeesError, setEmployeesError] = useState('');
    const [isManualModalOpen, setIsManualModalOpen] = useState(false);
    const [editingAttendance, setEditingAttendance] = useState<Attendance | null>(null);
    const [isSubmittingManual, setIsSubmittingManual] = useState(false);
    const [manualForm, setManualForm] = useState({
        userId: '',
        date: '',
        endDate: '',
        clockInTime: '08:00',
        clockOutTime: '17:00',
        status: 'PRESENT' as 'PRESENT' | 'LATE' | 'ABSENT' | 'SICK' | 'LEAVE',
        reason: ''
    });

    const getJakartaDateStr = (iso: string) =>
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(iso));

    const getJakartaTimeStr = (iso: string) => {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }).format(new Date(iso));
        return parts.replace('.', ':');
    };

    const normalizeTimeInput = (t?: string | null, fallback = '08:00') => {
        if (!t) return fallback;
        const m = String(t).trim().match(/^(\d{1,2}):(\d{2})/);
        if (!m) return fallback;
        return `${m[1].padStart(2, '0')}:${m[2]}`;
    };

    const fetchEmployees = async () => {
        try {
            setIsLoadingEmployees(true);
            setEmployeesError('');
            const res = await api.get('/users?limit=1000');
            const list = Array.isArray(res.data) ? res.data : (res.data?.users || []);
            list.sort((a: any, b: any) => String(a.name || '').localeCompare(String(b.name || '')));
            setEmployees(list);
        } catch (err) {
            console.error('Gagal memuat daftar karyawan:', err);
            setEmployeesError('Gagal memuat daftar karyawan aktif.');
        } finally {
            setIsLoadingEmployees(false);
        }
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    const openCreateManualModal = (prefillEmp?: EmployeeSummary) => {
        setEditingAttendance(null);
        setManualForm({
            userId: prefillEmp ? String(prefillEmp.id) : '',
            date: selectedDate,
            endDate: selectedDate,
            clockInTime: normalizeTimeInput(prefillEmp?.shift?.startTime, '08:00'),
            clockOutTime: normalizeTimeInput(prefillEmp?.shift?.endTime, '17:00'),
            status: 'PRESENT',
            reason: ''
        });
        setIsManualModalOpen(true);
    };

    const openEditModal = (att: Attendance) => {
        if (att.isLeave || att.status === 'LEAVE' || att.status === 'SICK') return;
        const attDate = getJakartaDateStr(att.clockIn);
        setEditingAttendance(att);
        setManualForm({
            userId: String(att.userId),
            date: attDate,
            endDate: attDate,
            clockInTime: att.status === 'ABSENT' ? '08:00' : getJakartaTimeStr(att.clockIn),
            clockOutTime: att.status === 'ABSENT' ? '' : (att.clockOut ? getJakartaTimeStr(att.clockOut) : ''),
            status: att.status === 'ABSENT' ? 'ABSENT' : (att.status === 'LATE' ? 'LATE' : 'PRESENT'),
            reason: ''
        });
        setIsManualModalOpen(true);
    };

    const handleManualSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmittingManual(true);
        try {
            if (editingAttendance) {
                const isAbsent = manualForm.status === 'ABSENT';
                await api.put(`/attendance/${editingAttendance.id}`, {
                    date: manualForm.date,
                    clockInTime: isAbsent ? null : manualForm.clockInTime,
                    clockOutTime: isAbsent ? null : (manualForm.clockOutTime || null),
                    status: manualForm.status
                });
                alert('Data absensi berhasil diperbarui!');
            } else {
                const isLeaveType = manualForm.status === 'SICK' || manualForm.status === 'LEAVE';
                const isAbsent = manualForm.status === 'ABSENT';
                await api.post('/attendance/manual', {
                    userId: Number(manualForm.userId),
                    date: manualForm.date,
                    endDate: isLeaveType ? (manualForm.endDate || manualForm.date) : undefined,
                    clockInTime: (isLeaveType || isAbsent) ? null : manualForm.clockInTime,
                    clockOutTime: (isLeaveType || isAbsent) ? null : (manualForm.clockOutTime || null),
                    status: manualForm.status,
                    reason: isLeaveType ? manualForm.reason : undefined
                });
                alert(
                    manualForm.status === 'SICK'
                        ? 'Data Sakit berhasil disimpan & disetujui!'
                        : manualForm.status === 'LEAVE'
                            ? 'Data Cuti berhasil disimpan & disetujui!'
                            : manualForm.status === 'ABSENT'
                                ? 'Data Alpa / Tidak Hadir berhasil disimpan!'
                                : 'Absensi manual berhasil disimpan!'
                );
            }
            setIsManualModalOpen(false);
            setEditingAttendance(null);
            if (manualForm.date && manualForm.date !== selectedDate) {
                setSelectedDate(manualForm.date);
            } else {
                fetchAttendances(selectedDate);
            }
        } catch (err: any) {
            alert(err.response?.data?.error || 'Gagal menyimpan absensi.');
        } finally {
            setIsSubmittingManual(false);
        }
    };

    const handleDeleteAttendance = async (att: Attendance) => {
        const isLeaveRow = Boolean(att.isLeave || att.status === 'LEAVE' || att.status === 'SICK');
        if (isLeaveRow) {
            if (!att.leaveRequestId) {
                alert('ID data cuti/sakit tidak ditemukan.');
                return;
            }
            const label = (att.leaveType === 'SICK' || att.status === 'SICK') ? 'Sakit' : 'Cuti';
            const rangeInfo = att.leaveStartDate && att.leaveEndDate && att.leaveStartDate !== att.leaveEndDate
                ? ` (${att.leaveStartDate} s/d ${att.leaveEndDate})`
                : ` pada ${formatDate(att.clockIn)}`;
            if (!confirm(`Hapus data ${label} ${att.user?.name || '-'}${rangeInfo}?`)) return;
            try {
                await api.delete(`/leaves/${att.leaveRequestId}`);
                fetchAttendances(selectedDate);
            } catch (err: any) {
                alert(err.response?.data?.error || 'Gagal menghapus data cuti/sakit.');
            }
            return;
        }

        if (!confirm(`Hapus data absensi ${att.user?.name || '-'} pada ${formatDate(att.clockIn)}?`)) return;
        try {
            await api.delete(`/attendance/${att.id}`);
            fetchAttendances(selectedDate);
        } catch (err: any) {
            alert(err.response?.data?.error || 'Gagal menghapus data absensi.');
        }
    };

    const fetchAttendances = async (date: string) => {
        try {
            setIsLoading(true);
            const response = await api.get(`/attendance?date=${date}&includeLeaves=true`);
            setAttendances(response.data);
        } catch (err) {
            setError('Gagal mengambil data absensi.');
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchAttendances(selectedDate);
    }, [selectedDate]);

    const mapAttendanceToExcelRow = (att: Attendance) => {
        const isLeave = Boolean(att.isLeave || att.status === 'LEAVE' || att.status === 'SICK');
        const isAbsent = att.status === 'ABSENT';
        const noClock = isLeave || isAbsent;
        const statusLabel = isLeave
            ? (att.leaveType === 'SICK' || att.status === 'SICK' ? 'Sakit' : 'Cuti Tahunan')
            : (att.status === 'LATE' ? 'Terlambat' : (isAbsent ? 'Tidak Hadir' : 'Hadir'));

        return {
            'Nama Karyawan': att.user?.name || '-',
            'Email': att.user?.email || '-',
            'Tanggal': new Date(att.clockIn).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' }),
            'Jam Masuk': noClock ? '-' : new Date(att.clockIn).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' }),
            'Jam Keluar': (noClock || !att.clockOut) ? '-' : new Date(att.clockOut).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' }),
            'Mood': noClock ? '-' : (att.mood || '-'),
            'Status Presensi': statusLabel,
            'Keterangan': isLeave ? (att.leaveReason || '-') : (isAbsent ? 'Alpa (Input Manual HR)' : '-'),
            'Menit Terlambat': noClock ? 0 : (att.lateMinutes || 0),
            'Menit Pulang Cepat': noClock ? 0 : (att.earlyCheckOutMinutes || 0),
            'Kecocokan Wajah (%)': (!noClock && att.faceSimilarityScore) ? (att.faceSimilarityScore * 100).toFixed(0) + '%' : '-',
            'ID Perangkat': isLeave ? '-' : (att.deviceId || '-'),
            'Fraud Score': noClock ? 0 : (att.fraudScore || 0),
            'Suspicious': noClock ? 'NO' : (att.isSuspicious ? 'YES' : 'NO'),
            'In Lat': noClock ? '-' : (att.lat || '-'),
            'In Lng': noClock ? '-' : (att.lng || '-'),
            'Out Lat': noClock ? '-' : (att.clockOutLat || '-'),
            'Out Lng': noClock ? '-' : (att.clockOutLng || '-')
        };
    };

    const attendanceExcelColWidths = [
        { wch: 25 }, // Nama Karyawan
        { wch: 25 }, // Email
        { wch: 12 }, // Tanggal
        { wch: 12 }, // Jam Masuk
        { wch: 12 }, // Jam Keluar
        { wch: 10 }, // Mood
        { wch: 15 }, // Status Presensi
        { wch: 28 }, // Keterangan
        { wch: 15 }, // Menit Terlambat
        { wch: 18 }, // Menit Pulang Cepat
        { wch: 20 }, // Kecocokan Wajah
        { wch: 15 }, // ID Perangkat
        { wch: 12 }, // Fraud Score
        { wch: 12 }, // Suspicious
        { wch: 15 }, // In Lat
        { wch: 15 }, // In Lng
        { wch: 15 }, // Out Lat
        { wch: 15 }  // Out Lng
    ];

    const eligibleEmployees = employees.filter(emp =>
        emp.isActive !== false &&
        emp.isAttendanceExempt !== true &&
        emp.includeInPayroll !== false &&
        emp.role !== 'SUPERADMIN' &&
        emp.role !== 'POS_VIEWER' &&
        emp.name !== 'Aivola Owner'
    );
    const recordedUserIdSet = new Set(attendances.map(a => Number(a.userId)));
    const notClockedInEmployees = eligibleEmployees.filter(emp => !recordedUserIdSet.has(Number(emp.id)));
    const recordedEligibleCount = eligibleEmployees.length - notClockedInEmployees.length;

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filteredAttendances = attendances.filter(a =>
        !normalizedQuery ||
        (a.user?.name || '').toLowerCase().includes(normalizedQuery) ||
        (a.user?.email || '').toLowerCase().includes(normalizedQuery)
    );
    const filteredNotClockedIn = notClockedInEmployees.filter(emp =>
        !normalizedQuery ||
        (emp.name || '').toLowerCase().includes(normalizedQuery) ||
        (emp.email || '').toLowerCase().includes(normalizedQuery) ||
        (emp.division || '').toLowerCase().includes(normalizedQuery) ||
        (emp.jobTitle || '').toLowerCase().includes(normalizedQuery) ||
        (emp.branch?.name || '').toLowerCase().includes(normalizedQuery)
    );

    const handleExportExcel = async () => {
        if (isExportingDaily) return;
        try {
            setIsExportingDaily(true);
            const response = await api.get(`/attendance?date=${selectedDate}&includeLeaves=true`);
            const dailyData: Attendance[] = response.data || [];
            const dailyRecordedIds = new Set(dailyData.map(a => Number(a.userId)));
            const dailyNotClockedIn = eligibleEmployees.filter(emp => !dailyRecordedIds.has(Number(emp.id)));

            if (dailyData.length === 0 && dailyNotClockedIn.length === 0) {
                alert('Tidak ada data absensi atau karyawan pada tanggal ini.');
                return;
            }

            dailyData.sort((a, b) => {
                const nameCmp = (a.user?.name || '').toLowerCase().localeCompare((b.user?.name || '').toLowerCase());
                if (nameCmp !== 0) return nameCmp;
                return new Date(a.clockIn).getTime() - new Date(b.clockIn).getTime();
            });

            const fileDate = selectedDate || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
            const displayDate = new Date(`${fileDate}T00:00:00+07:00`).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' });

            const workbook = XLSX.utils.book_new();

            if (dailyData.length > 0) {
                const exportData = dailyData.map(mapAttendanceToExcelRow);
                const worksheet = XLSX.utils.json_to_sheet(exportData);
                worksheet['!cols'] = attendanceExcelColWidths;
                XLSX.utils.book_append_sheet(workbook, worksheet, "Laporan Absensi");
            } else {
                const emptySheet = XLSX.utils.json_to_sheet([{
                    'Nama Karyawan': '-',
                    'Tanggal': displayDate,
                    'Status Presensi': 'Belum ada absensi tercatat'
                }]);
                XLSX.utils.book_append_sheet(workbook, emptySheet, "Laporan Absensi");
            }

            if (dailyNotClockedIn.length > 0) {
                const notClockedInRows = dailyNotClockedIn.map(emp => ({
                    'Nama Karyawan': emp.name || '-',
                    'Email': emp.email || '-',
                    'Tanggal': displayDate,
                    'Divisi': emp.division || '-',
                    'Jabatan': emp.jobTitle || '-',
                    'Cabang': emp.branch?.name || '-',
                    'Shift': emp.shift?.startTime
                        ? `${emp.shift.name ? `${emp.shift.name} ` : ''}(${emp.shift.startTime}${emp.shift.endTime ? ` - ${emp.shift.endTime}` : ''})`
                        : '-',
                    'Status': 'Belum Absen'
                }));
                const notClockedInSheet = XLSX.utils.json_to_sheet(notClockedInRows);
                notClockedInSheet['!cols'] = [
                    { wch: 25 }, // Nama Karyawan
                    { wch: 25 }, // Email
                    { wch: 12 }, // Tanggal
                    { wch: 18 }, // Divisi
                    { wch: 20 }, // Jabatan
                    { wch: 20 }, // Cabang
                    { wch: 24 }, // Shift
                    { wch: 15 }  // Status
                ];
                XLSX.utils.book_append_sheet(workbook, notClockedInSheet, "Belum Absen");
            }

            XLSX.writeFile(workbook, `Laporan_Absensi_${fileDate}.xlsx`);
        } catch (err) {
            console.error(err);
            alert('Gagal mengekspor data harian.');
        } finally {
            setIsExportingDaily(false);
        }
    };

    const handleExportRange = async () => {
        if (!exportStartDate || !exportEndDate || isExportingRange || isLoadingEmployees) return;
        if (exportStartDate > exportEndDate) {
            alert('Tanggal mulai tidak boleh lebih besar dari tanggal selesai.');
            return;
        }
        try {
            setIsExportingRange(true);
            const response = await api.get(`/attendance?startDate=${exportStartDate}&endDate=${exportEndDate}&includeLeaves=true`);
            const rangeData: Attendance[] = response.data || [];

            // Bangun daftar tanggal kalender lengkap dari exportStartDate s/d exportEndDate (WIB)
            const [sy, sm, sd] = exportStartDate.split('-').map(Number);
            const [ey, em, ed] = exportEndDate.split('-').map(Number);
            const endUtc = Date.UTC(ey, em - 1, ed);
            const dateList: { dateStr: string; displayDate: string }[] = [];
            for (let cur = Date.UTC(sy, sm - 1, sd); cur <= endUtc; cur += 24 * 60 * 60 * 1000) {
                const dt = new Date(cur);
                const dateStr = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
                const displayDate = new Date(`${dateStr}T00:00:00+07:00`).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' });
                dateList.push({ dateStr, displayDate });
            }

            // Gabungkan seluruh karyawan wajib absen + karyawan mana pun yang punya log di periode ini (mis. resign/exempt)
            const empMap = new Map<number, EmployeeSummary>();
            for (const emp of eligibleEmployees) {
                empMap.set(Number(emp.id), emp);
            }
            for (const att of rangeData) {
                const uid = Number(att.userId);
                if (!empMap.has(uid)) {
                    const fromAll = employees.find(e => Number(e.id) === uid);
                    empMap.set(uid, fromAll || {
                        id: uid,
                        name: att.user?.name || '-',
                        email: att.user?.email || '-'
                    });
                }
            }

            const sortedEmployees = Array.from(empMap.values()).sort((a, b) => {
                const nameCmp = (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
                if (nameCmp !== 0) return nameCmp;
                return Number(a.id) - Number(b.id);
            });

            if (sortedEmployees.length === 0 || dateList.length === 0) {
                alert(`Tidak ada data absensi atau karyawan pada periode ${exportStartDate} s/d ${exportEndDate}.`);
                return;
            }

            // Kelompokkan log per (userId, tanggal WIB)
            const recordsByUserDate = new Map<string, Attendance[]>();
            for (const att of rangeData) {
                const dStr = getJakartaDateStr(att.clockIn);
                const key = `${Number(att.userId)}_${dStr}`;
                const list = recordsByUserDate.get(key);
                if (list) list.push(att);
                else recordsByUserDate.set(key, [att]);
            }
            for (const list of recordsByUserDate.values()) {
                list.sort((a, b) => new Date(a.clockIn).getTime() - new Date(b.clockIn).getTime());
            }

            const exportData: Record<string, any>[] = [];
            const summaryRows: Record<string, any>[] = [];

            for (const emp of sortedEmployees) {
                let hadirTepatWaktu = 0;
                let terlambat = 0;
                let cuti = 0;
                let sakit = 0;
                let alpa = 0;
                let kosong = 0;
                let totalLateMinutes = 0;

                for (const { dateStr, displayDate } of dateList) {
                    const dayRecs = recordsByUserDate.get(`${Number(emp.id)}_${dateStr}`);
                    if (dayRecs && dayRecs.length > 0) {
                        for (const rec of dayRecs) {
                            exportData.push(mapAttendanceToExcelRow(rec));
                        }
                        // Hitung status harian per tanggal agar tidak double-count & 100% konsisten dengan mapAttendanceToExcelRow
                        const isSickRec = (r: Attendance) => Boolean((r.isLeave && r.leaveType === 'SICK') || r.status === 'SICK');
                        const isLeaveOnlyRec = (r: Attendance) => Boolean((r.isLeave && r.leaveType !== 'SICK') || r.status === 'LEAVE');
                        const isAbsentRec = (r: Attendance) => !r.isLeave && r.status === 'ABSENT';
                        const isPresentOrLateRec = (r: Attendance) => !isSickRec(r) && !isLeaveOnlyRec(r) && !isAbsentRec(r);

                        const hasPresentOrLate = dayRecs.some(isPresentOrLateRec);
                        const hasLate = dayRecs.some(r => isPresentOrLateRec(r) && r.status === 'LATE');
                        const hasSick = dayRecs.some(isSickRec);
                        const hasLeave = dayRecs.some(isLeaveOnlyRec);
                        const hasAbsent = dayRecs.some(isAbsentRec);

                        if (hasPresentOrLate) {
                            if (hasLate) terlambat++;
                            else hadirTepatWaktu++;
                            for (const rec of dayRecs) {
                                if (isPresentOrLateRec(rec)) {
                                    totalLateMinutes += Number(rec.lateMinutes || 0);
                                }
                            }
                        } else if (hasSick) {
                            sakit++;
                        } else if (hasLeave) {
                            cuti++;
                        } else if (hasAbsent) {
                            alpa++;
                        }
                    } else {
                        kosong++;
                        exportData.push({
                            'Nama Karyawan': emp.name || '-',
                            'Email': emp.email || '-',
                            'Tanggal': displayDate,
                            'Jam Masuk': '',
                            'Jam Keluar': '',
                            'Mood': '',
                            'Status Presensi': '',
                            'Keterangan': '',
                            'Menit Terlambat': '',
                            'Menit Pulang Cepat': '',
                            'Kecocokan Wajah (%)': '',
                            'ID Perangkat': '',
                            'Fraud Score': '',
                            'Suspicious': '',
                            'In Lat': '',
                            'In Lng': '',
                            'Out Lat': '',
                            'Out Lng': ''
                        });
                    }
                }

                summaryRows.push({
                    'Nama Karyawan': emp.name || '-',
                    'Email': emp.email || '-',
                    'Divisi': emp.division || '-',
                    'Jabatan': emp.jobTitle || '-',
                    'Cabang': emp.branch?.name || '-',
                    'Total Hari Periode': dateList.length,
                    'Hadir Tepat Waktu': hadirTepatWaktu,
                    'Terlambat': terlambat,
                    'Total Masuk': hadirTepatWaktu + terlambat,
                    'Cuti': cuti,
                    'Sakit': sakit,
                    'Tidak Hadir': alpa,
                    'Kosong / Off': kosong,
                    'Total Menit Terlambat': totalLateMinutes
                });
            }

            const worksheet = XLSX.utils.json_to_sheet(exportData);
            worksheet['!cols'] = attendanceExcelColWidths;

            const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
            summarySheet['!cols'] = [
                { wch: 25 }, // Nama Karyawan
                { wch: 25 }, // Email
                { wch: 18 }, // Divisi
                { wch: 20 }, // Jabatan
                { wch: 20 }, // Cabang
                { wch: 18 }, // Total Hari Periode
                { wch: 18 }, // Hadir Tepat Waktu
                { wch: 12 }, // Terlambat
                { wch: 13 }, // Total Masuk
                { wch: 10 }, // Cuti
                { wch: 10 }, // Sakit
                { wch: 13 }, // Tidak Hadir
                { wch: 14 }, // Kosong / Off
                { wch: 22 }  // Total Menit Terlambat
            ];

            const workbook = XLSX.utils.book_new();
            const sheetName = `Absensi_${exportStartDate.slice(2)}_${exportEndDate.slice(2)}`;
            XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
            XLSX.utils.book_append_sheet(workbook, summarySheet, 'Rekap Periode');

            XLSX.writeFile(workbook, `Laporan_Absensi_${exportStartDate}_sd_${exportEndDate}.xlsx`);
        } catch (err: any) {
            console.error(err);
            alert(err?.response?.data?.error || 'Gagal mengekspor data periode.');
        } finally {
            setIsExportingRange(false);
        }
    };

    const formatDate = (dateStr: string) => {
        return new Date(dateStr).toLocaleDateString('id-ID', {
            timeZone: 'Asia/Jakarta',
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    };

    const formatTime = (dateStr: string) => {
        return new Date(dateStr).toLocaleTimeString('id-ID', {
            timeZone: 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const getFullImageUrl = (path: string | null) => {
        if (!path) return '';
        if (path.startsWith('http')) return path; // already a full URL (Supabase)
        
        // Handle potential absolute paths saved in DB by mistake
        let cleanPath = path;
        const uploadsMatch = path.match(/uploads[\\/].*/i);
        if (uploadsMatch) {
            cleanPath = '/' + uploadsMatch[0].replace(/\\/g, '/');
        }

        let backendBase = api.defaults.baseURL || 'https://api.aivola.id/api';
        if (backendBase.endsWith('/api')) backendBase = backendBase.slice(0, -4);
        if (!backendBase) backendBase = 'https://api.aivola.id';
        
        const finalPath = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
        return `${backendBase}${finalPath}`;
    };

    return (
        <DashboardLayout>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                        <FileSpreadsheet className="h-6 w-6 text-green-500" /> Laporan Absensi
                    </h1>
                    <p className="text-sm text-slate-400 mt-1">Rekapitulasi log kehadiran karyawan (GPS & Wajah).</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto sm:justify-end">
                    {/* Date Picker dengan navigasi hari */}
                    <div className="flex items-center gap-1 bg-slate-900/50 border border-slate-700 rounded-lg px-2 py-1.5">
                        <button
                            onClick={() => {
                                const d = new Date(selectedDate);
                                d.setDate(d.getDate() - 1);
                                setSelectedDate(d.toISOString().split('T')[0]);
                            }}
                            className="h-7 w-7 flex items-center justify-center rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition text-lg font-bold"
                            title="Hari Sebelumnya"
                        >‹</button>
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={(e) => setSelectedDate(e.target.value)}
                            className="bg-white text-slate-950 text-sm font-medium focus:outline-none px-2 py-1 rounded cursor-pointer border border-slate-300"
                        />
                        <button
                            onClick={() => {
                                const d = new Date(selectedDate);
                                d.setDate(d.getDate() + 1);
                                setSelectedDate(d.toISOString().split('T')[0]);
                            }}
                            className="h-7 w-7 flex items-center justify-center rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition text-lg font-bold"
                            title="Hari Berikutnya"
                        >›</button>
                        <button
                            onClick={() => setSelectedDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()))}
                            className="ml-1 text-[10px] font-bold uppercase tracking-widest text-indigo-400 hover:text-indigo-300 transition px-2 py-1 rounded-lg hover:bg-indigo-500/10"
                        >Hari ini</button>
                    </div>
                    <div className="relative w-full sm:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                        <input
                            type="text"
                            placeholder="Cari nama atau email..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-slate-300 text-slate-950 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all placeholder:text-slate-400"
                        />
                    </div>
                    <button
                        onClick={() => openCreateManualModal()}
                        className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-500/20"
                    >
                        <Plus className="h-4 w-4" />
                        Absen Manual
                    </button>
                    <button
                        onClick={() => window.print()}
                        className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition"
                    >
                        <Printer className="h-4 w-4" />
                        Cetak Laporan
                    </button>
                    
                    <div className="flex flex-wrap items-center gap-1.5 bg-slate-900/50 border border-slate-700 rounded-lg p-1" title="Pilih rentang tanggal (cut-off payroll) untuk export Excel">
                        <input
                            type="date"
                            value={exportStartDate}
                            onChange={(e) => {
                                const val = e.target.value;
                                setExportStartDate(val);
                                if (val && exportEndDate && val > exportEndDate) {
                                    setExportEndDate(val);
                                }
                            }}
                            aria-label="Tanggal mulai export"
                            className="bg-white text-slate-950 text-xs font-medium focus:outline-none px-2 py-1 rounded cursor-pointer border border-slate-300"
                        />
                        <span className="text-xs font-semibold text-slate-400 px-0.5">s/d</span>
                        <input
                            type="date"
                            value={exportEndDate}
                            onChange={(e) => {
                                const val = e.target.value;
                                setExportEndDate(val);
                                if (val && exportStartDate && val < exportStartDate) {
                                    setExportStartDate(val);
                                }
                            }}
                            aria-label="Tanggal selesai export"
                            className="bg-white text-slate-950 text-xs font-medium focus:outline-none px-2 py-1 rounded cursor-pointer border border-slate-300"
                        />
                        <button
                            onClick={handleExportRange}
                            disabled={isExportingRange || isLoadingEmployees || !exportStartDate || !exportEndDate}
                            className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-sm font-medium text-white hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-wait"
                        >
                            {isExportingRange ? (
                                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
                            ) : (
                                <Download className="h-4 w-4" />
                            )}
                            Export Periode
                        </button>
                    </div>

                    <button
                        onClick={handleExportExcel}
                        disabled={isLoading || isLoadingEmployees || isExportingDaily}
                        className="flex items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isExportingDaily ? (
                            <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
                        ) : (
                            <Download className="h-4 w-4" />
                        )}
                        Export ke Excel
                    </button>
                </div>
            </div>

            <div className="printable-content">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
                {[
                    { label: 'Senang', count: attendances.filter(a => a.mood === 'Senang').length, icon: Smile, color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
                    { label: 'Netral', count: attendances.filter(a => a.mood === 'Netral').length, icon: Meh, color: 'text-indigo-400', bg: 'bg-indigo-500/10', border: 'border-indigo-500/20' },
                    { label: 'Lelah', count: attendances.filter(a => a.mood === 'Lelah').length, icon: Frown, color: 'text-orange-400', bg: 'bg-orange-500/10', border: 'border-orange-500/20' },
                    { label: 'Stres', count: attendances.filter(a => a.mood === 'Stres').length, icon: AlertCircle, color: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/20' },
                ].map((stat, i) => (
                    <div key={i} className={`p-5 rounded-[2rem] border ${stat.border} bg-[#050505]/40 backdrop-blur-xl shadow-2xl flex items-center gap-5 transition-all hover:scale-[1.02] animate-in fade-in slide-in-from-bottom-2 duration-500 delay-${i * 100}`}>
                        <div className={`h-14 w-14 rounded-2xl ${stat.bg} flex items-center justify-center shadow-lg`}>
                            <stat.icon className={`h-7 w-7 ${stat.color}`} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] italic mb-1">{stat.label}</p>
                            <p className="text-2xl font-black text-white italic tracking-tighter">{stat.count}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Tab Switcher: Tercatat vs Belum Absen */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 print:hidden">
                <div className="inline-flex items-center gap-1.5 p-1 bg-slate-900/70 border border-slate-700 rounded-2xl w-fit">
                    <button
                        type="button"
                        onClick={() => setActiveTab('RECORDED')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                            activeTab === 'RECORDED'
                                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20'
                                : 'text-slate-400 hover:text-white'
                        }`}
                    >
                        <CheckCircle2 className="h-4 w-4" />
                        Tercatat
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            activeTab === 'RECORDED' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
                        }`}>
                            {attendances.length}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('NOT_CLOCKED_IN')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                            activeTab === 'NOT_CLOCKED_IN'
                                ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                                : 'text-slate-400 hover:text-white'
                        }`}
                    >
                        <UserX className="h-4 w-4" />
                        Belum Absen
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            activeTab === 'NOT_CLOCKED_IN'
                                ? 'bg-slate-950/20 text-slate-950'
                                : employeesError
                                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                    : notClockedInEmployees.length > 0
                                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                        : 'bg-emerald-500/20 text-emerald-300'
                        }`}>
                            {isLoadingEmployees ? '...' : employeesError ? '!' : notClockedInEmployees.length}
                        </span>
                    </button>
                </div>

                {!isLoadingEmployees && !employeesError && eligibleEmployees.length > 0 && (
                    <div className="text-[11px] font-bold text-slate-400 flex flex-wrap items-center gap-2">
                        <span>Wajib Absen: <strong className="text-white">{eligibleEmployees.length}</strong></span>
                        <span className="text-slate-700">•</span>
                        <span>Tercatat: <strong className="text-emerald-400">{recordedEligibleCount}</strong></span>
                        <span className="text-slate-700">•</span>
                        <span>Belum: <strong className={notClockedInEmployees.length > 0 ? 'text-amber-400' : 'text-emerald-400'}>{notClockedInEmployees.length}</strong></span>
                    </div>
                )}
            </div>

            <div className="bg-slate-900/50 rounded-[32px] border border-slate-700 overflow-hidden shadow-sm backdrop-blur-xl">
                {activeTab === 'NOT_CLOCKED_IN' ? (
                    (isLoading || isLoadingEmployees) ? (
                        <div className="flex h-64 items-center justify-center">
                            <div className="h-8 w-8 animate-spin rounded-full border-4 border-amber-500 border-t-transparent"></div>
                        </div>
                    ) : (error || employeesError) ? (
                        <div className="flex h-64 flex-col items-center justify-center p-6 text-center text-red-400 gap-3">
                            <p className="text-lg font-black uppercase italic tracking-tighter">Terjadi Kesalahan</p>
                            <p className="text-xs font-bold uppercase tracking-widest opacity-80">{employeesError || error}</p>
                            {employeesError && (
                                <button
                                    type="button"
                                    onClick={fetchEmployees}
                                    className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
                                >
                                    Coba Lagi
                                </button>
                            )}
                        </div>
                    ) : eligibleEmployees.length === 0 ? (
                        <div className="flex h-64 flex-col items-center justify-center p-6 text-center">
                            <User className="h-12 w-12 text-slate-700 mb-3" />
                            <p className="text-lg font-black italic tracking-tighter text-slate-300 uppercase mb-1">Belum Ada Karyawan Wajib Absen</p>
                            <p className="text-xs font-medium text-slate-500">Tidak ditemukan karyawan aktif yang wajib melakukan absensi.</p>
                        </div>
                    ) : filteredNotClockedIn.length === 0 ? (
                        <div className="flex h-64 flex-col items-center justify-center p-6 text-center">
                            {notClockedInEmployees.length === 0 ? (
                                <>
                                    <CheckCircle2 className="h-12 w-12 text-emerald-400 mb-3" />
                                    <p className="text-lg font-black italic tracking-tighter text-emerald-300 uppercase mb-1">Semua Karyawan Sudah Tercatat</p>
                                    <p className="text-xs font-medium text-slate-400">Seluruh karyawan wajib absen sudah memiliki log kehadiran, cuti, sakit, atau alpa pada tanggal ini.</p>
                                </>
                            ) : (
                                <>
                                    <Search className="h-12 w-12 text-slate-800 mb-4" />
                                    <p className="text-xl font-black italic tracking-tighter text-slate-300 uppercase mb-1">Tidak ada hasil ditemukan</p>
                                    <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Tidak ada karyawan belum absen yang cocok dengan &quot;{searchQuery}&quot;</p>
                                </>
                            )}
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-[#050505] border-b border-slate-800 text-slate-500 uppercase text-[10px] font-black tracking-[0.2em]">
                                    <tr>
                                        <th className="px-6 py-5">Karyawan</th>
                                        <th className="px-4 py-5">Divisi / Jabatan</th>
                                        <th className="px-4 py-5">Cabang</th>
                                        <th className="px-4 py-5">Jadwal Shift</th>
                                        <th className="px-4 py-5 text-center">Status</th>
                                        <th className="px-6 py-5 text-center print:hidden">Aksi Cepat</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800 transition-all">
                                    {filteredNotClockedIn.map((emp) => (
                                        <tr key={emp.id} className="hover:bg-slate-800/50 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="flex flex-col">
                                                    <span className="font-black italic text-white uppercase tracking-tighter text-xs">{emp.name || '-'}</span>
                                                    <span className="text-[10px] text-slate-400 font-medium">{emp.email || '-'}</span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4">
                                                <div className="flex flex-col">
                                                    <span className="text-xs font-bold text-slate-200">{emp.division || '-'}</span>
                                                    <span className="text-[10px] text-slate-500">{emp.jobTitle || '-'}</span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4 text-xs font-semibold text-slate-300">
                                                {emp.branch?.name || '-'}
                                            </td>
                                            <td className="px-4 py-4">
                                                {emp.shift?.startTime ? (
                                                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2.5 py-1 rounded-lg">
                                                        <Clock className="h-3.5 w-3.5" />
                                                        <span>{emp.shift.name ? `${emp.shift.name} • ` : ''}{emp.shift.startTime}{emp.shift.endTime ? ` - ${emp.shift.endTime}` : ''}</span>
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-slate-500">-</span>
                                                )}
                                            </td>
                                            <td className="px-4 py-4 text-center">
                                                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                                    Belum Absen
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-center print:hidden">
                                                <button
                                                    type="button"
                                                    onClick={() => openCreateManualModal(emp)}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-bold transition-all"
                                                    title="Input Hadir / Alpa / Sakit / Cuti untuk karyawan ini"
                                                >
                                                    <Plus className="h-3.5 w-3.5" />
                                                    Input Manual
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )
                ) : isLoading ? (
                    <div className="flex h-64 items-center justify-center">
                        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent"></div>
                    </div>
                ) : error ? (
                    <div className="flex h-64 flex-col items-center justify-center p-6 text-center text-red-500">
                        <p className="text-lg font-black uppercase italic tracking-tighter mb-2">Terjadi Kesalahan</p>
                        <p className="text-xs font-bold uppercase tracking-widest opacity-70">{error}</p>
                    </div>
                ) : filteredAttendances.length === 0 ? (
                    <div className="flex h-64 flex-col items-center justify-center p-6 text-center">
                        <Search className="h-12 w-12 text-slate-800 mb-4" />
                        <p className="text-xl font-black italic tracking-tighter text-slate-300 uppercase mb-1">Tidak ada hasil ditemukan</p>
                        <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">
                            {searchQuery ? `Tidak ada data absensi yang cocok dengan "${searchQuery}"` : 'Belum ada data absensi tercatat pada tanggal ini.'}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-[#050505] border-b border-slate-800 text-slate-500 uppercase text-[10px] font-black tracking-[0.2em]">
                                <tr>
                                    <th className="px-4 py-5">Karyawan</th>
                                    <th className="px-2 py-5 text-center">Verifikasi</th>
                                    <th className="px-2 py-5 text-center">Perangkat</th>
                                    <th className="px-4 py-5 text-nowrap">Tanggal</th>
                                    <th className="px-2 py-5 text-center">Foto In</th>
                                    <th className="px-2 py-5 text-center">Foto Out</th>
                                    <th className="px-4 py-5 text-center">Clock-In</th>
                                    <th className="px-4 py-5 text-center">Clock-Out</th>
                                    <th className="px-4 py-5 text-center">Mood</th>
                                    <th className="px-4 py-5 text-center">Status</th>
                                    <th className="px-4 py-5 text-center print:hidden">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800 transition-all">
                                {filteredAttendances.map((att) => {
                                    const isLeaveRow = Boolean(att.isLeave || att.status === 'LEAVE' || att.status === 'SICK');
                                    const isAbsentRow = att.status === 'ABSENT';
                                    const isSickRow = isLeaveRow && (att.leaveType === 'SICK' || att.status === 'SICK');
                                    return (
                                    <tr key={att.id} className="hover:bg-slate-800/50 transition-colors group">
                                        <td className="px-4 py-5">
                                            <div className="flex flex-col">
                                                <span className="font-black italic text-white uppercase tracking-tighter text-xs">{att.user?.name || '-'}</span>
                                                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-widest leading-none">{att.user?.email || '-'}</span>
                                            </div>
                                        </td>
                                        <td className="px-2 py-4 text-center">
                                            {att.faceSimilarityScore !== null ? (
                                                <div className="flex flex-col items-center gap-0.5">
                                                    {att.isFaceVerified ? (
                                                        <span className="inline-flex items-center gap-0.5 text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full text-[8px] font-black border border-green-100">
                                                            <ShieldCheck className="h-2.5 w-2.5" /> OK
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-0.5 text-red-600 bg-red-50 px-1.5 py-0.5 rounded-full text-[8px] font-black border border-red-100">
                                                            <ShieldAlert className="h-2.5 w-2.5" /> FAIL
                                                        </span>
                                                    )}
                                                    <span className="text-[8px] text-slate-500 font-bold">{(att.faceSimilarityScore * 100).toFixed(0)}%</span>
                                                </div>
                                            ) : (
                                                <span className="text-[8px] text-slate-500 font-bold">-</span>
                                            )}
                                        </td>
                                        <td className="px-2 py-4 text-center">
                                            {isLeaveRow ? (
                                                <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[8px] font-black border uppercase tracking-wider ${isSickRow ? 'text-sky-300 bg-sky-500/15 border-sky-500/30' : 'text-purple-300 bg-purple-500/15 border-purple-500/30'}`}>
                                                    {isSickRow ? 'IZIN SAKIT' : 'CUTI'}
                                                </span>
                                            ) : att.deviceId === 'MANUAL_ADMIN' ? (
                                                <span className="inline-flex items-center gap-0.5 text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full text-[8px] font-black border border-amber-500/30 uppercase tracking-wider">
                                                    MANUAL
                                                </span>
                                            ) : att.deviceId ? (
                                                <div className="flex flex-col items-center gap-0.5">
                                                    {att.isSuspicious ? (
                                                        <span className="inline-flex items-center gap-0.5 text-red-700 bg-red-100 px-1.5 py-0.5 rounded-full text-[8px] font-black border border-red-200">
                                                            <AlertCircle className="h-2.5 w-2.5" /> RISK
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-0.5 text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full text-[8px] font-black border border-green-100">
                                                            <ShieldCheck className="h-2.5 w-2.5" /> SAFE
                                                        </span>
                                                    )}
                                                    <span className="text-[8px] text-slate-500 font-bold">{att.deviceId.substring(0, 4)}</span>
                                                </div>
                                            ) : (
                                                <span className="text-slate-600 text-[8px]">-</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-5 text-nowrap">
                                            <div className="flex items-center gap-2 text-slate-400 font-black italic text-[11px] uppercase tracking-widest">
                                                <Calendar className="h-3 w-3 text-indigo-400" />
                                                <span>{formatDate(att.clockIn)}</span>
                                            </div>
                                        </td>
                                        <td className="px-2 py-5 text-center">
                                            {att.photoUrl ? (
                                                <button
                                                    onClick={() => setSelectedPhoto({ url: getFullImageUrl(att.photoUrl), title: 'Foto Clock-In' })}
                                                    className="group relative h-10 w-10 overflow-hidden rounded-lg border border-slate-700 bg-[#050505] inline-block shadow-lg"
                                                >
                                                    <img
                                                        src={getFullImageUrl(att.photoUrl)}
                                                        alt="In"
                                                        className="h-full w-full object-cover transition duration-500 group-hover:scale-125 group-hover:rotate-6"
                                                    />
                                                    <div className="absolute inset-0 flex items-center justify-center bg-indigo-600/40 opacity-0 transition group-hover:opacity-100">
                                                        <Search className="h-4 w-4 text-white" />
                                                    </div>
                                                </button>
                                            ) : (
                                                <div className="mx-auto h-10 w-10 flex items-center justify-center rounded-lg bg-slate-800 text-slate-600 border border-slate-700">
                                                    <User className="h-5 w-5" />
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-2 py-5 text-center">
                                            {att.clockOutPhotoUrl ? (
                                                <button
                                                    onClick={() => setSelectedPhoto({ url: getFullImageUrl(att.clockOutPhotoUrl), title: 'Foto Clock-Out' })}
                                                    className="group relative h-10 w-10 overflow-hidden rounded-lg border border-slate-700 bg-[#050505] inline-block shadow-lg"
                                                >
                                                    <img
                                                        src={getFullImageUrl(att.clockOutPhotoUrl)}
                                                        alt="Out"
                                                        className="h-full w-full object-cover transition duration-500 group-hover:scale-125 group-hover:rotate-6"
                                                    />
                                                    <div className="absolute inset-0 flex items-center justify-center bg-emerald-600/40 opacity-0 transition group-hover:opacity-100">
                                                        <Search className="h-4 w-4 text-white" />
                                                    </div>
                                                </button>
                                            ) : (
                                                <div className="mx-auto h-10 w-10 flex items-center justify-center rounded-lg bg-slate-800 text-slate-600 border border-slate-700 opacity-30">
                                                    <User className="h-5 w-5" />
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-6 py-5 text-center">
                                            {(isLeaveRow || isAbsentRow) ? (
                                                <span className="text-xs text-slate-500 font-bold">-</span>
                                            ) : (
                                                <div className="inline-flex items-center gap-1.5 font-black text-indigo-400 italic bg-indigo-500/10 px-3 py-1.5 rounded-xl border border-indigo-500/20 shadow-lg">
                                                    <Clock className="h-3.5 w-3.5" />
                                                    {formatTime(att.clockIn)}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-6 py-5 text-center">
                                            {(isLeaveRow || isAbsentRow) ? (
                                                <span className="text-xs text-slate-500 font-bold">-</span>
                                            ) : att.clockOut ? (
                                                <div className="inline-flex items-center gap-1.5 font-black text-emerald-400 italic bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20 shadow-lg">
                                                    <Clock className="h-3.5 w-3.5" />
                                                    {formatTime(att.clockOut)}
                                                </div>
                                            ) : (
                                                <span className="text-[10px] text-slate-600 italic font-black uppercase tracking-widest">Working</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            {att.mood === 'Senang' && <span className="flex items-center justify-center gap-1 text-green-600"><Smile className="h-5 w-5" /> <span className="text-xs font-medium">Senang</span></span>}
                                            {att.mood === 'Netral' && <span className="flex items-center justify-center gap-1 text-blue-600"><Meh className="h-5 w-5" /> <span className="text-xs font-medium">Netral</span></span>}
                                            {att.mood === 'Lelah' && <span className="flex items-center justify-center gap-1 text-orange-600"><Frown className="h-5 w-5" /> <span className="text-xs font-medium">Lelah</span></span>}
                                            {att.mood === 'Stres' && <span className="flex items-center justify-center gap-1 text-red-600"><AlertCircle className="h-5 w-5" /> <span className="text-xs font-medium">Stres</span></span>}
                                            {!att.mood && <span className="text-slate-300">-</span>}
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            {isLeaveRow ? (
                                                <div className="flex flex-col items-center gap-1">
                                                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${isSickRow ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30' : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'}`}>
                                                        {isSickRow ? 'Sakit' : 'Cuti Tahunan'}
                                                    </span>
                                                    {att.leaveReason && att.leaveReason !== '-' && (
                                                        <span className="text-[10px] text-slate-400 max-w-[160px] truncate" title={att.leaveReason}>
                                                            {att.leaveReason}
                                                        </span>
                                                    )}
                                                </div>
                                            ) : isAbsentRow ? (
                                                <div className="flex flex-col items-center gap-1">
                                                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold bg-orange-500/20 text-orange-300 border border-orange-500/30">
                                                        Tidak Hadir (Alpa)
                                                    </span>
                                                </div>
                                            ) : (
                                                <div className="flex flex-col items-center gap-1">
                                                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${att.status === 'LATE' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                                        {att.status === 'LATE' ? 'Terlambat' : 'Hadir'}
                                                    </span>
                                                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${att.clockOut ? 'bg-slate-800 text-slate-300' : 'bg-yellow-100 text-yellow-800'}`}>
                                                        {att.clockOut ? 'Lengkap' : 'Active'}
                                                    </span>
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-4 py-4 text-center print:hidden">
                                            <div className="flex items-center justify-center gap-1.5">
                                                {!isLeaveRow && (
                                                    <button
                                                        onClick={() => openEditModal(att)}
                                                        className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 border border-indigo-500/20 transition"
                                                        title="Edit / Koreksi Absensi"
                                                    >
                                                        <Pencil className="h-3.5 w-3.5" />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => handleDeleteAttendance(att)}
                                                    className="p-2 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 border border-rose-500/20 transition"
                                                    title={isLeaveRow ? 'Hapus Data Cuti/Sakit' : 'Hapus Absensi'}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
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

            {/* Modal Input / Koreksi Absensi Manual */}
            {isManualModalOpen && (
                <div
                    role="dialog"
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050505]/80 backdrop-blur-xl"
                    onClick={() => !isSubmittingManual && setIsManualModalOpen(false)}
                >
                    <div
                        className="relative max-w-md w-full bg-slate-900 rounded-[28px] border border-slate-700 overflow-hidden shadow-2xl"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="p-6 bg-slate-950/60 border-b border-white/5 flex justify-between items-center">
                            <div>
                                <h3 className="text-sm font-black uppercase tracking-widest text-white">
                                    {editingAttendance ? 'Koreksi Absensi Karyawan' : 'Input Absensi Manual'}
                                </h3>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                    {editingAttendance ? editingAttendance.user?.name : 'Input Hadir, Terlambat, Alpa, Sakit, atau Cuti oleh HR'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsManualModalOpen(false)}
                                disabled={isSubmittingManual}
                                className="h-8 w-8 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center transition border border-white/5 text-slate-400 hover:text-white"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <form onSubmit={handleManualSubmit} className="p-6 space-y-4">
                            {!editingAttendance && (
                                <div>
                                    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                        Karyawan
                                    </label>
                                    <select
                                        required
                                        value={manualForm.userId}
                                        onChange={(e) => setManualForm({ ...manualForm, userId: e.target.value })}
                                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                                    >
                                        <option value="">-- Pilih Karyawan --</option>
                                        {employees.filter(emp => emp.includeInPayroll !== false).map((emp) => (
                                            <option key={emp.id} value={emp.id}>
                                                {emp.name} ({emp.email})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div>
                                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                    Status Presensi
                                </label>
                                <div className={`grid gap-2 ${editingAttendance ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'}`}>
                                    <button
                                        type="button"
                                        onClick={() => setManualForm({ ...manualForm, status: 'PRESENT' })}
                                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                                            manualForm.status === 'PRESENT'
                                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        Hadir
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setManualForm({ ...manualForm, status: 'LATE' })}
                                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                                            manualForm.status === 'LATE'
                                                ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        Terlambat
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setManualForm({ ...manualForm, status: 'ABSENT' })}
                                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                                            manualForm.status === 'ABSENT'
                                                ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        Alpa / Absen
                                    </button>
                                    {!editingAttendance && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setManualForm({ ...manualForm, status: 'SICK', endDate: manualForm.endDate || manualForm.date })}
                                                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                                                    manualForm.status === 'SICK'
                                                        ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                                                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                                                }`}
                                            >
                                                Sakit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setManualForm({ ...manualForm, status: 'LEAVE', endDate: manualForm.endDate || manualForm.date })}
                                                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                                                    manualForm.status === 'LEAVE'
                                                        ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                                                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                                                }`}
                                            >
                                                Cuti
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>

                            {(manualForm.status === 'SICK' || manualForm.status === 'LEAVE') ? (
                                <>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                                Tanggal Mulai
                                            </label>
                                            <input
                                                type="date"
                                                required
                                                value={manualForm.date}
                                                onChange={(e) => {
                                                    const nextStart = e.target.value;
                                                    setManualForm({
                                                        ...manualForm,
                                                        date: nextStart,
                                                        endDate: (!manualForm.endDate || manualForm.endDate < nextStart) ? nextStart : manualForm.endDate
                                                    });
                                                }}
                                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                                Tanggal Selesai
                                            </label>
                                            <input
                                                type="date"
                                                required
                                                min={manualForm.date}
                                                value={manualForm.endDate}
                                                onChange={(e) => setManualForm({ ...manualForm, endDate: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                            Keterangan / Alasan (Opsional)
                                        </label>
                                        <input
                                            type="text"
                                            placeholder={manualForm.status === 'SICK' ? 'Contoh: Demam / Surat dokter' : 'Contoh: Keperluan keluarga'}
                                            value={manualForm.reason}
                                            onChange={(e) => setManualForm({ ...manualForm, reason: e.target.value })}
                                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 placeholder:text-slate-600"
                                        />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                            Tanggal Kehadiran
                                        </label>
                                        <input
                                            type="date"
                                            required
                                            value={manualForm.date}
                                            onChange={(e) => setManualForm({ ...manualForm, date: e.target.value })}
                                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                                        />
                                    </div>

                                    {manualForm.status !== 'ABSENT' && (
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                                    Jam Masuk (WIB)
                                                </label>
                                                <input
                                                    type="time"
                                                    required
                                                    value={manualForm.clockInTime}
                                                    onChange={(e) => setManualForm({ ...manualForm, clockInTime: e.target.value })}
                                                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                                                    Jam Keluar (Opsional)
                                                </label>
                                                <input
                                                    type="time"
                                                    value={manualForm.clockOutTime}
                                                    onChange={(e) => setManualForm({ ...manualForm, clockOutTime: e.target.value })}
                                                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                                                />
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            <p className="text-[11px] text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl p-3 leading-relaxed">
                                {(manualForm.status === 'SICK' || manualForm.status === 'LEAVE')
                                    ? <>Data <strong className="text-indigo-400">{manualForm.status === 'SICK' ? 'Sakit' : 'Cuti'}</strong> otomatis tercatat berstatus <strong>Disetujui (Approved)</strong> dan sinkron ke Laporan Excel, Menu Cuti, serta hitungan Payroll.</>
                                    : manualForm.status === 'ABSENT'
                                        ? <>Karyawan ditandai <strong className="text-orange-400">Alpa / Tidak Hadir</strong> (tidak dihitung masuk di Payroll). Klik <strong>Hitung Gaji</strong> ulang di menu Penggajian untuk memperbarui slip.</>
                                        : <>Setelah menyimpan koreksi absensi, klik <strong className="text-indigo-400">Hitung Gaji</strong> ulang di menu <strong>Penggajian (Payroll)</strong> agar jumlah kehadiran &amp; potongan otomatis diperbarui.</>
                                }
                            </p>

                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                                <button
                                    type="button"
                                    disabled={isSubmittingManual}
                                    onClick={() => setIsManualModalOpen(false)}
                                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmittingManual}
                                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-black uppercase tracking-wider text-white transition disabled:opacity-50"
                                >
                                    {isSubmittingManual ? 'Menyimpan...' : editingAttendance ? 'Simpan Perubahan' : 'Simpan Absensi'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal Foto Selfie */}
            {selectedPhoto && (
                <div
                    role="dialog"
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050505]/80 backdrop-blur-xl"
                    onClick={() => setSelectedPhoto(null)}
                >
                    <div className="relative max-w-lg w-full bg-slate-900 rounded-[32px] border border-slate-700 overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300" onClick={e => e.stopPropagation()}>
                        <div className="p-6 bg-slate-950/50 border-b border-white/5 flex justify-between items-center">
                            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-indigo-400 italic">{selectedPhoto.title}</h3>
                            <button
                                onClick={() => setSelectedPhoto(null)}
                                className="h-8 w-8 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center transition border border-white/5 text-slate-500 hover:text-white"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="aspect-[4/3] bg-black flex items-center justify-center border-y border-white/5">
                            <img src={getFullImageUrl(selectedPhoto.url)} alt="Zoom Selfie" className="max-h-full max-w-full object-contain" />
                        </div>
                        <div className="p-6 bg-slate-950/50 text-center">
                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-relaxed">Karyawan wajib melakukan selfie saat absensi sebagai bukti kehadiran valid yang diverifikasi menggunakan teknologi bio-metrik wajah.</p>
                        </div>
                    </div>
                </div>
            )}
        </DashboardLayout>
    );
}
