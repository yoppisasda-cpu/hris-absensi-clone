import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:carousel_slider/carousel_slider.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import '../providers/product_provider.dart';
import '../models/product.dart';
import '../providers/cart_provider.dart';
import '../providers/branch_provider.dart';
import '../providers/order_provider.dart';
import 'product_detail_screen.dart';
import 'cart_screen.dart';
import 'order_history_screen.dart';
import 'profile_screen.dart';
import 'merchant_selection_screen.dart';
import 'login_screen.dart';
import '../providers/branding_provider.dart';
import 'package:flutter/gestures.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/api_service.dart';
import '../models/voucher.dart' as model;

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

class HomeScreen extends StatefulWidget {
  @override
  _HomeScreenState createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _selectedCategoryId = 0; // 0 for "Semua"
  int _currentIndex = 0;
  final ScrollController _homeCategoryScrollController = ScrollController();
  final ScrollController _menuCategoryScrollController = ScrollController();
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = "";
  String _customerGreeting = "Selamat Datang!";

  Future<void> _loadCustomerGreeting() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final name = prefs.getString('userName');
      if (name != null && name.trim().isNotEmpty && !name.toLowerCase().contains('coffee lover')) {
        if (mounted) {
          setState(() {
            _customerGreeting = "Hi, ${name.trim()}!";
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _customerGreeting = "Selamat Datang!";
          });
        }
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _homeCategoryScrollController.dispose();
    _menuCategoryScrollController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _loadCustomerGreeting();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final brandingProvider = Provider.of<BrandingProvider>(context, listen: false);
      final branchProvider = Provider.of<BranchProvider>(context, listen: false);
      final productProvider = Provider.of<ProductProvider>(context, listen: false);
      Provider.of<OrderProvider>(context, listen: false).loadLocalGuestOrders(
        companyId: brandingProvider.selectedMerchantId,
      );
      
      if (productProvider.selectedCompanyId == null && brandingProvider.selectedMerchantId != null) {
        productProvider.setCompany(brandingProvider.selectedMerchantId!);
      }
      
      await branchProvider.loadBranches(companyId: productProvider.selectedCompanyId);
      
      if (branchProvider.branches.isNotEmpty) {
        try {
          await branchProvider.findNearestBranch().timeout(Duration(seconds: 3));
        } catch (e) {
          print("Location request timed out or failed: $e");
        }
      }
      
      if (mounted) {
        productProvider.loadData(branchId: branchProvider.selectedBranch?.id);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final cartProvider = Provider.of<CartProvider>(context);
    final primaryColor = brandingProvider.primaryColor;
    final bool isQrTableMode =
        cartProvider.tableNumber != null && cartProvider.tableNumber!.trim().isNotEmpty;

    Widget buildActivePage() {
      switch (_currentIndex) {
        case 0:
          return _buildHomeContent();
        case 1:
          return _buildMenuContent();
        default:
          return ProfileScreen();
      }
    }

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
        automaticallyImplyLeading: false,
        leading: isQrTableMode
            ? null
            : IconButton(
                icon: const Icon(Icons.storefront_outlined, color: Color(0xFF0F172A), size: 23),
                tooltip: "Ganti Toko",
                onPressed: () => _showSwitchBrandDialog(context, brandingProvider),
              ),
        titleSpacing: isQrTableMode ? 16 : 0,
        title: GestureDetector(
          onTap: () => _showBranchPicker(context, Provider.of<BranchProvider>(context, listen: false)),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (brandingProvider.fullLogoUrl != null && brandingProvider.fullLogoUrl!.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(right: 10.0),
                  child: Container(
                    height: 36,
                    width: 36,
                    decoration: BoxDecoration(
                      color: const Color(0xFFF1F5F9),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(9),
                      child: Image.network(
                        brandingProvider.fullLogoUrl!,
                        height: 36,
                        width: 36,
                        fit: BoxFit.contain,
                        errorBuilder: (context, error, stackTrace) => Icon(Icons.storefront, color: primaryColor, size: 20),
                      ),
                    ),
                  ),
                ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Flexible(
                          child: Text(
                            Provider.of<BranchProvider>(context).selectedBranch?.name ?? "Pilih Outlet",
                            style: GoogleFonts.outfit(
                              fontWeight: FontWeight.bold,
                              fontSize: 15,
                              color: const Color(0xFF0F172A),
                            ),
                            overflow: TextOverflow.ellipsis,
                            maxLines: 1,
                          ),
                        ),
                        Icon(Icons.keyboard_arrow_down_rounded, color: primaryColor, size: 20),
                      ],
                    ),
                    Text(
                      isQrTableMode ? "Meja ${cartProvider.tableNumber} • $_customerGreeting" : _customerGreeting,
                      style: const TextStyle(color: Color(0xFF64748B), fontSize: 11.5),
                      overflow: TextOverflow.ellipsis,
                      maxLines: 1,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        actions: [
          Consumer<OrderProvider>(
            builder: (context, orderProvider, _) {
              final activeCount = orderProvider.activeOrderCountFor(brandingProvider.selectedMerchantId);
              return Stack(
                alignment: Alignment.center,
                children: [
                  IconButton(
                    icon: const Icon(Icons.receipt_long_rounded, color: Color(0xFF334155)),
                    tooltip: "Riwayat Pesanan",
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (context) => OrderHistoryScreen())),
                  ),
                  if (activeCount > 0)
                    Positioned(
                      right: 8,
                      top: 8,
                      child: Container(
                        padding: const EdgeInsets.all(2),
                        decoration: BoxDecoration(color: const Color(0xFF10B981), borderRadius: BorderRadius.circular(10)),
                        constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
                        child: Text(
                          "$activeCount",
                          style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
          Stack(
            alignment: Alignment.center,
            children: [
              IconButton(
                icon: const Icon(Icons.shopping_cart_outlined, color: Color(0xFF334155)),
                tooltip: "Keranjang",
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (context) => CartScreen())),
              ),
              if (cartProvider.totalQuantity > 0)
                Positioned(
                  right: 8,
                  top: 8,
                  child: Container(
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(color: const Color(0xFFEF4444), borderRadius: BorderRadius.circular(10)),
                    constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
                    child: Text(
                      "${cartProvider.totalQuantity}",
                      style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(right: 14.0),
            child: GestureDetector(
              onTap: () => setState(() => _currentIndex = 2),
              child: CircleAvatar(
                radius: 17,
                backgroundColor: primaryColor.withOpacity(0.12),
                child: Icon(Icons.person_outline, color: primaryColor, size: 19),
              ),
            ),
          )
        ],
      ),
      body: Stack(
        children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 800),
              child: buildActivePage(),
            ),
          ),
          if (_currentIndex != 2 &&
              cartProvider.totalQuantity > 0 &&
              MediaQuery.of(context).viewInsets.bottom == 0)
            Positioned(
              left: 0,
              right: 0,
              bottom: 12,
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 800),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16.0),
                    child: _buildFloatingCartBar(cartProvider, primaryColor),
                  ),
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          color: Colors.white,
          border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
          boxShadow: [
            BoxShadow(color: Color(0x0A000000), blurRadius: 12, offset: Offset(0, -4)),
          ],
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Flexible(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 800),
                child: BottomNavigationBar(
                  currentIndex: _currentIndex,
                  onTap: (index) => setState(() => _currentIndex = index),
                  backgroundColor: Colors.white,
                  elevation: 0,
                  selectedItemColor: primaryColor,
                  unselectedItemColor: const Color(0xFF64748B),
                  selectedLabelStyle: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 12),
                  unselectedLabelStyle: GoogleFonts.outfit(fontWeight: FontWeight.w500, fontSize: 12),
                  type: BottomNavigationBarType.fixed,
                  items: const [
                    BottomNavigationBarItem(icon: Icon(Icons.home_filled), label: "Beranda"),
                    BottomNavigationBarItem(icon: Icon(Icons.restaurant_menu_rounded), label: "Menu"),
                    BottomNavigationBarItem(icon: Icon(Icons.person_outline_rounded), label: "Profil"),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFloatingCartBar(CartProvider cartProvider, Color primaryColor) {
    final totalQty = cartProvider.totalQuantity;
    final totalPrice = cartProvider.totalAmount;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (context) => CartScreen())),
        borderRadius: BorderRadius.circular(18),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: primaryColor,
            borderRadius: BorderRadius.circular(18),
            boxShadow: [
              BoxShadow(
                color: primaryColor.withOpacity(0.4),
                blurRadius: 18,
                offset: const Offset(0, 6),
              ),
            ],
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.shopping_bag_outlined, color: Colors.white, size: 15),
                    const SizedBox(width: 5),
                    Text(
                      "$totalQty Item",
                      style: GoogleFonts.outfit(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    CurrencyFormat.convertToIdr(totalPrice, 0),
                    style: GoogleFonts.outfit(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 15,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    "Keranjang",
                    style: GoogleFonts.outfit(
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(width: 4),
                  const Icon(Icons.arrow_forward_rounded, color: Colors.white, size: 17),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHomeContent() {
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final cartProvider = Provider.of<CartProvider>(context);
    final primaryColor = brandingProvider.primaryColor;
    final bool isQrTableMode =
        cartProvider.tableNumber != null && cartProvider.tableNumber!.trim().isNotEmpty;

    return SingleChildScrollView(
      key: const ValueKey('home_tab_scroll'),
      padding: EdgeInsets.fromLTRB(20, 14, 20, cartProvider.totalQuantity > 0 ? 96 : 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (brandingProvider.hasEmployeeSession)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 14),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
              decoration: BoxDecoration(
                color: const Color(0xFFECFDF5),
                border: Border.all(color: const Color(0xFFA7F3D0)),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withOpacity(0.15),
                      borderRadius: BorderRadius.circular(9),
                    ),
                    child: const Icon(Icons.verified_user_rounded, color: Color(0xFF059669), size: 18),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          "Mode Karyawan Aktif • ${brandingProvider.employeeSessionName ?? 'Karyawan'}",
                          style: GoogleFonts.outfit(
                            color: const Color(0xFF065F46),
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        Text(
                          brandingProvider.vouchers.any((v) => v.isEmployeeVoucher)
                              ? "Diskon karyawan otomatis aktif di keranjang • Sisa ~${brandingProvider.employeeSessionRemainingMinutes} menit"
                              : "Terhubung dengan akun karyawan Aivola • Sisa ~${brandingProvider.employeeSessionRemainingMinutes} menit",
                          style: const TextStyle(color: Color(0xFF047857), fontSize: 11.5),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          if (isQrTableMode)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 14),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: primaryColor.withOpacity(0.08),
                border: Border.all(color: primaryColor.withOpacity(0.25)),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                children: [
                  Icon(Icons.table_restaurant_rounded, color: primaryColor, size: 18),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      "Pesan Mandiri • Meja ${cartProvider.tableNumber} (Dine-in)",
                      style: GoogleFonts.outfit(
                        color: const Color(0xFF0F172A),
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          if (!brandingProvider.isStoreOpen)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF2F2),
                border: Border.all(color: const Color(0xFFFECACA)),
                borderRadius: BorderRadius.circular(14),
              ),
              child: const Row(
                children: [
                  Icon(Icons.info_outline, color: Color(0xFFDC2626)),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      "Mohon Maaf, Toko Sedang Tutup. Pemesanan sementara tidak tersedia.",
                      style: TextStyle(color: Color(0xFFB91C1C), fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ),
                ],
              ),
            ),
          if (brandingProvider.banners.isNotEmpty) ...[
            CarouselSlider(
              options: CarouselOptions(
                height: 170.0,
                autoPlay: true,
                enlargeCenterPage: true,
                aspectRatio: 21 / 9,
                viewportFraction: 0.96,
              ),
              items: brandingProvider.banners.map((banner) => Container(
                width: double.infinity,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(18),
                  boxShadow: [
                    BoxShadow(color: Colors.black.withOpacity(0.08), blurRadius: 12, offset: const Offset(0, 4)),
                  ],
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(18),
                  child: Image.network(
                    banner.imageUrl.startsWith('http') ? banner.imageUrl : '${ApiService.baseUrl.replaceAll('/api', '')}${banner.imageUrl}',
                    fit: BoxFit.cover,
                    errorBuilder: (c, e, s) => Container(color: const Color(0xFFE2E8F0), child: const Center(child: Icon(Icons.broken_image, color: Color(0xFF94A3B8)))),
                  ),
                ),
              )).toList(),
            ),
            const SizedBox(height: 22),
          ],
          if (brandingProvider.vouchers.isNotEmpty) ...[
            Text("Voucher Untukmu", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 17, fontWeight: FontWeight.bold)),
            const SizedBox(height: 12),
            SizedBox(
              height: 92,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: brandingProvider.vouchers.length,
                itemBuilder: (context, index) {
                  final v = brandingProvider.vouchers[index];
                  String title = v.discountType == 'PERCENTAGE' ? "${v.discountValue.toInt()}% OFF" : CurrencyFormat.convertToIdr(v.discountValue, 0);
                  final subtitle = v.isEmployeeVoucher
                      ? (v.minPurchase > 0
                          ? "Khusus Karyawan • Min. ${CurrencyFormat.convertToIdr(v.minPurchase, 0)}"
                          : "Khusus Karyawan • Otomatis Aktif")
                      : "Min. belanja ${CurrencyFormat.convertToIdr(v.minPurchase, 0)}";
                  final cardColor = v.isEmployeeVoucher
                      ? const Color(0xFF059669)
                      : (index % 2 == 0 ? const Color(0xFFF97316) : const Color(0xFF2563EB));
                  return GestureDetector(
                    onTap: () => _confirmClaimVoucher(context, v),
                    child: _buildVoucherCard(title, subtitle, cardColor)
                  );
                },
              ),
            ),
            const SizedBox(height: 24),
          ],
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text("Menu Tersedia", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 18, fontWeight: FontWeight.bold)),
              if (!Provider.of<ProductProvider>(context).isLoading)
                Text(
                  "${_getFilteredProducts(Provider.of<ProductProvider>(context)).length} menu",
                  style: const TextStyle(color: Color(0xFF64748B), fontSize: 12, fontWeight: FontWeight.w500),
                ),
            ],
          ),
          const SizedBox(height: 12),
          ..._buildMenuCatalogWidgets(_homeCategoryScrollController),
        ],
      ),
    );
  }

