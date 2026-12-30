import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:carousel_slider/carousel_slider.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../providers/product_provider.dart';
import '../models/product.dart';
import '../providers/cart_provider.dart';
import '../providers/branch_provider.dart';
import '../providers/order_provider.dart';
import 'product_detail_screen.dart';
import 'cart_screen.dart';
import 'order_history_screen.dart';
import 'wallet_screen.dart';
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
  int _selectedCategoryId = 0; // 0 for "All"
  int _currentIndex = 0;
  final ScrollController _categoryScrollController = ScrollController();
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
    _categoryScrollController.dispose();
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
    final secondaryColor = brandingProvider.secondaryColor;

    final List<Widget> pages = [
      _buildHomeContent(),
      _buildMenuContent(),
      ProfileScreen(),
    ];

    return Scaffold(
      body: Container(
        width: double.infinity,
        height: double.infinity,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            colors: [
              Color(0xFF1E293B), // Slate 800
              Color(0xFF0F172A), // Slate 900
              Color(0xFF020617), // Slate 950
            ],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
        ),
        child: Scaffold(
          backgroundColor: Colors.transparent,
          appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.storefront_outlined, color: Colors.white, size: 24),
          onPressed: () => _showSwitchBrandDialog(context, brandingProvider),
        ),
        title: GestureDetector(
          onTap: () => _showBranchPicker(context, Provider.of<BranchProvider>(context, listen: false)),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (brandingProvider.fullLogoUrl != null && brandingProvider.fullLogoUrl!.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(right: 12.0),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.network(
                      brandingProvider.fullLogoUrl!, 
                      height: 35, 
                      width: 35, 
                      fit: BoxFit.contain,
                      errorBuilder: (context, error, stackTrace) => Container(
                        height: 35,
                        width: 35,
                        decoration: BoxDecoration(
                          color: Colors.white.withOpacity(0.1),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Icon(Icons.storefront, color: primaryColor, size: 20),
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
                            Provider.of<BranchProvider>(context).selectedBranch?.name ?? "Select Branch", 
                            style: GoogleFonts.outfit(
                              fontWeight: FontWeight.bold, 
                              fontSize: 16, 
                              color: Colors.white,
                            ),
                            overflow: TextOverflow.ellipsis,
                            maxLines: 1,
                          ),
                        ),
                        Icon(Icons.keyboard_arrow_down_rounded, color: primaryColor, size: 20),
                      ],
                    ),
                    Text(
                      _customerGreeting, 
                      style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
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
                    icon: Icon(Icons.receipt_long_rounded, color: Colors.white),
                    tooltip: "Riwayat Pesanan",
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (context) => OrderHistoryScreen())),
                  ),
                  if (activeCount > 0)
                    Positioned(
                      right: 8,
                      top: 8,
                      child: Container(
                        padding: EdgeInsets.all(2),
                        decoration: BoxDecoration(color: Colors.greenAccent.shade700, borderRadius: BorderRadius.circular(10)),
                        constraints: BoxConstraints(minWidth: 16, minHeight: 16),
                        child: Text(
                          "$activeCount",
                          style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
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
                icon: Icon(Icons.shopping_cart_outlined, color: Colors.white),
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (context) => CartScreen())),
              ),
              if (cartProvider.itemCount > 0)
                Positioned(right: 8, top: 8, child: Container(padding: EdgeInsets.all(2), decoration: BoxDecoration(color: Colors.redAccent, borderRadius: BorderRadius.circular(10)), constraints: BoxConstraints(minWidth: 16, minHeight: 16), child: Text("${cartProvider.itemCount}", style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold), textAlign: TextAlign.center))),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(right: 15.0),
            child: GestureDetector(
              onTap: () => setState(() => _currentIndex = 2),
              child: CircleAvatar(backgroundColor: primaryColor.withOpacity(0.2), child: Icon(Icons.person_outline, color: primaryColor, size: 20)),
            ),
          )
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: 800),
          child: pages[_currentIndex],
        ),
      ),
      bottomNavigationBar: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Flexible(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: 800),
              child: BottomNavigationBar(
                currentIndex: _currentIndex,
                onTap: (index) => setState(() => _currentIndex = index),
                backgroundColor: Color(0xFF1E293B),
                selectedItemColor: primaryColor,
                unselectedItemColor: Color(0xFF94A3B8),
                type: BottomNavigationBarType.fixed,
                items: [
                  BottomNavigationBarItem(icon: Icon(Icons.home_filled), label: "Home"),
                  BottomNavigationBarItem(icon: Icon(Icons.restaurant_menu_rounded), label: "Menu"),
                  BottomNavigationBarItem(icon: Icon(Icons.person_outline_rounded), label: "Profile"),
                ],
              ),
            ),
          ),
        ],
      ),
      ),
      ),
    );
  }

  Widget _buildHomeContent() {
    final brandingProvider = Provider.of<BrandingProvider>(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!brandingProvider.isStoreOpen)
            Container(
              width: double.infinity,
              margin: EdgeInsets.only(bottom: 20),
              padding: EdgeInsets.all(15),
              decoration: BoxDecoration(
                color: Colors.redAccent.withOpacity(0.1),
                border: Border.all(color: Colors.redAccent.withOpacity(0.3)),
                borderRadius: BorderRadius.circular(15),
              ),
              child: Row(
                children: [
                  Icon(Icons.info_outline, color: Colors.redAccent),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      "Mohon Maaf, Toko Sedang Tutup. Pemesanan sementara tidak tersedia.",
                      style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ),
                ],
              ),
            ),
          if (brandingProvider.banners.isNotEmpty) ...[
            CarouselSlider(
              options: CarouselOptions(
                height: 180.0,
                autoPlay: true,
                enlargeCenterPage: true,
                aspectRatio: 21 / 9,
                viewportFraction: 0.95,
              ),
              items: brandingProvider.banners.map((banner) => Container(
                width: double.infinity,
                decoration: BoxDecoration(borderRadius: BorderRadius.circular(20)),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(20),
                  child: Image.network(banner.imageUrl.startsWith('http') ? banner.imageUrl : '${ApiService.baseUrl.replaceAll('/api', '')}${banner.imageUrl}', fit: BoxFit.cover, errorBuilder: (c, e, s) => Center(child: Icon(Icons.broken_image, color: Colors.white24))),
                ),
              )).toList(),
            ),
          ],
          if (brandingProvider.vouchers.isNotEmpty) ...[
            SizedBox(height: 30),
            Text("Voucher Untukmu", style: GoogleFonts.outfit(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),
            SizedBox(height: 15),
            Container(
              height: 100,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: brandingProvider.vouchers.length,
                itemBuilder: (context, index) {
                  final v = brandingProvider.vouchers[index];
                  String title = v.discountType == 'PERCENTAGE' ? "${v.discountValue.toInt()}% OFF" : CurrencyFormat.convertToIdr(v.discountValue, 0);
                  return GestureDetector(
                    onTap: () => _confirmClaimVoucher(context, v),
                    child: _buildVoucherCard(title, "Min. belanja ${CurrencyFormat.convertToIdr(v.minPurchase, 0)}", index % 2 == 0 ? Colors.orangeAccent : Colors.blueAccent)
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildMenuContent() {
    final productProvider = Provider.of<ProductProvider>(context);
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final filteredProducts = _selectedCategoryId == 0 ? productProvider.products : productProvider.products.where((p) => p.categoryId == _selectedCategoryId).toList();

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20.0),
      child: Column(
        children: [
          Container(
            padding: EdgeInsets.symmetric(horizontal: 15),
            decoration: BoxDecoration(color: Colors.white.withOpacity(0.05), borderRadius: BorderRadius.circular(15), border: Border.all(color: Colors.white.withOpacity(0.1))),
            child: TextField(style: TextStyle(color: Colors.white), decoration: InputDecoration(hintText: "Cari kopi favoritmu...", hintStyle: TextStyle(color: Color(0xFF94A3B8), fontSize: 14), border: InputBorder.none, icon: Icon(Icons.search, color: Color(0xFF94A3B8)))),
          ),
          SizedBox(height: 20),
          LayoutBuilder(
            builder: (context, constraints) {
              final bool showNavButtons = constraints.maxWidth > 500;
              return Row(
                children: [
                  if (showNavButtons)
                    IconButton(
                      icon: const Icon(Icons.chevron_left_rounded, color: Colors.white70, size: 28),
                      tooltip: "Geser ke kiri",
                      onPressed: () {
                        if (_categoryScrollController.hasClients) {
                          _categoryScrollController.animateTo(
                            (_categoryScrollController.offset - 250).clamp(0.0, _categoryScrollController.position.maxScrollExtent),
                            duration: const Duration(milliseconds: 300),
                            curve: Curves.easeOut,
                          );
                        }
                      },
                    ),
                  Expanded(
                    child: Listener(
                      onPointerSignal: (pointerSignal) {
                        if (pointerSignal is PointerScrollEvent && _categoryScrollController.hasClients) {
                          final double delta = pointerSignal.scrollDelta.dy != 0
                              ? pointerSignal.scrollDelta.dy
                              : pointerSignal.scrollDelta.dx;
                          final double target = _categoryScrollController.offset + delta;
                          final double max = _categoryScrollController.position.maxScrollExtent;
                          final double min = _categoryScrollController.position.minScrollExtent;
                          _categoryScrollController.jumpTo(target.clamp(min, max));
                        }
                      },
                      child: SingleChildScrollView(
                        controller: _categoryScrollController,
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
                      icon: const Icon(Icons.chevron_right_rounded, color: Colors.white70, size: 28),
                      tooltip: "Geser ke kanan",
                      onPressed: () {
                        if (_categoryScrollController.hasClients) {
                          _categoryScrollController.animateTo(
                            (_categoryScrollController.offset + 250).clamp(0.0, _categoryScrollController.position.maxScrollExtent),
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
          SizedBox(height: 20),
          productProvider.isLoading 
            ? Center(child: CircularProgressIndicator(color: brandingProvider.primaryColor)) 
            : (filteredProducts.isEmpty 
                ? Center(child: Text("Produk tidak ditemukan", style: TextStyle(color: Color(0xFF94A3B8)))) 
                : GridView.builder(
                    shrinkWrap: true,
                    physics: NeverScrollableScrollPhysics(),
                    gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 250, childAspectRatio: 0.75, crossAxisSpacing: 15, mainAxisSpacing: 15), 
                    itemCount: filteredProducts.length, 
                    itemBuilder: (context, index) => _buildProductCard(filteredProducts[index])
                  )),
        ],
      ),
    );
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
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
          decoration: BoxDecoration(
            color: isSelected ? primaryColor : Colors.white.withOpacity(0.05),
            borderRadius: BorderRadius.circular(25),
            border: Border.all(color: isSelected ? primaryColor : Colors.white.withOpacity(0.1)),
          ),
          child: Text(
            label,
            style: TextStyle(
              color: isSelected ? Colors.white : const Color(0xFF94A3B8),
              fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildProductCard(Product product) {
    final primaryColor = Provider.of<BrandingProvider>(context).primaryColor;
    return GestureDetector(
      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (context) => ProductDetailScreen(product: product))),
      child: Container(
        decoration: BoxDecoration(color: Colors.white.withOpacity(0.05), borderRadius: BorderRadius.circular(20), border: Border.all(color: Colors.white.withOpacity(0.1))),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Container(
                width: double.infinity,
                decoration: BoxDecoration(borderRadius: BorderRadius.vertical(top: Radius.circular(20)), color: Colors.white.withOpacity(0.02)),
                child: product.imageUrl != null 
                  ? ClipRRect(
                      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
                      child: Image.network(
                        product.imageUrl!,
                        fit: BoxFit.cover,
                        loadingBuilder: (context, child, loadingProgress) {
                          if (loadingProgress == null) return child;
                          return Center(child: CircularProgressIndicator(strokeWidth: 2, color: primaryColor.withOpacity(0.3)));
                        },
                        errorBuilder: (context, error, stackTrace) => Icon(Icons.broken_image_outlined, color: Colors.white10),
                      ),
                    ) 
                  : Center(child: Icon(Icons.restaurant_rounded, size: 30, color: primaryColor.withOpacity(0.3))),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(12.0),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(product.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 13)),
                Text(product.categoryName ?? "General", style: TextStyle(color: Color(0xFF94A3B8), fontSize: 10)),
                SizedBox(height: 6),
                Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(CurrencyFormat.convertToIdr(product.price, 0), style: GoogleFonts.outfit(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 14)))),
                  GestureDetector(
                    onTap: (!product.trackStock || product.stock > 0) ? () {
                      Provider.of<CartProvider>(context, listen: false).addItem(product);
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text("${product.name} added!"), duration: Duration(seconds: 1)));
                    } : null,
                    child: Container(padding: EdgeInsets.all(4), decoration: BoxDecoration(color: (!product.trackStock || product.stock > 0) ? primaryColor : Color(0xFF334155), borderRadius: BorderRadius.circular(8)), child: Icon((!product.trackStock || product.stock > 0) ? Icons.add : Icons.block_flipped, color: Colors.white, size: 18)),
                  )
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
    showModalBottomSheet(context: context, backgroundColor: brandingProvider.secondaryColor, shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(25))), builder: (context) => Container(padding: EdgeInsets.all(25), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text("Select Outlet", style: GoogleFonts.outfit(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)), IconButton(onPressed: () async { await branchProvider.findNearestBranch(); if (mounted) { Provider.of<ProductProvider>(context, listen: false).loadData(branchId: branchProvider.selectedBranch?.id); Navigator.pop(context); }}, icon: Icon(Icons.my_location_rounded, color: primaryColor))]), SizedBox(height: 20), Flexible(child: ListView.builder(shrinkWrap: true, itemCount: branchProvider.branches.length, itemBuilder: (context, index) { final branch = branchProvider.branches[index]; bool isSelected = branchProvider.selectedBranch?.id == branch.id; return ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.store_rounded, color: isSelected ? primaryColor : Color(0xFF94A3B8)), title: Text(branch.name, style: TextStyle(color: isSelected ? Colors.white : Color(0xFF94A3B8), fontWeight: isSelected ? FontWeight.bold : FontWeight.normal)), trailing: isSelected ? Icon(Icons.check_circle, color: primaryColor) : null, onTap: () { branchProvider.selectBranch(branch); Provider.of<ProductProvider>(context, listen: false).loadData(branchId: branch.id); Navigator.pop(context); }); }))])));
  }

  void _showSwitchBrandDialog(BuildContext context, BrandingProvider brandingProvider) {
    showDialog(context: context, builder: (context) => AlertDialog(backgroundColor: Color(0xFF1E293B), title: Text("Switch Brand?", style: GoogleFonts.outfit(color: Colors.white)), content: Text("This will clear your current selection and return to the brand discovery ecosystem.", style: TextStyle(color: Color(0xFF94A3B8))), actions: [TextButton(onPressed: () => Navigator.pop(context), child: Text("Cancel", style: TextStyle(color: Color(0xFF94A3B8)))), ElevatedButton(onPressed: () { brandingProvider.clearMerchant(); Navigator.pop(context); Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (context) => MerchantSelectionScreen())); }, style: ElevatedButton.styleFrom(backgroundColor: Colors.redAccent), child: Text("Switch", style: TextStyle(color: Colors.white)))]));
  }

  void _confirmClaimVoucher(BuildContext context, model.Voucher voucher) async {
    final token = await ApiService.getToken();
    if (!context.mounted) return;

    if (token == null || token.isEmpty) {
      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          backgroundColor: Color(0xFF1E293B),
          title: Text("Perlu Masuk Akun", style: GoogleFonts.outfit(color: Colors.white)),
          content: Text("Silakan masuk atau daftar akun terlebih dahulu untuk mengklaim voucher promo ini.", style: TextStyle(color: Color(0xFF94A3B8))),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context), child: Text("Batal", style: TextStyle(color: Color(0xFF94A3B8)))),
            ElevatedButton(
              onPressed: () {
                Navigator.pop(context);
                Navigator.push(context, MaterialPageRoute(builder: (context) => LoginScreen()));
              },
              style: ElevatedButton.styleFrom(backgroundColor: Provider.of<BrandingProvider>(context, listen: false).primaryColor),
              child: Text("Masuk", style: TextStyle(color: Colors.white)),
            )
          ],
        ),
      );
      return;
    }

    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Color(0xFF1E293B),
        title: Text("Klaim Voucher?", style: GoogleFonts.outfit(color: Colors.white)),
        content: Text("Voucher ini akan disimpan ke akun Anda dan bisa digunakan saat checkout.", style: TextStyle(color: Color(0xFF94A3B8))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text("Batal", style: TextStyle(color: Color(0xFF94A3B8)))),
          ElevatedButton(
            onPressed: () async {
              Navigator.pop(context);
              final success = await ApiService.claimVoucher(voucher.id);
              if (!context.mounted) return;
              if (success) {
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(backgroundColor: Colors.green, content: Text("Voucher berhasil diklaim! Cek di profil Anda.")));
              } else {
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(backgroundColor: Colors.redAccent, content: Text("Gagal mengklaim voucher (mungkin sudah pernah diklaim atau sudah habis).")));
              }
            },
            style: ElevatedButton.styleFrom(backgroundColor: Provider.of<BrandingProvider>(context, listen: false).primaryColor),
            child: Text("Klaim Sekarang", style: TextStyle(color: Colors.white)),
          )
        ],
      ),
    );
  }
}
