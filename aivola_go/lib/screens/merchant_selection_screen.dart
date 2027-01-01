
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:geolocator/geolocator.dart';
import '../services/api_service.dart';
import '../models/merchant.dart';
import '../providers/branding_provider.dart';
import '../providers/cart_provider.dart';
import '../providers/product_provider.dart';
import 'home_screen.dart';
import 'login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class MerchantSelectionScreen extends StatefulWidget {
  @override
  _MerchantSelectionScreenState createState() => _MerchantSelectionScreenState();
}

class _MerchantSelectionScreenState extends State<MerchantSelectionScreen> {
  List<Merchant> _merchants = [];
  bool _isLoading = true;
  String _searchQuery = "";
  final TextEditingController _searchController = TextEditingController();
  bool _isSortingByDistance = false;
  String? _employeeSessionName;
  int _employeeRemainingMinutes = 0;

  @override
  void initState() {
    super.initState();
    _loadEmployeeSession();
    _fetchMerchants();
  }

  Future<void> _loadEmployeeSession() async {
    final empSession = await ApiService.getValidEmployeeSession();
    if (!mounted) return;
    if (empSession != null) {
      setState(() {
        _employeeSessionName = empSession['name']?.toString();
        _employeeRemainingMinutes = (empSession['remainingMinutes'] as num?)?.toInt() ?? 0;
      });
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<Merchant> get _filteredMerchants {
    List<Merchant> list = _merchants;
    if (_searchQuery.isNotEmpty) {
      list = list.where((m) => m.name.toLowerCase().contains(_searchQuery.toLowerCase())).toList();
    }
    
    if (_isSortingByDistance) {
      list.sort((a, b) => (a.distance ?? double.infinity).compareTo(b.distance ?? double.infinity));
    }
    
    return list;
  }

  Future<void> _findNearest() async {
    setState(() => _isLoading = true);
    try {
      // 1. Check Permissions
      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
        if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
          if (mounted) setState(() => _isLoading = false);
          return;
        }
      }
      if (permission == LocationPermission.deniedForever) {
        if (mounted) setState(() => _isLoading = false);
        return;
      }

      // 2. Get Position
      Position pos = await Geolocator.getCurrentPosition(desiredAccuracy: LocationAccuracy.high);

      // 3. Calculate Distances
      for (var merchant in _merchants) {
        double minDistance = double.infinity;
        for (var branch in merchant.branches) {
          if (branch.latitude != null && branch.longitude != null) {
            double d = Geolocator.distanceBetween(
              pos.latitude, pos.longitude, branch.latitude!, branch.longitude!
            ) / 1000; // to KM
            if (d < minDistance) minDistance = d;
          }
        }
        merchant.distance = minDistance == double.infinity ? null : minDistance;
      }

      setState(() {
        _isSortingByDistance = true;
        _isLoading = false;
      });
    } catch (e) {
      setState(() => _isLoading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text("Gagal mendeteksi lokasi: $e")));
    }
  }

  Future<void> _fetchMerchants() async {
    try {
      final response = await ApiService.get('/companies/public');
      if (response.statusCode == 200) {
        setState(() {
          _merchants = (response.data as List).map((m) => Merchant.fromJson(m)).toList();
          _isLoading = false;
        });
      }
    } catch (e) {
      setState(() => _isLoading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text("Gagal memuat daftar toko: $e"), backgroundColor: Colors.red),
      );
    }
  }

  void _selectMerchant(Merchant merchant) async {
    final brandingProvider = Provider.of<BrandingProvider>(context, listen: false);
    final productProvider = Provider.of<ProductProvider>(context, listen: false);
    final cartProvider = Provider.of<CartProvider>(context, listen: false);

    if (brandingProvider.selectedMerchantId != null && brandingProvider.selectedMerchantId != merchant.id) {
      cartProvider.clearCart();
      cartProvider.tableNumber = null;
    }

    // Update branding (await so selectedMerchantId is persisted before HomeScreen initializes)
    await brandingProvider.updateBranding(
      primaryHex: merchant.primaryColor ?? "#2563EB",
      secondaryHex: merchant.secondaryColor ?? "#1E293B",
      logoUrl: merchant.logoUrl,
      merchantId: merchant.id,
      merchantName: merchant.name,
      openTime: merchant.openTime,
      closeTime: merchant.closeTime,
      isOpenManual: merchant.isOpenManual,
      timezone: merchant.timezone,
      allowDineIn: merchant.allowDineIn,
      allowPickUp: merchant.allowPickUp,
      allowDelivery: merchant.allowDelivery,
      allowOnlineOrder: merchant.allowOnlineOrder,
      allowPreOrder: merchant.allowPreOrder,
    );

    // Scope products to this merchant
    productProvider.setCompany(merchant.id);

    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (context) => HomeScreen())
    );
  }

  Color _parseMerchantColor(String? hex) {
    if (hex == null || hex.isEmpty) return const Color(0xFF2563EB);
    try {
      final clean = hex.replaceFirst('#', '').trim();
      if (clean.length == 6) {
        return Color(int.parse('0xFF$clean'));
      }
      if (clean.length == 8) {
        return Color(int.parse('0x$clean'));
      }
    } catch (_) {}
    return const Color(0xFF2563EB);
  }

  void _logout() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.clear();
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (context) => LoginScreen()),
      (route) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    const primaryColor = Color(0xFF2563EB);

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 800),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "Aivola GO",
                            style: GoogleFonts.outfit(
                              fontSize: 26,
                              fontWeight: FontWeight.w800,
                              color: const Color(0xFF0F172A),
                            ),
                          ),
                          const Text(
                            "Pilih toko atau outlet favorit Anda",
                            style: TextStyle(color: Color(0xFF64748B), fontSize: 13.5),
                          ),
                        ],
                      ),
                      Container(
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFE2E8F0)),
                        ),
                        child: IconButton(
                          icon: const Icon(Icons.logout_rounded, color: Color(0xFF475569), size: 20),
                          onPressed: _logout,
                          tooltip: "Keluar",
                        ),
                      ),
                    ],
                  ),
                  if (_employeeSessionName != null) ...[
                    const SizedBox(height: 14),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFECFDF5),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: const Color(0xFFA7F3D0)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.verified_user_rounded, color: Color(0xFF059669), size: 18),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              "Mode Karyawan Aktif • $_employeeSessionName (Sisa ~$_employeeRemainingMinutes menit)",
                              style: const TextStyle(
                                color: Color(0xFF065F46),
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  // Search Bar & Location
                  Row(
                    children: [
                      Expanded(
                        child: Container(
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
                            style: const TextStyle(color: Color(0xFF0F172A), fontSize: 14),
                            onChanged: (value) {
                              setState(() {
                                _searchQuery = value;
                              });
                            },
                            decoration: InputDecoration(
                              hintText: "Cari nama toko atau brand...",
                              hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 14),
                              prefixIcon: const Icon(Icons.search, color: Color(0xFF64748B)),
                              border: InputBorder.none,
                              contentPadding: const EdgeInsets.symmetric(vertical: 14),
                              suffixIcon: _searchQuery.isNotEmpty
                                  ? IconButton(
                                      icon: const Icon(Icons.close_rounded, color: Color(0xFF64748B), size: 18),
                                      onPressed: () {
                                        _searchController.clear();
                                        setState(() => _searchQuery = "");
                                      },
                                    )
                                  : null,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Tooltip(
                        message: "Urutkan outlet terdekat",
                        child: GestureDetector(
                          onTap: _findNearest,
                          child: Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: _isSortingByDistance ? primaryColor : Colors.white,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: _isSortingByDistance ? primaryColor : const Color(0xFFE2E8F0)),
                              boxShadow: [
                                BoxShadow(color: Colors.black.withOpacity(0.03), blurRadius: 8, offset: const Offset(0, 2)),
                              ],
                            ),
                            child: Icon(
                              _isSortingByDistance ? Icons.my_location : Icons.location_on_outlined,
                              color: _isSortingByDistance ? Colors.white : const Color(0xFF334155),
                              size: 20,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 22),
                  _isLoading
                      ? const Expanded(child: Center(child: CircularProgressIndicator(color: primaryColor)))
                      : Expanded(
                          child: _filteredMerchants.isEmpty
                              ? Center(
                                  child: Column(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      const Icon(Icons.store_mall_directory_outlined, color: Color(0xFFCBD5E1), size: 64),
                                      const SizedBox(height: 12),
                                      Text(
                                        _searchQuery.isNotEmpty
                                            ? 'Toko "$_searchQuery" tidak ditemukan'
                                            : "Belum ada toko yang tersedia",
                                        style: const TextStyle(color: Color(0xFF64748B), fontSize: 14),
                                      ),
                                    ],
                                  ),
                                )
                              : GridView.builder(
                                  padding: const EdgeInsets.only(bottom: 20),
                                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                                    maxCrossAxisExtent: 230,
                                    crossAxisSpacing: 14,
                                    mainAxisSpacing: 14,
                                    childAspectRatio: 0.85,
                                  ),
                                  itemCount: _filteredMerchants.length,
                                  itemBuilder: (context, index) {
                                    final merchant = _filteredMerchants[index];
                                    final merchantColor = _parseMerchantColor(merchant.primaryColor);

                                    return Material(
                                      color: Colors.transparent,
                                      child: InkWell(
                                        onTap: () => _selectMerchant(merchant),
                                        borderRadius: BorderRadius.circular(20),
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
                                          decoration: BoxDecoration(
                                            color: Colors.white,
                                            borderRadius: BorderRadius.circular(20),
                                            border: Border.all(color: const Color(0xFFE2E8F0)),
                                            boxShadow: [
                                              BoxShadow(
                                                color: Colors.black.withOpacity(0.04),
                                                blurRadius: 12,
                                                offset: const Offset(0, 4),
                                              ),
                                            ],
                                          ),
                                          child: Column(
                                            mainAxisAlignment: MainAxisAlignment.center,
                                            children: [
                                              Container(
                                                width: 78,
                                                height: 78,
                                                padding: const EdgeInsets.all(6),
                                                decoration: BoxDecoration(
                                                  color: merchantColor.withOpacity(0.08),
                                                  shape: BoxShape.circle,
                                                  border: Border.all(color: merchantColor.withOpacity(0.22), width: 1.5),
                                                ),
                                                child: merchant.logoUrl != null && merchant.logoUrl!.isNotEmpty
                                                    ? ClipOval(
                                                        child: merchant.logoUrl!.startsWith('data:image')
                                                            ? Image.memory(
                                                                base64Decode(merchant.logoUrl!.split(',').last),
                                                                fit: BoxFit.contain,
                                                                errorBuilder: (c, e, s) => Icon(Icons.storefront_rounded, color: merchantColor, size: 36),
                                                              )
                                                            : Image.network(
                                                                ApiService.resolveUrl(merchant.logoUrl) ?? "",
                                                                fit: BoxFit.contain,
                                                                loadingBuilder: (context, child, loadingProgress) {
                                                                  if (loadingProgress == null) return child;
                                                                  return Center(
                                                                    child: SizedBox(
                                                                      width: 20,
                                                                      height: 20,
                                                                      child: CircularProgressIndicator(strokeWidth: 2, color: merchantColor),
                                                                    ),
                                                                  );
                                                                },
                                                                errorBuilder: (c, e, s) => Icon(Icons.storefront_rounded, color: merchantColor, size: 36),
                                                              ),
                                                      )
                                                    : Icon(Icons.storefront_rounded, color: merchantColor, size: 36),
                                              ),
                                              const SizedBox(height: 12),
                                              Text(
                                                merchant.name,
                                                textAlign: TextAlign.center,
                                                maxLines: 2,
                                                overflow: TextOverflow.ellipsis,
                                                style: GoogleFonts.outfit(
                                                  color: const Color(0xFF0F172A),
                                                  fontWeight: FontWeight.bold,
                                                  fontSize: 13.5,
                                                ),
                                              ),
                                              const SizedBox(height: 6),
                                              if (merchant.distance != null)
                                                Container(
                                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                                  decoration: BoxDecoration(
                                                    color: primaryColor.withOpacity(0.1),
                                                    borderRadius: BorderRadius.circular(10),
                                                  ),
                                                  child: Text(
                                                    "${merchant.distance!.toStringAsFixed(1)} km",
                                                    style: const TextStyle(
                                                      color: primaryColor,
                                                      fontSize: 10.5,
                                                      fontWeight: FontWeight.bold,
                                                    ),
                                                  ),
                                                )
                                              else
                                                Text(
                                                  merchant.branches.length > 1
                                                      ? "${merchant.branches.length} Outlet"
                                                      : "Buka Menu →",
                                                  style: TextStyle(
                                                    color: merchantColor,
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.w600,
                                                  ),
                                                ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    );
                                  },
                                ),
                        ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
