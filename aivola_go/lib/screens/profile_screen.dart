import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../providers/branding_provider.dart';
import '../services/api_service.dart';
import 'order_history_screen.dart';
import 'edit_profile_screen.dart';
import 'inbox_screen.dart';
import 'my_vouchers_screen.dart';
import 'point_history_screen.dart';
import 'address_screen.dart';
import 'security_screen.dart';
import 'help_center_screen.dart';
import 'about_screen.dart';
import 'payment_methods_screen.dart';

class ProfileScreen extends StatefulWidget {
  @override
  _ProfileScreenState createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  String _userName = "Pelanggan Setia";
  String _userEmail = "customer@aivola.id";
  String? _userAvatar;
  int _points = 0;
  int? _customerId;
  bool _isMember = false;

  @override
  void initState() {
    super.initState();
    _loadUserData();
  }

  Future<void> _loadUserData() async {
    final prefs = await SharedPreferences.getInstance();
    
    // Initial load from cache
    setState(() {
      final cachedName = prefs.getString('userName');
      _userName = (cachedName != null && cachedName.isNotEmpty && !cachedName.toLowerCase().contains('coffee lover'))
          ? cachedName
          : "Pelanggan Setia";
      _userEmail = prefs.getString('userEmail') ?? "customer@aivola.id"; 
      _userAvatar = prefs.getString('userAvatar');
      _points = prefs.getInt('userPoints') ?? 0;
      _customerId = prefs.getInt('customerId');
      _isMember = prefs.getBool('isMember') ?? false;
    });

    // Fetch latest from API (mendukung login pelanggan/user maupun sesi Hybrid Karyawan)
    try {
      final token = prefs.getString('token');
      final merchantId = prefs.getInt('selectedMerchantId');
      if (token != null && token.isNotEmpty) {
        final res = await ApiService.get(
          '/customers/me',
          headers: merchantId != null ? {'x-tenant-id': merchantId.toString()} : null,
        );
        if (res.statusCode == 200 && res.data != null) {
          final data = res.data;
          if (!mounted) return;
          setState(() {
            _userName = data['name'] ?? _userName;
            _userEmail = data['email'] ?? _userEmail;
            _points = ((data['points'] ?? 0) as num).toInt();
            _isMember = data['isMember'] ?? _isMember;
            _customerId = data['id'];
          });

          // Update cache
          await prefs.setString('userName', _userName);
          await prefs.setString('userEmail', _userEmail);
          await prefs.setInt('userPoints', _points);
          await prefs.setBool('isMember', _isMember);
          return;
        }
      }

      // Fallback untuk sesi Hybrid Karyawan (tanpa login manual di Aivola GO)
      final empSession = await ApiService.getValidEmployeeSession(forMerchantId: merchantId);
      if (empSession != null) {
        final liveEmpPts = await ApiService.fetchEmployeePoints(merchantId: merchantId);
        if (!mounted) return;
        setState(() {
          _userName = empSession['name']?.toString() ?? _userName;
          _points = liveEmpPts ?? prefs.getInt('emp_points') ?? _points;
          _isMember = true;
          _customerId = prefs.getInt('emp_customer_id') ?? _customerId;
        });
      }
    } catch (e) {
      print("Error fetching profile: $e");
    }
  }