  Widget _buildMenuContent() {
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final cartProvider = Provider.of<CartProvider>(context);
    return SingleChildScrollView(
      key: const ValueKey('menu_tab_scroll'),
      padding: EdgeInsets.fromLTRB(20, 16, 20, cartProvider.totalQuantity > 0 ? 96 : 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!brandingProvider.isStoreOpen)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF2F2),
                border: Border.all(color: const Color(0xFFFECACA)),
                borderRadius: BorderRadius.circular(14),
              ),
              child: const Row(
                children: [
                  Icon(Icons.info_outline, color: Color(0xFFDC2626)),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      "Mohon Maaf, Toko Sedang Tutup. Pemesanan sementara tidak tersedia.",
                      style: TextStyle(color: Color(0xFFB91C1C), fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ),
                ],
              ),
            ),
          ..._buildMenuCatalogWidgets(_menuCategoryScrollController),
        ],
      ),
    );
  }

  List<Product> _getFilteredProducts(ProductProvider productProvider) {
    final query = _searchQuery.trim().toLowerCase();
    return productProvider.products.where((p) {
      final matchesCategory = _selectedCategoryId == 0 || p.categoryId == _selectedCategoryId;
      if (!matchesCategory) return false;
      if (query.isEmpty) return true;
      return p.name.toLowerCase().contains(query) ||
          (p.categoryName ?? '').toLowerCase().contains(query) ||
          (p.description ?? '').toLowerCase().contains(query);
    }).toList();
  }

  List<Widget> _buildMenuCatalogWidgets(ScrollController catController) {
    final productProvider = Provider.of<ProductProvider>(context);
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final filteredProducts = _getFilteredProducts(productProvider);

    return [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: const Color(0xFFE2E8F0)),
          boxShadow: [
            BoxShadow(color: Colors.black.withOpacity(0.03), blurRadius: 8, offset: const Offset(0, 2)),
          ],
        ),
        child: TextField(
          controller: _searchController,
          onChanged: (val) => setState(() => _searchQuery = val),
          style: const TextStyle(color: Color(0xFF0F172A), fontSize: 14),
          decoration: InputDecoration(
            hintText: "Cari menu makanan atau minuman...",
            hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 14),
            border: InputBorder.none,
            icon: const Icon(Icons.search, color: Color(0xFF64748B)),
            suffixIcon: _searchQuery.isNotEmpty
                ? IconButton(
                    icon: const Icon(Icons.close_rounded, color: Color(0xFF64748B), size: 18),
                    tooltip: "Hapus pencarian",
                    onPressed: () {
                      _searchController.clear();
                      setState(() => _searchQuery = "");
                    },
                  )
                : null,
          ),
        ),
      ),
      const SizedBox(height: 16),
      LayoutBuilder(
        builder: (context, constraints) {
          final bool showNavButtons = constraints.maxWidth > 500;
          return Row(
            children: [
              if (showNavButtons)
                IconButton(
                  icon: const Icon(Icons.chevron_left_rounded, color: Color(0xFF475569), size: 28),
                  tooltip: "Geser ke kiri",
                  onPressed: () {
                    if (catController.hasClients) {
                      catController.animateTo(
                        (catController.offset - 250).clamp(0.0, catController.position.maxScrollExtent),
                        duration: const Duration(milliseconds: 300),
                        curve: Curves.easeOut,
                      );
                    }
                  },
                ),
              Expanded(
                child: Listener(
                  onPointerSignal: (pointerSignal) {
                    if (pointerSignal is PointerScrollEvent && catController.hasClients) {
                      final double delta = pointerSignal.scrollDelta.dy != 0
                          ? pointerSignal.scrollDelta.dy
                          : pointerSignal.scrollDelta.dx;
                      final double target = catController.offset + delta;
                      final double max = catController.position.maxScrollExtent;
                      final double min = catController.position.minScrollExtent;
                      catController.jumpTo(target.clamp(min, max));
                    }
                  },
                  child: SingleChildScrollView(
                    controller: catController,
                    scrollDirection: Axis.horizontal,
                    physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
                    child: Row(
                      children: [
                        _buildCategoryChip("Semua", 0),
                        ...productProvider.categories.map((cat) => _buildCategoryChip(cat.name, cat.id)),
                      ],
                    ),
                  ),
                ),
              ),
              if (showNavButtons)
                IconButton(
                  icon: const Icon(Icons.chevron_right_rounded, color: Color(0xFF475569), size: 28),
                  tooltip: "Geser ke kanan",
                  onPressed: () {
                    if (catController.hasClients) {
                      catController.animateTo(
                        (catController.offset + 250).clamp(0.0, catController.position.maxScrollExtent),
                        duration: const Duration(milliseconds: 300),
                        curve: Curves.easeOut,
                      );
                    }
                  },
                ),
            ],
          );
        },
      ),
      const SizedBox(height: 18),
      productProvider.isLoading
          ? Padding(
              padding: const EdgeInsets.symmetric(vertical: 40),
              child: Center(child: CircularProgressIndicator(color: brandingProvider.primaryColor)),
            )
          : (filteredProducts.isEmpty
              ? Padding(
                  padding: const EdgeInsets.symmetric(vertical: 40),
                  child: Center(
                    child: Column(
                      children: [
                        const Icon(Icons.search_off_rounded, color: Color(0xFF94A3B8), size: 42),
                        const SizedBox(height: 10),
                        Text(
                          _searchQuery.isNotEmpty
                              ? 'Menu "$_searchQuery" tidak ditemukan'
                              : "Menu belum tersedia di kategori ini",
                          style: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                )
              : GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 250,
                    childAspectRatio: 0.74,
                    crossAxisSpacing: 14,
                    mainAxisSpacing: 14,
                  ),
                  itemCount: filteredProducts.length,
                  itemBuilder: (context, index) => _buildProductCard(filteredProducts[index]),
                )),
    ];
  }

  Widget _buildCategoryChip(String label, int id) {
    bool isSelected = _selectedCategoryId == id;
    final primaryColor = Provider.of<BrandingProvider>(context).primaryColor;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      child: GestureDetector(
        onTap: () => setState(() => _selectedCategoryId = id),
        child: Container(
          margin: const EdgeInsets.only(right: 10),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 9),
          decoration: BoxDecoration(
            color: isSelected ? primaryColor : Colors.white,
            borderRadius: BorderRadius.circular(25),
            border: Border.all(color: isSelected ? primaryColor : const Color(0xFFE2E8F0)),
            boxShadow: isSelected
                ? [BoxShadow(color: primaryColor.withOpacity(0.25), blurRadius: 8, offset: const Offset(0, 3))]
                : [BoxShadow(color: Colors.black.withOpacity(0.02), blurRadius: 4, offset: const Offset(0, 1))],
          ),
          child: Text(
            label,
            style: TextStyle(
              color: isSelected ? Colors.white : const Color(0xFF475569),
              fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
              fontSize: 13,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildProductCard(Product product) {
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final cartProvider = Provider.of<CartProvider>(context);
    final primaryColor = brandingProvider.primaryColor;
    final bool isAvailable = !product.trackStock || product.stock > 0;
    final bool canOrder = brandingProvider.isStoreOpen && isAvailable;
    final bool hasCustomizations = product.customizations.isNotEmpty;
    final int qtyInCart = cartProvider.quantityForProduct(product.id);
    final bool reachedStockLimit = product.trackStock && qtyInCart >= product.stock;

    void handleQuickAdd() {
      if (!brandingProvider.isStoreOpen) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            const SnackBar(content: Text("Toko sedang tutup."), duration: Duration(seconds: 1)),
          );
        return;
      }
      if (!isAvailable) return;
      if (hasCustomizations) {
        Navigator.of(context).push(
          MaterialPageRoute(builder: (context) => ProductDetailScreen(product: product)),
        );
        return;
      }
      if (reachedStockLimit) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            const SnackBar(content: Text("Stok menu tidak mencukupi."), duration: Duration(seconds: 1)),
          );
        return;
      }
      cartProvider.addItem(product);
    }

    return GestureDetector(
      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (context) => ProductDetailScreen(product: product))),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: qtyInCart > 0 ? primaryColor : const Color(0xFFE2E8F0),
            width: qtyInCart > 0 ? 1.5 : 1,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.04),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Stack(
                children: [
                  Container(
                    width: double.infinity,
                    height: double.infinity,
                    decoration: const BoxDecoration(
                      borderRadius: BorderRadius.vertical(top: Radius.circular(17)),
                      color: Color(0xFFF1F5F9),
                    ),
                    child: product.imageUrl != null
                        ? ClipRRect(
                            borderRadius: const BorderRadius.vertical(top: Radius.circular(17)),
                            child: Image.network(
                              product.imageUrl!,
                              fit: BoxFit.cover,
                              loadingBuilder: (context, child, loadingProgress) {
                                if (loadingProgress == null) return child;
                                return Center(child: CircularProgressIndicator(strokeWidth: 2, color: primaryColor.withOpacity(0.4)));
                              },
                              errorBuilder: (context, error, stackTrace) => const Icon(Icons.broken_image_outlined, color: Color(0xFFCBD5E1)),
                            ),
                          )
                        : Center(child: Icon(Icons.restaurant_rounded, size: 32, color: primaryColor.withOpacity(0.35))),
                  ),
                  if (!isAvailable)
                    Positioned.fill(
                      child: Container(
                        decoration: BoxDecoration(
                          color: Colors.black.withOpacity(0.45),
                          borderRadius: const BorderRadius.vertical(top: Radius.circular(17)),
                        ),
                        child: Center(
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(
                              color: const Color(0xFFEF4444),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Text(
                              "HABIS",
                              style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold, letterSpacing: 1),
                            ),
                          ),
                        ),
                      ),
                    ),
                  if (hasCustomizations && isAvailable)
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: Colors.white.withOpacity(0.92),
                          borderRadius: BorderRadius.circular(8),
                          boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.08), blurRadius: 4)],
                        ),
                        child: Text(
                          "Varian",
                          style: TextStyle(color: primaryColor, fontSize: 9.5, fontWeight: FontWeight.bold),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(10.0),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                  product.name,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 13),
                ),
                const SizedBox(height: 2),
                Text(
                  product.categoryName ?? "Menu",
                  style: const TextStyle(color: Color(0xFF64748B), fontSize: 10.5),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 8),
                Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  Expanded(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        CurrencyFormat.convertToIdr(product.price, 0),
                        style: GoogleFonts.outfit(color: primaryColor, fontWeight: FontWeight.w800, fontSize: 14.5),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  if (qtyInCart > 0 && canOrder)
                    Container(
                      decoration: BoxDecoration(
                        color: primaryColor.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(9),
                        border: Border.all(color: primaryColor.withOpacity(0.35)),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          GestureDetector(
                            onTap: () => cartProvider.decrementItem(product.id),
                            child: Container(
                              padding: const EdgeInsets.all(3),
                              child: Icon(Icons.remove, color: primaryColor, size: 14),
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 5),
                            child: Text(
                              "$qtyInCart",
                              style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 12),
                            ),
                          ),
                          GestureDetector(
                            onTap: handleQuickAdd,
                            child: Container(
                              padding: const EdgeInsets.all(3),
                              decoration: BoxDecoration(
                                color: reachedStockLimit ? const Color(0xFFCBD5E1) : primaryColor,
                                borderRadius: BorderRadius.circular(7),
                              ),
                              child: const Icon(Icons.add, color: Colors.white, size: 14),
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    GestureDetector(
                      onTap: canOrder ? handleQuickAdd : null,
                      child: Container(
                        padding: const EdgeInsets.all(5),
                        decoration: BoxDecoration(
                          color: canOrder ? primaryColor : const Color(0xFFCBD5E1),
                          borderRadius: BorderRadius.circular(9),
                        ),
                        child: Icon(
                          canOrder ? Icons.add : Icons.block_flipped,
                          color: Colors.white,
                          size: 18,
                        ),
                      ),
                    ),
                ]),
              ]),
            )
          ],
        ),
      ),
    );
  }

  Widget _buildVoucherCard(String title, String desc, Color color) {
    return Container(
      width: 250,
      margin: EdgeInsets.only(right: 15),
      padding: EdgeInsets.all(15),
      decoration: BoxDecoration(gradient: LinearGradient(colors: [color, color.withOpacity(0.6)]), borderRadius: BorderRadius.circular(15)),
      child: Row(children: [
        Icon(Icons.confirmation_number_outlined, color: Colors.white, size: 40),
        SizedBox(width: 15),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
          Text(title, style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
          Text(desc, style: TextStyle(color: Colors.white.withOpacity(0.8), fontSize: 10)),
        ])),
      ]),
    );
  }



  void _showBranchPicker(BuildContext context, BranchProvider branchProvider) {
    final brandingProvider = Provider.of<BrandingProvider>(context, listen: false);
    final primaryColor = brandingProvider.primaryColor;
    showModalBottomSheet(context: context, backgroundColor: Colors.white, shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))), builder: (context) => Container(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text("Pilih Outlet", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 20, fontWeight: FontWeight.bold)), IconButton(onPressed: () async { await branchProvider.findNearestBranch(); if (mounted) { setState(() => _selectedCategoryId = 0); Provider.of<ProductProvider>(context, listen: false).loadData(branchId: branchProvider.selectedBranch?.id); Navigator.pop(context); }}, icon: Icon(Icons.my_location_rounded, color: primaryColor))]), const SizedBox(height: 16), Flexible(child: ListView.builder(shrinkWrap: true, itemCount: branchProvider.branches.length, itemBuilder: (context, index) { final branch = branchProvider.branches[index]; bool isSelected = branchProvider.selectedBranch?.id == branch.id; return ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.store_rounded, color: isSelected ? primaryColor : const Color(0xFF94A3B8)), title: Text(branch.name, style: TextStyle(color: isSelected ? const Color(0xFF0F172A) : const Color(0xFF475569), fontWeight: isSelected ? FontWeight.bold : FontWeight.normal)), trailing: isSelected ? Icon(Icons.check_circle, color: primaryColor) : null, onTap: () { branchProvider.selectBranch(branch); setState(() => _selectedCategoryId = 0); Provider.of<ProductProvider>(context, listen: false).loadData(branchId: branch.id); Navigator.pop(context); }); }))])));
  }

  void _showSwitchBrandDialog(BuildContext context, BrandingProvider brandingProvider) {
    showDialog(context: context, builder: (context) => AlertDialog(backgroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)), title: Text("Ganti Toko?", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontWeight: FontWeight.bold)), content: const Text("Pilihan toko saat ini akan diganti dan Anda akan kembali ke daftar toko.", style: TextStyle(color: Color(0xFF475569))), actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text("Batal", style: TextStyle(color: Color(0xFF64748B)))), ElevatedButton(onPressed: () { final cartProvider = Provider.of<CartProvider>(context, listen: false); cartProvider.clearCart(); cartProvider.tableNumber = null; brandingProvider.clearMerchant(); Navigator.pop(context); Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (context) => MerchantSelectionScreen())); }, style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFEF4444), elevation: 0), child: const Text("Ganti Toko", style: TextStyle(color: Colors.white)))]));
  }

  void _confirmClaimVoucher(BuildContext context, model.Voucher voucher) async {
    if (voucher.isEmployeeVoucher) {
      final cartProvider = Provider.of<CartProvider>(context, listen: false);
      if (cartProvider.subtotal >= voucher.minPurchase) {
        cartProvider.selectVoucher(voucher);
      }
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: const Color(0xFF059669),
          content: Text("Diskon karyawan ${voucher.code} otomatis aktif di keranjang belanja!"),
        ),
      );
      return;
    }

    final token = await ApiService.getToken();
    if (!context.mounted) return;

    if (token == null || token.isEmpty) {
      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          backgroundColor: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          title: Text("Perlu Masuk Akun", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontWeight: FontWeight.bold)),
          content: const Text("Silakan masuk atau daftar akun terlebih dahulu untuk mengklaim voucher promo ini.", style: TextStyle(color: Color(0xFF475569))),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context), child: const Text("Batal", style: TextStyle(color: Color(0xFF64748B)))),
            ElevatedButton(
              onPressed: () {
                Navigator.pop(context);
                Navigator.push(context, MaterialPageRoute(builder: (context) => LoginScreen()));
              },
              style: ElevatedButton.styleFrom(backgroundColor: Provider.of<BrandingProvider>(context, listen: false).primaryColor, elevation: 0),
              child: const Text("Masuk", style: TextStyle(color: Colors.white)),
            )
          ],
        ),
      );
      return;
    }

    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Text("Klaim Voucher?", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontWeight: FontWeight.bold)),
        content: const Text("Voucher ini akan disimpan ke akun Anda dan bisa digunakan saat checkout.", style: TextStyle(color: Color(0xFF475569))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("Batal", style: TextStyle(color: Color(0xFF64748B)))),
          ElevatedButton(
            onPressed: () async {
              Navigator.pop(context);
              final success = await ApiService.claimVoucher(voucher.id);
              if (!context.mounted) return;
              if (success) {
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(backgroundColor: Color(0xFF10B981), content: Text("Voucher berhasil diklaim! Cek di profil Anda.")));
              } else {
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(backgroundColor: Color(0xFFEF4444), content: Text("Gagal mengklaim voucher (mungkin sudah pernah diklaim atau sudah habis).")));
              }
            },
            style: ElevatedButton.styleFrom(backgroundColor: Provider.of<BrandingProvider>(context, listen: false).primaryColor, elevation: 0),
            child: const Text("Klaim Sekarang", style: TextStyle(color: Colors.white)),
          )
        ],
      ),
    );
  }
}
