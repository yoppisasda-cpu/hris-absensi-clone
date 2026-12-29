import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:intl/intl.dart';
import '../providers/cart_provider.dart';
import '../providers/branch_provider.dart';
import '../providers/branding_provider.dart';
import '../services/api_service.dart';
import '../models/voucher.dart';
import 'package:url_launcher/url_launcher.dart';

class CurrencyFormat {
  static String convertToIdr(dynamic number, int decimalDigit) {
    NumberFormat currencyFormatter = NumberFormat.currency(
      locale: 'id',
      symbol: 'Rp',
      decimalDigits: decimalDigit,
    );
    return currencyFormatter.format(number);
  }
}

class CartScreen extends StatefulWidget {
  @override
  _CartScreenState createState() => _CartScreenState();
}

class _CartScreenState extends State<CartScreen> {
  String _deliveryMethod = "Dine-in"; // Default
  String _paymentMethod = "Bayar di Kasir"; // Default
  String _orderType = "Pesanan Langsung";
  List<Voucher> _claimedVouchers = [];
  bool _loadingVouchers = false;
  final TextEditingController _notesController = TextEditingController();

  @override
  void dispose() {
    _notesController.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _fetchClaimedVouchers();
    // Pastikan data merchant (termasuk qrisUrl) sudah fresh saat CartScreen dibuka
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final branding = Provider.of<BrandingProvider>(context, listen: false);
      final cart = Provider.of<CartProvider>(context, listen: false);
      final merchantId = branding.selectedMerchantId;
      
      if (cart.tableNumber != null && _notesController.text.isEmpty) {
        _notesController.text = "Meja ${cart.tableNumber}";
      }

      if (merchantId != null) {
        branding.fetchLatestMerchantInfo(merchantId);
        branding.fetchBankAccounts(merchantId);
      }
      // Sesuaikan default delivery method
      if (!branding.allowDineIn && _deliveryMethod == 'Dine-in') {
        setState(() {
          if (branding.allowPickUp) {
            _deliveryMethod = 'Pick-up';
          } else if (branding.allowDelivery) {
            _deliveryMethod = 'Delivery';
          }
        });
      }
    });
  }

  Future<void> _fetchClaimedVouchers() async {
    setState(() => _loadingVouchers = true);
    try {
      final data = await ApiService.fetchClaimedVouchers();
      setState(() {
        _claimedVouchers = data.map((v) => Voucher.fromJson(v)).toList();
      });
    } catch (e) {
      print("Error fetching vouchers: $e");
    } finally {
      setState(() => _loadingVouchers = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cartProvider = Provider.of<CartProvider>(context);
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final bankAccounts = brandingProvider.bankAccounts;

    // Safety check: if the currently selected delivery method is no longer allowed, 
    // automatically switch to the next available one. This happens when the API 
    // returns updated merchant settings after initState.
    if (_deliveryMethod == 'Dine-in' && !brandingProvider.allowDineIn) {
      if (brandingProvider.allowPickUp) {
        _deliveryMethod = 'Pick-up';
      } else if (brandingProvider.allowDelivery) {
        _deliveryMethod = 'Delivery';
      }
      _paymentMethod = 'QRIS / Transfer (Online Payment)';
    } else if (_deliveryMethod == 'Pick-up' && !brandingProvider.allowPickUp) {
      if (brandingProvider.allowDelivery) {
        _deliveryMethod = 'Delivery';
      }
      _paymentMethod = 'QRIS / Transfer (Online Payment)';
    }

    // Safety check for payment method
    if (_deliveryMethod == "Dine-in") {
      if (_paymentMethod != "Bayar di Kasir" && _paymentMethod != "Transfer Bank" && _paymentMethod != "QRIS") {
        _paymentMethod = "Bayar di Kasir";
      }
    } else {
      if (_paymentMethod != "QRIS / Transfer (Online Payment)") {
        _paymentMethod = "QRIS / Transfer (Online Payment)";
      }
    }

    final primaryColor = brandingProvider.primaryColor ?? Color(0xFF3B82F6);
    final qrisUrl = brandingProvider.qrisUrl;
    final paymentInstructions = brandingProvider.paymentInstructions;
    
    return Scaffold(
      backgroundColor: brandingProvider.secondaryColor,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text("Checkout", style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: Colors.white)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new_rounded, color: Colors.white),
          onPressed: () => Navigator.pop(context),
        ),
      ),
      body: cartProvider.items.isEmpty
          ? _buildEmptyState(context)
          : Column(
              children: [
                Expanded(
                  child: ListView(
                    padding: EdgeInsets.all(20),
                    children: [
                      _buildSectionTitle("Pesanan Anda"),
                      ...cartProvider.items.values.map((item) => _buildCartItem(item, cartProvider, primaryColor)).toList(),
                      SizedBox(height: 20),
                      if (brandingProvider.allowOnlineOrder || brandingProvider.allowPreOrder) ...[
                        _buildSectionTitle("Jenis Pesanan"),
                        _buildOrderTypeOptions(primaryColor, brandingProvider),
                        SizedBox(height: 20),
                      ],
                      _buildSectionTitle("Metode Pengambilan"),
                      _buildDeliveryOptions(brandingProvider, primaryColor),
                      SizedBox(height: 15),
                      _buildNotesField(primaryColor),
                      SizedBox(height: 25),
                      _buildPointsRedemption(cartProvider, primaryColor),
                      SizedBox(height: 25),
                      _buildVoucherSelector(cartProvider, brandingProvider, primaryColor),
                      SizedBox(height: 25),
                      _buildSectionTitle("Metode Pembayaran"),
                      _buildPaymentOptions(brandingProvider, primaryColor, qrisUrl, paymentInstructions, bankAccounts),
                    ],
                  ),
                ),
                _buildSummaryPanel(cartProvider, brandingProvider, primaryColor),
              ],
            ),
    );
  }

  Widget _buildEmptyState(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.shopping_cart_outlined, size: 80, color: Color(0xFF94A3B8).withOpacity(0.3)),
          SizedBox(height: 20),
          Text("Keranjang belanja kosong", style: TextStyle(color: Color(0xFF94A3B8), fontSize: 16)),
          SizedBox(height: 30),
          ElevatedButton(
            onPressed: () => Navigator.pop(context),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.blueAccent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
            child: Text("Cari Menu Sekarang", style: TextStyle(color: Colors.white)),
          )
        ],
      ),
    );
  }

  Widget _buildSectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12.0),
      child: Text(title, style: GoogleFonts.outfit(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
    );
  }

  void _showItemNoteDialog(CartItem item, CartProvider cartProvider, Color primaryColor) {
    final controller = TextEditingController(text: item.notes);
    showDialog(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        backgroundColor: const Color(0xFF1E293B),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text("Catatan Menu", style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 17)),
            SizedBox(height: 2),
            Text(
              item.product.name,
              style: TextStyle(color: Colors.white70, fontSize: 12),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 120,
          style: const TextStyle(color: Colors.white, fontSize: 14),
          decoration: InputDecoration(
            hintText: "Contoh: tidak pedas, es sedikit, bungkus pisah...",
            hintStyle: const TextStyle(color: Colors.white38, fontSize: 13),
            counterStyle: const TextStyle(color: Colors.white38, fontSize: 11),
            filled: true,
            fillColor: Colors.white.withOpacity(0.08),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
          ),
        ),
        actions: [
          if (item.notes.trim().isNotEmpty)
            TextButton(
              onPressed: () {
                cartProvider.updateItemNote(item.cartKey, '');
                Navigator.pop(dialogCtx);
              },
              child: const Text("Hapus", style: TextStyle(color: Colors.redAccent)),
            ),
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: const Text("Batal", style: TextStyle(color: Colors.white54)),
          ),
          ElevatedButton(
            onPressed: () {
              cartProvider.updateItemNote(item.cartKey, controller.text.trim());
              Navigator.pop(dialogCtx);
            },
            style: ElevatedButton.styleFrom(backgroundColor: primaryColor),
            child: const Text("Simpan", style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }

  Widget _buildCartItem(CartItem item, CartProvider cartProvider, Color primaryColor) {
    final trimmedNote = item.notes.trim();
    return Container(
      margin: EdgeInsets.only(bottom: 12),
      padding: EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.05),
        borderRadius: BorderRadius.circular(15),
        border: Border.all(color: Colors.white.withOpacity(0.05)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 60,
            height: 60,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), color: primaryColor.withOpacity(0.1)),
            child: item.product.imageUrl != null
                ? ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.network(item.product.imageUrl!, fit: BoxFit.cover))
                : Icon(Icons.restaurant_rounded, color: primaryColor),
          ),
          SizedBox(width: 15),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.product.name, style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14)),
                Text(CurrencyFormat.convertToIdr(item.product.price, 0), style: TextStyle(color: primaryColor, fontSize: 12)),
                SizedBox(height: 6),
                GestureDetector(
                  onTap: () => _showItemNoteDialog(item, cartProvider, primaryColor),
                  child: trimmedNote.isNotEmpty
                      ? Container(
                          padding: EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.amberAccent.withOpacity(0.12),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: Colors.amberAccent.withOpacity(0.35)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.edit_note_rounded, size: 14, color: Colors.amberAccent),
                              SizedBox(width: 4),
                              Flexible(
                                child: Text(
                                  "Ket: $trimmedNote",
                                  style: TextStyle(color: Colors.amberAccent, fontSize: 11, fontWeight: FontWeight.w600),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                        )
                      : Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.edit_note_rounded, size: 15, color: primaryColor.withOpacity(0.9)),
                            SizedBox(width: 4),
                            Text(
                              "+ Catatan",
                              style: TextStyle(color: primaryColor.withOpacity(0.9), fontSize: 11, fontWeight: FontWeight.w600),
                            ),
                          ],
                        ),
                ),
              ],
            ),
          ),
          SizedBox(width: 8),
          Row(
            children: [
              _buildQtyBtn(Icons.remove, () => cartProvider.decrementByKey(item.cartKey)),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10.0),
                child: Text("${item.quantity}", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
              ),
              _buildQtyBtn(Icons.add, () => cartProvider.incrementByKey(item.cartKey)),
            ],
          )
        ],
      ),
    );
  }

  void _onOrderTypeChanged(String type) {
    setState(() {
      _orderType = type;
      if (type == "Pre-Order") {
        _paymentMethod = "QRIS / Transfer (Online Payment)"; // PO selalu online payment
      }
    });
  }

  Widget _buildOrderTypeOptions(Color primaryColor, BrandingProvider branding) {
    String currentOrderType = _orderType;
    if (!branding.allowOnlineOrder && branding.allowPreOrder) {
      currentOrderType = "Pre-Order";
    } else if (branding.allowOnlineOrder && !branding.allowPreOrder) {
      currentOrderType = "Pesanan Langsung";
    }

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        if (branding.allowOnlineOrder)
          _buildOrderTypeChip("Pesanan Langsung", Icons.flash_on, primaryColor, currentOrderType),
        if (branding.allowPreOrder)
          _buildOrderTypeChip("Pre-Order", Icons.calendar_month, primaryColor, currentOrderType),
      ],
    );
  }

  Widget _buildOrderTypeChip(String label, IconData icon, Color primaryColor, String currentOrderType) {
    bool isSelected = currentOrderType == label;
    return GestureDetector(
      onTap: () => _onOrderTypeChanged(label),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(
          color: isSelected ? primaryColor : Colors.white.withOpacity(0.05),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: isSelected ? primaryColor : Colors.white.withOpacity(0.1)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: isSelected ? Colors.white : primaryColor, size: 18),
            SizedBox(width: 8),
            Text(label, style: TextStyle(color: isSelected ? Colors.white : Colors.white70, fontWeight: isSelected ? FontWeight.bold : FontWeight.normal)),
          ],
        ),
      ),
    );
  }

  Widget _buildDeliveryOptions(BrandingProvider branding, Color primaryColor) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (branding.allowDineIn) _buildOptionChip("Dine-in", Icons.restaurant, primaryColor),
            if (branding.allowPickUp) _buildOptionChip("Pick-up", Icons.shopping_bag, primaryColor),
            if (branding.allowDelivery) _buildOptionChip("Delivery", Icons.local_shipping, primaryColor),
          ],
        ),
        if (_deliveryMethod == "Delivery") ...[
          SizedBox(height: 15),
          _buildShippingInstruction(branding, primaryColor),
        ],
      ],
    );
  }

  void _onDeliveryMethodChanged(String method) {
    setState(() {
      _deliveryMethod = method;
      // Set default payment based on delivery method
      if (method == "Dine-in") {
        _paymentMethod = "Bayar di Kasir";
      } else {
        _paymentMethod = "QRIS / Transfer (Online Payment)";
      }
    });
  }

  Widget _buildShippingInstruction(BrandingProvider branding, Color primaryColor) {
    final branchProvider = Provider.of<BranchProvider>(context, listen: false);
    final branch = branchProvider.selectedBranch;

    return Container(
      padding: EdgeInsets.all(15),
      decoration: BoxDecoration(
        color: Colors.orangeAccent.withOpacity(0.05),
        borderRadius: BorderRadius.circular(15),
        border: Border.all(color: Colors.orangeAccent.withOpacity(0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.info_outline_rounded, color: Colors.orangeAccent, size: 20),
              SizedBox(width: 10),
              Text("Instruksi Pengiriman", style: TextStyle(color: Colors.orangeAccent, fontWeight: FontWeight.bold)),
            ],
          ),
          SizedBox(height: 10),
          Text(
            "Silakan pesan kurir Anda sendiri (Grab/Gojek/Lalamove) untuk mengambil pesanan di outlet kami setelah pesanan dikonfirmasi.",
            style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12, height: 1.5),
          ),
          if (branch != null) ...[
            Divider(color: Colors.orangeAccent.withOpacity(0.1), height: 20),
            Text("Alamat Pengambilan:", style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold)),
            SizedBox(height: 5),
            Text("${branch.name}\n${branch.location ?? 'Alamat tidak tersedia'}", style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12)),
          ],
        ],
      ),
    );
  }



  Widget _buildNotesField(Color primaryColor) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.05),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.white.withOpacity(0.1)),
      ),
      padding: EdgeInsets.symmetric(horizontal: 16),
      child: TextField(
        controller: _notesController,
        style: TextStyle(color: Colors.white),
        decoration: InputDecoration(
          border: InputBorder.none,
          icon: Icon(Icons.note_alt_outlined, color: primaryColor, size: 20),
          hintText: _deliveryMethod == "Dine-in" ? "Cth: Nomor Meja (Meja 12)" : "Cth: Alamat lengkap / Titip di pos satpam",
          hintStyle: TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
        ),
      ),
    );
  }

  Widget _buildOptionChip(String label, IconData icon, Color primaryColor) {
    bool isSelected = _deliveryMethod == label;
    return GestureDetector(
      onTap: () => _onDeliveryMethodChanged(label),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(
          color: isSelected ? primaryColor : Colors.white.withOpacity(0.05),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: isSelected ? primaryColor : Colors.white.withOpacity(0.1)),
        ),
        child: Row(
          children: [
            Icon(icon, color: isSelected ? Colors.white : Color(0xFF94A3B8), size: 18),
            SizedBox(width: 8),
            Text(label, style: TextStyle(color: isSelected ? Colors.white : Color(0xFF94A3B8), fontWeight: isSelected ? FontWeight.bold : FontWeight.normal)),
          ],
        ),
      ),
    );
  }  Widget _buildPointsRedemption(CartProvider cartProvider, Color primaryColor) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildSectionTitle("Loyalty Points"),
        Container(
          padding: EdgeInsets.all(15),
          decoration: BoxDecoration(
            color: Colors.blueAccent.withOpacity(0.05),
            borderRadius: BorderRadius.circular(15),
            border: Border.all(color: Colors.blueAccent.withOpacity(0.2)),
          ),
          child: Row(
            children: [
              Container(
                padding: EdgeInsets.all(8),
                decoration: BoxDecoration(color: Colors.blueAccent.withOpacity(0.1), shape: BoxShape.circle),
                child: Icon(Icons.stars_rounded, color: Colors.blueAccent, size: 20),
              ),
              SizedBox(width: 15),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text("Gunakan ${cartProvider.availablePoints} Poin", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                    Text("Hemat ${CurrencyFormat.convertToIdr(cartProvider.availablePoints, 0)}", style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12)),
                  ],
                ),
              ),
              Switch(
                value: cartProvider.isUsingPoints,
                onChanged: (val) => cartProvider.toggleUsingPoints(val),
                activeColor: Colors.blueAccent,
                activeTrackColor: Colors.blueAccent.withOpacity(0.3),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildVoucherSelector(CartProvider cartProvider, BrandingProvider brandingProvider, Color primaryColor) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildSectionTitle("Voucher Promo"),
        GestureDetector(
          onTap: () => _showVoucherPicker(context, cartProvider, brandingProvider),
          child: Container(
            padding: EdgeInsets.all(15),
            decoration: BoxDecoration(
              color: Colors.orangeAccent.withOpacity(0.05),
              borderRadius: BorderRadius.circular(15),
              border: Border.all(color: Colors.orangeAccent.withOpacity(0.2)),
            ),
            child: Row(
              children: [
                Icon(Icons.confirmation_number_outlined, color: Colors.orangeAccent),
                SizedBox(width: 15),
                Expanded(
                  child: Text(
                    cartProvider.selectedVoucher != null ? "Voucher: ${cartProvider.selectedVoucher!.code}" : "Pilih atau masukkan voucher",
                    style: TextStyle(color: cartProvider.selectedVoucher != null ? Colors.white : Color(0xFF94A3B8)),
                  ),
                ),
                Icon(Icons.arrow_forward_ios_rounded, color: Color(0xFF94A3B8), size: 16),
              ],
            ),
          ),
        ),
      ],
    );
  }

  void _showVoucherPicker(BuildContext context, CartProvider cartProvider, BrandingProvider brandingProvider) {
    final primaryColor = brandingProvider.primaryColor;
    showModalBottomSheet(
      context: context,
      backgroundColor: brandingProvider.secondaryColor,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(25))),
      builder: (context) => Container(
        padding: EdgeInsets.all(25),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text("Voucher Tersedia", style: GoogleFonts.outfit(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
            SizedBox(height: 20),
            if (brandingProvider.vouchers.isEmpty)
              Center(child: Text("Tidak ada voucher tersedia saat ini", style: TextStyle(color: Color(0xFF94A3B8))))
            else
              Flexible(
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: brandingProvider.vouchers.length,
                  itemBuilder: (context, index) {
                    final v = brandingProvider.vouchers[index];
                    bool isEligible = cartProvider.subtotal >= v.minPurchase;
                    bool isSelected = cartProvider.selectedVoucher?.id == v.id;
                    
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(Icons.stars_rounded, color: isEligible ? Colors.orangeAccent : Color(0xFF334155)),
                      title: Text(v.code, style: TextStyle(color: isEligible ? Colors.white : Color(0xFF64748B), fontWeight: FontWeight.bold)),
                      subtitle: Text(
                        "Min. belanja ${CurrencyFormat.convertToIdr(v.minPurchase, 0)}",
                        style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
                      ),
                      trailing: isSelected 
                        ? Icon(Icons.check_circle, color: Colors.greenAccent)
                        : (isEligible ? Text("PAKAI", style: TextStyle(color: brandingProvider.primaryColor, fontWeight: FontWeight.bold)) : null),
                      onTap: isEligible ? () {
                        cartProvider.selectVoucher(v);
                        Navigator.pop(context);
                      } : null,
                    );
                  },
                ),
              ),
            if (cartProvider.selectedVoucher != null) ...[
              SizedBox(height: 10),
              TextButton(
                onPressed: () {
                  cartProvider.selectVoucher(null);
                  Navigator.pop(context);
                },
                child: Center(child: Text("Hapus Voucher", style: TextStyle(color: Colors.redAccent))),
              )
            ]
          ],
        ),
      ),
    );
  }

  Widget _buildSummaryPanel(CartProvider cartProvider, BrandingProvider brandingProvider, Color primaryColor) {
    return Container(
      padding: EdgeInsets.all(25),
      decoration: BoxDecoration(
        color: Color(0xFF1E293B),
        borderRadius: BorderRadius.vertical(top: Radius.circular(30)),
        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.2), blurRadius: 20, offset: Offset(0, -5))],
      ),
      child: Column(
        children: [
          _buildSummaryRow("Subtotal", CurrencyFormat.convertToIdr(cartProvider.subtotal, 0), Colors.white70),
          if (cartProvider.discountAmount > 0)
            _buildSummaryRow("Diskon Promo", "- ${CurrencyFormat.convertToIdr(cartProvider.discountAmount, 0)}", Colors.orangeAccent),
          if (cartProvider.isUsingPoints)
            _buildSummaryRow("Diskon Poin", "- ${CurrencyFormat.convertToIdr(cartProvider.pointsDiscount, 0)}", Colors.blueAccent),
          _buildSummaryRow("Biaya Layanan", "Rp0", Colors.greenAccent),
          Divider(color: Colors.white.withOpacity(0.05), height: 30),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text("Total Bayar", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 18)),
              Text(CurrencyFormat.convertToIdr(cartProvider.totalAmount, 0), style: GoogleFonts.outfit(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 24)),
            ],
          ),
          SizedBox(height: 25),
          SizedBox(
            width: double.infinity,
            height: 55,
            child: ElevatedButton(
              onPressed: brandingProvider.isStoreOpen ? () => _handleCheckout(cartProvider, brandingProvider, primaryColor) : null,
              style: ElevatedButton.styleFrom(
                backgroundColor: brandingProvider.isStoreOpen ? primaryColor : Colors.grey.withOpacity(0.5), 
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)), 
                elevation: 0
              ),
              child: Text(brandingProvider.isStoreOpen ? "BAYAR SEKARANG" : "TOKO SEDANG TUTUP", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
            ),
          )
        ],
      ),
    );
  }

  Widget _buildSummaryRow(String label, String value, Color valueColor) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(color: Color(0xFF94A3B8))),
          Text(value, style: TextStyle(color: valueColor, fontWeight: FontWeight.w500)),
        ],
      ),
    );
  }

  Future<void> _handleCheckout(CartProvider cartProvider, BrandingProvider brandingProvider, Color primaryColor) async {
    final prefs = await SharedPreferences.getInstance();
    final customerId = prefs.getInt('customerId');
    String guestName = "";

    if (customerId == null) {
      bool? proceed = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (context) {
          final nameController = TextEditingController();
          return AlertDialog(
            backgroundColor: const Color(0xFF1E293B),
            title: const Text("Nama Pelanggan", style: TextStyle(color: Colors.white)),
            content: TextField(
              controller: nameController,
              style: const TextStyle(color: Colors.white),
              decoration: InputDecoration(
                hintText: "Nama Anda (Contoh: Budi)",
                hintStyle: const TextStyle(color: Colors.white38),
                filled: true,
                fillColor: Colors.white.withOpacity(0.1),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(context, false), child: const Text("Batal", style: TextStyle(color: Colors.white38))),
              ElevatedButton(
                onPressed: () {
                  if (nameController.text.trim().isNotEmpty) {
                    guestName = nameController.text.trim();
                    Navigator.pop(context, true);
                  }
                },
                style: ElevatedButton.styleFrom(backgroundColor: primaryColor),
                child: const Text("Lanjut", style: TextStyle(color: Colors.white)),
              ),
            ],
          );
        },
      );
      if (proceed != true) return;
    }

    showDialog(context: context, barrierDismissible: false, builder: (context) => Center(child: CircularProgressIndicator(color: primaryColor)));

    final items = cartProvider.items.values.map((item) {
      final trimmedNote = item.notes.trim();
      return {
        "productId": item.product.id,
        "quantity": item.quantity,
        "price": item.product.price,
        if (trimmedNote.isNotEmpty) "notes": trimmedNote,
        if (trimmedNote.isNotEmpty) "modifiers": {"Catatan": {"name": trimmedNote}},
      };
    }).toList();
    final branchProvider = Provider.of<BranchProvider>(context, listen: false);

    // Tentukan order type jika merchant hanya buka salah satu
    String finalOrderType = _orderType;
    if (!brandingProvider.allowOnlineOrder && brandingProvider.allowPreOrder) {
      finalOrderType = "Pre-Order";
    } else if (brandingProvider.allowOnlineOrder && !brandingProvider.allowPreOrder) {
      finalOrderType = "Pesanan Langsung";
    }

    String finalNotes = _notesController.text.trim();
    if (guestName.isNotEmpty) {
      finalNotes = "Guest Name: $guestName" + (finalNotes.isNotEmpty ? "\nNotes: $finalNotes" : "");
    }

    final apiCall = ApiService.createOrder;

    final response = await apiCall(
      items: items,
      companyId: brandingProvider.selectedMerchantId!,
      customerId: customerId,
      branchId: branchProvider.selectedBranch?.id,
      voucherId: cartProvider.selectedVoucher?.id, 
      deliveryMethod: _deliveryMethod,
      paymentMethod: _paymentMethod,
      notes: finalNotes.isNotEmpty ? finalNotes : null,
      pointsUsed: cartProvider.isUsingPoints ? cartProvider.availablePoints : 0,
      saleType: finalOrderType == "Pre-Order" ? "PRE_ORDER" : "ONLINE",
    );

    Navigator.pop(context); // Close loading

    if (response['success'] == true) {
      cartProvider.clearCart();
      final invoiceUrl = response['invoiceUrl'];
      if (invoiceUrl != null && invoiceUrl.toString().isNotEmpty) {
        // Pelanggan diarahkan ke Invoice Xendit (baik Xendit Aivola maupun Xendit Klien)
        _showOnlinePaymentDialog(primaryColor, invoiceUrl.toString());
      } else if (_paymentMethod != "Bayar di Kasir" && response['qrisUrl'] != null && response['qrisUrl'].toString().isNotEmpty) {
        _showPaymentDialog(
          primaryColor, 
          response['qrisUrl'], 
          response['paymentInstructions'] ?? 'Silakan lakukan pembayaran sesuai nominal pesanan.'
        );
      } else {
        _showSuccessDialog(primaryColor);
      }
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text("Gagal memproses pesanan: ${response['message'] ?? ''}"), backgroundColor: Colors.redAccent));
    }
  }

  void _showOnlinePaymentDialog(Color primaryColor, String invoiceUrl) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        backgroundColor: Color(0xFF1E293B),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(25)),
        title: Text("Pembayaran Online", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold), textAlign: TextAlign.center),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: primaryColor.withOpacity(0.1),
                shape: BoxShape.circle,
              ),
              child: Icon(Icons.payment_rounded, color: primaryColor, size: 50),
            ),
            SizedBox(height: 15),
            Text("Silakan klik tombol di bawah untuk melanjutkan pembayaran via QRIS, Virtual Account, atau E-Wallet.", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13)),
            SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              height: 48,
              child: ElevatedButton.icon(
                onPressed: () async {
                  final uri = Uri.parse(invoiceUrl);
                  if (await canLaunchUrl(uri)) {
                    await launchUrl(uri, mode: LaunchMode.externalApplication);
                  }
                },
                icon: Icon(Icons.open_in_new_rounded, color: Colors.white, size: 18),
                label: Text("BAYAR SEKARANG", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14)),
                style: ElevatedButton.styleFrom(
                  backgroundColor: primaryColor,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  elevation: 0,
                ),
              ),
            ),
          ],
        ),
        actions: [
          Center(
            child: TextButton(
              onPressed: () {
                Navigator.pop(context);
                Navigator.pop(context);
              },
              child: Text("SAYA SUDAH BAYAR", style: TextStyle(color: Colors.white70, fontWeight: FontWeight.bold, fontSize: 15)),
            ),
          ),
        ],
      ),
    );
  }

  void _showPaymentDialog(Color primaryColor, String qrisUrl, String instructions) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        backgroundColor: Color(0xFF1E293B),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(25)),
        title: Text("Pembayaran Manual", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold), textAlign: TextAlign.center),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text("Silakan scan QRIS atau ikuti instruksi berikut:", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF94A3B8))),
              SizedBox(height: 15),
              ClipRRect(
                borderRadius: BorderRadius.circular(15),
                child: Image.network(qrisUrl, height: 200, width: 200, fit: BoxFit.contain, errorBuilder: (c,e,s) => Icon(Icons.qr_code, size: 100, color: Colors.white54)),
              ),
              SizedBox(height: 15),
              Text(instructions, textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontSize: 12)),
              SizedBox(height: 20),
              Text("Jika sudah bayar, pesanan Anda akan segera diproses.", textAlign: TextAlign.center, style: TextStyle(color: Colors.orangeAccent, fontSize: 12, fontWeight: FontWeight.bold)),
            ]
          ),
        ),
        actions: [Center(child: TextButton(onPressed: () { Navigator.pop(context); Navigator.pop(context); }, child: Text("SAYA SUDAH BAYAR", style: TextStyle(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 16))))],
      ),
    );
  }

  void _showSuccessDialog(Color primaryColor) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Color(0xFF1E293B),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(25)),
        title: Column(children: [Icon(Icons.hourglass_empty_rounded, color: Colors.orangeAccent, size: 70), SizedBox(height: 20), Text("Pesanan Terkirim!", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold))]),
        content: Text("Pesanan Anda sedang menunggu konfirmasi dari Toko. Mohon tunggu notifikasi selanjutnya ya!", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF94A3B8))),
        actions: [Center(child: TextButton(onPressed: () { Navigator.pop(context); Navigator.pop(context); }, child: Text("OK", style: TextStyle(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 18))))],
      ),
    );
  }

  Widget _buildQtyBtn(IconData icon, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.all(6),
        decoration: BoxDecoration(color: Colors.white.withOpacity(0.05), borderRadius: BorderRadius.circular(10), border: Border.all(color: Colors.white.withOpacity(0.1))),
        child: Icon(icon, color: Colors.white, size: 16),
      ),
    );
  }

  Widget _buildPaymentOptions(BrandingProvider brandingProvider, Color primaryColor, String? qrisUrl, String? paymentInstructions, List<BankAccount> bankAccounts) {
    
    // Widget daftar rekening bank
    Widget? bankAccountChild = bankAccounts.isNotEmpty
      ? Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(height: 15),
            Text('Silakan transfer ke salah satu rekening berikut:', style: TextStyle(color: Colors.white70, fontSize: 12)),
            SizedBox(height: 10),
            ...bankAccounts.map((acc) => Container(
              margin: EdgeInsets.only(bottom: 8),
              padding: EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(0.08),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: primaryColor.withOpacity(0.3)),
              ),
              child: Row(
                children: [
                  Icon(Icons.account_balance_rounded, color: primaryColor, size: 20),
                  SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${(acc.bankName ?? acc.name).toUpperCase()}',
                          style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                        Text(
                          acc.accountNumber ?? '-',
                          style: TextStyle(color: primaryColor, fontSize: 15, fontWeight: FontWeight.bold, letterSpacing: 1.5),
                        ),
                        Text(
                          'a.n. ${acc.name}',
                          style: TextStyle(color: Colors.white70, fontSize: 11),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            )).toList(),
          ],
        )
      : null;
    
    if (_deliveryMethod == "Dine-in") {
      final List<Widget> items = [];
      if (brandingProvider.allowCashPayment) {
        items.add(_buildPaymentItem("Bayar di Kasir", Icons.payments_outlined, primaryColor));
        items.add(SizedBox(height: 10));
      }
      if (brandingProvider.allowBankTransfer) {
        items.add(_buildPaymentItem(
          "Transfer Bank",
          Icons.account_balance_outlined,
          primaryColor,
          expandedChild: bankAccountChild,
        ));
        items.add(SizedBox(height: 10));
      }
      if (brandingProvider.allowQrisPayment) {
        items.add(_buildPaymentItem(
          "QRIS", 
          Icons.qr_code_scanner_rounded, 
          primaryColor,
          expandedChild: Column(
            children: [
              SizedBox(height: 15),
              if (brandingProvider.xenditEnabled) ...[
                Container(
                  padding: EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: primaryColor.withOpacity(0.08),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: primaryColor.withOpacity(0.2)),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.bolt_rounded, color: primaryColor, size: 24),
                      SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          "QRIS dinamis otomatis akan muncul saat Anda menekan tombol BAYAR SEKARANG.",
                          style: TextStyle(color: Colors.white70, fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ),
              ] else if (qrisUrl != null) ...[
                if ((paymentInstructions ?? '').isNotEmpty)
                  Text(paymentInstructions!, textAlign: TextAlign.center, style: TextStyle(color: Colors.white70, fontSize: 12)),
                SizedBox(height: 15),
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: Image.network(qrisUrl, height: 200, fit: BoxFit.contain, errorBuilder: (c,e,s) => Icon(Icons.qr_code, size: 100, color: Colors.white54)),
                )
              ] else ...[
                Text("QR Code belum diunggah oleh toko.", textAlign: TextAlign.center, style: TextStyle(color: Colors.redAccent, fontSize: 12)),
                SizedBox(height: 10),
                Icon(Icons.qr_code_scanner, size: 50, color: Colors.white24),
              ]
            ],
          ),
        ));
      }
      if (items.isNotEmpty && items.last is SizedBox) items.removeLast();
      return Column(children: items);
    } else {
      final List<Widget> items = [];
      if (brandingProvider.allowQrisPayment || brandingProvider.allowBankTransfer) {
        items.add(_buildPaymentItem(
          brandingProvider.xenditEnabled ? "Online Payment (QRIS / VA / E-Wallet)" : "QRIS / Transfer (Online Payment)", 
          Icons.language_rounded, 
          primaryColor,
          expandedChild: Column(
            children: [
              if (brandingProvider.allowQrisPayment) ...[
                SizedBox(height: 15),
                if (brandingProvider.xenditEnabled) ...[
                  Container(
                    padding: EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: primaryColor.withOpacity(0.08),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: primaryColor.withOpacity(0.2)),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.verified_rounded, color: primaryColor, size: 24),
                        SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            "Pembayaran otomatis terverifikasi via QRIS, Virtual Account, & E-Wallet. Invoice akan otomatis terbuka setelah Anda klik tombol Bayar.",
                            style: TextStyle(color: Colors.white70, fontSize: 12),
                          ),
                        ),
                      ],
                    ),
                  ),
                ] else if (qrisUrl != null) ...[
                  if ((paymentInstructions ?? '').isNotEmpty)
                    Text(paymentInstructions!, textAlign: TextAlign.center, style: TextStyle(color: Colors.white70, fontSize: 12)),
                  SizedBox(height: 10),
                  Text('Scan QRIS berikut untuk melakukan pembayaran:', textAlign: TextAlign.center, style: TextStyle(color: Colors.white70, fontSize: 12)),
                  SizedBox(height: 15),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Image.network(qrisUrl, height: 200, fit: BoxFit.contain, errorBuilder: (c,e,s) => Icon(Icons.qr_code, size: 100, color: Colors.white54)),
                  ),
                ] else ...[
                  Text("QR Code belum diunggah oleh toko.", textAlign: TextAlign.center, style: TextStyle(color: Colors.redAccent, fontSize: 12)),
                  SizedBox(height: 10),
                  Icon(Icons.qr_code_scanner, size: 50, color: Colors.white24),
                ],
              ],
              if (brandingProvider.allowBankTransfer && bankAccountChild != null) ...[
                SizedBox(height: 10),
                bankAccountChild,
              ],
            ],
          ),
        ));
      }
      if (brandingProvider.allowCashPayment) {
        if (items.isNotEmpty) items.add(SizedBox(height: 10));
        items.add(_buildPaymentItem("Bayar di Kasir", Icons.payments_outlined, primaryColor));
      }
      items.add(SizedBox(height: 10));
      items.add(Container(
        padding: EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: primaryColor.withOpacity(0.05),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          children: [
            Icon(Icons.lock_outline, size: 14, color: primaryColor.withOpacity(0.7)),
            SizedBox(width: 8),
            Expanded(
              child: Text(
                "Pembayaran online aman & terverifikasi otomatis.",
                style: TextStyle(color: primaryColor.withOpacity(0.8), fontSize: 10),
              ),
            )
          ],
        ),
      ));
      return Column(children: items);
    }
  }

  Widget _buildPaymentItem(String label, IconData icon, Color primaryColor, {Widget? expandedChild}) {
    bool isSelected = _paymentMethod == label;
    return GestureDetector(
      onTap: () => setState(() => _paymentMethod = label),
      child: AnimatedContainer(
        duration: Duration(milliseconds: 300),
        padding: EdgeInsets.all(15),
        decoration: BoxDecoration(
          color: isSelected ? primaryColor.withOpacity(0.1) : Colors.white.withOpacity(0.05),
          borderRadius: BorderRadius.circular(15),
          border: Border.all(color: isSelected ? primaryColor : Colors.white.withOpacity(0.1)),
        ),
        child: Column(
          children: [
            Row(
              children: [
                Icon(icon, color: isSelected ? primaryColor : Color(0xFF94A3B8)),
                SizedBox(width: 15),
                Text(label, style: TextStyle(color: isSelected ? Colors.white : Color(0xFF94A3B8), fontWeight: isSelected ? FontWeight.bold : FontWeight.normal)),
                Spacer(),
                if (isSelected) Icon(Icons.check_circle, color: primaryColor, size: 20),
              ],
            ),
            if (isSelected && expandedChild != null) expandedChild,
          ],
        ),
      ),
    );
  }
}
