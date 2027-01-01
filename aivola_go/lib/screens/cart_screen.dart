import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:intl/intl.dart';
import '../providers/cart_provider.dart';
import '../providers/branch_provider.dart';
import '../providers/branding_provider.dart';
import '../providers/order_provider.dart';
import '../services/api_service.dart';
import '../models/voucher.dart';
import '../models/order.dart';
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
  static const String _onlineGatewayLabel = "Online Payment (QRIS / E-Wallet / VA)";
  static const String _manualOnlineLabel = "QRIS / Transfer (Online Payment)";
  static const String _cashLabel = "Bayar di Kasir";
  static const String _manualBankLabel = "Transfer Bank";
  static const String _manualQrisLabel = "QRIS";

  String _deliveryMethod = "Dine-in"; // Default
  String _paymentMethod = _cashLabel; // Default
  bool _hasUserSelectedPayment = false;
  String _orderType = "Pesanan Langsung";
  List<Voucher> _claimedVouchers = [];
  bool _loadingVouchers = false;
  bool _userClearedVoucher = false;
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
        branding.fetchLatestMerchantInfo(merchantId).then((_) {
          if (mounted) {
            cart.setLoyaltyConfig(
              redeemValue: branding.pointsRedeemValue,
              earnRatio: branding.pointsEarnRatio,
            );
          }
        });
        branding.fetchBankAccounts(merchantId);
        branding.fetchVouchers();
        cart.setLoyaltyConfig(
          redeemValue: branding.pointsRedeemValue,
          earnRatio: branding.pointsEarnRatio,
        );
        cart.refreshPoints(merchantId: merchantId);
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

    final bool isPreOrder =
        (!brandingProvider.allowOnlineOrder && brandingProvider.allowPreOrder) ||
        _orderType == "Pre-Order";
    final bool isOnlineGateway = brandingProvider.xenditEnabled;

    // Jika voucher karyawan terpilih namun merchant saat ini bukan grup franchise karyawan, lepas otomatis
    if (cartProvider.selectedVoucher != null &&
        cartProvider.selectedVoucher!.isEmployeeVoucher &&
        !brandingProvider.hasEmployeeSession) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && cartProvider.selectedVoucher?.isEmployeeVoucher == true) {
          cartProvider.selectVoucher(null);
        }
      });
    }

    // Auto-aktifkan voucher diskon karyawan yang memenuhi syarat jika belum memilih voucher
    if (!_userClearedVoucher &&
        cartProvider.selectedVoucher == null &&
        brandingProvider.hasEmployeeSession &&
        brandingProvider.vouchers.isNotEmpty) {
      Voucher? autoEmpVoucher;
      for (final v in brandingProvider.vouchers) {
        if (v.isEmployeeVoucher && cartProvider.subtotal >= v.minPurchase) {
          autoEmpVoucher = v;
          break;
        }
      }
      if (autoEmpVoucher != null) {
        final chosen = autoEmpVoucher;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && !_userClearedVoucher && cartProvider.selectedVoucher == null) {
            cartProvider.selectVoucher(chosen);
          }
        });
      }
    }

    // Safety check: if the currently selected delivery method is no longer allowed,
    // automatically switch to the next available one. This happens when the API
    // returns updated merchant settings after initState.
    if (_deliveryMethod == 'Dine-in' && !brandingProvider.allowDineIn) {
      if (brandingProvider.allowPickUp) {
        _deliveryMethod = 'Pick-up';
      } else if (brandingProvider.allowDelivery) {
        _deliveryMethod = 'Delivery';
      }
      _hasUserSelectedPayment = false;
    } else if (_deliveryMethod == 'Pick-up' && !brandingProvider.allowPickUp) {
      if (brandingProvider.allowDelivery) {
        _deliveryMethod = 'Delivery';
      } else if (brandingProvider.allowDineIn) {
        _deliveryMethod = 'Dine-in';
      }
      _hasUserSelectedPayment = false;
    } else if (_deliveryMethod == 'Delivery' && !brandingProvider.allowDelivery) {
      if (brandingProvider.allowPickUp) {
        _deliveryMethod = 'Pick-up';
      } else if (brandingProvider.allowDineIn) {
        _deliveryMethod = 'Dine-in';
      }
      _hasUserSelectedPayment = false;
    }

    // Safety check & default resolution for payment method
    if (isOnlineGateway) {
      if (isPreOrder || _deliveryMethod != "Dine-in") {
        // Pick-up, Delivery, dan Pre-Order wajib pembayaran online otomatis
        _paymentMethod = _onlineGatewayLabel;
      } else {
        // Dine-in dengan Midtrans/Xendit: default Pembayaran Online, opsional Bayar di Kasir
        final allowed = <String>[
          _onlineGatewayLabel,
          if (brandingProvider.allowCashPayment) _cashLabel,
        ];
        if (!_hasUserSelectedPayment || !allowed.contains(_paymentMethod)) {
          _paymentMethod = _onlineGatewayLabel;
        }
      }
    } else {
      // Mode QRIS statis / manual (tanpa payment gateway)
      if (isPreOrder || _deliveryMethod != "Dine-in") {
        final allowed = <String>[
          if (brandingProvider.allowQrisPayment || brandingProvider.allowBankTransfer)
            _manualOnlineLabel,
          if (!isPreOrder && brandingProvider.allowCashPayment) _cashLabel,
        ];
        if (allowed.isEmpty) {
          _paymentMethod = _manualOnlineLabel;
        } else if (!allowed.contains(_paymentMethod)) {
          _paymentMethod = allowed.first;
        }
      } else {
        final allowed = <String>[
          if (brandingProvider.allowCashPayment) _cashLabel,
          if (brandingProvider.allowBankTransfer) _manualBankLabel,
          if (brandingProvider.allowQrisPayment) _manualQrisLabel,
        ];
        if (allowed.isEmpty) {
          _paymentMethod = _cashLabel;
        } else if (!allowed.contains(_paymentMethod)) {
          _paymentMethod = allowed.first;
        }
      }
    }

    final primaryColor = brandingProvider.primaryColor ?? Color(0xFF3B82F6);
    final qrisUrl = brandingProvider.qrisUrl;
    final paymentInstructions = brandingProvider.paymentInstructions;
    
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, thickness: 1, color: Color(0xFFE2E8F0)),
        ),
        title: Text("Checkout", style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: const Color(0xFF0F172A))),
        centerTitle: true,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, color: Color(0xFF0F172A), size: 20),
          onPressed: () => Navigator.pop(context),
        ),
      ),
      body: cartProvider.items.isEmpty
          ? _buildEmptyState(context, primaryColor)
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 800),
                child: Column(
                  children: [
                    Expanded(
                      child: ListView(
                        padding: const EdgeInsets.all(20),
                        children: [
                          _buildSectionTitle("Pesanan Anda"),
                          ...cartProvider.items.values.map((item) => _buildCartItem(item, cartProvider, primaryColor)).toList(),
                          const SizedBox(height: 20),
                          if (brandingProvider.allowOnlineOrder || brandingProvider.allowPreOrder) ...[
                            _buildSectionTitle("Jenis Pesanan"),
                            _buildOrderTypeOptions(primaryColor, brandingProvider),
                            const SizedBox(height: 20),
                          ],
                          _buildSectionTitle("Metode Pengambilan"),
                          _buildDeliveryOptions(brandingProvider, primaryColor),
                          const SizedBox(height: 15),
                          _buildNotesField(primaryColor),
                          const SizedBox(height: 24),
                          if (cartProvider.availablePoints > 0) ...[
                            _buildPointsRedemption(cartProvider, primaryColor),
                            const SizedBox(height: 24),
                          ],
                          _buildVoucherSelector(cartProvider, brandingProvider, primaryColor),
                          const SizedBox(height: 24),
                          _buildSectionTitle("Metode Pembayaran"),
                          _buildPaymentOptions(brandingProvider, primaryColor, qrisUrl, paymentInstructions, bankAccounts),
                        ],
                      ),
                    ),
                    _buildSummaryPanel(cartProvider, brandingProvider, primaryColor),
                  ],
                ),
              ),
            ),
    );
  }

  Widget _buildEmptyState(BuildContext context, Color primaryColor) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.shopping_cart_outlined, size: 80, color: Color(0xFFCBD5E1)),
          const SizedBox(height: 16),
          const Text("Keranjang belanja kosong", style: TextStyle(color: Color(0xFF475569), fontSize: 16, fontWeight: FontWeight.w600)),
          const SizedBox(height: 24),
          ElevatedButton(
            onPressed: () => Navigator.pop(context),
            style: ElevatedButton.styleFrom(
              backgroundColor: primaryColor,
              elevation: 0,
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: const Text("Cari Menu Sekarang", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
          )
        ],
      ),
    );
  }

  Widget _buildSectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12.0),
      child: Text(title, style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 16, fontWeight: FontWeight.bold)),
    );
  }

  void _showItemNoteDialog(CartItem item, CartProvider cartProvider, Color primaryColor) {
    final controller = TextEditingController(text: item.notes);
    showDialog(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text("Catatan Menu", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 17)),
            const SizedBox(height: 2),
            Text(
              item.product.name,
              style: const TextStyle(color: Color(0xFF64748B), fontSize: 12),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 120,
          style: const TextStyle(color: Color(0xFF0F172A), fontSize: 14),
          decoration: InputDecoration(
            hintText: "Contoh: tidak pedas, es sedikit, bungkus pisah...",
            hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
            counterStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 11),
            filled: true,
            fillColor: const Color(0xFFF8FAFC),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: primaryColor, width: 1.5)),
          ),
        ),
        actions: [
          if (item.notes.trim().isNotEmpty)
            TextButton(
              onPressed: () {
                cartProvider.updateItemNote(item.cartKey, '');
                Navigator.pop(dialogCtx);
              },
              child: const Text("Hapus", style: TextStyle(color: Color(0xFFDC2626))),
            ),
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: const Text("Batal", style: TextStyle(color: Color(0xFF64748B))),
          ),
          ElevatedButton(
            onPressed: () {
              cartProvider.updateItemNote(item.cartKey, controller.text.trim());
              Navigator.pop(dialogCtx);
            },
            style: ElevatedButton.styleFrom(backgroundColor: primaryColor, elevation: 0),
            child: const Text("Simpan", style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }

  Widget _buildCartItem(CartItem item, CartProvider cartProvider, Color primaryColor) {
    final trimmedNote = item.notes.trim();
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.03), blurRadius: 8, offset: const Offset(0, 2)),
        ],
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 60,
            height: 60,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), color: const Color(0xFFF1F5F9)),
            child: item.product.imageUrl != null
                ? ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.network(item.product.imageUrl!, fit: BoxFit.cover))
                : Icon(Icons.restaurant_rounded, color: primaryColor),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.product.name, style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 14)),
                Text(CurrencyFormat.convertToIdr(item.product.price, 0), style: TextStyle(color: primaryColor, fontSize: 12.5, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                GestureDetector(
                  onTap: () => _showItemNoteDialog(item, cartProvider, primaryColor),
                  child: trimmedNote.isNotEmpty
                      ? Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFFFBEB),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: const Color(0xFFFDE68A)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.edit_note_rounded, size: 14, color: Color(0xFFB45309)),
                              const SizedBox(width: 4),
                              Flexible(
                                child: Text(
                                  "Ket: $trimmedNote",
                                  style: const TextStyle(color: Color(0xFFB45309), fontSize: 11, fontWeight: FontWeight.w600),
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
                            Icon(Icons.edit_note_rounded, size: 15, color: primaryColor),
                            const SizedBox(width: 4),
                            Text(
                              "+ Catatan",
                              style: TextStyle(color: primaryColor, fontSize: 11, fontWeight: FontWeight.w600),
                            ),
                          ],
                        ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Row(
            children: [
              _buildQtyBtn(Icons.remove, () => cartProvider.decrementByKey(item.cartKey)),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10.0),
                child: Text("${item.quantity}", style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
              ),
              _buildQtyBtn(Icons.add, () => cartProvider.incrementByKey(item.cartKey)),
            ],
          )
        ],
      ),
    );
  }

  void _onOrderTypeChanged(String type) {
    final branding = Provider.of<BrandingProvider>(context, listen: false);
    setState(() {
      _orderType = type;
      _hasUserSelectedPayment = false;
      if (type == "Pre-Order") {
        _paymentMethod = branding.xenditEnabled ? _onlineGatewayLabel : _manualOnlineLabel;
      } else if (_deliveryMethod == "Dine-in") {
        _paymentMethod = branding.xenditEnabled ? _onlineGatewayLabel : _cashLabel;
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
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
        decoration: BoxDecoration(
          color: isSelected ? primaryColor : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: isSelected ? primaryColor : const Color(0xFFE2E8F0)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: isSelected ? Colors.white : primaryColor, size: 18),
            const SizedBox(width: 8),
            Text(label, style: TextStyle(color: isSelected ? Colors.white : const Color(0xFF334155), fontWeight: isSelected ? FontWeight.bold : FontWeight.w500)),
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
    final branding = Provider.of<BrandingProvider>(context, listen: false);
    setState(() {
      _deliveryMethod = method;
      _hasUserSelectedPayment = false;
      // Set default payment based on delivery method & active payment gateway
      if (branding.xenditEnabled) {
        _paymentMethod = _onlineGatewayLabel;
      } else if (method == "Dine-in" && _orderType != "Pre-Order") {
        _paymentMethod = _cashLabel;
      } else {
        _paymentMethod = _manualOnlineLabel;
      }
    });
  }

  Widget _buildShippingInstruction(BrandingProvider branding, Color primaryColor) {
    final branchProvider = Provider.of<BranchProvider>(context, listen: false);
    final branch = branchProvider.selectedBranch;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF7ED),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFFED7AA)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.info_outline_rounded, color: Color(0xFFEA580C), size: 20),
              SizedBox(width: 10),
              Text("Instruksi Pengiriman", style: TextStyle(color: Color(0xFFEA580C), fontWeight: FontWeight.bold)),
            ],
          ),
          const SizedBox(height: 8),
          const Text(
            "Silakan pesan kurir Anda sendiri (Grab/Gojek/Lalamove) untuk mengambil pesanan di outlet kami setelah pesanan dikonfirmasi.",
            style: TextStyle(color: Color(0xFF475569), fontSize: 12, height: 1.5),
          ),
          if (branch != null) ...[
            const Divider(color: Color(0xFFFED7AA), height: 20),
            const Text("Alamat Pengambilan:", style: TextStyle(color: Color(0xFF0F172A), fontSize: 12, fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Text("${branch.name}\n${branch.location ?? 'Alamat tidak tersedia'}", style: const TextStyle(color: Color(0xFF475569), fontSize: 12)),
          ],
        ],
      ),
    );
  }



  Widget _buildNotesField(Color primaryColor) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 14),
      child: TextField(
        controller: _notesController,
        style: const TextStyle(color: Color(0xFF0F172A), fontSize: 14),
        decoration: InputDecoration(
          border: InputBorder.none,
          icon: Icon(Icons.note_alt_outlined, color: primaryColor, size: 20),
          hintText: _deliveryMethod == "Dine-in" ? "Cth: Nomor Meja (Meja 12)" : "Cth: Alamat lengkap / Titip di pos satpam",
          hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
        ),
      ),
    );
  }

  Widget _buildOptionChip(String label, IconData icon, Color primaryColor) {
    bool isSelected = _deliveryMethod == label;
    return GestureDetector(
      onTap: () => _onDeliveryMethodChanged(label),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
        decoration: BoxDecoration(
          color: isSelected ? primaryColor : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: isSelected ? primaryColor : const Color(0xFFE2E8F0)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: isSelected ? Colors.white : const Color(0xFF64748B), size: 18),
            const SizedBox(width: 8),
            Text(label, style: TextStyle(color: isSelected ? Colors.white : const Color(0xFF334155), fontWeight: isSelected ? FontWeight.bold : FontWeight.w500)),
          ],
        ),
      ),
    );
  }

  Widget _buildPointsRedemption(CartProvider cartProvider, Color primaryColor) {
    if (cartProvider.availablePoints <= 0) {
      return const SizedBox.shrink();
    }
    final int previewPoints = cartProvider.previewPointsToUse;
    final double previewDiscount = cartProvider.previewPointsDiscount;
    final double redeemRate = cartProvider.pointsRedeemValue;
    final formattedSaldo = NumberFormat.decimalPattern('id').format(cartProvider.availablePoints);
    final formattedUse = NumberFormat.decimalPattern('id').format(
      cartProvider.isUsingPoints ? cartProvider.effectivePointsToUse : previewPoints,
    );
    final String rateHint = redeemRate > 1
        ? " (1 Poin = ${CurrencyFormat.convertToIdr(redeemRate, 0)})"
        : "";

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildSectionTitle("Bayar Pakai Poin"),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: cartProvider.isUsingPoints ? const Color(0xFFECFDF5) : Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: cartProvider.isUsingPoints ? const Color(0xFF10B981) : const Color(0xFFE2E8F0),
            ),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: (cartProvider.isUsingPoints ? const Color(0xFF059669) : primaryColor).withOpacity(0.12),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  Icons.stars_rounded,
                  color: cartProvider.isUsingPoints ? const Color(0xFF059669) : primaryColor,
                  size: 20,
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      "Saldo $formattedSaldo Poin$rateHint",
                      style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold),
                    ),
                    Text(
                      cartProvider.isUsingPoints
                          ? "Terpakai $formattedUse Poin • Hemat ${CurrencyFormat.convertToIdr(cartProvider.pointsDiscount, 0)}"
                          : (previewPoints > 0
                              ? "Bisa pakai $formattedUse Poin (Hemat ${CurrencyFormat.convertToIdr(previewDiscount, 0)})"
                              : "Minimal belanja ${CurrencyFormat.convertToIdr(redeemRate, 0)} untuk tukar poin"),
                      style: TextStyle(
                        color: cartProvider.isUsingPoints ? const Color(0xFF047857) : const Color(0xFF64748B),
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              Switch(
                value: cartProvider.isUsingPoints,
                onChanged: previewPoints > 0 ? (val) => cartProvider.toggleUsingPoints(val) : null,
                activeColor: const Color(0xFF059669),
                activeTrackColor: const Color(0xFF10B981).withOpacity(0.28),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildVoucherSelector(CartProvider cartProvider, BrandingProvider brandingProvider, Color primaryColor) {
    final selected = cartProvider.selectedVoucher;
    final bool isEmpSelected = selected != null && selected.isEmployeeVoucher;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildSectionTitle("Voucher Promo"),
        GestureDetector(
          onTap: () => _showVoucherPicker(context, cartProvider, brandingProvider),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: isEmpSelected ? const Color(0xFFECFDF5) : Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: selected != null
                    ? (isEmpSelected ? const Color(0xFF10B981) : const Color(0xFFF97316))
                    : const Color(0xFFE2E8F0),
              ),
            ),
            child: Row(
              children: [
                Icon(
                  isEmpSelected ? Icons.verified_user_rounded : Icons.confirmation_number_outlined,
                  color: isEmpSelected ? const Color(0xFF059669) : const Color(0xFFF97316),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        selected != null
                            ? (isEmpSelected ? "Diskon Karyawan: ${selected.code}" : "Voucher: ${selected.code}")
                            : "Pilih atau masukkan voucher",
                        style: TextStyle(
                          color: selected != null
                              ? (isEmpSelected ? const Color(0xFF065F46) : const Color(0xFF0F172A))
                              : const Color(0xFF64748B),
                          fontWeight: selected != null ? FontWeight.bold : FontWeight.normal,
                        ),
                      ),
                      if (isEmpSelected)
                        Text(
                          selected.discountType == 'PERCENTAGE'
                              ? "Potongan ${selected.discountValue.toStringAsFixed(selected.discountValue % 1 == 0 ? 0 : 1)}% otomatis aktif"
                              : "Potongan ${CurrencyFormat.convertToIdr(selected.discountValue, 0)} otomatis aktif",
                          style: const TextStyle(color: Color(0xFF047857), fontSize: 11.5),
                        ),
                    ],
                  ),
                ),
                const Icon(Icons.arrow_forward_ios_rounded, color: Color(0xFF94A3B8), size: 16),
              ],
            ),
          ),
        ),
      ],
    );
  }

  void _showVoucherPicker(BuildContext context, CartProvider cartProvider, BrandingProvider brandingProvider) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (context) => Container(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text("Voucher Tersedia", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 20, fontWeight: FontWeight.bold)),
            const SizedBox(height: 16),
            if (brandingProvider.vouchers.isEmpty)
              const Center(child: Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Text("Tidak ada voucher tersedia saat ini", style: TextStyle(color: Color(0xFF64748B)))))
            else
              Flexible(
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: brandingProvider.vouchers.length,
                  itemBuilder: (context, index) {
                    final v = brandingProvider.vouchers[index];
                    bool isEligible = cartProvider.subtotal >= v.minPurchase;
                    bool isSelected = cartProvider.selectedVoucher?.id == v.id;
                    final discountLabel = v.discountType == 'PERCENTAGE'
                        ? "Diskon ${v.discountValue.toStringAsFixed(v.discountValue % 1 == 0 ? 0 : 1)}%"
                        : "Potongan ${CurrencyFormat.convertToIdr(v.discountValue, 0)}";
                    
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        v.isEmployeeVoucher ? Icons.verified_user_rounded : Icons.stars_rounded,
                        color: isEligible
                            ? (v.isEmployeeVoucher ? const Color(0xFF059669) : const Color(0xFFF97316))
                            : const Color(0xFFCBD5E1),
                      ),
                      title: Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 6,
                        children: [
                          Text(v.code, style: TextStyle(color: isEligible ? const Color(0xFF0F172A) : const Color(0xFF94A3B8), fontWeight: FontWeight.bold)),
                          if (v.isEmployeeVoucher)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0xFFECFDF5),
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(color: const Color(0xFFA7F3D0)),
                              ),
                              child: const Text(
                                "Khusus Karyawan",
                                style: TextStyle(color: Color(0xFF059669), fontSize: 10, fontWeight: FontWeight.bold),
                              ),
                            ),
                        ],
                      ),
                      subtitle: Text(
                        "$discountLabel • Min. belanja ${CurrencyFormat.convertToIdr(v.minPurchase, 0)}",
                        style: const TextStyle(color: Color(0xFF64748B), fontSize: 12),
                      ),
                      trailing: isSelected 
                        ? const Icon(Icons.check_circle, color: Color(0xFF10B981))
                        : (isEligible ? Text("PAKAI", style: TextStyle(color: brandingProvider.primaryColor, fontWeight: FontWeight.bold)) : null),
                      onTap: isEligible ? () {
                        setState(() => _userClearedVoucher = false);
                        cartProvider.selectVoucher(v);
                        Navigator.pop(context);
                      } : null,
                    );
                  },
                ),
              ),
            if (cartProvider.selectedVoucher != null) ...[
              const SizedBox(height: 10),
              TextButton(
                onPressed: () {
                  setState(() => _userClearedVoucher = true);
                  cartProvider.selectVoucher(null);
                  Navigator.pop(context);
                },
                child: const Center(child: Text("Hapus Voucher", style: TextStyle(color: Color(0xFFDC2626)))),
              )
            ]
          ],
        ),
      ),
    );
  }

  Widget _buildSummaryPanel(CartProvider cartProvider, BrandingProvider brandingProvider, Color primaryColor) {
    final bool isPaidFullByPoints = cartProvider.isFullyPaidByPoints;
    final bool isOnlineGatewayMethod = !isPaidFullByPoints && (_paymentMethod.contains('Online Payment') || _paymentMethod == 'QRIS');
    final double platformFee = brandingProvider.calculatePlatformFee(
      cartProvider.totalAmount,
      isOnlinePayment: isOnlineGatewayMethod,
    );
    final double grandTotalWithFee = cartProvider.totalAmount + platformFee;

    return Container(
      padding: const EdgeInsets.fromLTRB(22, 18, 22, 22),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
        boxShadow: [BoxShadow(color: Color(0x12000000), blurRadius: 18, offset: Offset(0, -4))],
      ),
      child: Column(
        children: [
          _buildSummaryRow("Subtotal", CurrencyFormat.convertToIdr(cartProvider.subtotal, 0), const Color(0xFF334155)),
          if (cartProvider.discountAmount > 0)
            _buildSummaryRow("Diskon Promo", "- ${CurrencyFormat.convertToIdr(cartProvider.discountAmount, 0)}", const Color(0xFFEA580C)),
          if (cartProvider.isUsingPoints && cartProvider.pointsDiscount > 0)
            _buildSummaryRow("Potongan Poin (${NumberFormat.decimalPattern('id').format(cartProvider.effectivePointsToUse)} Poin)", "- ${CurrencyFormat.convertToIdr(cartProvider.pointsDiscount, 0)}", const Color(0xFF059669)),
          _buildSummaryRow(
            "Biaya Layanan Aplikasi",
            platformFee > 0 ? CurrencyFormat.convertToIdr(platformFee, 0) : "Rp0",
            platformFee > 0 ? const Color(0xFF334155) : const Color(0xFF059669),
          ),
          const Divider(color: Color(0xFFE2E8F0), height: 24),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text("Total Bayar", style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 17)),
              Text(CurrencyFormat.convertToIdr(grandTotalWithFee, 0), style: GoogleFonts.outfit(color: isPaidFullByPoints ? const Color(0xFF059669) : primaryColor, fontWeight: FontWeight.w800, fontSize: 23)),
            ],
          ),
          const SizedBox(height: 18),
          SizedBox(
            width: double.infinity,
            height: 52,
            child: ElevatedButton(
              onPressed: brandingProvider.isStoreOpen ? () => _handleCheckout(cartProvider, brandingProvider, primaryColor) : null,
              style: ElevatedButton.styleFrom(
                backgroundColor: brandingProvider.isStoreOpen
                    ? (isPaidFullByPoints ? const Color(0xFF059669) : primaryColor)
                    : const Color(0xFFCBD5E1),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                elevation: 0,
              ),
              child: Text(
                !brandingProvider.isStoreOpen
                    ? "TOKO SEDANG TUTUP"
                    : (isPaidFullByPoints ? "BAYAR DENGAN POIN (Rp0)" : "BAYAR SEKARANG"),
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 15),
              ),
            ),
          )
        ],
      ),
    );
  }

  Widget _buildSummaryRow(String label, String value, Color valueColor) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 7.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: Color(0xFF64748B), fontSize: 13.5)),
          Text(value, style: TextStyle(color: valueColor, fontWeight: FontWeight.w600, fontSize: 13.5)),
        ],
      ),
    );
  }

  Future<void> _handleCheckout(CartProvider cartProvider, BrandingProvider brandingProvider, Color primaryColor) async {
    final prefs = await SharedPreferences.getInstance();
    final empSession = await ApiService.getValidEmployeeSession(forMerchantId: brandingProvider.selectedMerchantId);
    final int? empCustomerId = (empSession?['customerId'] as num?)?.toInt();
    final customerId = empCustomerId ?? prefs.getInt('customerId');
    String guestName = "";

    if (customerId == null) {
      bool? proceed = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (context) {
          final nameController = TextEditingController();
          return AlertDialog(
            backgroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
            title: Text("Nama Pelanggan", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontWeight: FontWeight.bold)),
            content: TextField(
              controller: nameController,
              autofocus: true,
              style: const TextStyle(color: Color(0xFF0F172A)),
              decoration: InputDecoration(
                hintText: "Nama Anda (Contoh: Budi)",
                hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
                filled: true,
                fillColor: const Color(0xFFF8FAFC),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: primaryColor, width: 1.5)),
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(context, false), child: const Text("Batal", style: TextStyle(color: Color(0xFF64748B)))),
              ElevatedButton(
                onPressed: () {
                  if (nameController.text.trim().isNotEmpty) {
                    guestName = nameController.text.trim();
                    Navigator.pop(context, true);
                  }
                },
                style: ElevatedButton.styleFrom(backgroundColor: primaryColor, elevation: 0),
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
    final int pointsToSend = cartProvider.isUsingPoints ? cartProvider.effectivePointsToUse : 0;
    final String effectivePaymentMethod = cartProvider.isFullyPaidByPoints ? "POIN" : _paymentMethod;

    final response = await apiCall(
      items: items,
      companyId: brandingProvider.selectedMerchantId!,
      customerId: customerId,
      branchId: branchProvider.selectedBranch?.id,
      voucherId: cartProvider.selectedVoucher?.id, 
      deliveryMethod: _deliveryMethod,
      paymentMethod: effectivePaymentMethod,
      notes: finalNotes.isNotEmpty ? finalNotes : null,
      pointsUsed: pointsToSend,
      saleType: finalOrderType == "Pre-Order" ? "PRE_ORDER" : "ONLINE",
    );

    Navigator.pop(context); // Close loading

    if (response['success'] == true) {
      final invoiceUrl = response['invoiceUrl']?.toString();
      final invoiceNumber = response['invoiceNumber']?.toString();
      final appliedFee = (response['platformFee'] as num?)?.toDouble() ?? 0.0;
      final serverStatus = (response['status'] ?? 'PENDING').toString();
      final serverPaymentMethod = (response['paymentMethod'] ?? effectivePaymentMethod).toString();
      final actualPointsUsed = (response['pointsUsed'] as num?)?.toInt() ?? pointsToSend;
      final remainingPoints = (response['remainingPoints'] as num?)?.toInt();

      if (actualPointsUsed > 0 || remainingPoints != null) {
        await cartProvider.applyRemainingPoints(
          remainingPoints,
          usedFallback: actualPointsUsed,
          merchantId: brandingProvider.selectedMerchantId,
        );
      }

      // Simpan riwayat pesanan di perangkat (berguna untuk Tamu QR Meja tanpa login)
      if (invoiceNumber != null && invoiceNumber.isNotEmpty) {
        final orderItemsSnapshot = cartProvider.items.values
            .map((ci) => OrderItem(
                  id: ci.product.id,
                  productName: ci.product.name,
                  quantity: ci.quantity,
                  price: ci.product.price,
                  total: ci.product.price * ci.quantity,
                  notes: ci.notes.trim().isNotEmpty ? ci.notes.trim() : null,
                ))
            .toList();
        await Provider.of<OrderProvider>(context, listen: false).saveGuestOrder(
          Order(
            id: 0,
            companyId: brandingProvider.selectedMerchantId,
            invoiceNumber: invoiceNumber,
            date: DateTime.now(),
            totalAmount: cartProvider.totalAmount,
            platformFee: appliedFee,
            status: serverStatus,
            branchName: branchProvider.selectedBranch?.name,
            saleType: finalOrderType == "Pre-Order" ? "PRE_ORDER" : "ONLINE",
            paymentMethod: serverPaymentMethod,
            invoiceUrl: (invoiceUrl != null && invoiceUrl.isNotEmpty) ? invoiceUrl : null,
            voucherCode: cartProvider.selectedVoucher?.code,
            voucherDiscountAmount: cartProvider.discountAmount,
            isGuestLocal: true,
            items: orderItemsSnapshot,
          ),
        );
      }

      cartProvider.clearCart();
      if (invoiceUrl != null && invoiceUrl.isNotEmpty) {
        // Pelanggan diarahkan ke halaman Pembayaran Online (Midtrans Snap) dengan auto-cek status
        _showOnlinePaymentDialog(
          primaryColor,
          invoiceUrl,
          invoiceNumber: invoiceNumber,
          companyId: brandingProvider.selectedMerchantId!,
        );
      } else if (serverStatus.toUpperCase() == 'PAID' && actualPointsUsed > 0) {
        _showPaidByPointsDialog(primaryColor, actualPointsUsed);
      } else if (effectivePaymentMethod != "Bayar di Kasir" && response['qrisUrl'] != null && response['qrisUrl'].toString().isNotEmpty) {
        _showPaymentDialog(
          primaryColor, 
          response['qrisUrl'], 
          response['paymentInstructions'] ?? 'Silakan lakukan pembayaran sesuai nominal pesanan.'
        );
      } else {
        _showSuccessDialog(primaryColor);
      }
    } else {
      final errMsg = (response['message'] ?? '').toString();
      if (errMsg.toLowerCase().contains('karyawan')) {
        await ApiService.clearEmployeeSession();
        if (cartProvider.selectedVoucher?.isEmployeeVoucher == true) {
          cartProvider.selectVoucher(null);
        }
        brandingProvider.fetchVouchers();
      }
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text("Gagal memproses pesanan: $errMsg"), backgroundColor: Colors.redAccent));
    }
  }

  void _showOnlinePaymentDialog(
    Color primaryColor,
    String invoiceUrl, {
    String? invoiceNumber,
    required int companyId,
  }) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => _OnlinePaymentStatusDialog(
        primaryColor: primaryColor,
        invoiceUrl: invoiceUrl,
        invoiceNumber: invoiceNumber,
        companyId: companyId,
        onFinished: () {
          Navigator.pop(dialogContext);
          if (mounted) Navigator.pop(context);
        },
      ),
    );
  }

  void _showPaymentDialog(Color primaryColor, String qrisUrl, String instructions) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Text("Pembayaran Manual", style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold), textAlign: TextAlign.center),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text("Silakan scan QRIS atau ikuti instruksi berikut:", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF64748B))),
              const SizedBox(height: 15),
              ClipRRect(
                borderRadius: BorderRadius.circular(15),
                child: Image.network(qrisUrl, height: 200, width: 200, fit: BoxFit.contain, errorBuilder: (c,e,s) => const Icon(Icons.qr_code, size: 100, color: Color(0xFFCBD5E1))),
              ),
              const SizedBox(height: 15),
              Text(instructions, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF334155), fontSize: 12)),
              const SizedBox(height: 18),
              const Text("Jika sudah bayar, pesanan Anda akan segera diproses.", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFFEA580C), fontSize: 12, fontWeight: FontWeight.bold)),
            ]
          ),
        ),
        actions: [Center(child: TextButton(onPressed: () { Navigator.pop(context); Navigator.pop(context); }, child: Text("SAYA SUDAH BAYAR", style: TextStyle(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 16))))],
      ),
    );
  }

  void _showPaidByPointsDialog(Color primaryColor, int pointsUsed) {
    final formattedPts = NumberFormat.decimalPattern('id').format(pointsUsed);
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Column(
          children: [
            Icon(Icons.check_circle_rounded, color: Color(0xFF10B981), size: 64),
            SizedBox(height: 14),
            Text("Lunas dengan Poin!", style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
          ],
        ),
        content: Text(
          "Pembayaran menggunakan $formattedPts Poin berhasil. Pesanan Anda sudah langsung diteruskan ke outlet!",
          textAlign: TextAlign.center,
          style: const TextStyle(color: Color(0xFF64748B)),
        ),
        actions: [
          Center(
            child: TextButton(
              onPressed: () {
                Navigator.pop(context);
                Navigator.pop(context);
              },
              child: Text("OK", style: TextStyle(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 18)),
            ),
          )
        ],
      ),
    );
  }

  void _showSuccessDialog(Color primaryColor) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Column(children: [Icon(Icons.hourglass_empty_rounded, color: Color(0xFFF97316), size: 64), SizedBox(height: 16), Text("Pesanan Terkirim!", style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold))]),
        content: const Text("Pesanan Anda sedang menunggu konfirmasi dari Toko. Mohon tunggu notifikasi selanjutnya ya!", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF64748B))),
        actions: [Center(child: TextButton(onPressed: () { Navigator.pop(context); Navigator.pop(context); }, child: Text("OK", style: TextStyle(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 18))))],
      ),
    );
  }

  Widget _buildQtyBtn(IconData icon, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(10), border: Border.all(color: const Color(0xFFE2E8F0))),
        child: Icon(icon, color: const Color(0xFF0F172A), size: 16),
      ),
    );
  }

  Widget _buildPaymentOptions(BrandingProvider brandingProvider, Color primaryColor, String? qrisUrl, String? paymentInstructions, List<BankAccount> bankAccounts) {
    final cartProvider = Provider.of<CartProvider>(context);
    if (cartProvider.isFullyPaidByPoints) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: const Color(0xFFECFDF5),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: const Color(0xFF10B981)),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(9),
              decoration: BoxDecoration(
                color: const Color(0xFF10B981).withOpacity(0.15),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.stars_rounded, color: Color(0xFF059669), size: 22),
            ),
            const SizedBox(width: 12),
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    "Lunas 100% dengan Poin",
                    style: TextStyle(color: Color(0xFF065F46), fontWeight: FontWeight.bold, fontSize: 14),
                  ),
                  SizedBox(height: 2),
                  Text(
                    "Total bayar Rp0 • Tidak dikenakan biaya layanan aplikasi",
                    style: TextStyle(color: Color(0xFF047857), fontSize: 12),
                  ),
                ],
              ),
            ),
            const Icon(Icons.check_circle_rounded, color: Color(0xFF10B981), size: 22),
          ],
        ),
      );
    }

    // Widget daftar rekening bank
    Widget? bankAccountChild = bankAccounts.isNotEmpty
      ? Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SizedBox(height: 14),
            const Text('Silakan transfer ke salah satu rekening berikut:', style: TextStyle(color: Color(0xFF475569), fontSize: 12)),
            const SizedBox(height: 10),
            ...bankAccounts.map((acc) => Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: primaryColor.withOpacity(0.25)),
              ),
              child: Row(
                children: [
                  Icon(Icons.account_balance_rounded, color: primaryColor, size: 20),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (acc.bankName ?? acc.name).toUpperCase(),
                          style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                        Text(
                          acc.accountNumber ?? '-',
                          style: TextStyle(color: primaryColor, fontSize: 15, fontWeight: FontWeight.bold, letterSpacing: 1.5),
                        ),
                        Text(
                          'a.n. ${acc.name}',
                          style: const TextStyle(color: Color(0xFF64748B), fontSize: 11),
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
    
    final bool isPreOrder =
        (!brandingProvider.allowOnlineOrder && brandingProvider.allowPreOrder) ||
        _orderType == "Pre-Order";

    // MODE 1: Payment Gateway Aktif (Midtrans / Xendit) — standar F&B modern
    if (brandingProvider.xenditEnabled) {
      final List<Widget> items = [];

      items.add(_buildPaymentItem(
        _onlineGatewayLabel,
        Icons.qr_code_2_rounded,
        primaryColor,
        title: "Pembayaran Online",
        badge: "Otomatis",
        subtitle: "QRIS, GoPay, ShopeePay, OVO, DANA, VA Bank",
        expandedChild: Column(
          children: [
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: primaryColor.withOpacity(0.06),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: primaryColor.withOpacity(0.2)),
              ),
              child: Row(
                children: [
                  Icon(Icons.verified_rounded, color: primaryColor, size: 22),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                      "Halaman pembayaran QRIS, E-Wallet, & Virtual Account akan terbuka otomatis saat Anda menekan tombol BAYAR SEKARANG.",
                      style: TextStyle(color: Color(0xFF475569), fontSize: 12, height: 1.4),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ));

      // Bayar di Kasir hanya ditampilkan untuk Dine-in (Pesanan Langsung) jika diaktifkan merchant
      if (_deliveryMethod == "Dine-in" && !isPreOrder && brandingProvider.allowCashPayment) {
        items.add(const SizedBox(height: 10));
        items.add(_buildPaymentItem(
          _cashLabel,
          Icons.payments_outlined,
          primaryColor,
          title: _cashLabel,
          subtitle: "Bayar langsung di kasir outlet • Tanpa biaya layanan",
        ));
      }

      if (isPreOrder || _deliveryMethod != "Dine-in") {
        items.add(const SizedBox(height: 10));
        items.add(Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: primaryColor.withOpacity(0.06),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Icon(Icons.lock_outline, size: 14, color: primaryColor),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  "Pembayaran online aman & terverifikasi otomatis sebelum pesanan diproses.",
                  style: TextStyle(color: primaryColor, fontSize: 11, fontWeight: FontWeight.w500),
                ),
              ),
            ],
          ),
        ));
      }

      return Column(children: items);
    }

    // MODE 2: QRIS Statis / Manual (tanpa Payment Gateway)
    if (_deliveryMethod == "Dine-in" && !isPreOrder) {
      final List<Widget> items = [];
      if (brandingProvider.allowCashPayment) {
        items.add(_buildPaymentItem(_cashLabel, Icons.payments_outlined, primaryColor));
        items.add(const SizedBox(height: 10));
      }
      if (brandingProvider.allowBankTransfer) {
        items.add(_buildPaymentItem(
          _manualBankLabel,
          Icons.account_balance_outlined,
          primaryColor,
          expandedChild: bankAccountChild,
        ));
        items.add(const SizedBox(height: 10));
      }
      if (brandingProvider.allowQrisPayment) {
        items.add(_buildPaymentItem(
          _manualQrisLabel,
          Icons.qr_code_scanner_rounded,
          primaryColor,
          expandedChild: Column(
            children: [
              const SizedBox(height: 15),
              if (qrisUrl != null) ...[
                if ((paymentInstructions ?? '').isNotEmpty)
                  Text(paymentInstructions!, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF475569), fontSize: 12)),
                const SizedBox(height: 15),
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: Image.network(qrisUrl, height: 200, fit: BoxFit.contain, errorBuilder: (c,e,s) => const Icon(Icons.qr_code, size: 100, color: Color(0xFFCBD5E1))),
                )
              ] else ...[
                const Text("QR Code belum diunggah oleh toko.", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFFDC2626), fontSize: 12)),
                const SizedBox(height: 10),
                const Icon(Icons.qr_code_scanner, size: 50, color: Color(0xFFCBD5E1)),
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
          _manualOnlineLabel,
          Icons.language_rounded,
          primaryColor,
          expandedChild: Column(
            children: [
              if (brandingProvider.allowQrisPayment) ...[
                const SizedBox(height: 15),
                if (qrisUrl != null) ...[
                  if ((paymentInstructions ?? '').isNotEmpty)
                    Text(paymentInstructions!, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF475569), fontSize: 12)),
                  const SizedBox(height: 10),
                  const Text('Scan QRIS berikut untuk melakukan pembayaran:', textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF475569), fontSize: 12)),
                  const SizedBox(height: 15),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Image.network(qrisUrl, height: 200, fit: BoxFit.contain, errorBuilder: (c,e,s) => const Icon(Icons.qr_code, size: 100, color: Color(0xFFCBD5E1))),
                  ),
                ] else ...[
                  const Text("QR Code belum diunggah oleh toko.", textAlign: TextAlign.center, style: TextStyle(color: Color(0xFFDC2626), fontSize: 12)),
                  const SizedBox(height: 10),
                  const Icon(Icons.qr_code_scanner, size: 50, color: Color(0xFFCBD5E1)),
                ],
              ],
              if (brandingProvider.allowBankTransfer && bankAccountChild != null) ...[
                const SizedBox(height: 10),
                bankAccountChild,
              ],
            ],
          ),
        ));
      }
      if (!isPreOrder && brandingProvider.allowCashPayment) {
        if (items.isNotEmpty) items.add(const SizedBox(height: 10));
        items.add(_buildPaymentItem(_cashLabel, Icons.payments_outlined, primaryColor));
      }
      items.add(const SizedBox(height: 10));
      items.add(Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: primaryColor.withOpacity(0.06),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          children: [
            Icon(Icons.lock_outline, size: 14, color: primaryColor),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                "Pembayaran online aman & mudah diverifikasi.",
                style: TextStyle(color: primaryColor, fontSize: 10.5, fontWeight: FontWeight.w500),
              ),
            )
          ],
        ),
      ));
      return Column(children: items);
    }
  }

  Widget _buildPaymentItem(
    String value,
    IconData icon,
    Color primaryColor, {
    String? title,
    String? subtitle,
    String? badge,
    Widget? expandedChild,
  }) {
    bool isSelected = _paymentMethod == value;
    return GestureDetector(
      onTap: () => setState(() {
        _paymentMethod = value;
        _hasUserSelectedPayment = true;
      }),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        padding: const EdgeInsets.all(15),
        decoration: BoxDecoration(
          color: isSelected ? primaryColor.withOpacity(0.06) : Colors.white,
          borderRadius: BorderRadius.circular(15),
          border: Border.all(color: isSelected ? primaryColor : const Color(0xFFE2E8F0), width: isSelected ? 1.5 : 1),
        ),
        child: Column(
          children: [
            Row(
              children: [
                Icon(icon, color: isSelected ? primaryColor : const Color(0xFF64748B)),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              title ?? value,
                              style: TextStyle(
                                color: isSelected ? const Color(0xFF0F172A) : const Color(0xFF334155),
                                fontWeight: isSelected ? FontWeight.bold : FontWeight.w600,
                              ),
                            ),
                          ),
                          if (badge != null) ...[
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                              decoration: BoxDecoration(
                                color: primaryColor.withOpacity(0.12),
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(color: primaryColor.withOpacity(0.3)),
                              ),
                              child: Text(
                                badge,
                                style: TextStyle(
                                  color: primaryColor,
                                  fontSize: 10,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                      if (subtitle != null) ...[
                        const SizedBox(height: 3),
                        Text(
                          subtitle,
                          style: const TextStyle(
                            color: Color(0xFF64748B),
                            fontSize: 11.5,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(width: 8),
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

class _OnlinePaymentStatusDialog extends StatefulWidget {
  final Color primaryColor;
  final String invoiceUrl;
  final String? invoiceNumber;
  final int companyId;
  final VoidCallback onFinished;

  const _OnlinePaymentStatusDialog({
    required this.primaryColor,
    required this.invoiceUrl,
    required this.invoiceNumber,
    required this.companyId,
    required this.onFinished,
  });

  @override
  State<_OnlinePaymentStatusDialog> createState() => _OnlinePaymentStatusDialogState();
}

class _OnlinePaymentStatusDialogState extends State<_OnlinePaymentStatusDialog> {
  Timer? _pollTimer;
  bool _isChecking = false;
  bool _isPaid = false;
  bool _isCancelled = false;
  String? _statusMessage;

  @override
  void initState() {
    super.initState();
    if (widget.invoiceNumber != null && widget.invoiceNumber!.isNotEmpty) {
      _pollTimer = Timer.periodic(const Duration(seconds: 4), (_) {
        _checkStatus(isManual: false);
      });
    }
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _openPaymentLink() async {
    final uri = Uri.parse(widget.invoiceUrl);
    bool launched = false;
    try {
      launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      launched = false;
    }
    if (!launched) {
      try {
        launched = await launchUrl(uri, mode: LaunchMode.platformDefault);
      } catch (_) {
        launched = false;
      }
    }
    if (!launched && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text("Tidak dapat membuka halaman pembayaran. Pastikan browser tersedia di perangkat Anda."),
          backgroundColor: Colors.redAccent,
        ),
      );
    }
  }

  Future<void> _checkStatus({required bool isManual}) async {
    if (_isChecking || _isPaid || _isCancelled) return;
    if (widget.invoiceNumber == null || widget.invoiceNumber!.isEmpty) return;

    if (isManual) {
      setState(() {
        _isChecking = true;
        _statusMessage = null;
      });
    } else {
      _isChecking = true;
    }

    final res = await ApiService.checkOnlinePaymentStatus(
      invoiceNumber: widget.invoiceNumber!,
      companyId: widget.companyId,
    );

    if (!mounted) return;

    final paid = res['paid'] == true;
    final cancelled = res['cancelled'] == true;

    if (paid) {
      _pollTimer?.cancel();
      if (widget.invoiceNumber != null && widget.invoiceNumber!.isNotEmpty) {
        Provider.of<OrderProvider>(context, listen: false).updateLocalOrderStatus(
          widget.invoiceNumber!,
          'PAID',
          paymentMethod: res['paymentMethod']?.toString(),
        );
      }
      setState(() {
        _isChecking = false;
        _isPaid = true;
        _statusMessage = null;
      });
    } else if (cancelled) {
      _pollTimer?.cancel();
      if (widget.invoiceNumber != null && widget.invoiceNumber!.isNotEmpty) {
        Provider.of<OrderProvider>(context, listen: false).updateLocalOrderStatus(
          widget.invoiceNumber!,
          'CANCELLED',
        );
      }
      setState(() {
        _isChecking = false;
        _isCancelled = true;
        _statusMessage = null;
      });
    } else {
      setState(() {
        _isChecking = false;
        if (isManual) {
          _statusMessage = "Pembayaran belum terdeteksi. Silakan selesaikan pembayaran di halaman Midtrans terlebih dahulu.";
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isPaid) {
      return AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: const BoxDecoration(
                color: Color(0xFFECFDF5),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.check_circle_rounded, color: Color(0xFF059669), size: 54),
            ),
            const SizedBox(height: 14),
            const Text(
              "Pembayaran Berhasil!",
              style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
          ],
        ),
        content: const Text(
          "Pembayaran Anda telah terverifikasi otomatis oleh Midtrans. Pesanan sedang diproses oleh outlet.",
          textAlign: TextAlign.center,
          style: TextStyle(color: Color(0xFF475569), fontSize: 13, height: 1.45),
        ),
        actions: [
          SizedBox(
            width: double.infinity,
            height: 46,
            child: ElevatedButton(
              onPressed: widget.onFinished,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF059669),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                elevation: 0,
              ),
              child: const Text("SELESAI", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
            ),
          ),
        ],
      );
    }

    if (_isCancelled) {
      return AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: const BoxDecoration(
                color: Color(0xFFFEF2F2),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.cancel_rounded, color: Color(0xFFDC2626), size: 54),
            ),
            const SizedBox(height: 14),
            const Text(
              "Pembayaran Dibatalkan",
              style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
          ],
        ),
        content: const Text(
          "Transaksi pembayaran kedaluwarsa atau dibatalkan. Silakan buat pesanan baru jika ingin melanjutkan.",
          textAlign: TextAlign.center,
          style: TextStyle(color: Color(0xFF475569), fontSize: 13, height: 1.45),
        ),
        actions: [
          SizedBox(
            width: double.infinity,
            height: 46,
            child: ElevatedButton(
              onPressed: widget.onFinished,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFDC2626),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                elevation: 0,
              ),
              child: const Text("TUTUP", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
            ),
          ),
        ],
      );
    }

    return AlertDialog(
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      title: const Text(
        "Pembayaran Online",
        style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold),
        textAlign: TextAlign.center,
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: widget.primaryColor.withOpacity(0.1),
              shape: BoxShape.circle,
            ),
            child: Icon(Icons.payment_rounded, color: widget.primaryColor, size: 48),
          ),
          const SizedBox(height: 14),
          const Text(
            "Selesaikan pembayaran via QRIS, Virtual Account, atau E-Wallet. Status pesanan akan otomatis lunas setelah pembayaran diterima.",
            textAlign: TextAlign.center,
            style: TextStyle(color: Color(0xFF475569), fontSize: 13, height: 1.4),
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              SizedBox(
                width: 12,
                height: 12,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: widget.primaryColor,
                ),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  "Menunggu konfirmasi otomatis Midtrans...",
                  style: TextStyle(color: widget.primaryColor, fontSize: 11.5, fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
          if (_statusMessage != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFFFFFBEB),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFFDE68A)),
              ),
              child: Text(
                _statusMessage!,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Color(0xFFB45309), fontSize: 11.5, height: 1.35),
              ),
            ),
          ],
          const SizedBox(height: 18),
          SizedBox(
            width: double.infinity,
            height: 46,
            child: ElevatedButton.icon(
              onPressed: _openPaymentLink,
              icon: const Icon(Icons.open_in_new_rounded, color: Colors.white, size: 18),
              label: const Text("BAYAR SEKARANG", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14)),
              style: ElevatedButton.styleFrom(
                backgroundColor: widget.primaryColor,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                elevation: 0,
              ),
            ),
          ),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            height: 44,
            child: OutlinedButton.icon(
              onPressed: _isChecking ? null : () => _checkStatus(isManual: true),
              icon: _isChecking
                  ? SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2, color: widget.primaryColor),
                    )
                  : Icon(Icons.refresh_rounded, color: widget.primaryColor, size: 18),
              label: Text(
                _isChecking ? "MEMERIKSA..." : "CEK STATUS PEMBAYARAN",
                style: TextStyle(color: widget.primaryColor, fontWeight: FontWeight.bold, fontSize: 13),
              ),
              style: OutlinedButton.styleFrom(
                side: BorderSide(color: widget.primaryColor.withOpacity(0.4)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
        ],
      ),
      actions: [
        Center(
          child: TextButton(
            onPressed: widget.onFinished,
            child: const Text(
              "Tutup / Bayar Nanti",
              style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
            ),
          ),
        ),
      ],
    );
  }
}
