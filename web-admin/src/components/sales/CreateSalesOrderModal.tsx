import React, { useState, useEffect } from "react";
import { X, Search, Plus, Trash2, Save, Receipt } from "lucide-react";
import api from "@/lib/api";
import toast from "react-hot-toast";

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0
  }).format(amount);
};

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  orderId?: number | null;
}

const TAX_OPTIONS = [
  { label: "Tanpa Pajak (0%)", value: 0 },
  { label: "PPN 11%", value: 11 },
  { label: "PPN 12%", value: 12 },
  { label: "Custom...", value: -1 },
];

export default function CreateSalesOrderModal({ isOpen, onClose, onSuccess, orderId }: Props) {
  const [loading, setLoading] = useState(false);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  const [customerId, setCustomerId] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [taxRate, setTaxRate] = useState(0);
  const [taxPreset, setTaxPreset] = useState(0);
  const [customTaxRate, setCustomTaxRate] = useState("");
  const [dpAmount, setDpAmount] = useState<string>("");
  const [dpPercent, setDpPercent] = useState<string>("");
  const [dpSource, setDpSource] = useState<"AMOUNT" | "PERCENT">("AMOUNT");

  const [items, setItems] = useState<any[]>([]);
  const [selectedProduct, setSelectedProduct] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [productTypeFilter, setProductTypeFilter] = useState<string>("ALL");
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState(false);
  const [activeContractItems, setActiveContractItems] = useState<Record<number, { price: number; unit: string; conversionFactor: number; contractNumber: string }>>({});

  const fetchData = async () => {
    try {
      const [cusRes, prodRes] = await Promise.all([
        api.get("/customers"),
        api.get("/inventory/products")
      ]);
      const loadedCustomers = cusRes.data || [];
      setCustomers(loadedCustomers);
      // Mendukung semua produk yang dapat dijual: FINISHED_GOOD, RAW_MATERIAL (Bahan Baku), dan WIP
      setProducts(prodRes.data || []);

      if (orderId) {
        await fetchOrderDetails(loadedCustomers);
      }
    } catch (error: any) {
      toast.error("Gagal memuat data pelanggan / produk");
    }
  };

  const fetchOrderDetails = async (loadedCusts?: any[]) => {
    try {
      setLoading(true);
      const res = await api.get(`/sales/orders/${orderId}`);
      const order = res.data;
      const custIdStr = order.customerId.toString();
      setCustomerId(custIdStr);
      setOrderNumber(order.orderNumber);
      setDate(new Date(order.date).toISOString().split("T")[0]);
      setNotes(order.notes || "");
      setTaxRate(order.taxRate);
      const loadedDp = Number(order.dpAmount || 0);
      const loadedTotal = Number(order.totalAmount || 0);
      setDpAmount(loadedDp > 0 ? String(loadedDp) : "");
      setDpPercent(loadedDp > 0 && loadedTotal > 0 ? String(Math.round((loadedDp / loadedTotal) * 10000) / 100) : "");
      if ([0, 11, 12].includes(order.taxRate)) {
        setTaxPreset(order.taxRate);
      } else {
        setTaxPreset(-1);
        setCustomTaxRate(order.taxRate.toString());
      }
      setItems(order.items.map((i: any) => ({
        productId: i.productId,
        productName: i.product?.name || i.productName || "Produk",
        unit: i.product?.purchaseUnit || i.product?.unit || "Pcs",
        conversionFactor: i.conversionFactor || i.product?.purchaseFactor || 1,
        quantity: i.quantity,
        price: i.price,
        total: i.total
      })));

      // Load contract in edit mode
      await loadContractForCustomer(custIdStr, loadedCusts || customers);
    } catch (err) {
      toast.error("Gagal memuat detail pesanan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (orderId) {
        fetchData();
      } else {
        fetchData();
        setOrderNumber(`PO-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`);
        setCustomerId("");
        setNotes("");
        setItems([]);
        setActiveContractItems({});
        setTaxRate(0);
        setTaxPreset(0);
        setCustomTaxRate("");
        setDpAmount("");
        setDpPercent("");
      }
    }
  }, [isOpen, orderId]);

  const handleTaxPresetChange = (val: number) => {
    setTaxPreset(val);
    if (val >= 0) setTaxRate(val);
    else setTaxRate(Number(customTaxRate) || 0);
  };

  const handleProductSelect = (pId: string) => {
    setSelectedProduct(pId);
    setIsProductDropdownOpen(false);
    const prod = products.find(p => p.id.toString() === pId);
    if (prod) {
      // Prioritaskan harga kontrak jika ada, fallback ke harga jual (price) atau harga modal (costPrice)
      const contractData = activeContractItems[prod.id] || activeContractItems[Number(prod.id)];
      const defaultPrice = prod.price > 0 ? prod.price : (prod.costPrice || 0);
      setPrice(contractData ? contractData.price.toString() : defaultPrice.toString());
    } else {
      setPrice("");
    }
  };

  // Helper load kontrak B2B aktif untuk customer (mendukung multiple contracts & nama customer yang sama)
  const loadContractForCustomer = async (newCustomerId: string, custList: any[]) => {
    if (!newCustomerId) {
      setActiveContractItems({});
      return;
    }

    try {
      const res = await api.get('/b2b-contracts');
      const contracts: any[] = res.data || [];
      const currentCust = custList.find((c: any) => c.id.toString() === newCustomerId);
      const currentCustName = currentCust?.name?.trim().toLowerCase();

      // Cari semua kontrak aktif yang cocok dengan ID pelanggan atau Nama pelanggan (jika ada duplikasi akun)
      const matchingContracts = contracts.filter((c: any) => {
        if (c.status !== 'ACTIVE') return false;
        const matchId = c.customerId?.toString() === newCustomerId;
        const matchName = currentCustName && c.customer?.name?.trim().toLowerCase() === currentCustName;
        return matchId || matchName;
      });

      if (matchingContracts.length > 0) {
        // Urutkan dari yang lebih lama ke yang terbaru agar kontrak terbaru me-override kontrak lama jika produk sama
        matchingContracts.sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());

        const map: Record<number, { price: number; unit: string; conversionFactor: number; contractNumber: string }> = {};
        const contractNumbers: string[] = [];

        matchingContracts.forEach((c: any) => {
          if (!contractNumbers.includes(c.contractNumber)) {
            contractNumbers.push(c.contractNumber);
          }
          c.items?.forEach((item: any) => {
            const pId = Number(item.productId);
            if (pId > 0) {
              map[pId] = {
                price: Number(item.contractPrice),
                unit: item.unit || item.product?.purchaseUnit || item.product?.unit || 'Pcs',
                conversionFactor: Number(item.conversionFactor) || item.product?.purchaseFactor || 1,
                contractNumber: c.contractNumber
              };
            }
          });
        });

        setActiveContractItems(map);
        const itemCount = Object.keys(map).length;
        if (itemCount > 0) {
          toast.success(`Kontrak B2B "${contractNumbers.join(', ')}" diterapkan (${itemCount} produk terdaftar)`);
        }

        // Jika produk sudah dipilih sebelumnya di form, update harga dan unitnya
        if (selectedProduct) {
          const cData = map[Number(selectedProduct)];
          if (cData) {
            setPrice(cData.price.toString());
          }
        }

        // Update item yang sudah ada di daftar pesanan jika cocok dengan kontrak
        setItems(prevItems => prevItems.map(item => {
          const cData = map[Number(item.productId)];
          if (cData) {
            return {
              ...item,
              price: cData.price,
              unit: cData.unit || item.unit,
              conversionFactor: cData.conversionFactor || item.conversionFactor,
              total: item.quantity * cData.price
            };
          }
          return item;
        }));
      } else {
        setActiveContractItems({});
      }
    } catch (err) {
      console.error("Gagal memuat kontrak B2B:", err);
    }
  };

  // Fetch kontrak B2B aktif saat customer berubah
  const handleCustomerChange = async (newCustomerId: string) => {
    setCustomerId(newCustomerId);
    await loadContractForCustomer(newCustomerId, customers);
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      (p.sku && p.sku.toLowerCase().includes(productSearch.toLowerCase()));
    const matchesType = productTypeFilter === 'ALL' || p.type === productTypeFilter;
    return matchesSearch && matchesType;
  });

  const handleAddItem = () => {
    if (!selectedProduct || !quantity || !price) return toast.error("Lengkapi data item");
    const prod = products.find(p => p.id.toString() === selectedProduct);
    if (!prod) return;

    const contractData = activeContractItems[prod.id] || activeContractItems[Number(prod.id)];
    const itemUnit = contractData?.unit || prod.purchaseUnit || prod.unit || 'Pcs';
    const itemFactor = contractData?.conversionFactor || prod.purchaseFactor || 1;
    setItems([...items, {
      productId: prod.id,
      productName: prod.name,
      unit: itemUnit,
      conversionFactor: itemFactor,
      quantity: Number(quantity),
      price: Number(price),
      total: Number(quantity) * Number(price)
    }]);
    setSelectedProduct("");
    setQuantity("1");
    setPrice("");
  };

  const removeItem = (index: number) => setItems(items.filter((_, i) => i !== index));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || items.length === 0) return toast.error("Pilih pelanggan dan minimal 1 item");
    try {
      setLoading(true);
      const parsedDp = Math.max(0, Math.min(parseFloat(dpAmount || "0") || 0, totalOrder));
      if (orderId) {
        await api.put(`/sales/orders/${orderId}`, { customerId, orderNumber, date, notes, items, taxRate, dpAmount: parsedDp });
        toast.success("Pesanan B2B berhasil diperbarui!");
      } else {
        await api.post("/sales/orders", { customerId, orderNumber, date, notes, items, taxRate, dpAmount: parsedDp });
        toast.success("Pesanan B2B berhasil dibuat!");
      }
      onSuccess();
      onClose();
    } catch (error: any) {
      toast.error(error.response?.data?.error || "Gagal menyimpan pesanan");
    } finally {
      setLoading(false);
    }
  };

  const subtotal = items.reduce((sum, item) => sum + item.total, 0);
  const taxAmount = Math.round((subtotal * taxRate / 100) * 100) / 100;
  const totalOrder = subtotal + taxAmount;

  useEffect(() => {
    if (totalOrder <= 0) return;
    if (dpSource === "PERCENT" && dpPercent !== "") {
      const pctVal = Math.max(0, Math.min(100, parseFloat(dpPercent) || 0));
      setDpAmount(pctVal > 0 ? Math.round((totalOrder * pctVal) / 100).toString() : "");
    } else if (dpSource === "AMOUNT" && dpAmount !== "") {
      const num = parseFloat(dpAmount) || 0;
      if (num > totalOrder) {
        setDpAmount(Math.round(totalOrder).toString());
        setDpPercent("100");
      } else if (num > 0) {
        setDpPercent(String(Math.round((num / totalOrder) * 10000) / 100));
      }
    }
  }, [totalOrder]);

  const selectedProductObj = products.find(p => p.id.toString() === selectedProduct);
  const contractData = selectedProduct ? (activeContractItems[Number(selectedProduct)] || activeContractItems[selectedProduct as any]) : null;
  const selectedUnit = contractData?.unit || selectedProductObj?.purchaseUnit || selectedProductObj?.unit || 'Pcs';

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#050505]/95 backdrop-blur-xl" onClick={onClose} />
      <div className="glass w-full max-w-4xl rounded-[3.5rem] border border-white/10 relative overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300">
        <div className="bg-slate-950/50 border-b border-indigo-500/20 px-10 py-8 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-lg shadow-indigo-500/10">
              <Plus className="h-6 w-6 stroke-[2.5px]" />
            </div>
            <div>
              <h3 className="text-sm font-black italic tracking-widest text-white uppercase leading-none">{orderId ? "Edit B2B Procurement" : "B2B Procurement Matrix"}</h3>
              <p className="text-[9px] font-bold text-slate-500 uppercase tracking-[0.2em] mt-2 italic">{orderId ? "PO Customer Update Protocol" : "PO Customer Initialization Protocol"}</p>
            </div>
          </div>
          <button onClick={onClose} className="h-10 w-10 rounded-2xl bg-white/5 hover:bg-white/10 flex items-center justify-center border border-white/5 text-slate-500 hover:text-white transition-all">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-10 space-y-8 max-h-[80vh] overflow-y-auto no-scrollbar">
          <form id="salesOrderForm" onSubmit={handleSubmit} className="space-y-8">

            {/* Header Info Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-slate-950/40 p-8 rounded-[2.5rem] border border-white/5 shadow-inner">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] italic ml-1">Corporate Identity (PT/CV)</label>
                <select
                  value={customerId}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-xs font-black text-white focus:border-indigo-500/50 outline-none transition-all italic tracking-widest uppercase appearance-none cursor-pointer"
                >
                  <option value="">-- RESOLVE CLIENT --</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id} className="bg-slate-900">
                      {c.name.toUpperCase()}{c.phone ? ` (${c.phone})` : ''}
                    </option>
                  ))}
                </select>
                {Object.keys(activeContractItems).length > 0 && (
                  <div className="flex items-center gap-2 mt-2 px-3.5 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-[9px] font-black text-emerald-400 uppercase tracking-widest italic">
                      {Object.keys(activeContractItems).length} Produk Menggunakan Harga Khusus Kontrak B2B
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] italic ml-1">PO Tracking Vector</label>
                <input
                  type="text"
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-xs font-black text-indigo-400 opacity-80 focus:border-indigo-500/50 outline-none transition-all italic tracking-widest uppercase shadow-inner"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] italic ml-1">Issuance Cycle</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-xs font-black text-white focus:border-indigo-500/50 outline-none transition-all italic tracking-widest uppercase shadow-inner"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] italic ml-1">Logistics Directives</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="EX: EXPEDITION LALAMOVE..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-xs font-black text-white focus:border-indigo-500/50 outline-none transition-all italic tracking-widest uppercase placeholder:text-slate-900 shadow-inner"
                />
              </div>
            </div>

            {/* TAX SECTION */}
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-[2.5rem] p-8 space-y-5">
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                  <Receipt className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-[10px] font-black text-amber-400 uppercase tracking-[0.2em] italic">Skema Pajak (PPN)</h4>
                  <p className="text-[8px] text-slate-600 font-bold uppercase tracking-widest italic">Pilih sesuai kebutuhan customer — tidak semua transaksi dikenakan pajak</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                {TAX_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleTaxPresetChange(opt.value)}
                    className={`px-5 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest italic transition-all border ${taxPreset === opt.value
                      ? opt.value === 0
                        ? 'bg-slate-700 text-white border-slate-500'
                        : 'bg-amber-500 text-white border-amber-400 shadow-lg shadow-amber-500/20'
                      : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-white hover:border-slate-600'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {taxPreset === -1 && (
                <div className="flex items-center gap-3 animate-in slide-in-from-top-2 duration-300">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    placeholder="Masukkan % pajak..."
                    value={customTaxRate}
                    onChange={(e) => {
                      setCustomTaxRate(e.target.value);
                      setTaxRate(Number(e.target.value) || 0);
                    }}
                    className="w-40 bg-slate-950 border border-amber-500/30 rounded-2xl px-5 py-3 text-xs font-black text-amber-400 outline-none focus:border-amber-500/60 italic tracking-widest"
                  />
                  <span className="text-[10px] font-black text-slate-600 italic">%</span>
                </div>
              )}

              {taxRate > 0 && (
                <div className="bg-amber-500/10 rounded-2xl px-5 py-3 flex items-center gap-2 border border-amber-500/20">
                  <div className="h-2 w-2 rounded-full bg-amber-500 animate-pulse"></div>
                  <span className="text-[9px] font-black text-amber-400 uppercase tracking-widest italic">
                    PPN {taxRate}% aktif — akan ditambahkan ke total tagihan
                  </span>
                </div>
              )}
            </div>

            {/* Tambah Item */}
            <div className="space-y-6">
              <div className="flex items-center justify-between ml-1">
                <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] italic">Manifest Breakdown</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-end bg-slate-950 p-6 rounded-[2rem] border border-white/5 shadow-inner">
                <div className="md:col-span-6 space-y-2 relative">
                  <label className="text-[9px] font-black text-slate-600 uppercase tracking-widest italic ml-1">Module Mapping</label>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsProductDropdownOpen(!isProductDropdownOpen)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-xs font-black italic text-white outline-none focus:border-indigo-500/50 uppercase text-left flex justify-between items-center"
                    >
                      <span>
                        {selectedProduct
                          ? (() => {
                            const p = products.find(prod => prod.id.toString() === selectedProduct);
                            return p ? `${p.name.toUpperCase()} ${p.type === 'RAW_MATERIAL' ? '(BAHAN BAKU)' : ''}` : "-- PILIH PRODUK / BAHAN --";
                          })()
                          : "-- PILIH PRODUK / BAHAN BAKU --"}
                      </span>
                      <Search className={`h-4 w-4 transition-transform ${isProductDropdownOpen ? 'rotate-180 text-indigo-400' : 'text-slate-600'}`} />
                    </button>

                    {isProductDropdownOpen && (
                      <div className="absolute top-full left-0 right-0 mt-2 z-50 bg-[#0A0A0B] border border-white/10 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                        <div className="p-3 border-b border-white/5 bg-white/5 space-y-2">
                          <input
                            type="text"
                            placeholder="CARI PRODUK / BAHAN BAKU..."
                            autoFocus
                            value={productSearch}
                            onChange={(e) => setProductSearch(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-[10px] font-black italic text-white outline-none focus:border-indigo-500/50 uppercase tracking-widest"
                          />
                          <div className="flex gap-1.5">
                            {[
                              { label: 'SEMUA', value: 'ALL' },
                              { label: 'PRODUK JADI', value: 'FINISHED_GOOD' },
                              { label: 'BAHAN BAKU', value: 'RAW_MATERIAL' },
                            ].map(tab => (
                              <button
                                key={tab.value}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setProductTypeFilter(tab.value);
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[8px] font-black uppercase tracking-wider transition-all ${productTypeFilter === tab.value
                                  ? 'bg-indigo-600 text-white shadow'
                                  : 'bg-slate-900 text-slate-500 hover:text-slate-300'
                                  }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="max-h-60 overflow-y-auto no-scrollbar py-2">
                          {filteredProducts.length === 0 ? (
                            <div className="px-5 py-4 text-[9px] font-black text-slate-700 italic uppercase tracking-widest text-center">Tidak ada produk / bahan baku</div>
                          ) : (
                            filteredProducts.map(p => {
                              const contractItem = activeContractItems[p.id] || activeContractItems[Number(p.id)];
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => handleProductSelect(p.id.toString())}
                                  className={`w-full px-5 py-3 text-left group transition-all ${contractItem ? 'bg-indigo-950/20 hover:bg-indigo-600/20' : 'hover:bg-indigo-500/10'
                                    }`}
                                >
                                  <div className="flex justify-between items-center">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-[10px] font-black text-slate-300 group-hover:text-white uppercase italic transition-colors">
                                        {p.name}
                                      </span>
                                      {p.type === 'RAW_MATERIAL' ? (
                                        <span className="px-1.5 py-0.5 rounded text-[7px] font-black bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase tracking-wider">
                                          Bahan Baku
                                        </span>
                                      ) : p.type === 'WIP' ? (
                                        <span className="px-1.5 py-0.5 rounded text-[7px] font-black bg-amber-500/10 text-amber-400 border border-amber-500/20 uppercase tracking-wider">
                                          WIP
                                        </span>
                                      ) : null}
                                      {contractItem && (
                                        <span className="px-2 py-0.5 rounded text-[8px] font-black bg-indigo-500 text-white shadow-sm uppercase tracking-wider">
                                          🏷️ KONTRAK: Rp {contractItem.price.toLocaleString('id-ID')} / {contractItem.unit}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[8px] font-black text-slate-500 uppercase italic block">
                                        AVL: {p.purchaseFactor && p.purchaseFactor > 1 && p.purchaseUnit && p.purchaseUnit !== p.unit
                                          ? `${((p.stock || 0) / p.purchaseFactor).toLocaleString('id-ID', { maximumFractionDigits: 1 })} ${p.purchaseUnit} (${(p.stock || 0).toLocaleString('id-ID')} ${p.unit})`
                                          : `${(p.stock || 0).toLocaleString('id-ID')} ${p.unit || ''}`}
                                      </span>
                                      {!contractItem && (
                                        <span className="text-[8px] font-bold text-slate-600">
                                          Normal: Rp {(p.price > 0 ? p.price : (p.costPrice || 0)).toLocaleString('id-ID')}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[9px] font-black text-slate-600 uppercase tracking-widest italic ml-1">
                    Vol {selectedUnit ? `(${selectedUnit})` : ''}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-xs font-black italic text-white outline-none focus:border-indigo-500/50 shadow-inner"
                  />
                </div>
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[9px] font-black text-slate-600 uppercase tracking-widest italic ml-1">
                    Rate {selectedUnit ? `/${selectedUnit}` : ''}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-xs font-black italic text-indigo-400 outline-none focus:border-indigo-500/50 shadow-inner"
                  />
                </div>
                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddItem}
                    disabled={!selectedProduct}
                    className="w-full py-3.5 flex items-center justify-center gap-2 bg-indigo-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest italic transition-all hover:bg-indigo-700 active:scale-95 disabled:opacity-30 shadow-lg shadow-indigo-600/10 border border-white/10"
                  >
                    <Plus className="w-4 h-4 stroke-[3px]" /> PUSH
                  </button>
                </div>
              </div>

              {/* Items Table */}
              {items.length > 0 ? (
                <div className="overflow-hidden rounded-[2.5rem] border border-white/5 bg-slate-950/40 shadow-2xl backdrop-blur-sm animate-in fade-in duration-500">
                  <table className="w-full text-left">
                    <thead className="bg-slate-950 text-[9px] font-black uppercase text-slate-500 tracking-[0.2em] border-b border-white/5 italic">
                      <tr>
                        <th className="px-8 py-5">Nomenclature</th>
                        <th className="px-8 py-5 text-center">Vol</th>
                        <th className="px-8 py-5 text-right">Unit Rate</th>
                        <th className="px-8 py-5 text-right">Total (IDR)</th>
                        <th className="px-8 py-5 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 italic">
                      {items.map((item, idx) => (
                        <tr key={idx} className="group hover:bg-white/5 transition-colors">
                          <td className="px-8 py-5 font-black text-white text-[11px] uppercase tracking-tighter">{item.productName}</td>
                          <td className="px-8 py-5 text-center font-black text-slate-400 text-[11px]">
                            {item.quantity} <span className="text-[9px] text-slate-500 uppercase tracking-wider font-bold">{item.unit || ''}</span>
                          </td>
                          <td className="px-8 py-5 text-right font-black text-slate-500 text-[11px] tracking-widest">{formatCurrency(item.price).replace("Rp", "")}</td>
                          <td className="px-8 py-5 text-right font-black text-white text-[11px] tracking-widest">{formatCurrency(item.total).replace("Rp", "")}</td>
                          <td className="px-8 py-5 text-center">
                            <button type="button" onClick={() => removeItem(idx)} className="h-8 w-8 rounded-lg bg-rose-600/10 text-rose-500 flex items-center justify-center hover:bg-rose-600 hover:text-white transition-all border border-rose-500/20 active:scale-90">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-950 border-t border-indigo-500/30">
                      <tr>
                        <td colSpan={3} className="px-8 py-4 text-right text-[9px] font-black uppercase tracking-[0.2em] text-slate-500 italic">Subtotal</td>
                        <td className="px-8 py-4 text-right text-sm font-black italic text-slate-300">{formatCurrency(subtotal)}</td>
                        <td></td>
                      </tr>
                      {taxRate > 0 && (
                        <tr>
                          <td colSpan={3} className="px-8 py-2 text-right text-[9px] font-black uppercase tracking-[0.2em] text-amber-500 italic">PPN {taxRate}%</td>
                          <td className="px-8 py-2 text-right text-sm font-black italic text-amber-400">{formatCurrency(taxAmount)}</td>
                          <td></td>
                        </tr>
                      )}
                      <tr className="border-t border-white/10">
                        <td colSpan={3} className="px-8 py-5 text-right text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 italic">Total Tagihan</td>
                        <td className="px-8 py-5 text-right text-2xl font-black italic text-indigo-400 tracking-tighter">{formatCurrency(totalOrder)}</td>
                        <td></td>
                      </tr>
                      <tr className="border-t border-white/5 bg-slate-900/40">
                        <td colSpan={3} className="px-8 py-4 text-right">
                          <div className="flex flex-col items-end gap-1.5">
                            <span className="text-[9px] font-black uppercase tracking-[0.2em] text-emerald-400 italic">Rencana Uang Muka / DP (Opsional)</span>
                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                              {[0, 30, 50].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => {
                                    if (pct === 0) {
                                      setDpSource("AMOUNT");
                                      setDpAmount("");
                                      setDpPercent("");
                                    } else {
                                      setDpSource("PERCENT");
                                      setDpPercent(String(pct));
                                      setDpAmount(Math.round((totalOrder * pct) / 100).toString());
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600/30 text-[9px] font-black text-slate-300 hover:text-emerald-300 border border-white/5 transition-all"
                                >
                                  {pct === 0 ? "Tanpa DP" : `${pct}%`}
                                </button>
                              ))}
                              <div className="relative flex items-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="any"
                                  placeholder="Custom"
                                  value={dpPercent}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setDpSource("PERCENT");
                                    setDpPercent(raw);
                                    if (raw === "") {
                                      setDpAmount("");
                                      return;
                                    }
                                    const pctVal = Math.max(0, Math.min(100, parseFloat(raw) || 0));
                                    setDpAmount(pctVal > 0 ? Math.round((totalOrder * pctVal) / 100).toString() : "");
                                  }}
                                  className="w-20 text-right bg-slate-950 border border-emerald-500/30 rounded-lg pl-2 pr-6 py-1 text-[10px] font-black text-emerald-300 outline-none focus:border-emerald-400"
                                />
                                <span className="absolute right-2 text-[10px] font-black text-emerald-500 pointer-events-none">%</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-8 py-4 text-right">
                          <input
                            type="number"
                            min="0"
                            max={totalOrder}
                            placeholder="0"
                            value={dpAmount}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setDpSource("AMOUNT");
                              setDpAmount(raw);
                              const num = parseFloat(raw);
                              if (!raw || isNaN(num) || num <= 0 || totalOrder <= 0) {
                                setDpPercent("");
                              } else {
                                setDpPercent(String(Math.round((Math.min(num, totalOrder) / totalOrder) * 10000) / 100));
                              }
                            }}
                            className="w-36 text-right bg-slate-950 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs font-black text-emerald-400 outline-none focus:border-emerald-400"
                          />
                          {(parseFloat(dpAmount || "0") || 0) > 0 && (
                            <div className="text-[9px] font-bold text-slate-400 mt-1">
                              Sisa: {formatCurrency(Math.max(0, totalOrder - (parseFloat(dpAmount || "0") || 0)))}
                            </div>
                          )}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12 bg-slate-950/40 rounded-[2.5rem] border border-dashed border-white/10 group">
                  <p className="text-[10px] font-black text-slate-800 uppercase tracking-[0.3em] italic group-hover:text-slate-600 transition-colors">MANIFEST_EMPTY // NO DATA DETECTED</p>
                </div>
              )}
            </div>
          </form>
        </div>

        <div className="p-10 border-t border-white/5 bg-slate-950/50 flex justify-end gap-5">
          <button
            type="button"
            onClick={onClose}
            className="px-10 py-4 text-[10px] font-black text-slate-500 hover:text-white uppercase tracking-[0.2em] italic transition-all"
          >
            DEACTIVATE
          </button>
          <button
            type="submit"
            form="salesOrderForm"
            disabled={loading || items.length === 0}
            className="flex items-center gap-3 px-12 py-4 bg-indigo-600 text-white text-[10px] font-black uppercase tracking-[0.3em] rounded-2xl hover:bg-indigo-700 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed shadow-2xl shadow-indigo-600/20 italic border border-white/10"
          >
            {loading ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"></div>
            ) : (
              <><Save className="w-4 h-4 stroke-[3px]" /> COMMIT_PURCHASE</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
