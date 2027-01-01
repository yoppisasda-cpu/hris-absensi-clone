'use client';

import { useState, useEffect, useMemo, useRef, useCallback, memo } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import api from "@/lib/api";
import { 
    Search, 
    ShoppingCart, 
    Trash2, 
    Plus, 
    Minus, 
    CheckCircle2, 
    CreditCard, 
    Wallet, 
    User,
    Utensils,
    ShoppingBag,
    Tag, 
    Printer,
    Monitor,
    Scan,
    X,
    ShieldCheck,
    Tv,
    ExternalLink,
    Maximize,
    Minimize,
    ArrowRight,
    ArrowLeft,
    Banknote,
    Check,
    Clock,
    PauseCircle,
    PlayCircle,
    Smartphone,
    RefreshCw,
    AlertCircle,
    QrCode,
    Store,
    MapPin,
    Phone,
    FileText,
    LogOut,
    Volume2,
    VolumeX
} from "lucide-react";
import { toast } from "react-hot-toast";

interface Product {
    id: number;
    name: string;
    price: number;
    stock: number;
    image?: string;
    categoryId?: number;
    category?: { name: string };
    unit: string;
    trackStock?: boolean;
    isAutoDeduct?: boolean;
    isDiscountable?: boolean;
    type?: string;
    fnbType?: string;
    customizations?: any[];
}

const PosProductCard = memo(function PosProductCard({
    product,
    qtyInCart,
    onAdd
}: {
    product: Product;
    qtyInCart: number;
    onAdd: (product: Product) => void;
}) {
    return (
        <div
            onClick={() => onAdd(product)}
            className="group relative flex flex-col bg-slate-900/75 border border-white/10 rounded-[28px] p-5 cursor-pointer hover:border-blue-500/40 transition-colors active:scale-95 overflow-hidden"
        >
            <div className="aspect-square w-full rounded-2xl bg-slate-950/70 mb-4 flex items-center justify-center overflow-hidden border border-white/5 group-hover:border-blue-500/20 transition-colors relative">
                {product.image ? (
                    <img
                        src={product.image}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover opacity-90 group-hover:opacity-100"
                    />
                ) : (
                    <div className="flex flex-col items-center gap-2">
                        <Tag className="h-10 w-10 text-slate-800 group-hover:text-blue-500/50 transition-colors" />
                        <span className="text-[8px] font-black text-slate-800 tracking-tighter uppercase whitespace-nowrap">NO_MEDIA_SOURCE</span>
                    </div>
                )}
                {/* Stock Indicator Overlay (tanpa backdrop-blur/animate-pulse agar ringan di PC kasir) */}
                <div className="absolute top-2 left-2 px-2.5 py-1 bg-slate-950/90 rounded-lg border border-white/10">
                    <span className={`text-[8px] font-black uppercase tracking-widest ${product.stock < 10 ? 'text-red-400' : 'text-slate-400'}`}>
                        STK: {product.stock}
                    </span>
                </div>
            </div>
            <div className="flex-1 flex flex-col justify-between">
                <div>
                    <p className="text-[9px] font-black text-blue-500 uppercase tracking-widest bg-blue-500/10 border border-blue-500/20 inline-block px-2 py-0.5 rounded-full mb-2 italic">
                        {product.category?.name || 'GENERAL'}
                    </p>
                    <h3 className="font-black text-white text-xs leading-tight line-clamp-2 uppercase tracking-tight group-hover:text-blue-400 transition-colors">{product.name}</h3>
                </div>
                <div className="flex items-end justify-between mt-4">
                    <p className="font-black text-lg text-white italic tracking-tighter">
                        Rp {product.price.toLocaleString()}
                    </p>
                    <div className="h-8 w-8 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center text-slate-500 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-500 transition-colors">
                        <Plus className="h-4 w-4 stroke-[3px]" />
                    </div>
                </div>
            </div>
            {qtyInCart > 0 && (
                <div className="absolute top-3 right-3 bg-blue-600 text-white w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black shadow-lg border-2 border-slate-900">
                    {qtyInCart}
                </div>
            )}
        </div>
    );
});

const isBeverageItem = (item: any) => {
    if (item.fnbType === 'BEVERAGE') return true;
    if (item.fnbType === 'FOOD') return false;
    const name = (item.name || '').toLowerCase();
    const cat = (item.category?.name || item.categoryName || '').toLowerCase();
    // Cek kategori dulu
    const bevCatKeywords = ['minum', 'beverage', 'drink', 'kopi', 'coffee', 'tea', 'teh', 'jus', 'juice', 'milk', 'susu', 'bar'];
    if (bevCatKeywords.some(kw => cat.includes(kw))) return true;
    // Cek kata utuh pada nama produk agar "rice" tidak terkena "ice", "steak" tidak terkena "tea", "fries" tidak terkena "es "
    const bevWordRegex = /\b(minum|minuman|beverage|drink|kopi|coffee|tea|teh|jus|juice|latte|espresso|cappuccino|americano|matcha|boba|smoothie|soda|syrup|ice|iced|es|shake|mocktail|cocktail|water|mineral|air|susu|milk)\b/i;
    return bevWordRegex.test(name);
};

interface CartItem extends Product {
    qty: number;
    modifiers?: any;
    cartId: string;
    notes?: string;
}

const buildItemModifiersWithNote = (item: CartItem) => {
    const base = item.modifiers && typeof item.modifiers === 'object' ? { ...item.modifiers } : {};
    const trimmedNote = (item.notes || '').trim();
    if (trimmedNote) {
        base.Catatan = { name: trimmedNote };
    }
    return Object.keys(base).length > 0 ? base : null;
};

const toAgentCartItem = (item: CartItem, forceFood: boolean) => ({
    ...item,
    ...(forceFood ? { fnbType: 'FOOD' } : {}),
    modifiers: buildItemModifiersWithNote(item),
    notes: undefined
});

const fetchWithTimeout = async (url: string, options: RequestInit = {}, timeoutMs = 10000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
};

import QrScanner from "@/components/pos/QrScanner";
import ShiftClosingModal from "@/components/pos/ShiftClosingModal";