  @override
  Widget build(BuildContext context) {
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final primaryColor = brandingProvider.primaryColor;

    return SingleChildScrollView(
      child: Column(
        children: [
          _buildHeader(primaryColor),
          _buildLoyaltyCard(primaryColor),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 10),
            child: Column(
              children: [
                _buildMenuSection("Aktivitas Saya", [
                  _buildMenuItem(Icons.shopping_bag_outlined, "Riwayat Pesanan", "Pantau semua pesanan Anda", () {
                    Navigator.push(context, MaterialPageRoute(builder: (context) => OrderHistoryScreen()));
                  }),
                  _buildMenuItem(Icons.inbox_outlined, "Kotak Masuk", "Pesan dan promo terbaru", () {
                    Navigator.push(context, MaterialPageRoute(builder: (context) => InboxScreen()));
                  }),
                ]),
                SizedBox(height: 25),
                _buildMenuSection("Pengaturan Akun", [
                  _buildMenuItem(Icons.person_outline_rounded, "Edit Profil", "Ubah nama, email, dan telepon", () async {
                    final updated = await Navigator.push(context, MaterialPageRoute(builder: (context) => EditProfileScreen()));
                    if (updated == true) _loadUserData();
                  }),
                  _buildMenuItem(Icons.location_on_outlined, "Alamat Saya", "Kelola alamat pengiriman", () {
                    Navigator.push(context, MaterialPageRoute(builder: (context) => AddressScreen()));
                  }),
                  _buildMenuItem(Icons.payment_rounded, "Metode Pembayaran", "Lihat opsi pembayaran tersedia", () {
                    Navigator.push(context, MaterialPageRoute(builder: (context) => PaymentMethodsScreen()));
                  }),
                  _buildMenuItem(Icons.lock_outline_rounded, "Keamanan & Password", "Ubah kata sandi akun", () {
                    Navigator.push(context, MaterialPageRoute(builder: (context) => SecurityScreen()));
                  }),
                ]),
                SizedBox(height: 25),
                _buildMenuSection("Dukungan", [
                  _buildMenuItem(Icons.help_outline_rounded, "Pusat Bantuan", "Tanya jawab dan bantuan", () {
                    Navigator.push(context, MaterialPageRoute(builder: (context) => HelpCenterScreen()));
                  }),
                  _buildMenuItem(Icons.info_outline_rounded, "Tentang Aivola GO", "Versi 1.0.7", () {
                    Navigator.push(context, MaterialPageRoute(builder: (context) => AboutScreen()));
                  }),
                ]),
                SizedBox(height: 40),
                _buildLogoutButton(context),
                SizedBox(height: 40),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHeader(Color primaryColor) {
    return Container(
      padding: const EdgeInsets.fromLTRB(24, 32, 24, 44),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
        border: Border(bottom: BorderSide(color: Color(0xFFE2E8F0))),
      ),
      child: Row(
        children: [
          Container(
            width: 68,
            height: 68,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: primaryColor, width: 2),
              image: DecorationImage(
                image: (_userAvatar != null && _userAvatar!.isNotEmpty)
                    ? CachedNetworkImageProvider(ApiService.resolveUrl(_userAvatar) ?? "")
                    : NetworkImage("https://ui-avatars.com/api/?name=$_userName&background=random") as ImageProvider,
                fit: BoxFit.cover,
              ),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_userName, style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 21, fontWeight: FontWeight.bold)),
                Text(_userEmail, style: const TextStyle(color: Color(0xFF64748B), fontSize: 13.5)),
              ],
            ),
          ),
          IconButton(
            icon: const Icon(Icons.settings_outlined, color: Color(0xFF334155)),
            onPressed: () async {
              final updated = await Navigator.push(context, MaterialPageRoute(builder: (context) => EditProfileScreen()));
              if (updated == true) _loadUserData();
            },
          )
        ],
      ),
    );
  }

  Widget _buildLoyaltyCard(Color primaryColor) {
    return Transform.translate(
      offset: Offset(0, -25),
      child: Container(
        margin: EdgeInsets.symmetric(horizontal: 20),
        padding: EdgeInsets.all(20),
        decoration: BoxDecoration(
          gradient: LinearGradient(
            colors: [primaryColor, primaryColor.withOpacity(0.8)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
          borderRadius: BorderRadius.circular(20),
          boxShadow: [
            BoxShadow(color: primaryColor.withOpacity(0.3), blurRadius: 15, offset: Offset(0, 8)),
          ],
        ),
        child: Column(
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text("Total Poin", style: TextStyle(color: Colors.white.withOpacity(0.8), fontSize: 12)),
                    SizedBox(height: 4),
                    Text("$_points Poin", style: GoogleFonts.outfit(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold)),
                  ],
                ),
                Container(
                  padding: EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(color: Colors.white.withOpacity(0.2), borderRadius: BorderRadius.circular(12)),
                  child: Row(
                    children: [
                      Icon(Icons.stars_rounded, color: Colors.white, size: 16),
                      SizedBox(width: 6),
                      Text(_isMember ? "Gold Member" : "Reguler Member", style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold)),
                    ],
                  ),
                )
              ],
            ),
            Divider(color: Colors.white.withOpacity(0.2), height: 30),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _buildLoyaltyAction(Icons.confirmation_number_outlined, "Voucher Saya", () {
                   Navigator.push(context, MaterialPageRoute(builder: (context) => MyVouchersScreen()));
                }),
                _buildLoyaltyAction(Icons.history_rounded, "Riwayat Poin", () {
                   Navigator.push(context, MaterialPageRoute(builder: (context) => PointHistoryScreen()));
                }),
                _buildLoyaltyAction(Icons.qr_code_2_rounded, "ID Member", () {
                   _showMemberIdQr(context, primaryColor);
                }),
              ],
            )
          ],
        ),
      ),
    );
  }

  Widget _buildLoyaltyAction(IconData icon, String label, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      child: Column(
        children: [
          Icon(icon, color: Colors.white.withOpacity(0.9), size: 22),
          SizedBox(height: 6),
          Text(label, style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w500)),
        ],
      ),
    );
  }

  Widget _buildMenuSection(String title, List<Widget> items) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 10),
        Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFE2E8F0)),
            boxShadow: [
              BoxShadow(color: Colors.black.withOpacity(0.03), blurRadius: 10, offset: const Offset(0, 3)),
            ],
          ),
          child: Column(children: items),
        ),
      ],
    );
  }

  Widget _buildMenuItem(IconData icon, String title, String subtitle, VoidCallback onTap) {
    return ListTile(
      onTap: onTap,
      contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(10)),
        child: Icon(icon, color: const Color(0xFF334155), size: 21),
      ),
      title: Text(title, style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w600, fontSize: 14)),
      subtitle: Text(subtitle, style: const TextStyle(color: Color(0xFF64748B), fontSize: 11.5)),
      trailing: const Icon(Icons.arrow_forward_ios_rounded, color: Color(0xFF94A3B8), size: 14),
    );
  }

  Widget _buildLogoutButton(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      child: TextButton(
        onPressed: () async {
          final prefs = await SharedPreferences.getInstance();
          await prefs.clear();
          Navigator.of(context).pushNamedAndRemoveUntil('/login', (route) => false);
        },
        style: TextButton.styleFrom(
          backgroundColor: const Color(0xFFFEF2F2),
          padding: const EdgeInsets.symmetric(vertical: 15),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: Color(0xFFFECACA))),
        ),
        child: const Text("Keluar Akun", style: TextStyle(color: Color(0xFFDC2626), fontWeight: FontWeight.bold)),
      ),
    );
  }

  void _showMemberIdQr(BuildContext context, Color primaryColor) {
    if (_customerId == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text("Profil Member belum lengkap.")));
      return;
    }

    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text("ID Member Anda", style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            const Text("Tunjukkan QR ini ke kasir", style: TextStyle(color: Color(0xFF64748B), fontSize: 13)),
            const SizedBox(height: 22),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: QrImageView(
                data: "AIVOLA_CUST_$_customerId",
                version: QrVersions.auto,
                size: 200.0,
                foregroundColor: const Color(0xFF0F172A),
              ),
            ),
            const SizedBox(height: 18),
            Text("#$_customerId", style: GoogleFonts.outfit(color: primaryColor, fontSize: 16, fontWeight: FontWeight.bold)),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("Tutup", style: TextStyle(color: Color(0xFF64748B)))),
        ],
      ),
    );
  }
}