export default function POSPage() {
    const [products, setProducts] = useState<Product[]>([]);
    const [categories, setCategories] = useState<any[]>([]);
    const [accounts, setAccounts] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [editingNoteCartId, setEditingNoteCartId] = useState<string | null>(null);
    const [selectedAccount, setSelectedAccount] = useState<number | null>(null);
    const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'TUNAI' | 'QRIS' | 'TRANSFER' | 'EDC' | null>(null);
    const [posPaymentConfig, setPosPaymentConfig] = useState<{
        posCashAccountId?: number | null;
        posQrisAccountId?: number | null;
        posTransferAccountId?: number | null;
        posEdcAccountId?: number | null;
    }>({});
    const [checkoutLoading, setCheckoutLoading] = useState(false);
    const checkoutInFlightRef = useRef<boolean>(false);
    const checkoutIdempotencyKeyRef = useRef<{ signature: string; key: string } | null>(null);
    useEffect(() => {
        if (cart.length === 0) {
            checkoutIdempotencyKeyRef.current = null;
        }
    }, [cart.length]);
    const [showReceipt, setShowReceipt] = useState(false);
    const [lastSale, setLastSale] = useState<any>(null);
    const [lastCart, setLastCart] = useState<CartItem[]>([]);
    const [taxRate, setTaxRate] = useState<number>(0);

    // LAN PRINT AGENT STATES
    const [printAgentOnline, setPrintAgentOnline] = useState(false);
    const [agentVersion, setAgentVersion] = useState<string | null>(null);
    const agentFailStreakRef = useRef<number>(0);
    const isPrintingRef = useRef<boolean>(false);
    const [isPrinting, setIsPrinting] = useState<boolean>(false);
    const [failedPrintJobs, setFailedPrintJobs] = useState<Array<{
        id: string;
        target: 'kasir' | 'dapur' | 'bar';
        invoiceNumber: string;
        customerName: string;
        error: string;
        sale: any;
        cart: any[];
        store: any;
        companyName: string;
        config: any;
        createdAt: number;
    }>>([]);
    const [retryingFailedJobId, setRetryingFailedJobId] = useState<string | null>(null);
    const [agentConfig, setAgentConfig] = useState<any>(null);
    const [showAgentSettingsModal, setShowAgentSettingsModal] = useState(false);
    const showAgentSettingsModalRef = useRef(false);
    const agentBaseUrlRef = useRef<string>("http://127.0.0.1:18181");
    const [agentKasirIp, setAgentKasirIp] = useState("192.168.1.200");
    const [agentDapurIp, setAgentDapurIp] = useState("192.168.1.201");
    const [agentBarIp, setAgentBarIp] = useState("192.168.1.202");
    const [agentKasirEnabled, setAgentKasirEnabled] = useState(true);
    const [agentDapurEnabled, setAgentDapurEnabled] = useState(true);
    const [agentBarEnabled, setAgentBarEnabled] = useState(true);
    const [agentKasirCopies, setAgentKasirCopies] = useState(1);
    const [agentDapurCopies, setAgentDapurCopies] = useState(1);
    const [agentBarCopies, setAgentBarCopies] = useState(1);
    const [browserCombineTickets, setBrowserCombineTickets] = useState(false);
    const [browserPrintTarget, setBrowserPrintTarget] = useState<'all' | 'kasir' | 'dapur' | 'bar'>('kasir');
    const [agentTesting, setAgentTesting] = useState<string | null>(null);

    // RECEIPT IDENTITY STATES
    const [printerSettingsTab, setPrinterSettingsTab] = useState<'identity' | 'printers'>('identity');
    const [receiptStoreName, setReceiptStoreName] = useState<string>('');
    const [receiptStoreAddress, setReceiptStoreAddress] = useState<string>('');
    const [receiptStorePhone, setReceiptStorePhone] = useState<string>('');
    const [receiptStoreFooter, setReceiptStoreFooter] = useState<string>('Terima Kasih Atas Kunjungan Anda');

    // MODIFIER MODAL
    const [modifierProduct, setModifierProduct] = useState<Product | null>(null);
    const [modifierSelections, setModifierSelections] = useState<Record<number, any[]>>({});


    // NEW CHECKOUT FIELDS
    const [saleType, setSaleType] = useState<string>('DINE_IN');
    const [customerName, setCustomerName] = useState("");
    const [customerPhone, setCustomerPhone] = useState("");
    const [paymentReference, setPaymentReference] = useState("");
    const [paymentSubMethod, setPaymentSubMethod] = useState<'QRIS' | 'EDC' | 'TRANSFER'>('QRIS');
    const [voucherCode, setVoucherCode] = useState("");
    const [voucherDiscountAmount, setVoucherDiscountAmount] = useState(0);

    // MODAL & TAB STATES FOR TOUCH/POS SCREEN
    const [showCheckoutModal, setShowCheckoutModal] = useState(false);
    const [activeTab, setActiveTab] = useState<'cart' | 'payment'>('cart');
    const [isPosFullscreen, setIsPosFullscreen] = useState(false);
    const [cashReceived, setCashReceived] = useState<number | ''>('');

    // PENDING BILLS (HOLD BILL)
    const [pendingBills, setPendingBills] = useState<any[]>([]);
    const [activePendingBillId, setActivePendingBillId] = useState<number | null>(null);
    const [activePendingBillLabel, setActivePendingBillLabel] = useState<string>('');
    const [showHoldModal, setShowHoldModal] = useState(false);
    const [showPendingBillsModal, setShowPendingBillsModal] = useState(false);
    const [holdLabel, setHoldLabel] = useState('');
    const [holdLoading, setHoldLoading] = useState(false);
    const [holdPrintKitchenBar, setHoldPrintKitchenBar] = useState<boolean>(() => {
        if (typeof window !== 'undefined') {
            const saved = localStorage.getItem('pos_hold_print_kitchen_bar');
            if (saved !== null) return saved === 'true';
        }
        return true;
    });
    const [holdPrintKasirSlip, setHoldPrintKasirSlip] = useState<boolean>(() => {
        if (typeof window !== 'undefined') {
            const saved = localStorage.getItem('pos_hold_print_kasir_slip');
            if (saved !== null) return saved === 'true';
        }
        return false;
    });
    const isFirstPendingFetch = useRef(true);
    const prevPendingCountRef = useRef(0);

    // MOBILE ORDERS (AIVOLA GO / ONLINE / QR MEJA)
    const [activeMobileOrders, setActiveMobileOrders] = useState<any[]>([]);
    const [showMobileOrdersModal, setShowMobileOrdersModal] = useState(false);
    const [mobileOrdersLoading, setMobileOrdersLoading] = useState(false);
    const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
    const isFirstMobileFetch = useRef(true);
    const prevMobileCountRef = useRef(0);
    const seenMobileOrderIdsRef = useRef<Set<number>>(new Set());
    const lastPendingSigRef = useRef<string>('');
    const lastMobileSigRef = useRef<string>('');
    const lastAgentConfigSigRef = useRef<string>('');
    const sharedAudioCtxRef = useRef<AudioContext | null>(null);
    const alertAudioRef = useRef<HTMLAudioElement | null>(null);
    const audioUnlockedRef = useRef<boolean>(false);
    const isPlayingAlertRef = useRef<boolean>(false);
    const isFetchingMobileRef = useRef<boolean>(false);
    const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
    const customerDisplayChannelRef = useRef<BroadcastChannel | null>(null);
    const latestBroadcastFnRef = useRef<() => void>(() => {});
    const suppressAutoBroadcastUntilRef = useRef<number>(0);

    // SHIFT CLOSING (TUTUP KASIR)
    const [showClosingModal, setShowClosingModal] = useState(false);

    // MOBILE ORDER PAYMENT SETTLEMENT
    const [selectedMobileOrderForPayment, setSelectedMobileOrderForPayment] = useState<any | null>(null);
    const [showMobilePaymentModal, setShowMobilePaymentModal] = useState(false);
    const [mobilePaymentMethod, setMobilePaymentMethod] = useState<'TUNAI' | 'QRIS' | 'TRANSFER' | 'EDC'>('TUNAI');
    const [mobileCashReceived, setMobileCashReceived] = useState<number | ''>('');
    const [mobilePaymentReference, setMobilePaymentReference] = useState('');
    const [mobileAutoPrintReceipt, setMobileAutoPrintReceipt] = useState(true);
    const [isSubmittingMobilePayment, setIsSubmittingMobilePayment] = useState(false);

    // NEW EMPLOYEE DISCOUNT FIELDS
    const [employeeDiscount, setEmployeeDiscount] = useState<{type?: string, value: number, label: string} | null>(null);
    const [scannedQRToken, setScannedQRToken] = useState("");
    const [showScanModal, setShowScanModal] = useState(false);
    const [scanLoading, setScanLoading] = useState(false);
    const [salespersons, setSalespersons] = useState<any[]>([]);
    const [selectedSalesperson, setSelectedSalesperson] = useState<string>("");
    const [companyName, setCompanyName] = useState<string>('');
    const [companyLogo, setCompanyLogo] = useState<string | null>(null);

    const togglePosFullscreen = () => {
        const nextState = !isPosFullscreen;
        setIsPosFullscreen(nextState);
        try {
            if (nextState) {
                if (!document.fullscreenElement) {
                    document.documentElement.requestFullscreen().catch(() => {});
                }
            } else {
                if (document.fullscreenElement) {
                    document.exitFullscreen().catch(() => {});
                }
            }
        } catch (err) {}
    };

    // Effect for Fullscreen POS mode - hides sidebar and dashboard header
    useEffect(() => {
        const sidebar = document.getElementById('main-sidebar');
        const header = document.getElementById('main-header');
        const mainEl = document.querySelector('main');

        if (isPosFullscreen) {
            if (sidebar) sidebar.style.display = 'none';
            if (header) header.style.display = 'none';
            if (mainEl) {
                mainEl.style.padding = '8px';
                mainEl.style.maxWidth = '100%';
            }
        } else {
            if (sidebar) sidebar.style.display = '';
            if (header) header.style.display = '';
            if (mainEl) {
                mainEl.style.padding = '';
                mainEl.style.maxWidth = '';
            }
        }
        return () => {
            if (sidebar) sidebar.style.display = '';
            if (header) header.style.display = '';
            if (mainEl) {
                mainEl.style.padding = '';
                mainEl.style.maxWidth = '';
            }
        };
    }, [isPosFullscreen]);

    const openCustomerDisplay = () => {
        const width = 1024;
        const height = 768;
        const left = window.screen.availWidth || 1920;
        window.open(
            '/dashboard/pos/customer-display',
            'AivolaCustomerDisplay',
            `width=${width},height=${height},left=${left},top=0,menubar=no,toolbar=no,location=no,status=no`
        );
    };

    const fetchData = async () => {
        setLoading(true);
        try {
            const [prodRes, catRes, accRes, usersRes] = await Promise.all([
                api.get('/pos/products'),
                api.get('/pos/categories'),
                api.get('/finance/accounts?forPos=true'),
                api.get('/users')
            ]);
            setProducts(prodRes.data);
            setCategories(catRes.data);
            const posAccounts = (accRes.data || []).filter((acc: any) => acc.showInPos !== false);
            setAccounts(posAccounts);
            setSalespersons(usersRes.data);
            
            // Force manual selection to prevent accidental usage of default account
            setSelectedAccount(null);
            setSelectedPaymentMethod(null);

            // Fetch company profile for customer display header & receipt metadata
            try {
                const compRes = await api.get('/companies/my');
                if (compRes.data) {
                    setPosPaymentConfig({
                        posCashAccountId: compRes.data.posCashAccountId,
                        posQrisAccountId: compRes.data.posQrisAccountId,
                        posTransferAccountId: compRes.data.posTransferAccountId,
                        posEdcAccountId: compRes.data.posEdcAccountId,
                    });
                    const cfgTax = Number(compRes.data.globalTaxRate) || 0;
                    setTaxRate(cfgTax);
                }
                if (compRes.data?.name) {
                    setCompanyName(compRes.data.name);
                    setCompanyLogo(compRes.data.logoUrl || null);
                    if (typeof window !== 'undefined' && !localStorage.getItem('pos_receipt_store_name')) {
                        setReceiptStoreName(compRes.data.name);
                    }
                }
                if (compRes.data?.address && typeof window !== 'undefined' && !localStorage.getItem('pos_receipt_store_address')) {
                    setReceiptStoreAddress(compRes.data.address);
                }
                if (compRes.data?.phone && typeof window !== 'undefined' && !localStorage.getItem('pos_receipt_store_phone')) {
                    setReceiptStorePhone(compRes.data.phone);
                }
            } catch (e) {
                try {
                    const compRes = await api.get('/companies/accessible');
                    const tId = localStorage.getItem('currentTenantId');
                    const currentComp = compRes.data?.find((c: any) => c.id.toString() === tId);
                    if (currentComp?.name) {
                        setCompanyName(currentComp.name);
                        if (typeof window !== 'undefined' && !localStorage.getItem('pos_receipt_store_name')) {
                            setReceiptStoreName(currentComp.name);
                        }
                    }
                    if (currentComp?.address && typeof window !== 'undefined' && !localStorage.getItem('pos_receipt_store_address')) {
                        setReceiptStoreAddress(currentComp.address);
                    }
                    if (currentComp?.phone && typeof window !== 'undefined' && !localStorage.getItem('pos_receipt_store_phone')) {
                        setReceiptStorePhone(currentComp.phone);
                    }
                    if (currentComp?.globalTaxRate !== undefined) {
                        const cfgTax = Number(currentComp.globalTaxRate) || 0;
                        setTaxRate(cfgTax);
                    }
                } catch (err) {}
            }

            // Fetch pending bills list & mobile orders
            fetchPendingBills();
            fetchActiveMobileOrders();
        } catch (error) {
            console.error("Failed to fetch POS data", error);
            toast.error("Gagal mengambil data produk");
        } finally {
            setLoading(false);
        }
    };

    const getSharedAudioContext = () => {
        if (typeof window === 'undefined') return null;
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return null;
        if (!sharedAudioCtxRef.current || sharedAudioCtxRef.current.state === 'closed') {
            sharedAudioCtxRef.current = new AudioCtx();
        }
        if (sharedAudioCtxRef.current.state === 'suspended') {
            sharedAudioCtxRef.current.resume().catch(() => {});
        }
        return sharedAudioCtxRef.current;
    };

    const getAlertAudioElement = () => {
        if (typeof window === 'undefined') return null;
        if (!alertAudioRef.current) {
            const audio = new Audio('/sounds/notification.wav?v=2');
            audio.preload = 'auto';
            audio.volume = 1.0;
            alertAudioRef.current = audio;
        }
        return alertAudioRef.current;
    };

    const unlockSafariAudio = useCallback(() => {
        if (audioUnlockedRef.current || isPlayingAlertRef.current) return;
        try {
            // 1. Unlock Web Audio API dengan 1-sample silent buffer (wajib di Safari macOS/iOS)
            const ctx = getSharedAudioContext();
            if (ctx) {
                const primeWebAudio = () => {
                    try {
                        const silentBuf = ctx.createBuffer(1, 1, 22050);
                        const src = ctx.createBufferSource();
                        src.buffer = silentBuf;
                        src.connect(ctx.destination);
                        src.start(0);
                    } catch (_) {}
                    if (ctx.state === 'running') {
                        audioUnlockedRef.current = true;
                        setAudioUnlocked(true);
                    }
                };
                if (ctx.state === 'suspended') {
                    ctx.resume().then(primeWebAudio).catch(() => {});
                } else {
                    primeWebAudio();
                }
            }

            // 2. Prime HTML5 <audio> element di dalam gesture klik/sentuh (paling stabil di Safari)
            const audio = getAlertAudioElement();
            if (audio) {
                const prevMuted = audio.muted;
                audio.muted = true;
                const p = audio.play();
                if (p && typeof p.then === 'function') {
                    p.then(() => {
                        audio.pause();
                        audio.currentTime = 0;
                        audio.muted = prevMuted;
                        audioUnlockedRef.current = true;
                        setAudioUnlocked(true);
                    }).catch(() => {
                        audio.muted = prevMuted;
                    });
                } else {
                    audio.muted = prevMuted;
                }
            }
        } catch (_) {}
    }, []);

    useEffect(() => {
        // Tetap dengarkan klik/sentuh/keyboard sampai Safari benar-benar membuka kunci audio
        const handleGesture = () => {
            unlockSafariAudio();
            if (audioUnlockedRef.current && typeof window !== 'undefined') {
                window.removeEventListener('click', handleGesture);
                window.removeEventListener('touchend', handleGesture);
                window.removeEventListener('keydown', handleGesture);
            }
        };
        if (typeof window !== 'undefined') {
            window.addEventListener('click', handleGesture, { passive: true });
            window.addEventListener('touchend', handleGesture, { passive: true });
            window.addEventListener('keydown', handleGesture, { passive: true });
        }
        return () => {
            if (typeof window !== 'undefined') {
                window.removeEventListener('click', handleGesture);
                window.removeEventListener('touchend', handleGesture);
                window.removeEventListener('keydown', handleGesture);
            }
            if (alertAudioRef.current) {
                alertAudioRef.current.pause();
                alertAudioRef.current = null;
            }
            if (sharedAudioCtxRef.current && sharedAudioCtxRef.current.state !== 'closed') {
                sharedAudioCtxRef.current.close().catch(() => {});
            }
            sharedAudioCtxRef.current = null;
        };
    }, [unlockSafariAudio]);

    const playWebAudioFallback = () => {
        const ctx = getSharedAudioContext();
        if (!ctx) return false;
        const triggerRing = () => {
            const now = ctx.currentTime;
            // 3x bel merchant nyaring (~4 detik) agar menembus suara ramai outlet
            const bursts = [0.0, 1.35, 2.7];
            bursts.forEach((b) => {
                const notes = [
                    { freq: 1046.50, start: b + 0.00, dur: 0.30 },
                    { freq: 1318.51, start: b + 0.14, dur: 0.30 },
                    { freq: 1567.98, start: b + 0.28, dur: 0.36 },
                    { freq: 2093.00, start: b + 0.44, dur: 0.55 },
                ];
                notes.forEach(({ freq, start, dur }) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(freq, now + start);
                    gain.gain.setValueAtTime(0.001, now + start);
                    gain.gain.linearRampToValueAtTime(0.55, now + start + 0.015);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now + start);
                    osc.stop(now + start + dur + 0.02);
                });
            });
        };
        if (ctx.state === 'running') {
            triggerRing();
            return true;
        }
        ctx.resume().then(() => {
            if (ctx.state === 'running') {
                audioUnlockedRef.current = true;
                setAudioUnlocked(true);
                triggerRing();
            }
        }).catch(() => {});
        return false;
    };

    const playChime = (isUserTest = false) => {
        try {
            if (isUserTest) {
                // Di klik tombol Tes/Aktifkan Suara, cukup resume Web Audio; HTML5 audio akan diputar langsung dengan suara (tanpa pause)
                try {
                    const ctx = getSharedAudioContext();
                    if (ctx && ctx.state === 'suspended') {
                        ctx.resume().catch(() => {});
                    }
                } catch (_) {}
            }
            // Prioritas 1: HTML5 WAV Audio (paling konsisten di Safari macOS/iOS & Chrome)
            const audio = getAlertAudioElement();
            if (audio) {
                isPlayingAlertRef.current = true;
                audio.muted = false;
                audio.volume = 1.0;
                audio.currentTime = 0;
                audio.onended = () => { isPlayingAlertRef.current = false; };
                const playPromise = audio.play();
                if (playPromise && typeof playPromise.then === 'function') {
                    playPromise.then(() => {
                        audioUnlockedRef.current = true;
                        setAudioUnlocked(true);
                    }).catch(() => {
                        isPlayingAlertRef.current = false;
                        // Fallback ke Web Audio API jika HTML5 Audio ditolak Safari
                        const ok = playWebAudioFallback();
                        if (!ok && !isUserTest && !audioUnlockedRef.current) {
                            toast('Klik tombol "Aktifkan Suara" di kanan atas agar bel pesanan berbunyi di Safari.', {
                                icon: '🔇',
                                duration: 5000,
                            });
                        }
                    });
                    return;
                }
                isPlayingAlertRef.current = false;
            }
            playWebAudioFallback();
        } catch (e) {
            try { playWebAudioFallback(); } catch (_) {}
        }
    };

    const checkPrintAgent = async () => {
        // Coba port 18181 via 127.0.0.1 (langsung loopback IPv4 untuk menghindari issue DNS IPv6 [::1] di Windows),
        // lalu coba fallback ke localhost.
        const candidateHosts = [
            agentBaseUrlRef.current,
            "http://127.0.0.1:18181",
            "http://localhost:18181"
        ].filter(Boolean);
        const uniqueHosts = Array.from(new Set(candidateHosts));

        for (const host of uniqueHosts) {
            try {
                const res = await fetchWithTimeout(`${host}/status`, {}, 3000);
                if (res.ok) {
                    const data = await res.json();
                    agentBaseUrlRef.current = host;
                    agentFailStreakRef.current = 0;
                    setPrintAgentOnline(prev => (prev ? prev : true));
                    const nextVersion = data.version || '1.0.0';
                    setAgentVersion(prev => (prev === nextVersion ? prev : nextVersion));
                    const configSig = JSON.stringify(data.config || null);
                    if (configSig !== lastAgentConfigSigRef.current) {
                        lastAgentConfigSigRef.current = configSig;
                        setAgentConfig(data.config);
                    }

                    // Simpan URL agent yang aktif agar komponen lain (seperti closing modal) bisa memakainya
                    if (typeof window !== 'undefined') {
                        localStorage.setItem('lan_print_agent_url', host);
                    }

                    // Jangan timpa input teks user jika user sedang membuka modal setting
                    if (!showAgentSettingsModalRef.current) {
                        const localKasir = typeof window !== 'undefined' ? localStorage.getItem('lan_print_kasir_ip') : null;
                        const localDapur = typeof window !== 'undefined' ? localStorage.getItem('lan_print_dapur_ip') : null;
                        const localBar = typeof window !== 'undefined' ? localStorage.getItem('lan_print_bar_ip') : null;

                        if (localKasir) {
                            setAgentKasirIp(localKasir);
                        } else if (data.config?.kasir?.ip) {
                            setAgentKasirIp(data.config.kasir.ip);
                        }

                        if (localDapur) {
                            setAgentDapurIp(localDapur);
                        } else if (data.config?.dapur?.ip) {
                            setAgentDapurIp(data.config.dapur.ip);
                        }

                        if (localBar) {
                            setAgentBarIp(localBar);
                        } else if (data.config?.bar?.ip) {
                            setAgentBarIp(data.config.bar.ip);
                        }

                        const localKasirCop = typeof window !== 'undefined' ? localStorage.getItem('lan_print_kasir_copies') : null;
                        const localDapurCop = typeof window !== 'undefined' ? localStorage.getItem('lan_print_dapur_copies') : null;
                        const localBarCop = typeof window !== 'undefined' ? localStorage.getItem('lan_print_bar_copies') : null;
                        if (!localKasirCop && data.config?.kasir?.copies) setAgentKasirCopies(Math.max(1, Number(data.config.kasir.copies) || 1));
                        if (!localDapurCop && data.config?.dapur?.copies) setAgentDapurCopies(Math.max(1, Number(data.config.dapur.copies) || 1));
                        if (!localBarCop && data.config?.bar?.copies) setAgentBarCopies(Math.max(1, Number(data.config.bar.copies) || 1));
                    }
                    return; // Berhasil terhubung!
                }
            } catch (_) {
                // Gagal di host ini, lanjut coba kandidat berikutnya
            }
        }
        // Debounce status offline: baru ubah ke OFF setelah 2x gagal berturut-turut agar blip sesaat tidak menjatuhkan cetak ke Browser Print
        agentFailStreakRef.current += 1;
        if (agentFailStreakRef.current >= 2) {
            setPrintAgentOnline(prev => (prev ? false : prev));
        }
    };

    // Verifikasi langsung ke Print Agent sebelum memutuskan jatuh ke Browser Print
    const ensureAgentReachable = async (): Promise<boolean> => {
        if (printAgentOnline) return true;
        const candidateHosts = Array.from(new Set([
            agentBaseUrlRef.current,
            "http://127.0.0.1:18181",
            "http://localhost:18181"
        ].filter(Boolean)));
        for (const host of candidateHosts) {
            try {
                const res = await fetchWithTimeout(`${host}/status`, {}, 2500);
                if (res.ok) {
                    const data = await res.json();
                    agentBaseUrlRef.current = host;
                    agentFailStreakRef.current = 0;
                    setPrintAgentOnline(true);
                    setAgentVersion(data.version || '1.0.0');
                    return true;
                }
            } catch (_) {}
        }
        return false;
    };

    const addFailedPrintJob = (
        target: 'kasir' | 'dapur' | 'bar',
        error: string,
        sale: any,
        cartData: any[],
        store: any,
        compName: string,
        cfg: any
    ) => {
        const inv = sale?.invoiceNumber || '-';
        const cust = sale?.customerName || 'Walk-in';
        const jobId = `${inv}-${target}-${Date.now()}`;
        setFailedPrintJobs(prev => {
            // Hindari duplikat untuk invoice + target yang sama
            const filtered = prev.filter(j => !(j.invoiceNumber === inv && j.target === target));
            return [{
                id: jobId,
                target,
                invoiceNumber: inv,
                customerName: cust,
                error,
                sale,
                cart: cartData,
                store,
                companyName: compName,
                config: cfg,
                createdAt: Date.now()
            }, ...filtered].slice(0, 10);
        });
    };

    const handleRetryFailedJob = async (job: typeof failedPrintJobs[number]) => {
        if (retryingFailedJobId) return;
        setRetryingFailedJobId(job.id);
        try {
            const reachable = await ensureAgentReachable();
            if (!reachable) {
                playPrinterAlertSound();
                toast.error("Print Agent LAN sedang tidak merespons. Pastikan jendela start.bat aktif.");
                return;
            }
            const latestConfig = {
                kasir: { ip: agentKasirIp.trim(), port: 9100, enabled: agentKasirEnabled, copies: agentKasirCopies },
                dapur: { ip: agentDapurIp.trim(), port: 9100, enabled: agentDapurEnabled, copies: agentDapurCopies },
                bar: { ip: agentBarIp.trim(), port: 9100, enabled: agentBarEnabled, copies: agentBarCopies }
            };
            const res = await fetchWithTimeout(`${agentBaseUrlRef.current}/print`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sale: job.sale,
                    cart: job.cart,
                    companyName: job.companyName,
                    store: job.store,
                    config: latestConfig,
                    targets: [job.target]
                })
            }, 45000);
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
                throw new Error(data?.error || `HTTP ${res.status} dari Print Agent`);
            }
            const targetRes = data.results?.[job.target];
            if (targetRes?.success) {
                toast.success(`✅ Cetak ulang ${job.target.toUpperCase()} (${job.customerName}) BERHASIL!`, { duration: 4000 });
                setFailedPrintJobs(prev => prev.filter(j => j.id !== job.id));
            } else {
                playPrinterAlertSound();
                const errMsg = targetRes?.error || targetRes?.reason || 'Printer tidak merespons';
                toast.error(`⚠️ Masih gagal cetak ${job.target.toUpperCase()}: ${errMsg}`, { duration: 7000 });
                setFailedPrintJobs(prev => prev.map(j => j.id === job.id ? { ...j, error: errMsg } : j));
            }
        } catch (e: any) {
            playPrinterAlertSound();
            toast.error(`Gagal menghubungi Print Agent: ${e.message}`);
        } finally {
            setRetryingFailedJobId(null);
        }
    };

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const localKasir = localStorage.getItem('lan_print_kasir_ip');
            const localDapur = localStorage.getItem('lan_print_dapur_ip');
            const localBar = localStorage.getItem('lan_print_bar_ip');
            if (localKasir) setAgentKasirIp(localKasir);
            if (localDapur) setAgentDapurIp(localDapur);
            if (localBar) setAgentBarIp(localBar);

            const kEn = localStorage.getItem('lan_print_kasir_enabled');
            const dEn = localStorage.getItem('lan_print_dapur_enabled');
            const bEn = localStorage.getItem('lan_print_bar_enabled');
            if (kEn !== null) setAgentKasirEnabled(kEn !== 'false');
            if (dEn !== null) setAgentDapurEnabled(dEn !== 'false');
            if (bEn !== null) setAgentBarEnabled(bEn !== 'false');

            const kCop = localStorage.getItem('lan_print_kasir_copies');
            const dCop = localStorage.getItem('lan_print_dapur_copies');
            const bCop = localStorage.getItem('lan_print_bar_copies');
            if (kCop) setAgentKasirCopies(Math.max(1, parseInt(kCop) || 1));
            if (dCop) setAgentDapurCopies(Math.max(1, parseInt(dCop) || 1));
            if (bCop) setAgentBarCopies(Math.max(1, parseInt(bCop) || 1));

            const combine = localStorage.getItem('pos_browser_combine_tickets');
            if (combine !== null) setBrowserCombineTickets(combine === 'true');

            const savedStoreName = localStorage.getItem('pos_receipt_store_name');
            const savedStoreAddress = localStorage.getItem('pos_receipt_store_address');
            const savedStorePhone = localStorage.getItem('pos_receipt_store_phone');
            const savedStoreFooter = localStorage.getItem('pos_receipt_store_footer');

            if (savedStoreName) setReceiptStoreName(savedStoreName);
            if (savedStoreAddress) setReceiptStoreAddress(savedStoreAddress);
            if (savedStorePhone) setReceiptStorePhone(savedStorePhone);
            if (savedStoreFooter) setReceiptStoreFooter(savedStoreFooter);
        }
        checkPrintAgent();
        const interval = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            checkPrintAgent();
        }, 20000);
        return () => clearInterval(interval);
    }, []);

    // Audio Alert saat printer gagal mencetak (Web Audio API - pakai shared AudioContext agar tidak bocor memori)
    const playPrinterAlertSound = () => {
        try {
            const ctx = getSharedAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            
            // Double warning beep (520Hz & 880Hz)
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sawtooth';
            
            // Beep 1
            osc.frequency.setValueAtTime(520, now);
            osc.frequency.setValueAtTime(880, now + 0.12);
            gain.gain.setValueAtTime(0.35, now);
            gain.gain.setValueAtTime(0.01, now + 0.25);
            
            // Beep 2
            osc.frequency.setValueAtTime(520, now + 0.35);
            osc.frequency.setValueAtTime(880, now + 0.47);
            gain.gain.setValueAtTime(0.35, now + 0.35);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.75);
        } catch (e) {
            console.warn("Audio alert error", e);
        }
    };

    const triggerBrowserPrint = (target: 'all' | 'kasir' | 'dapur' | 'bar') => {
        setBrowserPrintTarget(target);
        setTimeout(() => {
            window.print();
        }, 80);
    };

    const handlePrintAll = async () => {
        if (!lastSale || lastCart.length === 0) {
            toast.error("Tidak ada data struk untuk dicetak");
            return;
        }
        if (isPrintingRef.current) return;
        isPrintingRef.current = true;
        setIsPrinting(true);
        const finalDisplayName = receiptStoreName.trim() || companyName || "AIVOLA POS";
        const baseStore = {
            name: finalDisplayName,
            address: receiptStoreAddress.trim(),
            phone: receiptStorePhone.trim(),
            footer: receiptStoreFooter.trim()
        };
        const fullConfig = {
            kasir: { ip: agentKasirIp.trim(), port: 9100, enabled: agentKasirEnabled, copies: agentKasirCopies },
            dapur: { ip: agentDapurIp.trim(), port: 9100, enabled: agentDapurEnabled, copies: agentDapurCopies },
            bar: { ip: agentBarIp.trim(), port: 9100, enabled: agentBarEnabled, copies: agentBarCopies }
        };
        // Jika Printer Bar dinonaktifkan (outlet hanya memakai Printer Kasir + Dapur),
        // arahkan semua item ke Dapur (fnbType: 'FOOD') agar pesanan minuman tetap tercetak di Dapur.
        const forceFoodForAgent = (!agentBarEnabled || !agentBarIp.trim()) && agentDapurEnabled;
        const cartForAgent = lastCart.map(it => toAgentCartItem(it, forceFoodForAgent));

        try {
            const agentReady = await ensureAgentReachable();
            if (agentReady) {
                try {
                    toast.loading("Mengirim ke printer jaringan...", { id: "agent-print" });

                    // Sinkronkan config ke agent terlebih dahulu (penting untuk agent versi lama yang membaca config global dari POST /config)
                    await fetchWithTimeout(`${agentBaseUrlRef.current}/config`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(fullConfig)
                    }, 3000).catch(() => {});

                    const payload = {
                        sale: lastSale,
                        cart: cartForAgent,
                        companyName: finalDisplayName,
                        store: baseStore,
                        config: fullConfig
                    };
                    const res = await fetchWithTimeout(`${agentBaseUrlRef.current}/print`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload)
                    }, 45000);
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data?.success) {
                        throw new Error(data?.error || `Print Agent gagal (HTTP ${res.status})`);
                    }
                    if (data.success) {
                        // Fallback otomatis jika LAN Print Agent di PC kasir masih versi lama (belum support agentVersion/copiesPrinted)
                        const isLegacyAgent =
                            !data.agentVersion &&
                            !data.results?.kasir?.copiesPrinted &&
                            !data.results?.dapur?.copiesPrinted &&
                            !data.results?.bar?.copiesPrinted;

                        const maxCopies = Math.max(
                            agentKasirEnabled ? agentKasirCopies : 1,
                            agentDapurEnabled ? agentDapurCopies : 1,
                            agentBarEnabled ? agentBarCopies : 1
                        );

                        if (isLegacyAgent && maxCopies > 1) {
                            try {
                                for (let round = 2; round <= maxCopies; round++) {
                                    const needKasir = agentKasirEnabled && agentKasirCopies >= round;
                                    const needDapur = agentDapurEnabled && agentDapurCopies >= round;
                                    const needBar = agentBarEnabled && agentBarCopies >= round;

                                    if (!needKasir && !needDapur && !needBar) continue;

                                    const roundConfig = {
                                        kasir: { ip: agentKasirIp.trim(), port: 9100, enabled: needKasir, copies: 1 },
                                        dapur: { ip: agentDapurIp.trim(), port: 9100, enabled: needDapur, copies: 1 },
                                        bar: { ip: agentBarIp.trim(), port: 9100, enabled: needBar, copies: 1 }
                                    };

                                    // Wajib update POST /config dulu karena agent versi lama mengabaikan payload.config di dalam POST /print!
                                    await fetchWithTimeout(`${agentBaseUrlRef.current}/config`, {
                                        method: "POST",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify(roundConfig)
                                    }, 3000).catch(() => {});

                                    await new Promise(r => setTimeout(r, 350));

                                    await fetchWithTimeout(`${agentBaseUrlRef.current}/print`, {
                                        method: "POST",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({
                                            sale: lastSale,
                                            cart: cartForAgent,
                                            companyName: finalDisplayName,
                                            store: baseStore,
                                            config: roundConfig
                                        })
                                    }, 30000);
                                }
                            } finally {
                                // Kembalikan config asli ke agent setelah semua round selesai
                                await fetchWithTimeout(`${agentBaseUrlRef.current}/config`, {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify(fullConfig)
                                }, 3000).catch(() => {});
                            }
                        }

                        // Tampilkan info detail hasil cetak per printer (Kasir, Dapur, Bar)
                        const infoParts: string[] = [];
                        const failedTargets: string[] = [];
                        const succeededTargets: Array<'kasir' | 'dapur' | 'bar'> = [];

                        if (data.results?.kasir?.success) {
                            infoParts.push(`Kasir (${agentKasirCopies}x)`);
                            succeededTargets.push('kasir');
                        } else if (agentKasirEnabled && data.results?.kasir?.error) {
                            failedTargets.push(`Kasir: ${data.results.kasir.error}`);
                            addFailedPrintJob('kasir', data.results.kasir.error, lastSale, cartForAgent, baseStore, finalDisplayName, fullConfig);
                        }

                        if (data.results?.dapur?.success) {
                            infoParts.push(`Dapur (${agentDapurCopies}x)`);
                            succeededTargets.push('dapur');
                        } else if (agentDapurEnabled && data.results?.dapur?.skipped) {
                            infoParts.push(`Dapur dilewati (${data.results.dapur.reason || 'Bukan menu makanan'})`);
                        } else if (agentDapurEnabled && data.results?.dapur?.error) {
                            failedTargets.push(`DAPUR (${agentDapurIp}): ${data.results.dapur.error}`);
                            addFailedPrintJob('dapur', data.results.dapur.error, lastSale, cartForAgent, baseStore, finalDisplayName, fullConfig);
                        }

                        if (data.results?.bar?.success) {
                            infoParts.push(`Bar (${agentBarCopies}x)`);
                            succeededTargets.push('bar');
                        } else if (agentBarEnabled && data.results?.bar?.error) {
                            failedTargets.push(`BAR (${agentBarIp}): ${data.results.bar.error}`);
                            addFailedPrintJob('bar', data.results.bar.error, lastSale, cartForAgent, baseStore, finalDisplayName, fullConfig);
                        }

                        if (succeededTargets.length > 0 && lastSale?.invoiceNumber) {
                            setFailedPrintJobs(prev => prev.filter(j => !(j.invoiceNumber === lastSale.invoiceNumber && succeededTargets.includes(j.target))));
                        }

                        if (failedTargets.length > 0) {
                            playPrinterAlertSound();
                            toast.error(
                                `⚠️ GAGAL CETAK: ${failedTargets.join(' | ')} — Klik tombol "Cetak Ulang" di bar merah atas!`,
                                { id: "agent-print", duration: 10000 }
                            );
                        } else {
                            toast.success(
                                infoParts.length > 0
                                    ? `Terkirim: ${infoParts.join(' • ')}`
                                    : "Pesanan sukses dikirim ke printer yang aktif!",
                                { id: "agent-print", duration: 4000 }
                            );
                        }
                        return;
                    }
                } catch (e: any) {
                    console.error("Print agent error:", e);
                    playPrinterAlertSound();
                    if (agentDapurEnabled) {
                        addFailedPrintJob('dapur', e.message || 'Koneksi Print Agent terputus', lastSale, cartForAgent, baseStore, finalDisplayName, fullConfig);
                    }
                    toast.error("Gagal koneksi ke Print Agent, membuka dialog print browser...", { id: "agent-print", duration: 6000 });
                }
            }
            triggerBrowserPrint(browserCombineTickets ? 'all' : 'kasir');
        } finally {
            isPrintingRef.current = false;
            setIsPrinting(false);
        }
    };

    // Cetak ulang khusus satu target printer (Kasir, Dapur, atau Bar)
    const handlePrintTarget = async (target: 'all' | 'kasir' | 'dapur' | 'bar') => {
        if (target === 'all') {
            return handlePrintAll();
        }
        if (!lastSale || lastCart.length === 0) {
            toast.error("Tidak ada data struk untuk dicetak");
            return;
        }
        if (isPrintingRef.current) return;
        isPrintingRef.current = true;
        setIsPrinting(true);
        const finalDisplayName = receiptStoreName.trim() || companyName || "AIVOLA POS";
        const baseStore = {
            name: finalDisplayName,
            address: receiptStoreAddress.trim(),
            phone: receiptStorePhone.trim(),
            footer: receiptStoreFooter.trim()
        };
        const fullConfig = {
            kasir: { ip: agentKasirIp.trim(), port: 9100, enabled: agentKasirEnabled, copies: agentKasirCopies },
            dapur: { ip: agentDapurIp.trim(), port: 9100, enabled: agentDapurEnabled, copies: agentDapurCopies },
            bar: { ip: agentBarIp.trim(), port: 9100, enabled: agentBarEnabled, copies: agentBarCopies }
        };
        const forceFoodForAgent = (!agentBarEnabled || !agentBarIp.trim()) && agentDapurEnabled;
        const cartForAgent = lastCart.map(it => toAgentCartItem(it, forceFoodForAgent));

        try {
            const agentReady = await ensureAgentReachable();
            if (agentReady) {
                try {
                    toast.loading(`Mengirim ke printer ${target.toUpperCase()}...`, { id: `agent-print-${target}` });

                    const payload = {
                        sale: lastSale,
                        cart: cartForAgent,
                        companyName: finalDisplayName,
                        store: baseStore,
                        config: fullConfig,
                        targets: [target]
                    };

                    const res = await fetchWithTimeout(`${agentBaseUrlRef.current}/print`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload)
                    }, 45000);
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data?.success) {
                        throw new Error(data?.error || `Print Agent gagal (HTTP ${res.status})`);
                    }
                    const targetResult = data.results?.[target];

                    if (targetResult?.success) {
                        if (lastSale?.invoiceNumber) {
                            setFailedPrintJobs(prev => prev.filter(j => !(j.invoiceNumber === lastSale.invoiceNumber && j.target === target)));
                        }
                        toast.success(`Tiket ${target.toUpperCase()} berhasil dicetak! (${targetResult.copiesPrinted || 1}x)`, {
                            id: `agent-print-${target}`,
                            duration: 4000
                        });
                    } else if (targetResult?.skipped) {
                        toast(`Tiket ${target.toUpperCase()} dilewati: ${targetResult.reason || 'Tidak ada item'}`, {
                            id: `agent-print-${target}`,
                            duration: 4000
                        });
                    } else if (targetResult?.error) {
                        playPrinterAlertSound();
                        addFailedPrintJob(target, targetResult.error, lastSale, cartForAgent, baseStore, finalDisplayName, fullConfig);
                        toast.error(`⚠️ Printer ${target.toUpperCase()} GAGAL: ${targetResult.error}`, {
                            id: `agent-print-${target}`,
                            duration: 8000
                        });
                    } else {
                        toast.success(`Perintah cetak ${target.toUpperCase()} terkirim`, { id: `agent-print-${target}` });
                    }
                    return;
                } catch (e: any) {
                    console.error("Print agent target error:", e);
                    playPrinterAlertSound();
                    addFailedPrintJob(target, e.message || 'Koneksi Print Agent terputus', lastSale, cartForAgent, baseStore, finalDisplayName, fullConfig);
                    toast.error(`Gagal koneksi ke Print Agent: ${e.message}`, { id: `agent-print-${target}` });
                }
            }
            triggerBrowserPrint(target);
        } finally {
            isPrintingRef.current = false;
            setIsPrinting(false);
        }
    };

    const handleTestAgentPrint = async (target: string, ip: string) => {
        if (!printAgentOnline) {
            toast.error("Print Agent belum aktif. Buka folder lan-print-agent lalu jalankan start.bat / start.sh terlebih dahulu!");
            return;
        }
        const copies = target === 'kasir' ? agentKasirCopies : (target === 'dapur' ? agentDapurCopies : agentBarCopies);
        setAgentTesting(target);
        try {
            const res = await fetchWithTimeout(`${agentBaseUrlRef.current}/test-print`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ target, ip: ip.trim(), copies })
            }, 30000);
            const data = await res.json();
            if (data.success) {
                // Fallback otomatis jika LAN Print Agent di PC kasir masih versi lama (belum support copiesPrinted)
                if (!data.copiesPrinted && copies > 1) {
                    for (let i = 2; i <= copies; i++) {
                        await new Promise(r => setTimeout(r, 350));
                        await fetchWithTimeout(`${agentBaseUrlRef.current}/test-print`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ target, ip: ip.trim(), copies: 1 })
                        }, 30000);
                    }
                }
                toast.success(`Test print ${target.toUpperCase()} (${ip.trim()}) ${copies}x berhasil!`);
            } else {
                toast.error(`Gagal test print: ${data.error || 'Cek koneksi printer'}`);
            }
        } catch (e: any) {
            toast.error(`Gagal menghubungi Print Agent: ${e.message}`);
        } finally {
            setAgentTesting(null);
        }
    };

    const handleSaveAgentConfig = async () => {
        const cleanKasir = agentKasirIp.trim();
        const cleanDapur = agentDapurIp.trim();
        const cleanBar = agentBarIp.trim();
        const cleanStoreName = receiptStoreName.trim();
        const cleanStoreAddress = receiptStoreAddress.trim();
        const cleanStorePhone = receiptStorePhone.trim();
        const cleanStoreFooter = receiptStoreFooter.trim();

        // Selalu simpan ke localStorage browser agar tidak hilang walau agent mati / reload browser
        if (typeof window !== 'undefined') {
            localStorage.setItem('lan_print_kasir_ip', cleanKasir);
            localStorage.setItem('lan_print_dapur_ip', cleanDapur);
            localStorage.setItem('lan_print_bar_ip', cleanBar);
            localStorage.setItem('lan_print_kasir_enabled', String(agentKasirEnabled));
            localStorage.setItem('lan_print_dapur_enabled', String(agentDapurEnabled));
            localStorage.setItem('lan_print_bar_enabled', String(agentBarEnabled));
            localStorage.setItem('lan_print_kasir_copies', String(agentKasirCopies));
            localStorage.setItem('lan_print_dapur_copies', String(agentDapurCopies));
            localStorage.setItem('lan_print_bar_copies', String(agentBarCopies));
            localStorage.setItem('pos_browser_combine_tickets', String(browserCombineTickets));

            localStorage.setItem('pos_receipt_store_name', cleanStoreName);
            localStorage.setItem('pos_receipt_store_address', cleanStoreAddress);
            localStorage.setItem('pos_receipt_store_phone', cleanStorePhone);
            localStorage.setItem('pos_receipt_store_footer', cleanStoreFooter);
        }

        const newConfig = {
            kasir: { ip: cleanKasir, port: 9100, enabled: agentKasirEnabled, copies: agentKasirCopies },
            dapur: { ip: cleanDapur, port: 9100, enabled: agentDapurEnabled, copies: agentDapurCopies },
            bar: { ip: cleanBar, port: 9100, enabled: agentBarEnabled, copies: agentBarCopies }
        };

        if (printAgentOnline) {
            try {
                const res = await fetchWithTimeout(`${agentBaseUrlRef.current}/config`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(newConfig)
                }, 5000);
                if (res.ok) {
                    toast.success("Pengaturan identitas struk & printer berhasil disimpan!");
                    setShowAgentSettingsModal(false);
                    showAgentSettingsModalRef.current = false;
                    checkPrintAgent();
                    return;
                }
            } catch (e: any) {
                console.error("Gagal sinkron config ke Print Agent:", e);
            }
        }

        toast.success("Pengaturan identitas struk berhasil disimpan!");
        setShowAgentSettingsModal(false);
        showAgentSettingsModalRef.current = false;
    };

    const fetchPendingBills = async (isSilent = false) => {
        try {
            const userBranchId = typeof window !== 'undefined' ? localStorage.getItem('userBranchId') : null;
            const endpoint = '/pos/pending' + (userBranchId ? `?branchId=${userBranchId}` : '');
            const res = await api.get(endpoint);
            const data = res.data || [];

            if (isSilent && !isFirstPendingFetch.current && data.length > prevPendingCountRef.current) {
                const diff = data.length - prevPendingCountRef.current;
                playChime();
                toast.success(`Ada ${diff} pesanan baru dari Tablet Satelit / Meja!`, {
                    icon: '🛎️',
                    duration: 4000
                });
            }

            isFirstPendingFetch.current = false;
            prevPendingCountRef.current = data.length;
            const nextSig = JSON.stringify(data);
            if (!isSilent || nextSig !== lastPendingSigRef.current) {
                lastPendingSigRef.current = nextSig;
                setPendingBills(data);
            }
        } catch (e) {
            if (!isSilent) console.error("Gagal mengambil pending bills:", e);
        }
    };

    const fetchActiveMobileOrders = async (isSilent = false) => {
        if (isFetchingMobileRef.current) return;
        isFetchingMobileRef.current = true;
        try {
            if (!isSilent) setMobileOrdersLoading(true);
            const userBranchId = typeof window !== 'undefined' ? localStorage.getItem('userBranchId') : null;
            let endpoint = '/sales?status=PENDING,PROCESSING,READY&saleType=ONLINE&includeItems=true';
            if (userBranchId) endpoint += `&branchId=${userBranchId}`;
            const res = await api.get(endpoint);
            const data = Array.isArray(res.data) ? res.data : [];

            const incomingIds = data.map((o: any) => Number(o?.id)).filter((id: number) => !isNaN(id) && id > 0);
            if (isFirstMobileFetch.current) {
                incomingIds.forEach((id: number) => seenMobileOrderIdsRef.current.add(id));
            } else {
                const trulyNewIds = incomingIds.filter((id: number) => !seenMobileOrderIdsRef.current.has(id));
                trulyNewIds.forEach((id: number) => seenMobileOrderIdsRef.current.add(id));
                if (trulyNewIds.length > 0) {
                    playChime();
                    toast.success(`Ada ${trulyNewIds.length} pesanan baru dari Mobile Order / Web!`, {
                        icon: '🔔',
                        duration: 6000
                    });
                }
            }

            isFirstMobileFetch.current = false;
            prevMobileCountRef.current = data.length;
            const nextSig = JSON.stringify(data);
            if (!isSilent || nextSig !== lastMobileSigRef.current) {
                lastMobileSigRef.current = nextSig;
                setActiveMobileOrders(data);
            }
        } catch (e) {
            if (!isSilent) console.error("Gagal mengambil pesanan mobile aktif:", e);
        } finally {
            isFetchingMobileRef.current = false;
            if (!isSilent) setMobileOrdersLoading(false);
        }
    };

    const sanitizeOnlineOrderNotes = (rawNotes: any): string => {
        if (!rawNotes) return '';
        let cleaned = String(rawNotes)
            .replace(/\[(?:MIDTRANS|XENDIT)\]\s*https?:\/\/\S+/gi, '')
            .replace(/\[Metode:\s*[^\]]+\]/gi, '')
            .replace(/\[Ref:\s*[^\]]+\]/gi, '')
            .replace(/Pre-Order from Aivola GO/gi, '')
            .replace(/Order from Aivola GO/gi, '')
            .replace(/\r?\n\s*\r?\n/g, '\n')
            .trim();
        return cleaned;
    };

    const formatOnlinePaymentLabel = (order: any): string => {
        const pm = String(order?.paymentMethod || '').trim();
        const pmUpper = pm.toUpperCase();
        const rawNotes = String(order?.notes || '');
        if (pmUpper === 'POIN') return 'POIN';
        if (
            rawNotes.includes('[MIDTRANS]') ||
            rawNotes.includes('[XENDIT]') ||
            Number(order?.platformFee || 0) > 0 ||
            pmUpper.includes('ONLINE')
        ) {
            return 'ONLINE (AIVOLA)';
        }
        return pm || 'Bayar di Kasir';
    };

    const buildMobileOrderPrintData = (
        order: any,
        overrides?: { paymentMethod?: string; paidAmount?: number; changeAmount?: number }
    ) => {
        const formattedCart: CartItem[] = (order.items || []).map((it: any, idx: number) => ({
            id: it.productId || it.id || idx,
            cartId: `mobile_${order.id}_${idx}`,
            name: it.name || it.product?.name || 'Item',
            price: Number(it.price) || 0,
            qty: Number(it.quantity || it.qty) || 1,
            stock: 999,
            unit: 'pcs',
            modifiers: it.modifiers,
            fnbType: it.fnbType || it.product?.fnbType,
            category: it.category || it.product?.category
        }));
        const itemsSubtotal = formattedCart.reduce((acc, it) => acc + (Number(it.price) * Number(it.qty)), 0);
        const cleanedNotes = sanitizeOnlineOrderNotes(order.notes);
        const resolvedPayment = overrides?.paymentMethod || formatOnlinePaymentLabel(order);
        const saleForPrint = {
            ...order,
            items: formattedCart,
            subtotal: itemsSubtotal,
            notes: cleanedNotes || null,
            cashierName: order.salespersonName || 'Pesanan Online',
            paymentMethod: resolvedPayment,
            voucherCode: order.voucherCode || null,
            voucherDiscountAmount: Number(order.voucherDiscountAmount || 0),
            memberDiscountAmount: Number(order.memberDiscountAmount || 0),
            pointsUsed: Number(order.pointsUsed || 0),
            paidAmount: overrides?.paidAmount !== undefined ? overrides.paidAmount : Number(order.totalAmount || 0),
            changeAmount: overrides?.changeAmount !== undefined ? overrides.changeAmount : 0
        };
        return { formattedCart, saleForPrint };
    };

    // Auto-cetak tiket Dapur & Bar via LAN Print Agent saat kasir klik "Terima Pesanan"
    const printMobileKitchenBarToAgent = async (order: any) => {
        if (!agentDapurEnabled && !agentBarEnabled) return;
        try {
            const agentReady = await ensureAgentReachable();
            if (!agentReady) return;
            const { formattedCart, saleForPrint } = buildMobileOrderPrintData(order);
            if (formattedCart.length === 0) return;

            const finalDisplayName = receiptStoreName.trim() || companyName || "AIVOLA POS";
            const baseStore = {
                name: finalDisplayName,
                address: receiptStoreAddress.trim(),
                phone: receiptStorePhone.trim(),
                footer: receiptStoreFooter.trim()
            };
            const kitchenBarConfig = {
                kasir: { ip: agentKasirIp.trim(), port: 9100, enabled: false, copies: 1 },
                dapur: { ip: agentDapurIp.trim(), port: 9100, enabled: agentDapurEnabled, copies: agentDapurCopies },
                bar: { ip: agentBarIp.trim(), port: 9100, enabled: agentBarEnabled, copies: agentBarCopies }
            };
            const forceFoodForAgent = (!agentBarEnabled || !agentBarIp.trim()) && agentDapurEnabled;
            const cartForAgent = formattedCart.map(it => toAgentCartItem(it, forceFoodForAgent));

            const res = await fetchWithTimeout(`${agentBaseUrlRef.current}/print`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sale: saleForPrint,
                    cart: cartForAgent,
                    companyName: finalDisplayName,
                    store: baseStore,
                    config: kitchenBarConfig
                })
            }, 25000);
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
                const printed: string[] = [];
                if (data.results?.dapur?.success) printed.push('Dapur');
                if (data.results?.bar?.success) printed.push('Bar');
                if (printed.length > 0) {
                    toast.success(`Tiket ${printed.join(' & ')} otomatis dicetak!`, { icon: '🖨️', duration: 3500 });
                }
            }
        } catch (err) {
            console.warn('[POS] Auto-print Dapur/Bar pesanan online dilewati:', err);
        }
    };

    const handleUpdateMobileOrderStatus = async (orderId: number, newStatus: string) => {
        setUpdatingOrderId(orderId);
        try {
            const targetOrder = activeMobileOrders.find((o) => o.id === orderId);
            const payload: any = { status: newStatus };
            if (newStatus === 'PAID' || newStatus === 'PROCESSING') {
                if (selectedAccount) payload.accountId = selectedAccount;
            }
            await api.patch(`/sales/${orderId}/status`, payload);
            toast.success(`Status pesanan berhasil diubah ke ${newStatus}`);
            if (newStatus === 'PROCESSING' && targetOrder) {
                // Non-blocking: langsung kirim tiket Dapur & Bar jika LAN Print Agent aktif
                printMobileKitchenBarToAgent(targetOrder);
            }
            await fetchActiveMobileOrders(true);
        } catch (e: any) {
            toast.error("Gagal mengubah status: " + (e.response?.data?.error || e.message));
        } finally {
            setUpdatingOrderId(null);
        }
    };

    const handlePrintMobileOrder = (order: any, overrides?: { paymentMethod?: string; paidAmount?: number; changeAmount?: number }) => {
        const { formattedCart, saleForPrint } = buildMobileOrderPrintData(order, overrides);
        setLastCart(formattedCart);
        setLastSale(saleForPrint);
        setShowReceipt(true);
    };

    const handleOpenMobilePaymentModal = (order: any) => {
        setSelectedMobileOrderForPayment(order);
        setMobilePaymentMethod('TUNAI');
        setMobileCashReceived(Number(order.totalAmount) || 0);
        setMobilePaymentReference('');
        setMobileAutoPrintReceipt(true);
        setShowMobilePaymentModal(true);
    };

    const getMobileQuickCashOptions = (total: number) => {
        const options = [total];
        const roundSteps = [10000, 20000, 50000, 100000];
        for (const step of roundSteps) {
            const rounded = Math.ceil(total / step) * step;
            if (rounded > total && !options.includes(rounded)) {
                options.push(rounded);
            }
        }
        return options.slice(0, 4);
    };

    const handleConfirmMobilePayment = async () => {
        if (!selectedMobileOrderForPayment) return;
        const order = selectedMobileOrderForPayment;
        const totalAmount = Number(order.totalAmount) || 0;
        const cashVal = Number(mobileCashReceived) || 0;

        if (mobilePaymentMethod === 'TUNAI' && cashVal < totalAmount) {
            toast.error("Nominal uang tunai diterima kurang dari total belanja!");
            return;
        }

        setIsSubmittingMobilePayment(true);
        try {
            const paidAmt = mobilePaymentMethod === 'TUNAI' ? cashVal : totalAmount;
            const changeAmt = mobilePaymentMethod === 'TUNAI' ? Math.max(0, cashVal - totalAmount) : 0;

            const payload: any = {
                status: 'COMPLETED',
                paymentMethod: mobilePaymentMethod,
                paidAmount: paidAmt,
                changeAmount: changeAmt,
                paymentReference: mobilePaymentReference ? mobilePaymentReference.trim() : undefined
            };
            if (selectedAccount) {
                payload.accountId = selectedAccount;
            }

            await api.patch(`/sales/${order.id}/status`, payload);
            toast.success(`Pembayaran pesanan #${order.invoiceNumber} berhasil diselesaikan!`);

            if (mobileAutoPrintReceipt) {
                handlePrintMobileOrder(order, {
                    paymentMethod: mobilePaymentMethod,
                    paidAmount: paidAmt,
                    changeAmount: changeAmt
                });
            }

            setShowMobilePaymentModal(false);
            setSelectedMobileOrderForPayment(null);
            setShowMobileOrdersModal(false);
            await fetchActiveMobileOrders(true);
        } catch (e: any) {
            toast.error("Gagal menyelesaikan pembayaran: " + (e.response?.data?.error || e.message));
        } finally {
            setIsSubmittingMobilePayment(false);
        }
    };

    // Auto-sync polling pesanan mobile online setiap 5 detik (dan pending bills setiap 15 detik)
    useEffect(() => {
        fetchActiveMobileOrders(true);
        let tick = 0;
        const timer = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            tick += 1;
            fetchActiveMobileOrders(true);
            if (tick % 3 === 0) {
                fetchPendingBills(true);
            }
        }, 5000);
        const onVisible = () => {
            if (typeof document !== 'undefined' && !document.hidden) {
                fetchPendingBills(true);
                fetchActiveMobileOrders(true);
            }
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', onVisible);
        }
        return () => {
            clearInterval(timer);
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', onVisible);
            }
        };
    }, []);

    const handleHoldBill = async (overridePrintKitchenBar?: boolean, overridePrintKasirSlip?: boolean) => {
        if (cart.length === 0) {
            toast.error("Keranjang masih kosong");
            return;
        }

        const finalLabel = holdLabel.trim() || (customerName && customerName !== 'Pelanggan Walk-in' ? customerName : `Meja #${pendingBills.length + 1}`);
        setHoldLoading(true);
        try {
            // Jika sebelumnya melanjutkan pending bill, hapus bill lama agar tidak dobel
            if (activePendingBillId) {
                try {
                    await api.delete(`/pos/pending/${activePendingBillId}`);
                } catch (e) {}
            }

            const userBranchId = typeof window !== 'undefined' ? localStorage.getItem('userBranchId') : null;
            const res = await api.post('/pos/hold', {
                label: finalLabel,
                items: cart.map(item => ({
                    id: item.id,
                    productId: item.id,
                    name: item.name,
                    price: item.price,
                    qty: item.qty,
                    quantity: item.qty,
                    image: item.image,
                    modifiers: item.modifiers,
                    cartId: item.cartId,
                    fnbType: item.fnbType,
                    notes: item.notes
                })),
                saleType,
                branchId: userBranchId ? Number(userBranchId) : undefined
            });

            const queueNum = res.data?.queueNumber || '-';
            const shouldPrintKB = overridePrintKitchenBar !== undefined ? overridePrintKitchenBar : holdPrintKitchenBar;
            const shouldPrintKasir = overridePrintKasirSlip !== undefined ? overridePrintKasirSlip : holdPrintKasirSlip;

            // Cetak tiket jika printer agent aktif dan opsi cetak dipilih
            let holdPrintFailed = false;
            const wantPrintOnHold = shouldPrintKB || shouldPrintKasir;
            const agentReadyForHold = wantPrintOnHold ? await ensureAgentReachable() : false;
            const finalDisplayNameForHold = receiptStoreName.trim() || companyName || "AIVOLA POS";
            const baseStoreForHold = {
                name: finalDisplayNameForHold,
                address: receiptStoreAddress.trim(),
                phone: receiptStorePhone.trim(),
                footer: receiptStoreFooter.trim()
            };
            const fullConfigForHold = {
                kasir: { ip: agentKasirIp.trim(), port: 9100, enabled: agentKasirEnabled, copies: agentKasirCopies },
                dapur: { ip: agentDapurIp.trim(), port: 9100, enabled: agentDapurEnabled, copies: agentDapurCopies },
                bar: { ip: agentBarIp.trim(), port: 9100, enabled: agentBarEnabled, copies: agentBarCopies }
            };
            const forceFoodForHold = (!agentBarEnabled || !agentBarIp.trim()) && agentDapurEnabled;
            const cartForHoldAgent = cart.map(it => toAgentCartItem(it, forceFoodForHold));
            const holdSalePayload = {
                invoiceNumber: `HOLD #${queueNum}`,
                queueNumber: queueNum,
                customerName: finalLabel,
                cashierName: typeof window !== 'undefined' ? localStorage.getItem('userName') || 'Kasir' : 'Kasir',
                saleType,
                isHoldBill: true,
                totalAmount: finalTotalAmount,
                taxAmount,
                taxRate,
                createdAt: new Date()
            };

            if (wantPrintOnHold && !agentReadyForHold) {
                holdPrintFailed = true;
                playPrinterAlertSound();
                if (shouldPrintKB && agentDapurEnabled) {
                    addFailedPrintJob('dapur', 'Print Agent LAN tidak terhubung', holdSalePayload, cartForHoldAgent, baseStoreForHold, finalDisplayNameForHold, fullConfigForHold);
                }
                if (shouldPrintKB && agentBarEnabled && agentBarIp.trim()) {
                    addFailedPrintJob('bar', 'Print Agent LAN tidak terhubung', holdSalePayload, cartForHoldAgent, baseStoreForHold, finalDisplayNameForHold, fullConfigForHold);
                }
                toast.error(`⚠️ Hold #${queueNum} tersimpan, TAPI Print Agent LAN offline! Nyalakan start.bat lalu klik "Cetak Ulang" di bar merah atas.`, { duration: 9000 });
            } else if (agentReadyForHold && wantPrintOnHold) {
                const printTargets: string[] = [];
                if (shouldPrintKasir && agentKasirEnabled) printTargets.push('kasir');
                if (shouldPrintKB && agentDapurEnabled) printTargets.push('dapur');
                if (shouldPrintKB && agentBarEnabled) printTargets.push('bar');

                if (printTargets.length > 0) {
                    try {
                        const printRes = await fetchWithTimeout(`${agentBaseUrlRef.current}/print`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                sale: holdSalePayload,
                                cart: cartForHoldAgent,
                                companyName: finalDisplayNameForHold,
                                store: baseStoreForHold,
                                config: fullConfigForHold,
                                targets: printTargets
                            })
                        }, 45000);
                        const printData = await printRes.json().catch(() => ({}));
                        if (!printRes.ok || !printData?.success) {
                            throw new Error(printData?.error || `Print Agent gagal (HTTP ${printRes.status})`);
                        }
                        for (const t of printTargets as Array<'kasir' | 'dapur' | 'bar'>) {
                            const r = printData?.results?.[t];
                            if (r?.error) {
                                holdPrintFailed = true;
                                addFailedPrintJob(t, r.error, holdSalePayload, cartForHoldAgent, baseStoreForHold, finalDisplayNameForHold, fullConfigForHold);
                            }
                        }
                        if (holdPrintFailed) {
                            playPrinterAlertSound();
                            toast.error(`⚠️ Hold #${queueNum} tersimpan, TAPI cetak Dapur/Bar GAGAL! Klik "Cetak Ulang" di bar merah atas.`, { duration: 9000 });
                        }
                    } catch (printErr: any) {
                        console.error("Hold bill print error:", printErr);
                        holdPrintFailed = true;
                        playPrinterAlertSound();
                        if (shouldPrintKB && agentDapurEnabled) {
                            addFailedPrintJob('dapur', printErr?.message || 'Koneksi Print Agent gagal', holdSalePayload, cartForHoldAgent, baseStoreForHold, finalDisplayNameForHold, fullConfigForHold);
                        }
                        toast.error(`⚠️ Hold #${queueNum} tersimpan, TAPI gagal kirim ke Print Agent!`, { duration: 8000 });
                    }
                }
            }

            if (!holdPrintFailed) {
                const printInfoMsg = shouldPrintKB
                    ? (shouldPrintKasir ? ' • Tiket Dapur, Bar & Slip Kasir Dicetak' : ' • Tiket Dapur & Bar Dicetak')
                    : (shouldPrintKasir ? ' • Slip Kasir Dicetak' : '');

                toast.success(`Pesanan "${finalLabel}" berhasil ditahan! Antrean #${queueNum}${printInfoMsg}`);
            }
            setCart([]);
            setEditingNoteCartId(null);
            setActivePendingBillId(null);
            setActivePendingBillLabel('');
            setHoldLabel('');
            setShowHoldModal(false);
            fetchPendingBills();
            broadcastToCustomerDisplay({ type: 'RESET' });
        } catch (err: any) {
            toast.error(err.response?.data?.error || "Gagal menahan pesanan");
        } finally {
            setHoldLoading(false);
        }
    };

    const handleResumePendingBill = (bill: any) => {
        let parsedItems: any[] = [];
        if (typeof bill.items === 'string') {
            try { parsedItems = JSON.parse(bill.items); } catch(e) {}
        } else if (Array.isArray(bill.items)) {
            parsedItems = bill.items;
        }

        if (!parsedItems || parsedItems.length === 0) {
            toast.error("Data pesanan tidak valid atau kosong.");
            return;
        }

        if (cart.length > 0) {
            if (!confirm("Keranjang saat ini berisi item aktif. Timpa keranjang dengan pesanan tertunda ini?")) {
                return;
            }
        }

        const restoredCart: CartItem[] = parsedItems.map((item: any, idx: number) => {
            const prodId = Number(item.id || item.productId);
            const existingProd = products.find(p => p.id === prodId);
            let extractedNote = typeof item.notes === 'string' ? item.notes.trim() : '';
            let normalizedModifiers: Record<string, any> | null = null;
            let rawMods = item.modifiers;
            if (typeof rawMods === 'string' && rawMods.trim()) {
                try { rawMods = JSON.parse(rawMods); } catch { rawMods = null; }
            }
            if (Array.isArray(rawMods)) {
                const modObj: Record<string, any> = {};
                rawMods.forEach((m: any, mIdx: number) => {
                    if (!m || typeof m !== 'object') return;
                    const gName = String(m.groupName || m.key || `Opsi ${mIdx + 1}`).trim();
                    const oName = String(m.optionName || m.name || '').trim();
                    if (gName.toLowerCase() === 'catatan') {
                        if (!extractedNote && oName) extractedNote = oName;
                        return;
                    }
                    if (oName) {
                        modObj[gName] = { ...m, name: oName, price: Number(m.price) || 0 };
                    }
                });
                if (Object.keys(modObj).length > 0) normalizedModifiers = modObj;
            } else if (rawMods && typeof rawMods === 'object') {
                const modObj: Record<string, any> = {};
                Object.entries(rawMods).forEach(([k, v]: [string, any]) => {
                    if (k.trim().toLowerCase() === 'catatan') {
                        const noteVal = typeof v === 'object' && v !== null ? String(v.optionName || v.name || '').trim() : String(v || '').trim();
                        if (!extractedNote && noteVal) extractedNote = noteVal;
                        return;
                    }
                    modObj[k] = v;
                });
                if (Object.keys(modObj).length > 0) normalizedModifiers = modObj;
            }
            return {
                id: prodId,
                name: item.name || existingProd?.name || 'Produk',
                price: Number(item.price || existingProd?.price || 0),
                qty: Number(item.qty || item.quantity || 1),
                stock: existingProd?.stock ?? 999,
                unit: existingProd?.unit || 'pcs',
                image: item.image || existingProd?.image,
                category: existingProd?.category,
                categoryId: existingProd?.categoryId,
                fnbType: item.fnbType || existingProd?.fnbType,
                notes: extractedNote || undefined,
                modifiers: normalizedModifiers,
                cartId: item.cartId || `${prodId}-${Date.now()}-${idx}`,
                isDiscountable: item.isDiscountable !== undefined ? item.isDiscountable : (existingProd?.isDiscountable ?? true)
            };
        });

        setCart(restoredCart);
        setActivePendingBillId(bill.id);
        setActivePendingBillLabel(bill.label || `Antrean #${bill.queueNumber}`);
        if (bill.label && !bill.label.startsWith('Meja #') && !bill.label.startsWith('Pesanan #')) {
            setCustomerName(bill.label);
        }
        if (bill.saleType) {
            setSaleType(bill.saleType);
        }
        setShowPendingBillsModal(false);
        toast.success(`Pesanan "${bill.label || `Antrean #${bill.queueNumber}`}" berhasil dimuat!`);
    };

    const handleDeletePendingBill = async (id: number) => {
        if (!confirm("Hapus pesanan tertunda ini?")) return;
        try {
            await api.delete(`/pos/pending/${id}`);
            toast.success("Pending bill berhasil dihapus.");
            if (activePendingBillId === id) {
                setActivePendingBillId(null);
                setActivePendingBillLabel('');
            }
            fetchPendingBills();
        } catch (err: any) {
            toast.error(err.response?.data?.error || "Gagal menghapus pending bill");
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const filteredProducts = useMemo(() => {
        return products.filter(p => {
            const matchSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase());
            const matchCat = selectedCategory ? p.categoryId === selectedCategory : true;
            return matchSearch && matchCat;
        });
    }, [products, searchTerm, selectedCategory]);

    const cartQtyMap = useMemo(() => {
        const m = new Map<number, number>();
        for (const item of cart) {
            m.set(item.id, (m.get(item.id) || 0) + item.qty);
        }
        return m;
    }, [cart]);

    const addToCart = useCallback((product: Product, withModifiers: any = null) => {
        if (product.trackStock !== false && product.stock <= 0) {
            toast.error("Stok habis!");
            return;
        }

        if (!withModifiers && product.customizations && product.customizations.length > 0) {
            setModifierProduct(product);
            setModifierSelections({});
            return;
        }

        setCart(prev => {
            const totalQtyInCart = prev
                .filter(item => item.id === product.id)
                .reduce((sum, item) => sum + item.qty, 0);
            if (product.trackStock !== false && totalQtyInCart >= product.stock) {
                toast.error("Stok tidak cukup");
                return prev;
            }
            const existing = prev.find(item => 
                item.id === product.id && 
                JSON.stringify(item.modifiers || null) === JSON.stringify(withModifiers || null) &&
                !(item.notes && item.notes.trim())
            );
            if (existing) {
                return prev.map(item => 
                    item.cartId === existing.cartId ? { ...item, qty: item.qty + 1 } : item
                );
            }
            return [...prev, { ...product, qty: 1, modifiers: withModifiers, cartId: Date.now().toString() + Math.random().toString() }];
        });
    }, []);

    const updateQty = (cartId: string, delta: number) => {
        setCart(prev => {
            const target = prev.find(i => i.cartId === cartId);
            if (!target) return prev;
            const newQty = target.qty + delta;
            if (newQty <= 0) return prev;
            if (delta > 0 && target.trackStock !== false) {
                const totalQtyInCart = prev
                    .filter(i => i.id === target.id)
                    .reduce((sum, i) => sum + i.qty, 0);
                if (totalQtyInCart + delta > target.stock) {
                    toast.error("Stok tidak cukup");
                    return prev;
                }
            }
            return prev.map(item =>
                item.cartId === cartId ? { ...item, qty: newQty } : item
            );
        });
    };

    const removeFromCart = (cartId: string) => {
        setCart(prev => prev.filter(item => item.cartId !== cartId));
        setEditingNoteCartId(prev => (prev === cartId ? null : prev));
    };

    const updateItemNote = (cartId: string, notes: string) => {
        setCart(prev => prev.map(item =>
            item.cartId === cartId ? { ...item, notes } : item
        ));
    };

    const subtotal = useMemo(() => {
        return cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    }, [cart]);

    const discountableSubtotal = useMemo(() => {
        return cart.reduce((sum, item) => {
            const isDisc = item.isDiscountable !== false;
            return sum + (isDisc ? (item.price * item.qty) : 0);
        }, 0);
    }, [cart]);

    const discountAmount = useMemo(() => {
        if (!employeeDiscount) return 0;
        const isFixedOrNominal = employeeDiscount.type === 'NOMINAL' || employeeDiscount.type === 'FIXED';
        if (isFixedOrNominal) {
            return Math.min(discountableSubtotal, employeeDiscount.value);
        }
        return Math.round(discountableSubtotal * (employeeDiscount.value / 100));
    }, [discountableSubtotal, employeeDiscount]);

    const subtotalAfterDiscount = useMemo(() => {
        return Math.max(0, subtotal - discountAmount - voucherDiscountAmount);
    }, [subtotal, discountAmount, voucherDiscountAmount]);

    const taxAmount = useMemo(() => {
        return Math.round(subtotalAfterDiscount * taxRate / 100);
    }, [subtotalAfterDiscount, taxRate]);

    const finalTotalAmount = useMemo(() => {
        return subtotalAfterDiscount + taxAmount;
    }, [subtotalAfterDiscount, taxAmount]);

    const cashChange = useMemo(() => {
        if (typeof cashReceived !== 'number' || cashReceived < finalTotalAmount) return 0;
        return cashReceived - finalTotalAmount;
    }, [cashReceived, finalTotalAmount]);

    const cashShortcuts = useMemo(() => {
        if (finalTotalAmount <= 0) return [];
        const suggestions = new Set<number>();
        suggestions.add(finalTotalAmount); // Uang Pas
        
        const denominations = [10000, 20000, 50000, 100000, 200000, 500000];
        for (const d of denominations) {
            if (d > finalTotalAmount && suggestions.size < 5) {
                suggestions.add(d);
            }
        }
        if (finalTotalAmount > 50000) {
            const nextFifty = Math.ceil(finalTotalAmount / 50000) * 50000;
            const nextHundred = Math.ceil(finalTotalAmount / 100000) * 100000;
            suggestions.add(nextFifty);
            suggestions.add(nextHundred);
        }
        return Array.from(suggestions).filter(v => v >= finalTotalAmount).sort((a, b) => a - b).slice(0, 5);
    }, [finalTotalAmount]);

    // Customer Display Broadcaster
    const broadcastToCustomerDisplay = (overridePayload?: any) => {
        if (overridePayload) {
            suppressAutoBroadcastUntilRef.current = Date.now() + 250;
        }
        const payload = overridePayload || {
            type: 'CART_UPDATE',
            tenantName: companyName,
            logoUrl: companyLogo,
            saleType,
            customerName,
            items: cart.map(item => ({
                id: item.id,
                cartId: item.cartId,
                name: item.name,
                price: item.price,
                qty: item.qty,
                modifiers: buildItemModifiersWithNote(item),
                notes: item.notes?.trim() || undefined,
                total: item.price * item.qty
            })),
            featuredProducts: products.slice(0, 4).map(p => ({
                id: p.id,
                name: p.name,
                price: p.price,
                category: p.category?.name || 'MENU'
            })),
            subtotal,
            discountAmount: discountAmount + voucherDiscountAmount,
            taxAmount,
            totalAmount: finalTotalAmount,
            paymentMethod: accounts.find(a => a.id === selectedAccount)?.name || null,
            isCompleted: showReceipt,
            lastSale: lastSale ? {
                invoiceNumber: lastSale.invoiceNumber,
                queueNumber: lastSale.queueNumber,
                totalAmount: lastSale.totalAmount,
                paidAmount: lastSale.paidAmount,
                changeAmount: lastSale.changeAmount,
                paymentMethod: lastSale.paymentMethod
            } : null
        };

        // 1. BroadcastChannel API (Pakai 1 channel persisten agar tidak buka-tutup tiap ketikan)
        try {
            if (customerDisplayChannelRef.current) {
                customerDisplayChannelRef.current.postMessage(payload);
            } else if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
                const channel = new BroadcastChannel('aivola_customer_display');
                channel.postMessage(payload);
                channel.close();
            }
        } catch (e) {}

        // 2. LocalStorage Persistence fallback
        try {
            localStorage.setItem('aivola_pos_customer_state', JSON.stringify({
                ...payload,
                timestamp: Date.now()
            }));
        } catch (e) {}
    };

    latestBroadcastFnRef.current = () => broadcastToCustomerDisplay();

    // Debounce broadcast agar ketikan cepat nama/catatan tidak spam localStorage di main thread
    useEffect(() => {
        const timer = setTimeout(() => {
            if (Date.now() < suppressAutoBroadcastUntilRef.current) return;
            latestBroadcastFnRef.current();
        }, 120);
        return () => clearTimeout(timer);
    }, [cart, subtotal, discountAmount, voucherDiscountAmount, taxAmount, finalTotalAmount, selectedAccount, customerName, saleType, showReceipt, lastSale, companyName, companyLogo, products]);

    // Buka 1 BroadcastChannel persisten saat mount untuk mendengarkan REQUEST_SYNC dari layar pelanggan
    useEffect(() => {
        let channel: BroadcastChannel | null = null;
        try {
            if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
                channel = new BroadcastChannel('aivola_customer_display');
                customerDisplayChannelRef.current = channel;
                channel.onmessage = (event) => {
                    if (event.data?.type === 'REQUEST_SYNC') {
                        latestBroadcastFnRef.current();
                    }
                };
            }
        } catch (e) {}

        return () => {
            if (channel) channel.close();
            customerDisplayChannelRef.current = null;
        };
    }, []);

    const handleApplyVoucher = async (overrideCode?: string) => {
        const codeToApply = overrideCode || voucherCode;
        if (!codeToApply.trim()) {
            setVoucherDiscountAmount(0);
            return;
        }
        try {
            const res = await api.post('/pos/calculate', {
                subtotal,
                discountableSubtotal: discountableSubtotal,
                voucherCode: codeToApply,
                totalQuantity: cart.reduce((sum, item) => sum + item.qty, 0),
                items: cart.map(i => ({ productId: i.id, price: i.price, quantity: i.qty, isDiscountable: i.isDiscountable }))
            });
            setVoucherDiscountAmount(res.data.voucherDiscountAmount || 0);
            toast.success("Voucher berhasil diaplikasikan!");
        } catch (err: any) {
            toast.error(err.response?.data?.error || "Gagal mengaplikasikan voucher");
            setVoucherDiscountAmount(0);
        }
    };

    const handleScanQR = async (tokenOverride?: string) => {
        const finalToken = tokenOverride || scannedQRToken;
        if (!finalToken.trim()) return;
        setScanLoading(true);
        try {
            const res = await api.post('/pos/scan-employee-qr', { token: finalToken });
            setEmployeeDiscount(res.data.discount);
            setCustomerName(res.data.customer.name);
            setCustomerPhone(res.data.customer.phone);
            setVoucherCode(res.data.discount?.label || 'DISKON KARYAWAN');
            toast.success("ID Karyawan Valid! Diskon diterapkan.");
            setShowScanModal(false);
            setScannedQRToken("");
        } catch (err: any) {
            // Jika gagal discan sebagai Karyawan, coba jadikan Voucher
            setVoucherCode(finalToken);
            setShowScanModal(false);
            setScannedQRToken("");
            await handleApplyVoucher(finalToken);
        } finally {
            setScanLoading(false);
        }
    };

    const activeMethod = selectedPaymentMethod || (() => {
        if (!selectedAccount) return null;
        if (posPaymentConfig.posCashAccountId && selectedAccount === posPaymentConfig.posCashAccountId) return 'TUNAI';
        if (posPaymentConfig.posQrisAccountId && selectedAccount === posPaymentConfig.posQrisAccountId) return 'QRIS';
        if (posPaymentConfig.posEdcAccountId && selectedAccount === posPaymentConfig.posEdcAccountId) return 'EDC';
        if (posPaymentConfig.posTransferAccountId && selectedAccount === posPaymentConfig.posTransferAccountId) return 'TRANSFER';
        const acc = accounts.find(a => a.id === selectedAccount);
        if (acc?.type === 'CASH' || acc?.name.toUpperCase().includes('KAS') || acc?.name.toUpperCase().includes('TUNAI')) return 'TUNAI';
        if (acc?.name.toUpperCase().includes('QRIS')) return 'QRIS';
        if (acc?.name.toUpperCase().includes('EDC')) return 'EDC';
        return paymentSubMethod || 'TRANSFER';
    })();

    const handleSelectPosMethod = (method: 'TUNAI' | 'QRIS' | 'TRANSFER' | 'EDC') => {
        setSelectedPaymentMethod(method);
        if (method === 'TUNAI') {
            const target = accounts.find(a => a.id === posPaymentConfig.posCashAccountId)
                || accounts.find(a => a.type === 'CASH' || a.name.toUpperCase().includes('KAS') || a.name.toUpperCase().includes('TUNAI'))
                || accounts[0];
            if (target) setSelectedAccount(target.id);
        } else if (method === 'QRIS') {
            setPaymentSubMethod('QRIS');
            const target = accounts.find(a => a.id === posPaymentConfig.posQrisAccountId)
                || accounts.find(a => a.name.toUpperCase().includes('QRIS'))
                || accounts.find(a => a.type === 'BANK')
                || accounts[0];
            if (target) setSelectedAccount(target.id);
        } else if (method === 'TRANSFER') {
            setPaymentSubMethod('TRANSFER');
            const target = accounts.find(a => a.id === posPaymentConfig.posTransferAccountId)
                || accounts.find(a => a.type === 'BANK' && !a.name.toUpperCase().includes('QRIS') && !a.name.toUpperCase().includes('EDC'))
                || accounts.find(a => a.type === 'BANK')
                || accounts[0];
            if (target) setSelectedAccount(target.id);
        } else if (method === 'EDC') {
            setPaymentSubMethod('EDC');
            const target = accounts.find(a => a.id === posPaymentConfig.posEdcAccountId)
                || accounts.find(a => a.name.toUpperCase().includes('EDC'))
                || accounts.find(a => a.type === 'BANK')
                || accounts[0];
            if (target) setSelectedAccount(target.id);
        }
    };

    const handleCheckout = async () => {
        if (cart.length === 0) return;
        if (checkoutInFlightRef.current) return;
        if (!selectedAccount) {
            toast.error("Pilih metode pembayaran terlebih dahulu!");
            setShowCheckoutModal(true);
            return;
        }

        const paid = typeof cashReceived === 'number' && cashReceived >= finalTotalAmount ? cashReceived : finalTotalAmount;
        const change = typeof cashReceived === 'number' && cashReceived >= finalTotalAmount ? cashReceived - finalTotalAmount : 0;
        const finalCustName = customerName.trim() || 'Pelanggan Walk-in';

        // Generate a stable per-cart idempotency key so retries after network timeout/lag NEVER create duplicate sales
        const cartSignature = JSON.stringify({
            items: cart.map(item => ({ id: item.id, qty: item.qty, price: item.price, mod: buildItemModifiersWithNote(item) })),
            total: finalTotalAmount,
            cust: finalCustName,
            saleType,
            acc: selectedAccount,
            pb: activePendingBillId || null
        });
        if (!checkoutIdempotencyKeyRef.current || checkoutIdempotencyKeyRef.current.signature !== cartSignature) {
            const randSuffix = Math.floor(1000 + Math.random() * 9000);
            checkoutIdempotencyKeyRef.current = {
                signature: cartSignature,
                key: `POS-${Date.now()}-${randSuffix}`
            };
        }
        const idempotencyKey = checkoutIdempotencyKeyRef.current.key;

        checkoutInFlightRef.current = true;
        setCheckoutLoading(true);
        try {
            const payload = {
                items: cart.map(item => ({
                    productId: item.id,
                    quantity: item.qty,
                    price: item.price,
                    modifiers: buildItemModifiersWithNote(item)
                })),
                accountId: selectedAccount,
                totalAmount: finalTotalAmount,
                taxRate,
                taxAmount,
                saleType,
                paymentMethod: (() => {
                    const acc = accounts.find(a => a.id === selectedAccount);
                    const isCash = acc?.type === 'CASH' || acc?.name.toUpperCase().includes('KAS') || acc?.name.toUpperCase().includes('TUNAI');
                    if (isCash) return acc?.name || 'Tunai';
                    if (activeMethod === 'QRIS' || acc?.name.toUpperCase().includes('QRIS')) return `QRIS - ${acc?.name || 'Bank'}`;
                    if (activeMethod === 'EDC' || acc?.name.toUpperCase().includes('EDC')) return `EDC - ${acc?.name || 'Bank'}`;
                    return `${paymentSubMethod} - ${acc?.name || 'Bank'}`;
                })(),
                paymentReference: paymentReference.trim() || null,
                customerName: finalCustName,
                customerPhone: customerPhone.trim() || null,
                voucherCode: voucherCode || (employeeDiscount ? (employeeDiscount.label || 'DISKON KARYAWAN') : null),
                voucherDiscountAmount: voucherDiscountAmount > 0 ? voucherDiscountAmount : discountAmount,
                memberDiscountAmount: discountAmount,
                salespersonId: selectedSalesperson || null,
                pendingBillId: activePendingBillId || null,
                idempotencyKey
            };

            const wasResumedFromHold = Boolean(activePendingBillId);
            const res = await api.post('/pos/checkout', payload);
            // Checkout succeeded (or safely returned existing committed sale) — reset idempotency key for the next order
            checkoutIdempotencyKeyRef.current = null;
            setLastSale({
                ...res.data,
                paidAmount: paid,
                changeAmount: change,
                wasResumedFromHold
            });
            toast.success("Transaksi Berhasil!");

            // Broadcast Success to Customer Display
            broadcastToCustomerDisplay({
                type: 'TRANSACTION_SUCCESS',
                tenantName: companyName,
                logoUrl: companyLogo,
                saleType,
                customerName: finalCustName,
                items: cart.map(item => ({
                    id: item.id,
                    cartId: item.cartId,
                    name: item.name,
                    price: item.price,
                    qty: item.qty,
                    modifiers: buildItemModifiersWithNote(item),
                    notes: item.notes?.trim() || undefined,
                    total: item.price * item.qty
                })),
                subtotal,
                discountAmount: discountAmount + voucherDiscountAmount,
                taxAmount,
                totalAmount: finalTotalAmount,
                paymentMethod: (() => {
                    const acc = accounts.find(a => a.id === selectedAccount);
                    const isCash = acc?.type === 'CASH' || acc?.name.toUpperCase().includes('KAS') || acc?.name.toUpperCase().includes('TUNAI');
                    if (isCash) return acc?.name || 'Tunai';
                    if (activeMethod === 'QRIS' || acc?.name.toUpperCase().includes('QRIS')) return `QRIS - ${acc?.name || 'Bank'}`;
                    if (activeMethod === 'EDC' || acc?.name.toUpperCase().includes('EDC')) return `EDC - ${acc?.name || 'Bank'}`;
                    return `${paymentSubMethod} - ${acc?.name || 'Bank'}`;
                })(),
                isCompleted: true,
                lastSale: {
                    invoiceNumber: res.data?.invoiceNumber,
                    queueNumber: res.data?.queueNumber,
                    totalAmount: res.data?.totalAmount || finalTotalAmount,
                    paidAmount: paid,
                    changeAmount: change,
                    paymentMethod: res.data?.paymentMethod || accounts.find(a => a.id === selectedAccount)?.name
                }
            });
            
            // OPTIMIZATION: Update local stock instantly without full re-fetch flicker (sum qty across split note/modifier rows)
            const cartMap = new Map<number, number>();
            cart.forEach(item => {
                cartMap.set(item.id, (cartMap.get(item.id) || 0) + item.qty);
            });
            setProducts(prev => prev.map(p => {
                const qtySold = cartMap.get(p.id);
                return qtySold ? { ...p, stock: p.stock - qtySold } : p;
            }));

            setCustomerPhone("");
            setPaymentReference("");
            setPaymentSubMethod('QRIS');
            setVoucherCode("");
            setVoucherDiscountAmount(0);
            setEmployeeDiscount(null);
            setCashReceived('');
            setSelectedAccount(null);
            setSelectedPaymentMethod(null);
            setShowCheckoutModal(false);
            setLastCart([...cart]);
            setCart([]);
            setEditingNoteCartId(null);
            setActivePendingBillId(null);
            setActivePendingBillLabel('');
            fetchPendingBills();
            setShowReceipt(true);
        } catch (error: any) {
            const isNetworkErr = !error.response || error.code === 'ECONNABORTED';
            toast.error(
                isNetworkErr
                    ? "Koneksi internet terputus/lambat. Silakan klik PROSES BAYAR lagi — sistem otomatis mencegah transaksi ganda."
                    : (error.response?.data?.error || "Gagal memproses transaksi")
            );
        } finally {
            checkoutInFlightRef.current = false;
            setCheckoutLoading(false);
        }
    };

    // KEYBOARD SHORTCUTS
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // '/' to search
            if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
                e.preventDefault();
                document.getElementById('pos-search')?.focus();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    return (
        <DashboardLayout>
            {failedPrintJobs.length > 0 && (
                <div className="mb-3 mx-2 p-3 rounded-2xl bg-rose-600/20 border-2 border-rose-500/60 shadow-lg shadow-rose-950/40 flex flex-col gap-2 animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-rose-200 font-black text-xs uppercase tracking-wider">
                            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                            <span>⚠️ {failedPrintJobs.length} Tiket Printer GAGAL Tercetak — Segera Cetak Ulang!</span>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {failedPrintJobs.map((job) => (
                            <div key={job.id} className="flex items-center gap-2 bg-slate-950/80 border border-rose-500/40 rounded-xl px-3 py-1.5 text-xs">
                                <span className="font-black uppercase text-orange-300">
                                    {job.target === 'dapur' ? '🍳 DAPUR' : (job.target === 'bar' ? '☕ BAR' : '🧾 KASIR')}
                                </span>
                                <span className="text-white font-bold">{job.customerName}</span>
                                <span className="text-slate-400 font-mono text-[10px]">({job.invoiceNumber})</span>
                                <span className="text-rose-300 text-[10px] hidden sm:inline">• {job.error}</span>
                                <button
                                    type="button"
                                    disabled={retryingFailedJobId === job.id}
                                    onClick={() => handleRetryFailedJob(job)}
                                    className="ml-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-[10px] uppercase tracking-wider flex items-center gap-1 disabled:opacity-50"
                                >
                                    <RefreshCw className={`h-3 w-3 ${retryingFailedJobId === job.id ? 'animate-spin' : ''}`} />
                                    {retryingFailedJobId === job.id ? 'Mengirim...' : 'Cetak Ulang'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFailedPrintJobs(prev => prev.filter(j => j.id !== job.id))}
                                    className="text-slate-400 hover:text-white p-0.5"
                                    title="Abaikan peringatan ini"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            <div className="flex flex-col lg:flex-row h-[calc(100vh-140px)] gap-8 overflow-hidden p-2">
                
                {/* LEFT: Product Section */}
                <div className="flex-1 flex flex-col min-w-0 bg-slate-900/90 rounded-[40px] border border-white/10 shadow-xl overflow-hidden group">
                    {/* Header: Search & Filter */}
                    <div className="p-6 lg:p-8 border-b border-white/5 space-y-6 bg-slate-950/30">
                        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4">
                            <div className="flex items-center gap-4 shrink-0">
                                <div className="h-12 w-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500 shadow-lg shadow-blue-500/10 group-hover:scale-105 transition-transform duration-500">
                                    <Monitor className="h-6 w-6 stroke-[2.5px]" />
                                </div>
                                <div>
                                    <h1 className="text-2xl lg:text-3xl font-black italic tracking-tighter text-white uppercase text-glow-sm">
                                        Nexus <span className="text-blue-500">Terminal</span>
                                    </h1>
                                    <p className="text-[10px] font-black text-slate-500 tracking-[0.2em] uppercase mt-0.5 italic">Authorized Transaction Interface</p>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    onClick={togglePosFullscreen}
                                    title={isPosFullscreen ? "Keluar Layar Penuh (Tampilkan Menu Admin)" : "Mode POS Layar Penuh (Sembunyikan Menu Admin)"}
                                    className={`flex items-center gap-1.5 px-3 py-2 border rounded-xl text-[10px] font-black uppercase tracking-wider italic transition-all active:scale-95 whitespace-nowrap shadow-md ${
                                        isPosFullscreen
                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25 shadow-amber-500/10'
                                        : 'bg-slate-800/80 hover:bg-slate-700/80 border-white/10 text-slate-300'
                                    }`}
                                >
                                    {isPosFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
                                    <span>{isPosFullscreen ? "Kecilkan" : "Layar Penuh"}</span>
                                </button>
                                <button
                                    onClick={() => { fetchPendingBills(); setShowPendingBillsModal(true); }}
                                    title="Daftar Pesanan Tertahan (Pending Bills)"
                                    className="relative flex items-center gap-1.5 px-3 py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-xl text-[10px] font-black text-amber-400 hover:text-amber-300 transition-all uppercase tracking-wider italic shadow-md shadow-amber-500/10 active:scale-95 whitespace-nowrap"
                                >
                                    <Clock className="h-3.5 w-3.5" />
                                    <span>Pending</span>
                                    {pendingBills.length > 0 && (
                                        <span className="bg-amber-500 text-slate-950 font-black text-[9px] px-1.5 py-0.5 rounded-full min-w-[18px] text-center shadow-md">
                                            {pendingBills.length}
                                        </span>
                                    )}
                                </button>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        playChime(true);
                                        toast.success('Suara notifikasi pesanan aktif!', { icon: '🔊', duration: 2500 });
                                    }}
                                    title={audioUnlocked ? "Suara Notifikasi Aktif (Klik untuk Tes)" : "Klik sekali untuk mengaktifkan suara notifikasi di Safari/Browser"}
                                    className={`flex items-center gap-1.5 px-3 py-2 border rounded-xl text-[10px] font-black uppercase tracking-wider italic transition-all active:scale-95 whitespace-nowrap shadow-md ${
                                        audioUnlocked
                                            ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-400 shadow-emerald-500/10'
                                            : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300 shadow-amber-500/15 animate-pulse'
                                    }`}
                                >
                                    {audioUnlocked ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                                    <span>{audioUnlocked ? "Suara Aktif" : "Aktifkan Suara"}</span>
                                </button>
                                <button
                                    onClick={() => { fetchActiveMobileOrders(); setShowMobileOrdersModal(true); }}
                                    title="Pesanan Mobile Aktif (Aivola Go / Web Order)"
                                    className="relative flex items-center gap-1.5 px-3 py-2 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-xl text-[10px] font-black text-sky-400 hover:text-sky-300 transition-all uppercase tracking-wider italic shadow-md shadow-sky-500/10 active:scale-95 whitespace-nowrap"
                                >
                                    <Smartphone className="h-3.5 w-3.5" />
                                    <span>Mobile</span>
                                    {activeMobileOrders.length > 0 && (
                                        <span className="bg-sky-500 text-slate-950 font-black text-[9px] px-1.5 py-0.5 rounded-full min-w-[18px] text-center shadow-md">
                                            {activeMobileOrders.length}
                                        </span>
                                    )}
                                </button>
                                <button
                                    onClick={openCustomerDisplay}
                                    title="Buka Layar Pelanggan (Dual-Screen Display)"
                                    className="flex items-center gap-1.5 px-3 py-2 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 rounded-xl text-[10px] font-black text-indigo-400 hover:text-indigo-300 transition-all uppercase tracking-wider italic shadow-md shadow-indigo-500/10 active:scale-95 whitespace-nowrap"
                                >
                                    <Tv className="h-3.5 w-3.5" />
                                    <span>Customer</span>
                                </button>
                                <button
                                    onClick={() => {
                                        showAgentSettingsModalRef.current = true;
                                        setShowAgentSettingsModal(true);
                                    }}
                                    title={printAgentOnline ? "Print Agent LAN Aktif (Klik untuk Pengaturan IP)" : "Print Agent LAN Offline (Klik untuk Pengaturan IP & Panduan)"}
                                    className={`flex items-center gap-1.5 px-3 py-2 border rounded-xl text-[10px] font-black transition-all uppercase tracking-wider italic shadow-md active:scale-95 whitespace-nowrap ${
                                        printAgentOnline
                                            ? "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-400 shadow-emerald-500/10"
                                            : "bg-slate-800/40 hover:bg-slate-800/60 border-white/10 text-slate-400"
                                    }`}
                                >
                                    <Printer className={`h-3.5 w-3.5 ${printAgentOnline ? "text-emerald-400" : "text-slate-500"}`} />
                                    <span>
                                        {printAgentOnline ? "LAN Print: ON" : "LAN Print: OFF"}
                                    </span>
                                </button>
                                <button
                                    onClick={() => setShowClosingModal(true)}
                                    title="Tutup Kasir / Closing Shift"
                                    className="flex items-center gap-1.5 px-3 py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-xl text-[10px] font-black text-rose-400 hover:text-rose-300 transition-all uppercase tracking-wider italic shadow-md shadow-rose-500/10 active:scale-95 whitespace-nowrap"
                                >
                                    <LogOut className="h-3.5 w-3.5" />
                                    <span>Tutup Kasir</span>
                                </button>
                            </div>
                        </div>

                        {/* Row 2: Category Pills + Search Box */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                            <div className="flex gap-2.5 overflow-x-auto pb-1 custom-scrollbar flex-1 min-w-0">
                                <button 
                                    onClick={() => setSelectedCategory(null)}
                                    className={`px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all border italic shrink-0 ${
                                        selectedCategory === null 
                                        ? 'bg-blue-600 text-white border-blue-400 shadow-xl shadow-blue-500/20' 
                                        : 'bg-slate-950 text-slate-500 border-white/5 hover:border-blue-500/50 hover:text-blue-400'
                                    }`}
                                >
                                    All Schema
                                </button>
                                {categories.map(cat => (
                                    <button 
                                        key={cat.id}
                                        onClick={() => setSelectedCategory(cat.id)}
                                        className={`px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all border italic shrink-0 ${
                                            selectedCategory === cat.id 
                                            ? 'bg-blue-600 text-white border-blue-400 shadow-xl shadow-blue-500/20' 
                                            : 'bg-slate-950 text-slate-500 border-white/5 hover:border-blue-500/50 hover:text-blue-400'
                                        }`}
                                    >
                                        {cat.name}
                                    </button>
                                ))}
                            </div>
                            <div className="relative w-full sm:w-[220px] md:w-[260px] shrink-0 group/search">
                                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-600 group-focus-within/search:text-blue-500 transition-colors z-10" />
                                <input 
                                    id="pos-search"
                                    type="text" 
                                    placeholder="CARI PRODUK ( / )..."
                                    className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-[10px] font-black text-white focus:border-blue-500/50 outline-none transition-all italic tracking-wider uppercase placeholder:text-slate-600 shadow-inner"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Product Grid */}
                    <div className="flex-1 overflow-y-auto p-8 scrollbar-hide bg-slate-950/10">
                        {loading ? (
                            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-6 animate-pulse">
                                {[1,2,3,4,5,6,7,8].map(i => (
                                    <div key={i} className="h-56 bg-white/5 rounded-[32px] border border-white/5" />
                                ))}
                            </div>
                        ) : filteredProducts.length > 0 ? (
                            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-6">
                                {filteredProducts.map(product => (
                                    <PosProductCard
                                        key={product.id}
                                        product={product}
                                        qtyInCart={cartQtyMap.get(product.id) || 0}
                                        onAdd={addToCart}
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-slate-700 uppercase tracking-[0.2em] font-black italic">
                                <Search className="h-20 w-20 mb-6 opacity-5" />
                                <p className="text-glow-sm">Terminal Scan: No Product Matches Detected</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* RIGHT: Cart & Checkout Section */}
                <div className="w-full lg:w-[460px] xl:w-[500px] flex flex-col bg-slate-900 border border-white/10 rounded-[40px] shadow-xl overflow-hidden text-white relative shrink-0">
                    {/* Header with Tabs */}
                    <div className="p-4 px-6 border-b border-white/5 bg-slate-950/70 flex items-center justify-between gap-3">
                        <div className="flex bg-slate-900 p-1 rounded-2xl border border-white/10 gap-1 flex-1">
                            <button
                                onClick={() => setActiveTab('cart')}
                                className={`flex-1 py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    activeTab === 'cart'
                                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                                }`}
                            >
                                <ShoppingCart className="h-3.5 w-3.5" />
                                <span>Pesanan ({cart.reduce((s, c) => s + c.qty, 0)})</span>
                            </button>
                            <button
                                onClick={() => setActiveTab('payment')}
                                className={`flex-1 py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                    activeTab === 'payment'
                                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-500/20'
                                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                                }`}
                            >
                                <Wallet className="h-3.5 w-3.5" />
                                <span>Bayar & Tamu</span>
                            </button>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <button 
                                disabled={cart.length === 0}
                                onClick={() => {
                                    if (cart.length === 0) return;
                                    setHoldLabel(customerName && customerName !== 'Pelanggan Walk-in' ? customerName : '');
                                    setShowHoldModal(true);
                                }}
                                title="Tahan Pesanan (Hold Bill / Pending)"
                                className="h-10 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed rounded-xl border border-amber-500/30 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                            >
                                <PauseCircle className="h-4 w-4" />
                                <span className="hidden sm:inline">TAHAN</span>
                            </button>
                            <button 
                                onClick={() => {
                                    setCart([]);
            setEditingNoteCartId(null);
                                    setActivePendingBillId(null);
                                    setActivePendingBillLabel('');
                                }}
                                title="Kosongkan Pesanan"
                                className="h-10 w-10 flex items-center justify-center bg-white/5 hover:bg-red-500/20 text-slate-500 hover:text-red-500 rounded-xl border border-white/5 transition-all active:scale-95"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        </div>
                    </div>

                    {/* Middle Scrollable Area */}
                    <div className="flex-1 overflow-y-auto p-4 pos-touch-scrollbar bg-slate-950/20 space-y-4">
                        {activeTab === 'cart' ? (
                            /* TAB 1: DAFTAR KERANJANG */
                            <>
                                {/* Active Pending Bill Indicator if resumed */}
                                {activePendingBillId && (
                                    <div className="flex items-center justify-between p-3 bg-amber-500/15 border border-amber-500/30 rounded-2xl text-amber-300 text-xs animate-in slide-in-from-top-1">
                                        <div className="flex items-center gap-2">
                                            <PauseCircle className="h-4 w-4 shrink-0 text-amber-400" />
                                            <div>
                                                <span className="text-[9px] uppercase font-bold text-amber-400 block">Melanjutkan Pending Bill:</span>
                                                <span className="font-black text-white">{activePendingBillLabel || `#${activePendingBillId}`}</span>
                                            </div>
                                        </div>
                                        <button 
                                            onClick={() => {
                                                setActivePendingBillId(null);
                                                setActivePendingBillLabel('');
                                                toast.success("Dilepas dari pending bill (akan checkout sebagai transaksi baru).");
                                            }}
                                            className="text-[10px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 px-2.5 py-1 rounded-lg border border-amber-500/30"
                                        >
                                            Lepas
                                        </button>
                                    </div>
                                )}

                                {/* Quick Customer Bar */}
                                <div className="flex items-center justify-between p-3 bg-slate-900/80 rounded-2xl border border-white/5 text-xs">
                                    <div className="flex items-center gap-2">
                                        <User className="h-4 w-4 text-blue-400" />
                                        <span className="text-slate-400">Pelanggan:</span>
                                        <span className="font-bold text-white truncate max-w-[140px]">{customerName || 'Walk-in / Umum'}</span>
                                    </div>
                                    <button 
                                        onClick={() => setActiveTab('payment')}
                                        className="text-[10px] font-black uppercase text-blue-400 hover:text-blue-300 bg-blue-500/10 px-2.5 py-1 rounded-lg border border-blue-500/20"
                                    >
                                        Ubah
                                    </button>
                                </div>

                                {cart.length === 0 ? (
                                    <div className="h-64 flex flex-col items-center justify-center text-slate-600 uppercase tracking-widest font-black text-[10px] text-center gap-4">
                                        <div className="h-20 w-20 rounded-3xl bg-slate-900 border border-white/5 flex items-center justify-center">
                                            <ShoppingCart className="h-8 w-8 opacity-30 text-slate-500" />
                                        </div>
                                        <p>Keranjang Kosong<br/><span className="text-[9px] text-slate-700">Pilih menu dari katalog di sebelah kiri</span></p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {cart.map(item => (
                                            <div key={item.cartId} className="bg-slate-900/60 p-3 rounded-2xl border border-white/5 hover:border-white/10 transition-colors space-y-2">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-11 w-11 rounded-xl bg-slate-950 border border-white/5 flex items-center justify-center text-blue-500 font-black text-xs shrink-0 overflow-hidden">
                                                        {item.image ? (
                                                            <img src={item.image} className="w-full h-full object-cover opacity-70" />
                                                        ) : (
                                                            item.name.substring(0, 2).toUpperCase()
                                                        )}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <h4 className="font-black text-xs text-white uppercase truncate">{item.name}</h4>
                                                        {item.modifiers && Object.keys(item.modifiers).length > 0 && (
                                                            <div className="text-[8px] text-slate-400 font-bold uppercase tracking-wider mt-0.5 flex flex-wrap gap-1">
                                                                {Object.values(item.modifiers).map((mod: any, idx) => (
                                                                    <span key={idx} className="bg-slate-800 px-1.5 py-0.5 rounded text-slate-300">
                                                                        {mod.name} {mod.price > 0 && `(+${mod.price.toLocaleString()})`}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                        <div className="flex items-center gap-2 mt-0.5">
                                                            <p className="text-[11px] text-blue-400 font-black">
                                                                Rp {item.price.toLocaleString('id-ID')}
                                                            </p>
                                                            {item.isDiscountable === false && (
                                                                <span className="text-[8px] font-black px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 uppercase tracking-wider">
                                                                    Non-Diskon
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center bg-slate-950 rounded-xl p-1 gap-1 border border-white/10 shrink-0">
                                                        <button
                                                            onClick={() => updateQty(item.cartId, -1)}
                                                            className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 active:scale-95"
                                                        >
                                                            <Minus className="h-3 w-3" />
                                                        </button>
                                                        <span className="w-6 text-center text-xs font-black text-white">{item.qty}</span>
                                                        <button
                                                            onClick={() => updateQty(item.cartId, 1)}
                                                            className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 active:scale-95"
                                                        >
                                                            <Plus className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                    <button
                                                        onClick={() => removeFromCart(item.cartId)}
                                                        className="h-7 w-7 flex items-center justify-center text-slate-600 hover:text-red-500 hover:bg-red-500/10 rounded-lg shrink-0 transition-colors"
                                                    >
                                                        <X className="h-4 w-4" />
                                                    </button>
                                                </div>

                                                {/* Optional Per-Item Custom Request Note */}
                                                {editingNoteCartId === item.cartId ? (
                                                    <div className="flex items-center gap-1.5 pt-1 border-t border-white/5">
                                                        <FileText className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                                        <input
                                                            type="text"
                                                            autoFocus
                                                            maxLength={120}
                                                            value={item.notes || ''}
                                                            onChange={(e) => updateItemNote(item.cartId, e.target.value)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter' || e.key === 'Escape') {
                                                                    setEditingNoteCartId(null);
                                                                }
                                                            }}
                                                            onBlur={() => setEditingNoteCartId(null)}
                                                            placeholder="Catatan request (mis. tanpa es, sambal dipisah)..."
                                                            className="flex-1 bg-slate-950/90 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                                                        />
                                                        {item.notes && (
                                                            <button
                                                                type="button"
                                                                onMouseDown={(e) => {
                                                                    e.preventDefault();
                                                                    updateItemNote(item.cartId, '');
                                                                    setEditingNoteCartId(null);
                                                                }}
                                                                title="Hapus catatan"
                                                                className="p-1 text-slate-400 hover:text-rose-400 rounded-md"
                                                            >
                                                                <X className="h-3.5 w-3.5" />
                                                            </button>
                                                        )}
                                                    </div>
                                                ) : item.notes && item.notes.trim() ? (
                                                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingNoteCartId(item.cartId)}
                                                            className="flex-1 flex items-center gap-1.5 text-left text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1 hover:bg-amber-500/15 transition-colors truncate"
                                                            title="Klik untuk ubah catatan"
                                                        >
                                                            <FileText className="h-3 w-3 shrink-0 text-amber-400" />
                                                            <span className="truncate">Ket: {item.notes}</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => updateItemNote(item.cartId, '')}
                                                            title="Hapus catatan"
                                                            className="p-1 text-slate-500 hover:text-rose-400 rounded-md shrink-0"
                                                        >
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="pt-0.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingNoteCartId(item.cartId)}
                                                            className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-amber-400 transition-colors px-1 py-0.5 rounded"
                                                        >
                                                            <FileText className="h-3 w-3" />
                                                            + Catatan
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        ) : (
                            /* TAB 2: PEMBAYARAN & PELANGGAN (SPACIOUS IN-PANEL VIEW) */
                            <div className="space-y-4">
                                {/* TIPE PENJUALAN */}
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Tipe Penjualan</label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {[
                                            { id: 'DINE_IN', label: 'Dine In', icon: <Utensils className="h-3 w-3" /> },
                                            { id: 'TAKE_AWAY', label: 'Take Away', icon: <ShoppingBag className="h-3 w-3" /> },
                                            { id: 'GOFOOD', label: 'GoFood', icon: <ShoppingCart className="h-3 w-3" /> },
                                            { id: 'GRABFOOD', label: 'GrabFood', icon: <ShoppingCart className="h-3 w-3" /> },
                                            { id: 'SHOPEEFOOD', label: 'ShopeeFood', icon: <ShoppingCart className="h-3 w-3" /> },
                                            { id: 'QPOON', label: 'QPoon', icon: <ShoppingCart className="h-3 w-3" /> }
                                        ].map(opt => (
                                            <button
                                                key={opt.id}
                                                onClick={() => setSaleType(opt.id)}
                                                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                                                    saleType === opt.id 
                                                    ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-500/20' 
                                                    : 'bg-slate-900 text-slate-400 border-white/5 hover:border-white/20'
                                                }`}
                                            >
                                                {opt.icon} {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* DATA PELANGGAN */}
                                <div className="space-y-3 bg-slate-900/60 p-3.5 rounded-2xl border border-white/5">
                                    <div className="flex justify-between items-center">
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Data Pelanggan</label>
                                        <div className="flex gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => { setCustomerName("Pelanggan Walk-in"); setCustomerPhone(""); }}
                                                className="text-[9px] font-black bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 px-2 py-0.5 rounded-lg border border-blue-500/20 transition-all"
                                            >
                                                + Walk-in Umum
                                            </button>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="relative">
                                            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                                            <input 
                                                type="text"
                                                placeholder="Nama Pelanggan (Default: Pelanggan Walk-in)"
                                                value={customerName}
                                                onChange={(e) => setCustomerName(e.target.value)}
                                                className="w-full pl-10 pr-3 py-2.5 bg-slate-950 border border-white/10 rounded-xl text-xs text-white focus:border-blue-500 outline-none transition-all placeholder:text-slate-600 font-medium"
                                            />
                                        </div>
                                        <input 
                                            type="text"
                                            placeholder="Nomor HP Pelanggan (Opsional)"
                                            value={customerPhone}
                                            onChange={(e) => setCustomerPhone(e.target.value)}
                                            className="w-full px-3.5 py-2.5 bg-slate-950 border border-white/10 rounded-xl text-xs text-white focus:border-blue-500 outline-none transition-all placeholder:text-slate-600 font-medium"
                                        />
                                    </div>
                                </div>

                                {/* METODE PEMBAYARAN KASIR */}
                                <div className="space-y-2.5">
                                    <div className="flex justify-between items-center">
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Metode Pembayaran Kasir</label>
                                        <span className="text-[9px] font-bold text-slate-500">Pilih salah satu</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { id: 'TUNAI', label: 'Tunai', sub: 'Uang Tunai', icon: <Banknote className="h-4 w-4" /> },
                                            { id: 'QRIS', label: 'QRIS', sub: 'Scan Barcode', icon: <Scan className="h-4 w-4" /> },
                                            { id: 'TRANSFER', label: 'Transfer', sub: 'Bank Langsung', icon: <Wallet className="h-4 w-4" /> },
                                            { id: 'EDC', label: 'EDC / Kartu', sub: 'Debit & Kredit', icon: <CreditCard className="h-4 w-4" /> },
                                        ].map((m) => {
                                            const isSelected = activeMethod === m.id;
                                            return (
                                                <button
                                                    key={m.id}
                                                    type="button"
                                                    onClick={() => handleSelectPosMethod(m.id as any)}
                                                    className={`flex items-center gap-2.5 p-3 rounded-2xl border text-left transition-all ${
                                                        isSelected 
                                                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300 shadow-md shadow-emerald-500/10' 
                                                        : 'bg-slate-900 border-white/5 text-slate-400 hover:border-white/20'
                                                    }`}
                                                >
                                                    <div className={`p-1.5 rounded-lg ${isSelected ? 'bg-emerald-500 text-slate-950' : 'bg-slate-950 text-slate-400'}`}>
                                                        {m.icon}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-[10px] font-black uppercase text-slate-500">{m.sub}</div>
                                                        <div className="text-xs font-bold text-white truncate">{m.label}</div>
                                                    </div>
                                                    {isSelected && <Check className="h-4 w-4 text-emerald-400 shrink-0" />}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {/* REKENING KASIR AKTIF */}
                                    {selectedAccount && (
                                        <div className="flex items-center justify-between px-3 py-2 bg-slate-950/80 border border-white/5 rounded-xl text-[11px] gap-2">
                                            <div className="flex items-center gap-1.5 truncate">
                                                <span className="text-slate-500 font-bold uppercase text-[9px] shrink-0">Rekening:</span>
                                                <span className="text-emerald-400 font-bold truncate">
                                                    {accounts.find(a => a.id === selectedAccount)?.name}
                                                </span>
                                            </div>
                                            {accounts.length > 1 && (
                                                <select
                                                    value={selectedAccount}
                                                    onChange={(e) => {
                                                        const accId = Number(e.target.value);
                                                        setSelectedAccount(accId);
                                                        const chosen = accounts.find(a => a.id === accId);
                                                        if (chosen?.type === 'CASH' || chosen?.name.toUpperCase().includes('KAS') || chosen?.name.toUpperCase().includes('TUNAI')) {
                                                            setSelectedPaymentMethod('TUNAI');
                                                        } else if (selectedPaymentMethod === 'TUNAI') {
                                                            setSelectedPaymentMethod('TRANSFER');
                                                            setPaymentSubMethod('TRANSFER');
                                                        }
                                                    }}
                                                    className="bg-slate-900 text-slate-300 border border-white/10 rounded-lg px-2 py-0.5 text-[10px] font-semibold outline-none cursor-pointer hover:border-white/20"
                                                    title="Ganti rekening tujuan untuk transaksi ini"
                                                >
                                                    {accounts.map(acc => (
                                                        <option key={acc.id} value={acc.id}>
                                                            {acc.name} ({acc.type === 'CASH' ? 'Kas' : 'Bank'})
                                                        </option>
                                                    ))}
                                                </select>
                                            )}
                                        </div>
                                    )}

                                    {/* JIKA METODE TUNAI */}
                                    {activeMethod === 'TUNAI' && (
                                        <div className="bg-slate-900/80 p-3 rounded-2xl border border-emerald-500/20 space-y-2 mt-2 animate-in fade-in">
                                            <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-wider text-slate-400">
                                                <span>Uang Diterima</span>
                                                {cashReceived && typeof cashReceived === 'number' && cashReceived >= finalTotalAmount && (
                                                    <span className="text-emerald-400 font-bold">Kembalian: Rp {cashChange.toLocaleString('id-ID')}</span>
                                                )}
                                            </div>
                                            {/* Quick Nominal Chips */}
                                            <div className="flex flex-wrap gap-1.5">
                                                {cashShortcuts.map((nominal, idx) => (
                                                    <button
                                                        key={idx}
                                                        type="button"
                                                        onClick={() => setCashReceived(nominal)}
                                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                                                            cashReceived === nominal 
                                                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black' 
                                                            : 'bg-slate-950 text-slate-300 border-white/10 hover:border-emerald-500/40'
                                                        }`}
                                                    >
                                                        {nominal === finalTotalAmount ? 'Uang Pas' : `Rp ${nominal.toLocaleString('id-ID')}`}
                                                    </button>
                                                ))}
                                            </div>
                                            <input 
                                                type="number"
                                                placeholder="Ketik nominal tunai..."
                                                value={cashReceived === '' ? '' : cashReceived}
                                                onChange={(e) => setCashReceived(e.target.value === '' ? '' : Number(e.target.value))}
                                                className="w-full px-3 py-2 bg-slate-950 border border-white/10 rounded-xl text-sm font-mono font-bold text-emerald-400 outline-none focus:border-emerald-500"
                                            />
                                        </div>
                                    )}

                                    {/* JIKA METODE NON-TUNAI / EDC / QRIS / TRANSFER */}
                                    {activeMethod && activeMethod !== 'TUNAI' && (
                                        <div className="pt-1 animate-in fade-in space-y-2">
                                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block pt-1">
                                                Nomor Referensi / Approval / Catatan {activeMethod} (Opsional)
                                            </label>
                                            <input 
                                                type="text"
                                                value={paymentReference}
                                                onChange={(e) => setPaymentReference(e.target.value)}
                                                placeholder={
                                                    activeMethod === 'QRIS'
                                                        ? "No. referensi transaksi QRIS..."
                                                        : activeMethod === 'EDC'
                                                        ? "No. approval / slip mesin EDC..."
                                                        : "No. referensi transfer bank..."
                                                }
                                                className="w-full px-3 py-2 bg-slate-950 border border-white/10 rounded-xl text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-mono"
                                            />
                                        </div>
                                    )}
                                </div>

                                {/* SALESPERSON & VOUCHER ROW */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Salesperson</label>
                                        <select
                                            value={selectedSalesperson}
                                            onChange={(e) => setSelectedSalesperson(e.target.value)}
                                            className="w-full px-3 py-2 bg-slate-950 border border-white/10 rounded-xl text-xs text-white focus:border-blue-500 outline-none"
                                        >
                                            <option value="">-- Default Kasir --</option>
                                            {salespersons.map(sp => (
                                                <option key={sp.id} value={sp.id}>{sp.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Voucher</label>
                                        <div className="flex gap-1.5">
                                            <input 
                                                type="text"
                                                placeholder="Kode"
                                                value={voucherCode}
                                                onChange={(e) => setVoucherCode(e.target.value)}
                                                className="w-full px-3 py-2 bg-slate-950 border border-white/10 rounded-xl text-xs text-white uppercase outline-none focus:border-blue-500"
                                            />
                                            <button 
                                                onClick={() => handleApplyVoucher()} 
                                                className="px-3 py-2 bg-purple-500/20 text-purple-300 font-bold rounded-xl border border-purple-500/30 text-xs hover:bg-purple-500/30"
                                            >
                                                Cek
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Summary & Checkout (Bottom Sticky Footer - Compact & Touch-Friendly) */}
                    <div className="p-4 bg-slate-950/90 border-t border-white/10 space-y-3 shrink-0">
                        <div className="bg-slate-900/90 rounded-2xl p-3 border border-white/5 space-y-1.5 text-xs">
                            <div className="flex justify-between items-center text-slate-400">
                                <span>Subtotal ({cart.reduce((s, c) => s + c.qty, 0)} item)</span>
                                <span className="font-bold text-white">Rp {subtotal.toLocaleString('id-ID')}</span>
                            </div>
                            
                            {employeeDiscount && (
                                <div className="flex justify-between items-center text-emerald-400 font-bold">
                                    <span className="flex items-center gap-1">
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        {employeeDiscount.label} {employeeDiscount.type === 'PERCENTAGE' || !employeeDiscount.type ? `(${employeeDiscount.value}%)` : `(-Rp ${employeeDiscount.value.toLocaleString('id-ID')})`}
                                    </span>
                                    <span>
                                        {discountAmount > 0 
                                            ? `-Rp ${discountAmount.toLocaleString('id-ID')}` 
                                            : (discountableSubtotal === 0 && subtotal > 0 ? "Rp 0 (Produk Non-Diskon)" : "-Rp 0")}
                                    </span>
                                </div>
                            )}

                            {voucherDiscountAmount > 0 && (
                                <div className="flex justify-between items-center text-purple-400 font-bold">
                                    <span>Voucher Diskon</span>
                                    <span>-Rp {voucherDiscountAmount.toLocaleString('id-ID')}</span>
                                </div>
                            )}

                            <div className="flex justify-between items-center text-slate-400">
                                <span className="flex items-center gap-1.5" title="Diatur melalui Pengaturan Perusahaan">
                                    Pajak ({taxRate}%)
                                    <span
                                        className={`text-[9px] px-1.5 py-0.5 rounded font-black select-none ${
                                            taxRate > 0 ? 'bg-blue-600/80 text-white' : 'bg-slate-800 text-slate-400'
                                        }`}
                                    >
                                        {taxRate > 0 ? 'AKTIF' : 'OFF'}
                                    </span>
                                </span>
                                <span className="font-bold text-white">Rp {taxAmount.toLocaleString('id-ID')}</span>
                            </div>

                            <div className="border-t border-white/10 pt-2 mt-1 flex justify-between items-baseline">
                                <span className="text-xs font-black uppercase tracking-wider text-slate-300">TOTAL BAYAR</span>
                                <span className="text-2xl font-black text-emerald-400 tracking-tight">Rp {finalTotalAmount.toLocaleString('id-ID')}</span>
                            </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-2">
                            <button 
                                onClick={() => setShowScanModal(true)}
                                title="Scan ID Karyawan (Aivola ID)"
                                className="h-13 px-3.5 rounded-2xl font-black text-xs text-emerald-400 border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 transition-all flex items-center justify-center gap-1.5 shrink-0"
                            >
                                <Scan className="w-4 h-4" />
                                <span className="hidden sm:inline text-[10px]">ID KARYAWAN</span>
                            </button>

                            {activeTab === 'cart' ? (
                                <button 
                                    disabled={cart.length === 0 || checkoutLoading}
                                    onClick={() => {
                                        if (cart.length === 0) return;
                                        setShowCheckoutModal(true);
                                    }}
                                    className={`flex-1 h-13 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl transition-all active:scale-98 flex items-center justify-center gap-2 italic ${
                                        cart.length === 0 || checkoutLoading
                                        ? 'bg-slate-800 text-slate-600 cursor-not-allowed border border-white/5'
                                        : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500 text-white shadow-blue-500/25 hover:brightness-110 border border-blue-400/30'
                                    }`}
                                >
                                    <span>BAYAR SEKARANG</span>
                                    <ArrowRight className="h-4 w-4 stroke-[3px]" />
                                </button>
                            ) : (
                                <div className="flex gap-2 flex-1">
                                    <button 
                                        onClick={() => setShowCheckoutModal(true)}
                                        title="Buka Modal Layar Sentuh Lengkap"
                                        className="h-13 px-3 rounded-2xl font-black text-xs text-blue-400 border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 transition-all flex items-center justify-center gap-1"
                                    >
                                        <Maximize className="w-4 h-4" />
                                        <span className="hidden sm:inline text-[10px]">LAYAR SENTUH</span>
                                    </button>
                                    <button 
                                        disabled={cart.length === 0 || checkoutLoading}
                                        onClick={handleCheckout}
                                        className={`flex-1 h-13 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl transition-all active:scale-98 flex items-center justify-center gap-2 italic ${
                                            cart.length === 0 || checkoutLoading
                                            ? 'bg-slate-800 text-slate-600 cursor-not-allowed border border-white/5'
                                            : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/25 border border-emerald-400/30'
                                        }`}
                                    >
                                        {checkoutLoading ? (
                                            <div className="h-5 w-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        ) : (
                                            <>
                                                <CheckCircle2 className="h-4 w-4 stroke-[2.5px]" />
                                                <span>PROSES BAYAR</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* DEDICATED FULL TOUCH-SCREEN CHECKOUT MODAL */}
            {showCheckoutModal && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 bg-black/85">
                    <div className="bg-slate-900 border border-white/10 w-full max-w-4xl max-h-[92vh] rounded-[36px] shadow-2xl flex flex-col overflow-hidden text-white animate-in zoom-in-95 duration-200">
                        {/* Header Modal */}
                        <div className="p-5 px-7 border-b border-white/10 bg-slate-950/70 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-black">
                                    <Wallet className="h-5 w-5" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-black uppercase tracking-wider text-white">Jendela Pembayaran Layar Sentuh</h3>
                                    <p className="text-xs text-slate-400">Total Tagihan: <span className="font-bold text-emerald-400">Rp {finalTotalAmount.toLocaleString('id-ID')}</span> ({cart.reduce((s, c) => s + c.qty, 0)} item)</p>
                                </div>
                            </div>
                            <button 
                                onClick={() => setShowCheckoutModal(false)}
                                className="h-10 w-10 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-2xl flex items-center justify-center transition-colors"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        {/* Modal Body - 2 Columns */}
                        <div className="flex-1 overflow-y-auto p-6 pos-touch-scrollbar grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-950/30">
                            {/* KOLOM KIRI: PELANGGAN & DETAIL ORDER */}
                            <div className="space-y-5">
                                {/* DATA PELANGGAN */}
                                <div className="space-y-3 bg-slate-900/80 p-4 rounded-3xl border border-white/5">
                                    <div className="flex justify-between items-center">
                                        <label className="text-xs font-black uppercase tracking-widest text-slate-300">Pilihan Pelanggan</label>
                                        <button
                                            type="button"
                                            onClick={() => { setCustomerName("Pelanggan Walk-in"); setCustomerPhone(""); }}
                                            className="text-xs font-bold bg-blue-500/15 text-blue-300 hover:bg-blue-500/25 px-3 py-1 rounded-xl border border-blue-500/30 transition-all flex items-center gap-1"
                                        >
                                            <User className="h-3.5 w-3.5" />
                                            <span>+ Set Walk-in Umum</span>
                                        </button>
                                    </div>
                                    <div className="space-y-2.5">
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-400 uppercase">Nama Pelanggan</label>
                                            <input 
                                                type="text"
                                                placeholder="Ketik nama pelanggan..."
                                                value={customerName}
                                                onChange={(e) => setCustomerName(e.target.value)}
                                                className="w-full mt-1 px-4 py-3 bg-slate-950 border border-white/10 rounded-2xl text-sm font-semibold text-white focus:border-blue-500 outline-none transition-all placeholder:text-slate-600"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-400 uppercase">Nomor HP (Opsional)</label>
                                            <input 
                                                type="text"
                                                placeholder="0812xxxxxxxxx"
                                                value={customerPhone}
                                                onChange={(e) => setCustomerPhone(e.target.value)}
                                                className="w-full mt-1 px-4 py-3 bg-slate-950 border border-white/10 rounded-2xl text-sm font-semibold text-white focus:border-blue-500 outline-none transition-all placeholder:text-slate-600"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* TIPE PENJUALAN */}
                                <div className="space-y-2 bg-slate-900/80 p-4 rounded-3xl border border-white/5">
                                    <label className="text-xs font-black uppercase tracking-widest text-slate-300">Tipe Penjualan</label>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {[
                                            { id: 'DINE_IN', label: 'Dine In', icon: <Utensils className="h-4 w-4" /> },
                                            { id: 'TAKE_AWAY', label: 'Take Away', icon: <ShoppingBag className="h-4 w-4" /> },
                                            { id: 'GOFOOD', label: 'GoFood', icon: <ShoppingCart className="h-4 w-4" /> },
                                            { id: 'GRABFOOD', label: 'GrabFood', icon: <ShoppingCart className="h-4 w-4" /> },
                                            { id: 'SHOPEEFOOD', label: 'ShopeeFood', icon: <ShoppingCart className="h-4 w-4" /> },
                                            { id: 'QPOON', label: 'QPoon', icon: <ShoppingCart className="h-4 w-4" /> }
                                        ].map(opt => (
                                            <button
                                                key={opt.id}
                                                onClick={() => setSaleType(opt.id)}
                                                className={`flex items-center gap-2 p-3 rounded-2xl text-xs font-bold border transition-all ${
                                                    saleType === opt.id 
                                                    ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-500/25' 
                                                    : 'bg-slate-950 text-slate-400 border-white/5 hover:border-white/20'
                                                }`}
                                            >
                                                {opt.icon} <span>{opt.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* SALESPERSON */}
                                <div className="space-y-2 bg-slate-900/80 p-4 rounded-3xl border border-white/5">
                                    <label className="text-xs font-black uppercase tracking-widest text-slate-300">Pilih Salesperson / Kasir</label>
                                    <select
                                        value={selectedSalesperson}
                                        onChange={(e) => setSelectedSalesperson(e.target.value)}
                                        className="w-full px-4 py-3 bg-slate-950 border border-white/10 rounded-2xl text-sm font-semibold text-white focus:border-blue-500 outline-none"
                                    >
                                        <option value="">-- Default Kasir / Tanpa Salesperson --</option>
                                        {salespersons.map(sp => (
                                            <option key={sp.id} value={sp.id}>{sp.name} {sp.jobTitle ? `(${sp.jobTitle})` : ''}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {/* KOLOM KANAN: METODE PEMBAYARAN & TUNAI */}
                            <div className="space-y-5">
                                <div className="space-y-3 bg-slate-900/80 p-4 rounded-3xl border border-white/5">
                                    <div className="flex justify-between items-center">
                                        <label className="text-xs font-black uppercase tracking-widest text-slate-300">Pilih Metode Pembayaran Kasir</label>
                                        <span className="text-[10px] font-bold text-slate-500">Pilih salah satu</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        {[
                                            { id: 'TUNAI', label: 'Tunai', sub: 'Uang Tunai', icon: <Banknote className="h-5 w-5" /> },
                                            { id: 'QRIS', label: 'QRIS', sub: 'Scan Barcode', icon: <Scan className="h-5 w-5" /> },
                                            { id: 'TRANSFER', label: 'Transfer', sub: 'Bank Langsung', icon: <Wallet className="h-5 w-5" /> },
                                            { id: 'EDC', label: 'EDC / Kartu', sub: 'Debit & Kredit', icon: <CreditCard className="h-5 w-5" /> },
                                        ].map((m) => {
                                            const isSelected = activeMethod === m.id;
                                            return (
                                                <button 
                                                    key={m.id}
                                                    type="button"
                                                    onClick={() => handleSelectPosMethod(m.id as any)}
                                                    className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                                                        isSelected 
                                                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-lg shadow-emerald-500/15' 
                                                        : 'bg-slate-950 border-white/5 text-slate-400 hover:border-white/20'
                                                    }`}
                                                >
                                                    <div className={`p-2 rounded-xl ${isSelected ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-400'}`}>
                                                        {m.icon}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-[10px] font-black uppercase text-slate-500">{m.sub}</div>
                                                        <div className="text-sm font-bold text-white truncate">{m.label}</div>
                                                    </div>
                                                    {isSelected && <Check className="h-5 w-5 text-emerald-400 shrink-0" />}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {/* REKENING KASIR AKTIF */}
                                    {selectedAccount && (
                                        <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-950/80 border border-white/5 rounded-2xl text-xs gap-2 mt-2">
                                            <div className="flex items-center gap-2 truncate">
                                                <span className="text-slate-500 font-bold uppercase text-[10px] shrink-0">Rekening Tujuan:</span>
                                                <span className="text-emerald-400 font-bold truncate">
                                                    {accounts.find(a => a.id === selectedAccount)?.name} ({accounts.find(a => a.id === selectedAccount)?.type === 'CASH' ? 'Kas' : 'Bank'})
                                                </span>
                                            </div>
                                            {accounts.length > 1 && (
                                                <select
                                                    value={selectedAccount}
                                                    onChange={(e) => {
                                                        const accId = Number(e.target.value);
                                                        setSelectedAccount(accId);
                                                        const chosen = accounts.find(a => a.id === accId);
                                                        if (chosen?.type === 'CASH' || chosen?.name.toUpperCase().includes('KAS') || chosen?.name.toUpperCase().includes('TUNAI')) {
                                                            setSelectedPaymentMethod('TUNAI');
                                                        } else if (selectedPaymentMethod === 'TUNAI') {
                                                            setSelectedPaymentMethod('TRANSFER');
                                                            setPaymentSubMethod('TRANSFER');
                                                        }
                                                    }}
                                                    className="bg-slate-900 text-slate-300 border border-white/10 rounded-xl px-2.5 py-1 text-xs font-semibold outline-none cursor-pointer hover:border-white/20"
                                                    title="Ganti rekening tujuan untuk transaksi ini"
                                                >
                                                    {accounts.map(acc => (
                                                        <option key={acc.id} value={acc.id}>
                                                            {acc.name} ({acc.type === 'CASH' ? 'Kas' : 'Bank'})
                                                        </option>
                                                    ))}
                                                </select>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* JIKA METODE TUNAI DIPILIH */}
                                {activeMethod === 'TUNAI' && (
                                    <div className="space-y-3 bg-slate-900/90 p-4 rounded-3xl border border-emerald-500/30 animate-in fade-in">
                                        <div className="flex justify-between items-center">
                                            <label className="text-xs font-black uppercase tracking-widest text-emerald-400">Pembayaran Tunai</label>
                                            <span className="text-xs text-slate-400">Tagihan: <b className="text-white">Rp {finalTotalAmount.toLocaleString('id-ID')}</b></span>
                                        </div>

                                        {/* Shortcut Nominal Cepat */}
                                        <div className="grid grid-cols-3 gap-2">
                                            {cashShortcuts.map((nominal, idx) => (
                                                <button
                                                    key={idx}
                                                    type="button"
                                                    onClick={() => setCashReceived(nominal)}
                                                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-all text-center ${
                                                        cashReceived === nominal 
                                                        ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black shadow-md' 
                                                        : 'bg-slate-950 text-slate-300 border-white/10 hover:border-emerald-500/40'
                                                    }`}
                                                >
                                                    {nominal === finalTotalAmount ? 'Uang Pas' : `Rp ${nominal.toLocaleString('id-ID')}`}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="pt-1">
                                            <label className="text-[10px] font-bold text-slate-400 uppercase">Input Uang Diterima Manual</label>
                                            <div className="relative mt-1">
                                                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-bold text-slate-500">Rp</span>
                                                <input 
                                                    type="number"
                                                    placeholder="0"
                                                    value={cashReceived === '' ? '' : cashReceived}
                                                    onChange={(e) => setCashReceived(e.target.value === '' ? '' : Number(e.target.value))}
                                                    className="w-full pl-12 pr-4 py-3 bg-slate-950 border border-white/10 rounded-2xl text-lg font-mono font-bold text-emerald-400 outline-none focus:border-emerald-500"
                                                />
                                            </div>
                                        </div>

                                        {/* Kembalian Box */}
                                        <div className={`p-4 rounded-2xl border flex items-center justify-between ${
                                            typeof cashReceived === 'number' && cashReceived >= finalTotalAmount
                                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                            : typeof cashReceived === 'number' && cashReceived < finalTotalAmount
                                            ? 'bg-red-500/10 border-red-500/30 text-red-300'
                                            : 'bg-slate-950 border-white/5 text-slate-400'
                                        }`}>
                                            <div>
                                                <div className="text-[10px] font-black uppercase tracking-wider">
                                                    {typeof cashReceived === 'number' && cashReceived < finalTotalAmount ? 'Uang Kurang' : 'Kembalian'}
                                                </div>
                                                <div className="text-xl font-black font-mono mt-0.5">
                                                    {typeof cashReceived === 'number' && cashReceived < finalTotalAmount
                                                        ? `- Rp ${(finalTotalAmount - cashReceived).toLocaleString('id-ID')}`
                                                        : `Rp ${cashChange.toLocaleString('id-ID')}`
                                                    }
                                                </div>
                                            </div>
                                            {typeof cashReceived === 'number' && cashReceived >= finalTotalAmount && (
                                                <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* JIKA NON-TUNAI / EDC / QRIS / TRANSFER */}
                                {activeMethod && activeMethod !== 'TUNAI' && (
                                    <div className="space-y-3 bg-slate-900/80 p-4 rounded-3xl border border-white/5 animate-in fade-in">
                                        <div className="flex justify-between items-center">
                                            <label className="text-xs font-black uppercase tracking-widest text-slate-300">
                                                Jalur Non-Tunai ({activeMethod})
                                            </label>
                                            <span className="text-[10px] font-bold text-blue-400">
                                                {activeMethod === 'QRIS' ? 'QRIS Scan Barcode' : activeMethod === 'EDC' ? 'Mesin EDC / Gesek Kartu' : 'Transfer Bank'}
                                            </span>
                                        </div>
                                        <label className="text-xs font-black uppercase tracking-widest text-slate-300 block pt-1">
                                            Nomor Referensi / Approval / Catatan {activeMethod} (Opsional)
                                        </label>
                                        <input 
                                            type="text"
                                            value={paymentReference}
                                            onChange={(e) => setPaymentReference(e.target.value)}
                                            placeholder={
                                                activeMethod === 'QRIS'
                                                    ? "Contoh: No. transaksi QRIS..."
                                                    : activeMethod === 'EDC'
                                                    ? "Contoh: Approval code / No. referensi EDC..."
                                                    : "Contoh: No. referensi transfer bank..."
                                            }
                                            className="w-full px-4 py-3 bg-slate-950 border border-white/10 rounded-2xl text-sm font-mono text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="p-4 px-7 border-t border-white/10 bg-slate-950/80 flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
                            <div>
                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Selesai Dibayar</div>
                                <div className="text-2xl font-black text-emerald-400">Rp {finalTotalAmount.toLocaleString('id-ID')}</div>
                            </div>
                            <div className="flex items-center gap-3 w-full sm:w-auto">
                                <button 
                                    onClick={() => setShowCheckoutModal(false)}
                                    className="px-5 py-3.5 rounded-2xl text-xs font-black uppercase tracking-wider text-slate-400 hover:text-white hover:bg-white/5 transition-all"
                                >
                                    Batal
                                </button>
                                <button 
                                    disabled={checkoutLoading}
                                    onClick={handleCheckout}
                                    className="flex-1 sm:flex-initial px-8 py-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white font-black text-sm uppercase tracking-widest shadow-xl shadow-emerald-500/25 transition-all active:scale-95 flex items-center justify-center gap-2 border border-emerald-400/40"
                                >
                                    {checkoutLoading ? (
                                        <div className="h-5 w-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <>
                                            <CheckCircle2 className="h-5 w-5 stroke-[2.5px]" />
                                            <span>SELESAIKAN & CETAK STRUK</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            
            {/* MODIFIER MODAL */}
            {modifierProduct && (
                <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#050505]/90 sm:p-4">
                    <div className="bg-slate-900 w-full sm:max-w-xl rounded-t-[48px] sm:rounded-[48px] shadow-[0_0_100px_rgba(59,130,246,0.1)] overflow-hidden animate-in slide-in-from-bottom-10 sm:zoom-in-95 duration-500 border border-white/5 flex flex-col max-h-[90vh]">
                        {/* Header */}
                        <div className="p-8 border-b border-white/5 bg-slate-950/30 flex justify-between items-center shrink-0">
                            <div>
                                <h3 className="text-xl font-black italic tracking-tighter text-white uppercase text-glow-sm">
                                    Customization
                                </h3>
                                <p className="text-[10px] font-black text-blue-400 tracking-[0.2em] uppercase mt-1 italic">{modifierProduct.name}</p>
                            </div>
                            <button 
                                onClick={() => { setModifierProduct(null); setModifierSelections({}); }}
                                className="h-10 w-10 bg-slate-800 rounded-2xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors shrink-0"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        
                        {/* Body */}
                        <div className="p-8 overflow-y-auto space-y-8 flex-1 scrollbar-hide">
                            {modifierProduct.customizations?.map((customization: any) => {
                                const group = customization.Group;
                                if (!group) return null;
                                const isRequired = group.isRequired;
                                const maxSel = group.maxSelections;
                                const selectedInGroup = modifierSelections[group.id] || [];
                                
                                return (
                                    <div key={group.id} className="space-y-4">
                                        <div className="flex justify-between items-end">
                                            <div>
                                                <h4 className="text-sm font-black uppercase text-white tracking-widest">{group.name}</h4>
                                                <p className="text-[10px] font-black uppercase tracking-[0.1em] text-slate-500 italic mt-1">
                                                    {isRequired ? 'Wajib Pilih' : 'Opsional'} &bull; Max: {maxSel}
                                                </p>
                                            </div>
                                            <span className="text-[10px] font-black text-blue-400 bg-blue-500/10 px-2 py-1 rounded italic">{selectedInGroup.length}/{maxSel}</span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {group.options?.map((opt: any) => {
                                                const isSelected = selectedInGroup.some(s => s.id === opt.id);
                                                return (
                                                    <div 
                                                        key={opt.id}
                                                        onClick={() => {
                                                            setModifierSelections(prev => {
                                                                const current = prev[group.id] || [];
                                                                if (isSelected) {
                                                                    return { ...prev, [group.id]: current.filter(c => c.id !== opt.id) };
                                                                } else {
                                                                    if (current.length >= maxSel) {
                                                                        if (maxSel === 1) {
                                                                            return { ...prev, [group.id]: [opt] }; // Replace if max 1
                                                                        }
                                                                        toast.error(`Maksimal ${maxSel} pilihan`);
                                                                        return prev;
                                                                    }
                                                                    return { ...prev, [group.id]: [...current, opt] };
                                                                }
                                                            });
                                                        }}
                                                        className={`p-4 rounded-2xl border cursor-pointer transition-all flex justify-between items-center ${
                                                            isSelected 
                                                            ? 'bg-blue-600/10 border-blue-500/50 text-blue-400 shadow-[inset_0_0_20px_rgba(59,130,246,0.1)]' 
                                                            : 'bg-slate-950/50 border-white/5 text-slate-400 hover:border-white/10'
                                                        }`}
                                                    >
                                                        <span className="text-[11px] font-black uppercase tracking-wider">{opt.name}</span>
                                                        {opt.price > 0 && <span className="text-[10px] font-bold">+Rp{opt.price.toLocaleString()}</span>}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        
                        {/* Footer */}
                        <div className="p-6 border-t border-white/5 bg-slate-950/80 shrink-0">
                            <button 
                                onClick={() => {
                                    // Validate Required Groups
                                    for (const customization of modifierProduct.customizations || []) {
                                        const group = customization.Group;
                                        if (group && group.isRequired) {
                                            const selected = modifierSelections[group.id] || [];
                                            if (selected.length < group.minSelections) {
                                                toast.error(`${group.name} minimal ${group.minSelections} pilihan!`);
                                                return;
                                            }
                                        }
                                    }
                                    
                                    // Format modifiers for cart
                                    const finalModifiers: Record<string, any> = {};
                                    let extraPrice = 0;
                                    Object.entries(modifierSelections).forEach(([groupId, opts]) => {
                                        opts.forEach(opt => {
                                            finalModifiers[`${groupId}_${opt.id}`] = { id: opt.id, name: opt.name, price: opt.price };
                                            extraPrice += opt.price;
                                        });
                                    });
                                    
                                    // Create a customized product with accumulated price
                                    const customizedProduct = { ...modifierProduct, price: modifierProduct.price + extraPrice };
                                    
                                    addToCart(customizedProduct, finalModifiers);
                                    setModifierProduct(null);
                                    setModifierSelections({});
                                }}
                                className="w-full py-5 rounded-[24px] bg-blue-600 hover:bg-blue-500 text-white font-black text-[11px] uppercase tracking-[0.3em] transition-all shadow-lg shadow-blue-600/20 active:scale-95"
                            >
                                SELESAI & MASUKKAN KERANJANG
                            </button>
                        </div>
                    </div>
                </div>
            )}
            
            {/* RECEIPT MODAL */}

            {showReceipt && lastSale && (
                <>
                    {/* CSS khusus untuk print struk Thermal */}
                    <style dangerouslySetInnerHTML={{__html: `
                        @media print {
                            html, body {
                                height: auto !important;
                                overflow: visible !important;
                                background: white !important;
                            }
                            body * {
                                visibility: hidden;
                            }
                            #thermal-receipt, #thermal-receipt * {
                                visibility: visible;
                            }
                            #thermal-receipt {
                                position: absolute;
                                left: 0;
                                top: 0;
                                width: 58mm; /* Ukuran thermal standar 58mm */
                                margin: 0;
                                padding: 0;
                                background-color: white !important;
                                color: black !important;
                            }
                            @page {
                                margin: 0;
                            }
                        }
                    `}} />

                    {/* HIDDEN PRINTABLE RECEIPT */}
                    <div id="thermal-receipt" className="hidden print:block font-mono text-[11px] p-2 bg-white text-black w-[58mm] leading-tight">
                        {/* 1. STRUK KASIR / PELANGGAN (Sesuai jumlah rangkap agentKasirCopies) */}
                        {(browserPrintTarget === 'all' || browserPrintTarget === 'kasir') && agentKasirEnabled && (
                            Array.from({ length: Math.max(1, agentKasirCopies) }).map((_, copyIdx) => (
                                <div
                                    key={`kasir-copy-${copyIdx}`}
                                    className={copyIdx > 0 ? 'mt-6 pt-4 border-t-2 border-dashed border-black' : ''}
                                >
                                    {copyIdx > 0 && (
                                        <div className="text-center font-bold text-[10px] mb-2 tracking-wider">
                                            - - - - ✂️ POTONG DISINI (COPY #{copyIdx + 1}) ✂️ - - - -
                                        </div>
                                    )}
                                    <div className="text-center mb-3">
                                        {companyLogo && (
                                            <div className="flex justify-center mb-2">
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img src={companyLogo} alt="Logo" className="h-10 max-w-[120px] object-contain grayscale" />
                                            </div>
                                        )}
                                        <h2 className="font-bold text-sm uppercase">{receiptStoreName || companyName || 'AIVOLA POS'}</h2>
                                        {receiptStoreAddress && <p className="text-[10px] leading-snug">{receiptStoreAddress}</p>}
                                        {receiptStorePhone && <p className="text-[10px]">Telp: {receiptStorePhone}</p>}
                                        <p className="text-[9px] mt-1 text-slate-600">
                                            STRUK PEMBAYARAN RESMI {agentKasirCopies > 1 ? `(${copyIdx + 1}/${agentKasirCopies})` : ''}
                                        </p>
                                    </div>
                                    
                                    <div className="border-t border-dashed border-black py-2 mb-2">
                                        <div className="flex justify-between">
                                            <span>Tgl: {new Date(lastSale.createdAt).toLocaleDateString('id-ID')}</span>
                                            <span>{new Date(lastSale.createdAt).toLocaleTimeString('id-ID', {hour: '2-digit', minute:'2-digit'})}</span>
                                        </div>
                                        <div>No: {lastSale.invoiceNumber}</div>
                                        <div className="font-extrabold text-[14px] leading-tight my-0.5">Tipe: {lastSale.saleType === 'TAKE_AWAY' ? 'TAKE AWAY' : (lastSale.saleType === 'DINE_IN' ? 'DINE IN' : (lastSale.saleType === 'WALK_IN' ? 'WALK-IN' : String(lastSale.saleType || '').toUpperCase()))}</div>
                                        {lastSale.customerName && <div>Plg: {lastSale.customerName}</div>}
                                    </div>

                                    <div className="border-t border-b border-dashed border-black py-2 mb-2">
                                        {lastCart.map((item, idx) => (
                                            <div key={idx} className="mb-2">
                                                <div className="font-bold">{item.name}</div>
                                                {item.modifiers && Object.keys(item.modifiers).length > 0 && (
                                                    <div className="text-[9px] pl-2 text-gray-700 italic">
                                                        {Object.entries(item.modifiers).map(([k, v]: [string, any]) => `${k}: ${v.name || v}`).join(', ')}
                                                    </div>
                                                )}
                                                {item.notes && item.notes.trim() && !(item.modifiers && item.modifiers.Catatan) && (
                                                    <div className="text-[9px] pl-2 text-gray-800 italic font-semibold">
                                                        Ket: {item.notes.trim()}
                                                    </div>
                                                )}
                                                <div className="flex justify-between">
                                                    <span>{item.qty} x {item.price.toLocaleString()}</span>
                                                    <span>{(item.qty * item.price).toLocaleString()}</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="space-y-1 mb-2">
                                        <div className="flex justify-between">
                                            <span>Subtotal</span>
                                            <span>Rp {(lastSale.totalAmount - lastSale.taxAmount).toLocaleString()}</span>
                                        </div>
                                        {lastSale.taxAmount > 0 && (
                                            <div className="flex justify-between">
                                                <span>Pajak ({lastSale.taxRate}%)</span>
                                                <span>Rp {lastSale.taxAmount.toLocaleString()}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between font-bold text-[12px] pt-1 border-t border-dashed border-black">
                                            <span>TOTAL</span>
                                            <span>Rp {lastSale.totalAmount.toLocaleString()}</span>
                                        </div>
                                    </div>

                                    <div className="border-t border-dashed border-black py-2 mt-4 text-center">
                                        <p>Metode Pembayaran:</p>
                                        <p className="font-bold">{lastSale.paymentMethod || accounts.find(a => a.id === selectedAccount)?.name}</p>
                                        {lastSale?.paidAmount && (
                                            <div className="text-[11px] mt-1 space-y-0.5">
                                                <div>Tunai Diterima: Rp {Number(lastSale.paidAmount).toLocaleString('id-ID')}</div>
                                                {lastSale.changeAmount > 0 && (
                                                    <div className="font-bold">Kembalian: Rp {Number(lastSale.changeAmount).toLocaleString('id-ID')}</div>
                                                )}
                                            </div>
                                        )}
                                        {lastSale?.paymentReference && (
                                            <p className="text-[10px] mt-1 font-bold">REF/EDC: {lastSale.paymentReference}</p>
                                        )}
                                    </div>

                                    <div className="text-center mt-4">
                                        <p>{receiptStoreFooter || 'Terima kasih atas kunjungan Anda!'}</p>
                                        <p className="text-[9px] mt-1 text-gray-500">Powered by Aivola</p>
                                    </div>
                                </div>
                            ))
                        )}

                        {/* 2. TIKET DAPUR (KITCHEN) - Sesuai jumlah rangkap agentDapurCopies */}
                        {(browserPrintTarget === 'all' || browserPrintTarget === 'dapur') && agentDapurEnabled && (!agentBarEnabled || !agentBarIp.trim() || lastCart.some(it => !isBeverageItem(it))) && (
                            Array.from({ length: Math.max(1, agentDapurCopies) }).map((_, copyIdx) => (
                                <div
                                    key={`dapur-copy-${copyIdx}`}
                                    className={`${(browserPrintTarget === 'all' || copyIdx > 0) ? 'mt-6 pt-4 border-t-2 border-dashed border-black' : ''}`}
                                >
                                    {(browserPrintTarget === 'all' || copyIdx > 0) && (
                                        <div className="text-center font-bold text-[10px] mb-2 tracking-wider">
                                            - - - - ✂️ POTONG DISINI (DAPUR {agentDapurCopies > 1 ? `#${copyIdx + 1}` : ''}) ✂️ - - - -
                                        </div>
                                    )}
                                    <div className="text-center mb-3">
                                        <h2 className="font-black text-sm uppercase tracking-wider">*** TIKET DAPUR ***</h2>
                                        <p className="text-[10px] font-bold">
                                            KITCHEN ORDER TICKET {agentDapurCopies > 1 ? `(${copyIdx + 1}/${agentDapurCopies})` : ''}
                                        </p>
                                    </div>

                                    <div className="border-t border-b border-dashed border-black py-1.5 mb-2 text-[10px]">
                                        <div className="flex justify-between">
                                            <span>No: {lastSale.invoiceNumber}</span>
                                            <span>{new Date(lastSale.createdAt).toLocaleTimeString('id-ID', {hour: '2-digit', minute:'2-digit'})}</span>
                                        </div>
                                        {lastSale.customerName && (
                                            <div className="font-bold text-[11px] mt-0.5">Meja / Tamu: {lastSale.customerName}</div>
                                        )}
                                        <div className="font-extrabold text-[14px] leading-tight my-0.5">Tipe: {lastSale.saleType === 'TAKE_AWAY' ? 'TAKE AWAY' : (lastSale.saleType === 'DINE_IN' ? 'DINE IN' : String(lastSale.saleType || '').toUpperCase())}</div>
                                        {lastSale.notes && (
                                            <div className="font-bold text-[11px] mt-1 bg-gray-100 p-1 border border-black">
                                                NOTE: {lastSale.notes}
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-2 mb-3">
                                        {((!agentBarEnabled || !agentBarIp.trim()) ? lastCart : lastCart.filter(it => !isBeverageItem(it))).map((item, idx) => (
                                            <div key={idx} className="border-b border-dotted border-gray-400 pb-1.5">
                                                <div className="font-black text-[12px]">{item.qty}x {item.name}</div>
                                                {item.modifiers && Object.keys(item.modifiers).length > 0 && (
                                                    <div className="text-[9px] pl-2 text-gray-800 font-semibold italic">
                                                        [ ] {Object.entries(item.modifiers).map(([k, v]: [string, any]) => `${k}: ${v.name || v}`).join(', ')}
                                                    </div>
                                                )}
                                                {item.notes && item.notes.trim() && !(item.modifiers && item.modifiers.Catatan) && (
                                                    <div className="text-[10px] pl-2 text-black font-extrabold">
                                                        * Ket: {item.notes.trim()}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    <div className="text-center text-[9px] text-gray-600">--- Akhir Tiket Dapur ---</div>
                                </div>
                            ))
                        )}

                        {/* 3. TIKET BAR (MINUMAN) - Sesuai jumlah rangkap agentBarCopies */}
                        {(browserPrintTarget === 'all' || browserPrintTarget === 'bar') && agentBarEnabled && lastCart.some(it => isBeverageItem(it)) && (
                            Array.from({ length: Math.max(1, agentBarCopies) }).map((_, copyIdx) => (
                                <div
                                    key={`bar-copy-${copyIdx}`}
                                    className={`${(browserPrintTarget === 'all' || copyIdx > 0) ? 'mt-6 pt-4 border-t-2 border-dashed border-black' : ''}`}
                                >
                                    {(browserPrintTarget === 'all' || copyIdx > 0) && (
                                        <div className="text-center font-bold text-[10px] mb-2 tracking-wider">
                                            - - - - ✂️ POTONG DISINI (BAR {agentBarCopies > 1 ? `#${copyIdx + 1}` : ''}) ✂️ - - - -
                                        </div>
                                    )}
                                    <div className="text-center mb-3">
                                        <h2 className="font-black text-sm uppercase tracking-wider">*** TIKET BAR ***</h2>
                                        <p className="text-[10px] font-bold">
                                            BAR / DRINKS ORDER TICKET {agentBarCopies > 1 ? `(${copyIdx + 1}/${agentBarCopies})` : ''}
                                        </p>
                                    </div>

                                    <div className="border-t border-b border-dashed border-black py-1.5 mb-2 text-[10px]">
                                        <div className="flex justify-between">
                                            <span>No: {lastSale.invoiceNumber}</span>
                                            <span>{new Date(lastSale.createdAt).toLocaleTimeString('id-ID', {hour: '2-digit', minute:'2-digit'})}</span>
                                        </div>
                                        {lastSale.customerName && (
                                            <div className="font-bold text-[11px] mt-0.5">Meja / Tamu: {lastSale.customerName}</div>
                                        )}
                                        <div className="font-extrabold text-[14px] leading-tight my-0.5">Tipe: {lastSale.saleType === 'TAKE_AWAY' ? 'TAKE AWAY' : (lastSale.saleType === 'DINE_IN' ? 'DINE IN' : String(lastSale.saleType || '').toUpperCase())}</div>
                                        {lastSale.notes && (
                                            <div className="font-bold text-[11px] mt-1 bg-gray-100 p-1 border border-black">
                                                NOTE: {lastSale.notes}
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-2 mb-3">
                                        {lastCart.filter(it => isBeverageItem(it)).map((item, idx) => (
                                            <div key={idx} className="border-b border-dotted border-gray-400 pb-1.5">
                                                <div className="font-black text-[12px]">{item.qty}x {item.name}</div>
                                                {item.modifiers && Object.keys(item.modifiers).length > 0 && (
                                                    <div className="text-[9px] pl-2 text-gray-800 font-semibold italic">
                                                        [ ] {Object.entries(item.modifiers).map(([k, v]: [string, any]) => `${k}: ${v.name || v}`).join(', ')}
                                                    </div>
                                                )}
                                                {item.notes && item.notes.trim() && !(item.modifiers && item.modifiers.Catatan) && (
                                                    <div className="text-[10px] pl-2 text-black font-extrabold">
                                                        * Ket: {item.notes.trim()}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    <div className="text-center text-[9px] text-gray-600">--- Akhir Tiket Bar ---</div>
                                </div>
                            ))
                        )}
                    </div>

                    {/* ON-SCREEN MODAL */}
                    <div className="fixed inset-0 z-[160] flex items-center justify-center bg-[#050505]/90 p-4 print:hidden">
                    <div className="bg-slate-900 w-full max-w-sm rounded-[48px] shadow-[0_0_100px_rgba(59,130,246,0.1)] overflow-hidden animate-in zoom-in-95 duration-500 border border-white/5">
                        <div className="p-10 text-center border-b border-dashed border-white/10 bg-slate-950/30">
                            <div className="w-20 h-20 bg-emerald-500/10 text-emerald-500 rounded-[32px] border border-emerald-500/20 flex items-center justify-center mx-auto mb-6 shadow-lg shadow-emerald-500/10">
                                <CheckCircle2 className="h-10 w-10 stroke-[3px]" />
                            </div>
                            <h3 className="text-2xl font-black italic tracking-tighter text-white uppercase text-glow-sm">Settle Success</h3>
                            <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mt-2 italic">AUTH_TRANS_ID: {lastSale.invoiceNumber}</p>
                        </div>
                        <div className="p-10 space-y-6">
                            <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest italic">
                                <span className="text-slate-500">Amount Transferred</span>
                                <span className="text-white text-base tracking-tighter italic">Rp {lastSale.totalAmount.toLocaleString()}</span>
                            </div>
                            {lastSale.taxRate > 0 && (
                                <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest italic text-amber-500">
                                    <span>Tax Load Protocol ({lastSale.taxRate}%)</span>
                                    <span>Rp {lastSale.taxAmount.toLocaleString()}</span>
                                </div>
                            )}
                            <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest italic">
                                <span className="text-slate-500">Protocol Method</span>
                                <span className="text-blue-400">{lastSale.paymentMethod || accounts.find(a => a.id === selectedAccount)?.name}</span>
                            </div>
                            {lastSale?.paidAmount && lastSale.changeAmount > 0 && (
                                <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest italic text-emerald-400">
                                    <span>Kembalian</span>
                                    <span className="font-mono text-sm font-bold">Rp {Number(lastSale.changeAmount).toLocaleString('id-ID')}</span>
                                </div>
                            )}
                            {lastSale?.paymentReference && (
                                <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest italic text-amber-400">
                                    <span className="text-slate-500">Ref / Approval EDC</span>
                                    <span className="font-mono">{lastSale.paymentReference}</span>
                                </div>
                            )}
                            <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest italic pb-6 border-b border-white/5">
                                <span className="text-slate-500">Timestamp</span>
                                <span className="text-slate-400 font-mono text-[9px]">
                                    {new Date(lastSale.createdAt).toLocaleTimeString('id-ID')}
                                </span>
                            </div>
                            
                            <div className="flex flex-col gap-3">
                                <button 
                                    disabled={isPrinting}
                                    onClick={() => {
                                        if (lastSale?.wasResumedFromHold) {
                                            handlePrintTarget('kasir');
                                        } else {
                                            handlePrintAll();
                                        }
                                    }}
                                    className={`flex items-center justify-center gap-3 w-full py-5 text-white rounded-[24px] text-[10px] font-black uppercase tracking-[0.3em] shadow-2xl transition-all active:scale-95 italic border-b-4 disabled:opacity-60 disabled:cursor-wait ${
                                        lastSale?.wasResumedFromHold 
                                            ? "bg-emerald-600 hover:bg-emerald-500 shadow-emerald-500/20 border-emerald-900" 
                                            : "bg-blue-600 hover:bg-blue-500 shadow-blue-500/20 border-blue-900"
                                    }`}
                                >
                                    <Printer className="h-4 w-4 stroke-[3px]" />
                                    {isPrinting ? (
                                        <span>Mengirim ke Printer...</span>
                                    ) : lastSale?.wasResumedFromHold ? (
                                        <span>Cetak Struk Kasir (Pelanggan)</span>
                                    ) : (
                                        printAgentOnline ? "Cetak Otomatis (Semua Printer)" : (browserCombineTickets ? "Cetak Gabungan (Kasir+Dapur+Bar)" : "Cetak Struk Kasir")
                                    )}
                                </button>
                                
                                {/* Tombol Cetak Ulang Satuan / Spesifik per Printer */}
                                <div className="grid grid-cols-3 gap-2">
                                    <button
                                        type="button"
                                        disabled={isPrinting}
                                        onClick={() => handlePrintTarget('kasir')}
                                        className="py-3 px-2 rounded-2xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 text-slate-200 text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 disabled:opacity-50"
                                        title="Cetak ulang struk kasir saja"
                                    >
                                        <Printer className="h-3.5 w-3.5 text-blue-400" /> Kasir
                                    </button>
                                    {agentDapurEnabled && (!agentBarEnabled || !agentBarIp.trim() || lastCart.some(it => !isBeverageItem(it))) ? (
                                        <button
                                            type="button"
                                            disabled={isPrinting}
                                            onClick={() => handlePrintTarget('dapur')}
                                            className="py-3 px-2 rounded-2xl bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/40 text-orange-300 text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 disabled:opacity-50"
                                            title="Cetak ulang tiket pesanan ke printer dapur"
                                        >
                                            🍳 Dapur
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled
                                            className="py-3 px-2 rounded-2xl bg-slate-900/50 border border-slate-800/40 text-slate-600 text-[10px] font-bold uppercase tracking-wider cursor-not-allowed flex items-center justify-center gap-1.5"
                                        >
                                            🍳 Dapur
                                        </button>
                                    )}
                                    {agentBarEnabled && lastCart.some(it => isBeverageItem(it)) ? (
                                        <button
                                            type="button"
                                            disabled={isPrinting}
                                            onClick={() => handlePrintTarget('bar')}
                                            className="py-3 px-2 rounded-2xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-300 text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 disabled:opacity-50"
                                            title="Cetak ulang tiket pesanan ke printer bar"
                                        >
                                            ☕ Bar
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled
                                            className="py-3 px-2 rounded-2xl bg-slate-900/50 border border-slate-800/40 text-slate-600 text-[10px] font-bold uppercase tracking-wider cursor-not-allowed flex items-center justify-center gap-1.5"
                                        >
                                            ☕ Bar
                                        </button>
                                    )}
                                </div>
                                <button 
                                    onClick={() => {
                                        setShowReceipt(false);
                                        setLastSale(null);
                                        broadcastToCustomerDisplay({ type: 'RESET' });
                                    }}
                                    className="w-full py-4 text-slate-500 hover:text-white text-[10px] font-black uppercase tracking-[0.3em] transition-all italic underline underline-offset-8 decoration-slate-800"
                                >
                                    Close Terminal
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
                </>
            )}
            {/* SCAN QR MODAL */}
            {showScanModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85">
                    <div className="bg-slate-900 border border-white/10 w-full max-w-sm rounded-[32px] overflow-hidden shadow-2xl transform scale-100 animate-in zoom-in-95 duration-200">
                        <div className="p-8">
                            <div className="flex justify-between items-start mb-6">
                                <div>
                                    <h3 className="text-xl font-black text-white tracking-tighter mb-1">Scan Aivola ID</h3>
                                    <p className="text-xs text-slate-400 font-medium leading-relaxed">Arahkan scanner ke QR Code di HP karyawan, atau paste token di sini.</p>
                                </div>
                                <button onClick={() => setShowScanModal(false)} className="text-slate-500 hover:text-white transition-colors bg-slate-800/50 p-2 rounded-full">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            
                            <div className="space-y-6">
                                <div className="bg-slate-950 p-2 rounded-2xl border-2 border-dashed border-slate-800 flex items-center justify-center flex-col min-h-[250px]">
                                    <QrScanner 
                                        onScanSuccess={(decodedText) => {
                                            setScannedQRToken(decodedText);
                                            setTimeout(() => {
                                                handleScanQR(decodedText);
                                            }, 500);
                                        }}
                                        onScanFailure={(error) => {
                                            // Optional: handle failure if needed
                                        }}
                                    />
                                </div>

                                <div>
                                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 ml-1">Manual Token Input</label>
                                    <input 
                                        type="text"
                                        value={scannedQRToken}
                                        onChange={(e) => setScannedQRToken(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') handleScanQR();
                                        }}
                                        autoFocus
                                        className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-5 py-4 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-all font-mono placeholder:text-slate-700"
                                        placeholder="Paste JWT Token here"
                                    />
                                </div>

                                <button 
                                    onClick={() => handleScanQR()}
                                    disabled={scanLoading || !scannedQRToken}
                                    className="w-full py-4 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all"
                                >
                                    {scanLoading ? 'Memvalidasi...' : 'Terapkan Diskon'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* HOLD BILL MODAL */}
            {showHoldModal && (
                <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85">
                    <div className="bg-slate-900 border border-white/10 w-full max-w-md rounded-[32px] overflow-hidden shadow-2xl p-6 text-white animate-in zoom-in-95 duration-200">
                        <div className="flex justify-between items-center mb-4 pb-3 border-b border-white/5">
                            <div className="flex items-center gap-2.5">
                                <div className="h-9 w-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                                    <PauseCircle className="h-5 w-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-black uppercase text-white">Tahan Pesanan (Hold Bill)</h3>
                                    <p className="text-[10px] text-slate-400">Simpan pesanan sementara untuk dilanjutkan nanti</p>
                                </div>
                            </div>
                            <button onClick={() => setShowHoldModal(false)} className="text-slate-500 hover:text-white p-1">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1.5">
                                    Label / Nomor Meja / Nama Pelanggan
                                </label>
                                <input 
                                    type="text"
                                    autoFocus
                                    placeholder="Contoh: Meja 4, Bpk Joko, dll."
                                    value={holdLabel}
                                    onChange={(e) => setHoldLabel(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleHoldBill();
                                    }}
                                    className="w-full px-4 py-3 bg-slate-950 border border-white/10 rounded-2xl text-sm font-bold text-white focus:border-amber-500 outline-none transition-all placeholder:text-slate-600"
                                />
                            </div>

                            {/* Quick Suggestion Chips */}
                            <div className="space-y-1.5">
                                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Saran Cepat:</span>
                                <div className="flex flex-wrap gap-1.5">
                                    {['Meja 1', 'Meja 2', 'Meja 3', 'Meja 4', 'Meja 5', 'Takeaway', 'Bungkus'].map(tag => (
                                        <button
                                            key={tag}
                                            type="button"
                                            onClick={() => setHoldLabel(tag)}
                                            className="px-2.5 py-1 rounded-xl text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-white/5 transition-all"
                                        >
                                            {tag}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Cart Summary */}
                            <div className="bg-slate-950 p-3 rounded-2xl border border-white/5 text-xs flex justify-between items-center text-slate-400">
                                <span>Ringkasan Pesanan:</span>
                                <span className="font-bold text-white">{cart.reduce((s, c) => s + c.qty, 0)} item &bull; Rp {finalTotalAmount.toLocaleString('id-ID')}</span>
                            </div>

                            {/* Print Options for Open Bill */}
                            <div className="bg-slate-950/70 p-3 rounded-2xl border border-white/5 space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-300 flex items-center gap-2 cursor-pointer select-none">
                                        <input 
                                            type="checkbox"
                                            checked={holdPrintKitchenBar}
                                            onChange={(e) => {
                                                const checked = e.target.checked;
                                                setHoldPrintKitchenBar(checked);
                                                if (typeof window !== 'undefined') localStorage.setItem('pos_hold_print_kitchen_bar', String(checked));
                                            }}
                                            className="w-4 h-4 rounded text-amber-500 focus:ring-0 bg-slate-900 border-white/20 accent-amber-500 cursor-pointer"
                                        />
                                        <span>🍳 ☕ Cetak Tiket ke Dapur & Bar</span>
                                    </label>
                                    {printAgentOnline ? (
                                        <span className="text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">LAN Online</span>
                                    ) : (
                                        <span className="text-[10px] text-slate-500">Agent Offline</span>
                                    )}
                                </div>
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-400 flex items-center gap-2 cursor-pointer select-none">
                                        <input 
                                            type="checkbox"
                                            checked={holdPrintKasirSlip}
                                            onChange={(e) => {
                                                const checked = e.target.checked;
                                                setHoldPrintKasirSlip(checked);
                                                if (typeof window !== 'undefined') localStorage.setItem('pos_hold_print_kasir_slip', String(checked));
                                            }}
                                            className="w-4 h-4 rounded text-amber-500 focus:ring-0 bg-slate-900 border-white/20 accent-amber-500 cursor-pointer"
                                        />
                                        <span>🧾 Cetak Slip Meja ke Kasir (Bill Sementara)</span>
                                    </label>
                                </div>
                            </div>

                            <div className="flex gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowHoldModal(false)}
                                    className="px-3 py-3 rounded-2xl text-xs font-black uppercase tracking-wider text-slate-400 hover:text-white hover:bg-white/5 transition-all"
                                >
                                    Batal
                                </button>
                                <button
                                    type="button"
                                    disabled={holdLoading}
                                    onClick={() => handleHoldBill(false, false)}
                                    className="px-3 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px] uppercase tracking-wider border border-white/5 transition-all flex items-center justify-center gap-1.5 active:scale-95"
                                    title="Simpan ke antrean tanpa mengirim perintah cetak"
                                >
                                    <PauseCircle className="h-4 w-4" />
                                    <span>Hanya Simpan</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={holdLoading}
                                    onClick={() => handleHoldBill()}
                                    className="flex-1 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-1.5 active:scale-95"
                                >
                                    {holdLoading ? (
                                        <div className="h-4 w-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                                    ) : (
                                        <>
                                            <Printer className="h-4 w-4" />
                                            <span>Simpan & Cetak</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* PRINT & RECEIPT SETTINGS MODAL */}
            {showAgentSettingsModal && (
                <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/85">
                    <div className="bg-slate-900 border border-white/10 w-full max-w-xl max-h-[90vh] rounded-[36px] shadow-2xl flex flex-col overflow-hidden text-white animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="p-6 border-b border-white/10 bg-slate-950/70 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                <div className={`h-11 w-11 rounded-2xl flex items-center justify-center border ${
                                    printAgentOnline
                                        ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                                        : "bg-blue-500/15 border-blue-500/30 text-blue-400"
                                }`}>
                                    <Printer className="h-6 w-6" />
                                </div>
                                <div>
                                    <h3 className="text-base font-black uppercase tracking-wider text-white">Pengaturan Struk & Printer</h3>
                                    <p className="text-xs text-slate-400">
                                        Agent LAN: {printAgentOnline ? (
                                            <span className="text-emerald-400 font-bold">
                                                🟢 Online (Port 18181{agentVersion ? ` • v${agentVersion}` : ''})
                                            </span>
                                        ) : (
                                            <span className="text-slate-400 font-bold">⚪ Standby / Browser Print</span>
                                        )}
                                    </p>
                                </div>
                            </div>
                            <button 
                                onClick={() => {
                                    showAgentSettingsModalRef.current = false;
                                    setShowAgentSettingsModal(false);
                                }}
                                className="h-10 w-10 rounded-2xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        {/* Tab Switcher */}
                        <div className="px-6 pt-5 pb-1 shrink-0">
                            <div className="flex bg-slate-950 p-1 rounded-2xl border border-white/10 gap-1">
                                <button
                                    type="button"
                                    onClick={() => setPrinterSettingsTab('identity')}
                                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                        printerSettingsTab === 'identity'
                                            ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                            : 'text-slate-400 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    <Store className="h-4 w-4" />
                                    <span>Identitas Struk</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPrinterSettingsTab('printers')}
                                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                                        printerSettingsTab === 'printers'
                                            ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                            : 'text-slate-400 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    <Printer className="h-4 w-4" />
                                    <span>Printer LAN ({printAgentOnline ? 'Online' : 'Offline'})</span>
                                </button>
                            </div>
                        </div>

                        {/* Content */}
                        <div className="p-6 overflow-y-auto space-y-6">
                            {/* TAB 1: IDENTITAS STRUK */}
                            {printerSettingsTab === 'identity' && (
                                <div className="space-y-4">
                                    <div className="p-5 bg-slate-950/40 rounded-2xl border border-white/5 space-y-4">
                                        <div>
                                            <label className="text-xs font-bold text-slate-300 flex items-center gap-2 mb-1.5">
                                                <Store className="h-3.5 w-3.5 text-blue-400" />
                                                <span>Nama Toko / Resto</span>
                                            </label>
                                            <input 
                                                type="text"
                                                value={receiptStoreName}
                                                onChange={(e) => setReceiptStoreName(e.target.value)}
                                                placeholder={companyName || "cth: 7b Cloud System"}
                                                className="w-full px-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-sm font-semibold text-white focus:outline-none focus:border-blue-500 transition-colors"
                                            />
                                            <p className="text-[11px] text-slate-500 mt-1">Dicetak sebagai nama toko utama paling atas pada struk pelanggan.</p>
                                        </div>

                                        <div>
                                            <label className="text-xs font-bold text-slate-300 flex items-center gap-2 mb-1.5">
                                                <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                                                <span>Alamat Lengkap</span>
                                            </label>
                                            <textarea 
                                                rows={2}
                                                value={receiptStoreAddress}
                                                onChange={(e) => setReceiptStoreAddress(e.target.value)}
                                                placeholder="cth: Jl. Raya Sukses No. 123"
                                                className="w-full px-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors resize-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="text-xs font-bold text-slate-300 flex items-center gap-2 mb-1.5">
                                                <Phone className="h-3.5 w-3.5 text-amber-400" />
                                                <span>Nomor Telepon</span>
                                            </label>
                                            <input 
                                                type="text"
                                                value={receiptStorePhone}
                                                onChange={(e) => setReceiptStorePhone(e.target.value)}
                                                placeholder="cth: 0812-3456-7890"
                                                className="w-full px-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500 transition-colors"
                                            />
                                        </div>

                                        <div>
                                            <label className="text-xs font-bold text-slate-300 flex items-center gap-2 mb-1.5">
                                                <FileText className="h-3.5 w-3.5 text-purple-400" />
                                                <span>Pesan Kaki (Footer Struk)</span>
                                            </label>
                                            <input 
                                                type="text"
                                                value={receiptStoreFooter}
                                                onChange={(e) => setReceiptStoreFooter(e.target.value)}
                                                placeholder="cth: Terima Kasih Atas Kunjungan Anda"
                                                className="w-full px-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-purple-500 transition-colors"
                                            />
                                            <p className="text-[11px] text-slate-500 mt-1">Dicetak di bagian paling bawah struk pembayaran.</p>
                                        </div>
                                    </div>

                                    {/* Preview Header Struk */}
                                    <div className="p-4 bg-slate-950/60 rounded-2xl border border-white/5 space-y-2">
                                        <p className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Preview Tampilan Struk:</p>
                                        <div className="bg-white text-black p-4 rounded-xl text-center font-mono text-[11px] leading-tight shadow-md border border-slate-200">
                                            <p className="font-bold text-xs uppercase tracking-wide">{receiptStoreName || companyName || 'AIVOLA POS'}</p>
                                            {receiptStoreAddress && <p className="text-[9px] text-slate-600 mt-0.5">{receiptStoreAddress}</p>}
                                            {receiptStorePhone && <p className="text-[9px] text-slate-600">Telp: {receiptStorePhone}</p>}
                                            <div className="border-t border-dashed border-slate-400 my-2"></div>
                                            <p className="text-[9px] text-slate-500">STRUK PEMBAYARAN RESMI</p>
                                            <div className="border-t border-dashed border-slate-400 my-2"></div>
                                            <p className="text-[9px] text-slate-600 italic mt-3">{receiptStoreFooter || 'Terima Kasih Atas Kunjungan Anda'}</p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAB 2: PRINTER JARINGAN (LAN) */}
                            {printerSettingsTab === 'printers' && (
                                <div className="space-y-6">
                                    {!printAgentOnline && (
                                        <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl text-xs space-y-2 text-rose-300">
                                            <p className="font-bold flex items-center gap-2 text-rose-200">
                                                <AlertCircle className="h-4 w-4" /> Print Agent Belum Berjalan di Komputer Ini
                                            </p>
                                            <p>
                                                Untuk menyalakan, buka folder <code className="bg-black/40 px-1 py-0.5 rounded text-white font-mono">lan-print-agent</code> di komputer kasir, lalu klik dua kali file <strong className="text-white">start.bat</strong> (Windows) atau jalankan <strong className="text-white">./start.sh</strong> (Mac/Linux).
                                            </p>
                                            <button
                                                type="button"
                                                onClick={checkPrintAgent}
                                                className="mt-2 px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 rounded-xl font-bold text-[11px] text-white flex items-center gap-2"
                                            >
                                                <RefreshCw className="h-3.5 w-3.5" />
                                                Cek Koneksi Ulang
                                            </button>
                                        </div>
                                    )}

                                    <div className="space-y-4">
                                        {/* Pengaturan Mode Cetak Browser */}
                                        <div className="p-4 bg-slate-950/60 rounded-2xl border border-white/10 flex items-center justify-between gap-3">
                                            <div>
                                                <p className="text-xs font-bold text-white">Gabung Tiket Dapur & Bar di Cetak Browser (1 Printer)</p>
                                                <p className="text-[11px] text-slate-400 mt-0.5">
                                                    Jika <strong>Matikan (Default)</strong>, Struk Kasir, Tiket Dapur, dan Tiket Bar dicetak terpisah agar tidak keluar rangkap 3 di setiap printer. Aktifkan hanya jika 1 printer kasir dipakai untuk mencetak semua tiket sekaligus.
                                                </p>
                                            </div>
                                            <label className="relative inline-flex items-center cursor-pointer shrink-0">
                                                <input
                                                    type="checkbox"
                                                    checked={browserCombineTickets}
                                                    onChange={(e) => {
                                                        const val = e.target.checked;
                                                        setBrowserCombineTickets(val);
                                                        if (typeof window !== 'undefined') localStorage.setItem('pos_browser_combine_tickets', String(val));
                                                    }}
                                                    className="sr-only peer"
                                                />
                                                <div className="w-11 h-6 bg-slate-800 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500"></div>
                                            </label>
                                        </div>

                                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Pengaturan Printer, Status Aktif & Jumlah Rangkap</h4>

                                        {/* Kasir */}
                                        <div className="p-4 bg-slate-950/40 rounded-2xl border border-white/5 space-y-3">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2">
                                                    <Printer className="h-4 w-4 text-blue-400" />
                                                    <span className="text-sm font-bold text-white">Printer Kasir (Struk Pelanggan)</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <select
                                                        value={agentKasirCopies}
                                                        onChange={(e) => {
                                                            const val = Number(e.target.value);
                                                            setAgentKasirCopies(val);
                                                            if (typeof window !== 'undefined') localStorage.setItem('lan_print_kasir_copies', String(val));
                                                        }}
                                                        className="px-2.5 py-1 bg-slate-900 border border-white/10 rounded-xl text-xs font-bold text-white"
                                                    >
                                                        <option value={1}>Rangkap 1x</option>
                                                        <option value={2}>Rangkap 2x</option>
                                                        <option value={3}>Rangkap 3x</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const next = !agentKasirEnabled;
                                                            setAgentKasirEnabled(next);
                                                            if (typeof window !== 'undefined') localStorage.setItem('lan_print_kasir_enabled', String(next));
                                                        }}
                                                        className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${
                                                            agentKasirEnabled
                                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                                                : 'bg-slate-800 text-slate-400 border-white/10'
                                                        }`}
                                                    >
                                                        {agentKasirEnabled ? 'Aktif' : 'Nonaktif'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={!printAgentOnline || agentTesting === "kasir"}
                                                        onClick={() => handleTestAgentPrint("kasir", agentKasirIp)}
                                                        className="px-3 py-1 bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border border-blue-500/30 rounded-xl text-xs font-bold disabled:opacity-50"
                                                    >
                                                        {agentTesting === "kasir" ? "Mencetak..." : "Test Print"}
                                                    </button>
                                                </div>
                                            </div>
                                            <input 
                                                type="text"
                                                value={agentKasirIp}
                                                onChange={(e) => setAgentKasirIp(e.target.value)}
                                                placeholder="cth: 192.168.1.200"
                                                className="w-full px-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-blue-500"
                                            />
                                        </div>

                                        {/* Dapur */}
                                        <div className="p-4 bg-slate-950/40 rounded-2xl border border-white/5 space-y-3">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-lg">🍳</span>
                                                    <span className="text-sm font-bold text-white">Printer Dapur (Khusus Makanan / Food)</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <select
                                                        value={agentDapurCopies}
                                                        onChange={(e) => {
                                                            const val = Number(e.target.value);
                                                            setAgentDapurCopies(val);
                                                            if (typeof window !== 'undefined') localStorage.setItem('lan_print_dapur_copies', String(val));
                                                        }}
                                                        className="px-2.5 py-1 bg-slate-900 border border-white/10 rounded-xl text-xs font-bold text-white"
                                                    >
                                                        <option value={1}>Rangkap 1x</option>
                                                        <option value={2}>Rangkap 2x</option>
                                                        <option value={3}>Rangkap 3x</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const next = !agentDapurEnabled;
                                                            setAgentDapurEnabled(next);
                                                            if (typeof window !== 'undefined') localStorage.setItem('lan_print_dapur_enabled', String(next));
                                                        }}
                                                        className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${
                                                            agentDapurEnabled
                                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                                                : 'bg-slate-800 text-slate-400 border-white/10'
                                                        }`}
                                                    >
                                                        {agentDapurEnabled ? 'Aktif' : 'Nonaktif'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={!printAgentOnline || agentTesting === "dapur"}
                                                        onClick={() => handleTestAgentPrint("dapur", agentDapurIp)}
                                                        className="px-3 py-1 bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border border-orange-500/30 rounded-xl text-xs font-bold disabled:opacity-50"
                                                    >
                                                        {agentTesting === "dapur" ? "Mencetak..." : "Test Print"}
                                                    </button>
                                                </div>
                                            </div>
                                            <input 
                                                type="text"
                                                value={agentDapurIp}
                                                onChange={(e) => setAgentDapurIp(e.target.value)}
                                                placeholder="cth: 192.168.1.201"
                                                className="w-full px-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-orange-500"
                                            />
                                            <p className="text-[11px] text-slate-400">Pesanan makanan otomatis langsung dikirimkan ke IP ini.</p>
                                        </div>

                                        {/* Bar */}
                                        <div className="p-4 bg-slate-950/40 rounded-2xl border border-white/5 space-y-3">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-lg">☕</span>
                                                    <span className="text-sm font-bold text-white">Printer Bar (Khusus Minuman / Beverage)</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <select
                                                        value={agentBarCopies}
                                                        onChange={(e) => {
                                                            const val = Number(e.target.value);
                                                            setAgentBarCopies(val);
                                                            if (typeof window !== 'undefined') localStorage.setItem('lan_print_bar_copies', String(val));
                                                        }}
                                                        className="px-2.5 py-1 bg-slate-900 border border-white/10 rounded-xl text-xs font-bold text-white"
                                                    >
                                                        <option value={1}>Rangkap 1x</option>
                                                        <option value={2}>Rangkap 2x</option>
                                                        <option value={3}>Rangkap 3x</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const next = !agentBarEnabled;
                                                            setAgentBarEnabled(next);
                                                            if (typeof window !== 'undefined') localStorage.setItem('lan_print_bar_enabled', String(next));
                                                        }}
                                                        className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${
                                                            agentBarEnabled
                                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                                                : 'bg-slate-800 text-slate-400 border-white/10'
                                                        }`}
                                                    >
                                                        {agentBarEnabled ? 'Aktif' : 'Nonaktif'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={!printAgentOnline || agentTesting === "bar"}
                                                        onClick={() => handleTestAgentPrint("bar", agentBarIp)}
                                                        className="px-3 py-1 bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/30 rounded-xl text-xs font-bold disabled:opacity-50"
                                                    >
                                                        {agentTesting === "bar" ? "Mencetak..." : "Test Print"}
                                                    </button>
                                                </div>
                                            </div>
                                            <input 
                                                type="text"
                                                value={agentBarIp}
                                                onChange={(e) => setAgentBarIp(e.target.value)}
                                                placeholder="cth: 192.168.1.202"
                                                className="w-full px-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-teal-500"
                                            />
                                            <p className="text-[11px] text-slate-400">Pesanan minuman/kopi otomatis langsung dikirimkan ke IP ini.</p>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="p-6 border-t border-white/10 bg-slate-950/70 flex items-center justify-end gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={() => {
                                    showAgentSettingsModalRef.current = false;
                                    setShowAgentSettingsModal(false);
                                }}
                                className="px-5 py-2.5 rounded-xl border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 text-xs font-bold"
                            >
                                Tutup
                            </button>
                            <button
                                type="button"
                                onClick={handleSaveAgentConfig}
                                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
                            >
                                <span>Simpan Pengaturan</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* PENDING BILLS LIST MODAL */}
            {showPendingBillsModal && (
                <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85">
                    <div className="bg-slate-900 border border-white/10 w-full max-w-2xl max-h-[85vh] rounded-[36px] shadow-2xl flex flex-col overflow-hidden text-white animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="p-5 px-6 border-b border-white/10 bg-slate-950/70 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                                    <Clock className="h-5 w-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-black uppercase tracking-wider text-white">Daftar Pesanan Tertahan (Pending Bills)</h3>
                                    <p className="text-xs text-slate-400">{pendingBills.length} pesanan sedang ditahan</p>
                                </div>
                            </div>
                            <button 
                                onClick={() => setShowPendingBillsModal(false)}
                                className="h-10 w-10 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-2xl flex items-center justify-center transition-colors"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="flex-1 overflow-y-auto p-5 pos-touch-scrollbar space-y-3 bg-slate-950/20">
                            {pendingBills.length === 0 ? (
                                <div className="h-56 flex flex-col items-center justify-center text-slate-600 text-center gap-3">
                                    <Clock className="h-12 w-12 opacity-30 text-slate-500" />
                                    <p className="text-sm font-bold text-slate-400">Tidak ada pesanan yang sedang ditahan.</p>
                                    <p className="text-xs text-slate-600">Gunakan tombol "TAHAN" pada keranjang untuk menunda pesanan.</p>
                                </div>
                            ) : (
                                pendingBills.map((bill) => {
                                    let itemsList: any[] = [];
                                    if (typeof bill.items === 'string') {
                                        try { itemsList = JSON.parse(bill.items); } catch(e) {}
                                    } else if (Array.isArray(bill.items)) {
                                        itemsList = bill.items;
                                    }
                                    const totalQty = itemsList.reduce((s: number, it: any) => s + (Number(it.qty || it.quantity) || 1), 0);
                                    const totalBill = itemsList.reduce((s: number, it: any) => s + ((Number(it.price) || 0) * (Number(it.qty || it.quantity) || 1)), 0);

                                    return (
                                        <div key={bill.id} className="bg-slate-900/90 border border-white/5 hover:border-amber-500/30 p-4 rounded-3xl transition-all space-y-3">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2.5">
                                                    <span className="bg-amber-500/20 text-amber-300 font-mono font-black text-xs px-2.5 py-1 rounded-xl border border-amber-500/30">
                                                        #{bill.queueNumber || bill.id}
                                                    </span>
                                                    <div>
                                                        <h4 className="font-black text-sm text-white uppercase">{bill.label || 'Pesanan Tanpa Nama'}</h4>
                                                        <p className="text-[10px] text-slate-400">
                                                            {new Date(bill.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} &bull; Kasir: {bill.user?.name || '-'}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-xs font-black text-emerald-400">Rp {totalBill.toLocaleString('id-ID')}</div>
                                                    <div className="text-[10px] text-slate-500 font-bold">{totalQty} item</div>
                                                </div>
                                            </div>

                                            {/* Items preview pills */}
                                            <div className="flex flex-wrap gap-1 bg-slate-950 p-2.5 rounded-2xl border border-white/5 text-[11px] text-slate-300">
                                                {itemsList.map((it: any, idx: number) => (
                                                    <span key={idx} className="bg-slate-900 px-2 py-0.5 rounded-lg border border-white/5">
                                                        {it.name} &times; {it.qty || it.quantity || 1}
                                                    </span>
                                                ))}
                                            </div>

                                            {/* Action buttons */}
                                            <div className="flex justify-end items-center gap-2 pt-1 border-t border-white/5">
                                                <button
                                                    onClick={() => handleDeletePendingBill(bill.id)}
                                                    className="px-3 py-2 text-xs font-bold text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-xl transition-all"
                                                >
                                                    Hapus
                                                </button>
                                                <button
                                                    onClick={() => handleResumePendingBill(bill)}
                                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 active:scale-95"
                                                >
                                                    <PlayCircle className="h-3.5 w-3.5" />
                                                    <span>Lanjutkan Pesanan</span>
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ACTIVE MOBILE ORDERS MODAL */}
            {showMobileOrdersModal && (
                <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85">
                    <div className="bg-slate-900 border border-white/10 w-full max-w-3xl max-h-[85vh] rounded-[36px] shadow-2xl flex flex-col overflow-hidden text-white animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="p-5 px-6 border-b border-white/10 bg-slate-950/70 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                                    <Smartphone className="h-5 w-5" />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-base font-black uppercase tracking-wider text-white">Pesanan Mobile Aktif</h3>
                                        <span className="text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/30 px-2 py-0.5 rounded-full font-bold">
                                            Online / QR Meja
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-400">{activeMobileOrders.length} pesanan aktif memerlukan penanganan</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        playChime(true);
                                        toast.success('Suara notifikasi POS aktif!', { icon: '🔊', duration: 2500 });
                                    }}
                                    title="Tes Suara Notifikasi"
                                    className="h-10 px-3 bg-slate-800 hover:bg-slate-700 text-emerald-400 rounded-2xl flex items-center gap-2 transition-colors text-xs font-bold"
                                >
                                    <Volume2 className="h-4 w-4" />
                                    <span className="hidden sm:inline">Tes Suara</span>
                                </button>
                                <button 
                                    onClick={() => fetchActiveMobileOrders(false)}
                                    disabled={mobileOrdersLoading}
                                    title="Segarkan Pesanan"
                                    className="h-10 px-3 bg-slate-800 hover:bg-slate-700 text-sky-400 rounded-2xl flex items-center gap-2 transition-colors text-xs font-bold disabled:opacity-50"
                                >
                                    <RefreshCw className={`h-4 w-4 ${mobileOrdersLoading ? 'animate-spin' : ''}`} />
                                    <span className="hidden sm:inline">Segarkan</span>
                                </button>
                                <button 
                                    onClick={() => setShowMobileOrdersModal(false)}
                                    className="h-10 w-10 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-2xl flex items-center justify-center transition-colors"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>
                        </div>

                        {/* Body */}
                        <div className="flex-1 overflow-y-auto p-5 pos-touch-scrollbar space-y-4 bg-slate-950/20">
                            {activeMobileOrders.length === 0 ? (
                                <div className="h-64 flex flex-col items-center justify-center text-slate-600 text-center gap-3">
                                    <Smartphone className="h-14 w-14 opacity-25 text-sky-400" />
                                    <p className="text-sm font-bold text-slate-400">Belum ada pesanan mobile aktif saat ini.</p>
                                    <p className="text-xs text-slate-600 max-w-sm">
                                        Pesanan yang dibuat pelanggan dari web order (QR Meja atau Aivola Go) akan otomatis masuk dan bersuara secara real-time.
                                    </p>
                                </div>
                            ) : (
                                activeMobileOrders.map((order) => {
                                    const status = order.status || 'PENDING';
                                    const isPending = status === 'PENDING';
                                    const isProcessing = status === 'PROCESSING';
                                    const isReady = status === 'READY';
                                    const isPaid = status === 'PAID';

                                    let badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/30';
                                    let badgeText = 'PENDING (MENUNGGU)';
                                    if (isProcessing) {
                                        badgeColor = 'bg-blue-500/20 text-blue-300 border-blue-500/30';
                                        badgeText = 'SEDANG DIPROSES';
                                    } else if (isReady) {
                                        badgeColor = 'bg-purple-500/20 text-purple-300 border-purple-500/30';
                                        badgeText = 'SIAP DIAMBIL';
                                    } else if (isPaid) {
                                        badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
                                        badgeText = 'SUDAH DIBAYAR';
                                    }

                                    const itemsList = order.items || [];
                                    const totalQty = itemsList.reduce((acc: number, it: any) => acc + (Number(it.quantity || it.qty) || 1), 0);

                                    return (
                                        <div 
                                            key={order.id} 
                                            className={`bg-slate-900/90 border rounded-3xl p-5 transition-all space-y-4 shadow-lg ${
                                                isPending 
                                                    ? 'border-amber-500/40 shadow-amber-500/5' 
                                                    : isProcessing 
                                                        ? 'border-blue-500/40 shadow-blue-500/5' 
                                                        : 'border-white/10 hover:border-sky-500/30'
                                            }`}
                                        >
                                            {/* Header Card */}
                                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/5 pb-3">
                                                <div>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-mono font-black text-sm text-sky-400">
                                                            {order.invoiceNumber}
                                                        </span>
                                                        <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border uppercase tracking-wider ${badgeColor}`}>
                                                            {badgeText}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2 mt-1 text-xs text-slate-400 flex-wrap">
                                                        <span className="font-semibold text-white">Pelanggan: {order.customerName || 'Walk-in / Guest'}</span>
                                                        <span>&bull;</span>
                                                        <span>{new Date(order.date || order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-base font-black text-emerald-400">
                                                        Rp {Number(order.totalAmount || 0).toLocaleString('id-ID')}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 font-bold">{totalQty} item pesanan</div>
                                                </div>
                                            </div>

                                            {/* Delivery & Payment Info */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-950/60 p-3 rounded-2xl border border-white/5">
                                                <div className="flex items-center gap-2 text-slate-300">
                                                    <span className="text-slate-500 font-semibold">Tipe:</span>
                                                    <span className="font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                                                        {order.deliveryMethod || 'Dine-in'}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2 text-slate-300">
                                                    <span className="text-slate-500 font-semibold">Pembayaran:</span>
                                                    <span className="font-bold text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded-lg border border-sky-500/20">
                                                        {formatOnlinePaymentLabel(order)}
                                                    </span>
                                                </div>
                                                {sanitizeOnlineOrderNotes(order.notes) && (
                                                    <div className="col-span-full flex items-start gap-2 pt-1 text-amber-300 text-[11px] font-medium border-t border-white/5 mt-1">
                                                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
                                                        <span>Catatan: {sanitizeOnlineOrderNotes(order.notes)}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Items Breakdown */}
                                            <div className="space-y-2 bg-slate-950 p-3.5 rounded-2xl border border-white/5">
                                                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex justify-between">
                                                    <span>Daftar Menu</span>
                                                    <span>Subtotal</span>
                                                </div>
                                                <div className="divide-y divide-white/5 space-y-2">
                                                    {itemsList.map((item: any, idx: number) => {
                                                        let rawMods: any = item.modifiers;
                                                        if (typeof rawMods === 'string') {
                                                            try { rawMods = JSON.parse(rawMods || 'null'); } catch { rawMods = null; }
                                                        }
                                                        const itemMods: Array<{ label: string; price?: number; isNote?: boolean }> = [];
                                                        if (Array.isArray(rawMods)) {
                                                            rawMods.forEach((mod: any) => {
                                                                const gName = String(mod?.groupName || '').trim();
                                                                const oName = String(mod?.optionName || mod?.name || '').trim();
                                                                if (!oName) return;
                                                                const isNote = gName.toLowerCase() === 'catatan';
                                                                itemMods.push({ label: isNote ? `Ket: ${oName}` : oName, price: Number(mod?.price) || 0, isNote });
                                                            });
                                                        } else if (rawMods && typeof rawMods === 'object') {
                                                            Object.entries(rawMods).forEach(([k, v]: [string, any]) => {
                                                                const valName = typeof v === 'object' && v !== null ? String(v.optionName || v.name || '').trim() : String(v || '').trim();
                                                                if (!valName) return;
                                                                const isNote = k.toLowerCase() === 'catatan';
                                                                itemMods.push({
                                                                    label: isNote ? `Ket: ${valName}` : (/^\d+$/.test(k) ? valName : `${k}: ${valName}`),
                                                                    price: typeof v === 'object' && v !== null ? (Number(v.price) || 0) : 0,
                                                                    isNote
                                                                });
                                                            });
                                                        }
                                                        const extraNote = typeof item.notes === 'string' ? item.notes.trim() : '';
                                                        if (extraNote && !itemMods.some(m => m.isNote)) {
                                                            itemMods.push({ label: `Ket: ${extraNote}`, isNote: true });
                                                        }
                                                        return (
                                                            <div key={idx} className="pt-2 first:pt-0">
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="font-black text-white">{item.name}</span>
                                                                        <span className="bg-slate-800 text-sky-400 font-bold px-1.5 py-0.5 rounded text-[10px]">
                                                                            &times;{item.quantity || item.qty || 1}
                                                                        </span>
                                                                    </div>
                                                                    <span className="font-bold text-slate-300 text-xs">
                                                                        Rp {Number(item.subtotal || (item.price * (item.quantity || item.qty || 1))).toLocaleString('id-ID')}
                                                                    </span>
                                                                </div>
                                                                {itemMods.length > 0 && (
                                                                    <div className="text-[10px] text-slate-400 italic pl-3 pt-0.5 space-y-0.5">
                                                                        {itemMods.map((mod, mIdx) => (
                                                                            <div key={mIdx} className={mod.isNote ? 'text-amber-300 font-semibold not-italic' : ''}>
                                                                                {mod.isNote ? `📝 ${mod.label}` : `+ ${mod.label}`} {mod.price && mod.price > 0 ? `(+Rp ${Number(mod.price).toLocaleString('id-ID')})` : ''}
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            {/* Action Buttons */}
                                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
                                                <button
                                                    onClick={() => handlePrintMobileOrder(order)}
                                                    className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 border border-white/5"
                                                    title="Cetak Struk Pesanan"
                                                >
                                                    <Printer className="h-3.5 w-3.5 text-sky-400" />
                                                    <span>Cetak Struk</span>
                                                </button>

                                                <div className="flex items-center gap-2">
                                                    {isPending && (
                                                        <>
                                                            <button
                                                                onClick={() => handleUpdateMobileOrderStatus(order.id, 'CANCELLED')}
                                                                disabled={updatingOrderId === order.id}
                                                                className="px-3.5 py-2.5 border border-red-500/40 text-red-400 hover:bg-red-500/10 rounded-xl text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50"
                                                            >
                                                                Tolak
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleUpdateMobileOrderStatus(order.id, 'PROCESSING')}
                                                                disabled={updatingOrderId === order.id}
                                                                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                                                            >
                                                                <Check className="h-3.5 w-3.5 stroke-[3px]" />
                                                                <span>Terima Pesanan</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleOpenMobilePaymentModal(order);
                                                                }}
                                                                disabled={updatingOrderId === order.id}
                                                                className="px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-sky-500/20 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                                                                title="Bayar langsung di kasir"
                                                            >
                                                                <CreditCard className="h-3.5 w-3.5" />
                                                                <span>Bayar di Kasir</span>
                                                            </button>
                                                        </>
                                                    )}
                                                    {isProcessing && (
                                                        <>
                                                            <button
                                                                onClick={() => handleUpdateMobileOrderStatus(order.id, 'READY')}
                                                                disabled={updatingOrderId === order.id}
                                                                className="px-3.5 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-purple-500/20 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                                                            >
                                                                <span>Siap Diambil</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleOpenMobilePaymentModal(order);
                                                                }}
                                                                disabled={updatingOrderId === order.id}
                                                                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                                                            >
                                                                <CreditCard className="h-3.5 w-3.5" />
                                                                <span>Bayar & Selesai</span>
                                                            </button>
                                                        </>
                                                    )}
                                                    {isReady && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleOpenMobilePaymentModal(order);
                                                            }}
                                                            disabled={updatingOrderId === order.id}
                                                            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                                                        >
                                                            <CreditCard className="h-3.5 w-3.5" />
                                                            <span>Bayar & Selesai</span>
                                                        </button>
                                                    )}
                                                    {isPaid && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleUpdateMobileOrderStatus(order.id, 'COMPLETED')}
                                                            disabled={updatingOrderId === order.id}
                                                            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                                                        >
                                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                                            <span>Selesai / Diambil</span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL PEMBAYARAN PESANAN MOBILE DI KASIR */}
            {showMobilePaymentModal && selectedMobileOrderForPayment && (
                <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/85">
                    <div className="bg-slate-900 border border-white/10 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        {/* Header */}
                        <div className="px-6 py-5 border-b border-white/5 flex items-center justify-between bg-slate-950/40">
                            <div>
                                <h3 className="text-lg font-black text-white flex items-center gap-2">
                                    <CreditCard className="h-5 w-5 text-sky-400" />
                                    <span>Pembayaran Pesanan Mobile</span>
                                </h3>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    Invoice #{selectedMobileOrderForPayment.invoiceNumber} &bull; {selectedMobileOrderForPayment.customerName || 'Walk-in / Guest'}
                                </p>
                            </div>
                            <button
                                onClick={() => { setShowMobilePaymentModal(false); setSelectedMobileOrderForPayment(null); }}
                                className="h-9 w-9 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl flex items-center justify-center transition-colors"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="p-6 space-y-5 overflow-y-auto pos-touch-scrollbar flex-1">
                            {/* Total Display */}
                            <div className="bg-slate-950 p-4 rounded-2xl border border-white/5 flex items-center justify-between">
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Tagihan</span>
                                    <div className="text-2xl font-black text-emerald-400">
                                        Rp {Number(selectedMobileOrderForPayment.totalAmount || 0).toLocaleString('id-ID')}
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                        {selectedMobileOrderForPayment.deliveryMethod || 'Dine-in'}
                                    </span>
                                </div>
                            </div>

                            {/* Payment Methods Grid */}
                            <div className="space-y-2">
                                <label className="text-xs font-black uppercase tracking-wider text-slate-400">Pilih Metode Pembayaran</label>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMobilePaymentMethod('TUNAI');
                                            setMobileCashReceived(selectedMobileOrderForPayment.totalAmount);
                                        }}
                                        className={`p-3.5 rounded-2xl border flex items-center gap-3 transition-all text-left ${
                                            mobilePaymentMethod === 'TUNAI'
                                                ? 'bg-emerald-500/15 border-emerald-500/50 text-white shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/30'
                                                : 'bg-slate-950/60 border-white/5 text-slate-400 hover:border-white/20'
                                        }`}
                                    >
                                        <div className={`p-2 rounded-xl ${mobilePaymentMethod === 'TUNAI' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>
                                            <Banknote className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <div className="text-xs font-black">Tunai / Cash</div>
                                            <div className="text-[10px] text-slate-500">Bayar uang fisik</div>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setMobilePaymentMethod('QRIS')}
                                        className={`p-3.5 rounded-2xl border flex items-center gap-3 transition-all text-left ${
                                            mobilePaymentMethod === 'QRIS'
                                                ? 'bg-sky-500/15 border-sky-500/50 text-white shadow-lg shadow-sky-500/10 ring-1 ring-sky-500/30'
                                                : 'bg-slate-950/60 border-white/5 text-slate-400 hover:border-white/20'
                                        }`}
                                    >
                                        <div className={`p-2 rounded-xl ${mobilePaymentMethod === 'QRIS' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>
                                            <QrCode className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <div className="text-xs font-black">QRIS</div>
                                            <div className="text-[10px] text-slate-500">Scan QRIS kasir</div>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setMobilePaymentMethod('TRANSFER')}
                                        className={`p-3.5 rounded-2xl border flex items-center gap-3 transition-all text-left ${
                                            mobilePaymentMethod === 'TRANSFER'
                                                ? 'bg-purple-500/15 border-purple-500/50 text-white shadow-lg shadow-purple-500/10 ring-1 ring-purple-500/30'
                                                : 'bg-slate-950/60 border-white/5 text-slate-400 hover:border-white/20'
                                        }`}
                                    >
                                        <div className={`p-2 rounded-xl ${mobilePaymentMethod === 'TRANSFER' ? 'bg-purple-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                                            <Wallet className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <div className="text-xs font-black">Transfer Bank</div>
                                            <div className="text-[10px] text-slate-500">BCA, Mandiri, BRI, dll</div>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setMobilePaymentMethod('EDC')}
                                        className={`p-3.5 rounded-2xl border flex items-center gap-3 transition-all text-left ${
                                            mobilePaymentMethod === 'EDC'
                                                ? 'bg-amber-500/15 border-amber-500/50 text-white shadow-lg shadow-amber-500/10 ring-1 ring-amber-500/30'
                                                : 'bg-slate-950/60 border-white/5 text-slate-400 hover:border-white/20'
                                        }`}
                                    >
                                        <div className={`p-2 rounded-xl ${mobilePaymentMethod === 'EDC' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>
                                            <CreditCard className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <div className="text-xs font-black">Debit / EDC</div>
                                            <div className="text-[10px] text-slate-500">Gesek kartu EDC</div>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            {/* Details per method */}
                            {mobilePaymentMethod === 'TUNAI' ? (
                                <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-white/5">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-bold text-slate-300">Uang Tunai Diterima</label>
                                        <span className="text-[11px] text-slate-500">Pilih cepat atau ketik</span>
                                    </div>

                                    {/* Quick cash pills */}
                                    <div className="flex flex-wrap gap-1.5">
                                        {getMobileQuickCashOptions(Number(selectedMobileOrderForPayment.totalAmount) || 0).map((val, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => setMobileCashReceived(val)}
                                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                                                    Number(mobileCashReceived) === val
                                                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                                        : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                                                }`}
                                            >
                                                {val === Number(selectedMobileOrderForPayment.totalAmount) ? 'Uang Pas' : `Rp ${val.toLocaleString('id-ID')}`}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="relative">
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500">Rp</span>
                                        <input
                                            type="number"
                                            value={mobileCashReceived}
                                            onChange={(e) => setMobileCashReceived(e.target.value === '' ? '' : Number(e.target.value))}
                                            placeholder="0"
                                            className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-white font-mono font-bold text-base focus:outline-none focus:border-emerald-500/50"
                                        />
                                    </div>

                                    {/* Kembalian */}
                                    <div className="flex items-center justify-between pt-2 border-t border-white/5">
                                        <span className="text-xs font-bold text-slate-400">Kembalian:</span>
                                        <span className={`text-base font-black ${
                                            Number(mobileCashReceived) >= Number(selectedMobileOrderForPayment.totalAmount)
                                                ? 'text-emerald-400'
                                                : 'text-red-400'
                                        }`}>
                                            Rp {Math.max(0, (Number(mobileCashReceived) || 0) - Number(selectedMobileOrderForPayment.totalAmount || 0)).toLocaleString('id-ID')}
                                        </span>
                                    </div>
                                    {Number(mobileCashReceived) < Number(selectedMobileOrderForPayment.totalAmount) && (
                                        <p className="text-[11px] font-semibold text-red-400">
                                            * Uang diterima kurang dari total tagihan
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <div className="space-y-2 bg-slate-950/60 p-4 rounded-2xl border border-white/5">
                                    <label className="text-xs font-bold text-slate-300">
                                        {mobilePaymentMethod === 'QRIS' 
                                            ? 'Nomor Referensi / RRN QRIS (Opsional)' 
                                            : mobilePaymentMethod === 'TRANSFER'
                                                ? 'Nama Bank / No. Bukti Transfer (Opsional)'
                                                : 'Approval Code / No. Ref Kartu (Opsional)'}
                                    </label>
                                    <input
                                        type="text"
                                        value={mobilePaymentReference}
                                        onChange={(e) => setMobilePaymentReference(e.target.value)}
                                        placeholder="Contoh: REF-123456 / BCA 0812..."
                                        className="w-full px-3.5 py-2.5 bg-slate-900 border border-white/10 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-sky-500/50"
                                    />
                                </div>
                            )}

                            {/* Print Option */}
                            <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                                <input
                                    type="checkbox"
                                    checked={mobileAutoPrintReceipt}
                                    onChange={(e) => setMobileAutoPrintReceipt(e.target.checked)}
                                    className="h-4 w-4 rounded border-white/20 bg-slate-800 text-sky-500 focus:ring-0"
                                />
                                <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                                    <Printer className="h-3.5 w-3.5 text-sky-400" />
                                    <span>Cetak struk otomatis setelah pembayaran dikonfirmasi</span>
                                </span>
                            </label>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 border-t border-white/5 flex items-center justify-end gap-2.5 bg-slate-950/40">
                            <button
                                type="button"
                                onClick={() => { setShowMobilePaymentModal(false); setSelectedMobileOrderForPayment(null); }}
                                disabled={isSubmittingMobilePayment}
                                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmMobilePayment}
                                disabled={
                                    isSubmittingMobilePayment || 
                                    (mobilePaymentMethod === 'TUNAI' && Number(mobileCashReceived) < Number(selectedMobileOrderForPayment.totalAmount))
                                }
                                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all shadow-lg shadow-emerald-500/20 active:scale-95 disabled:opacity-50"
                            >
                                {isSubmittingMobilePayment ? (
                                    <>
                                        <RefreshCw className="h-4 w-4 animate-spin" />
                                        <span>Memproses...</span>
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle2 className="h-4 w-4" />
                                        <span>Konfirmasi Bayar & Selesai</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* SHIFT CLOSING MODAL */}
            <ShiftClosingModal
                isOpen={showClosingModal}
                onClose={() => setShowClosingModal(false)}
                onSuccess={() => {
                    fetchData();
                    fetchPendingBills();
                    fetchActiveMobileOrders();
                }}
                companyName={companyName}
                companyLogo={companyLogo}
                receiptStoreName={receiptStoreName}
                receiptStoreAddress={receiptStoreAddress}
                receiptStorePhone={receiptStorePhone}
                receiptStoreFooter={receiptStoreFooter}
                printAgentOnline={printAgentOnline}
            />

        </DashboardLayout>
    );
}
