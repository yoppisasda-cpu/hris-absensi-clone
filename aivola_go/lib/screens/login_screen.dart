import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import '../providers/auth_provider.dart';
import 'merchant_selection_screen.dart';
import 'home_screen.dart';
import 'register_screen.dart';
import '../providers/branding_provider.dart';
import 'forgot_password_screen.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../providers/cart_provider.dart';
import '../services/api_service.dart';
// ignore: avoid_web_libraries_in_flutter
import 'package:universal_html/html.dart' as html show window;

class LoginScreen extends StatefulWidget {
  final Uri? initialUri;

  const LoginScreen({Key? key, this.initialUri}) : super(key: key);

  @override
  _LoginScreenState createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  @override
  void initState() {
    super.initState();
    // Use addPostFrameCallback to wait for the first frame and context availability
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _checkDeepLinkAndPersistence();
    });
  }

  bool _isProcessingDeepLink = true;

  Future<void> _checkDeepLinkAndPersistence() async {
    Map<String, String> queryParams = {};

    if (kIsWeb) {
      try {
        // Directly read window.location from the browser via dart:html
        final location = html.window.location;
        final search = location.search ?? '';
        final hash = location.hash ?? '';
        print('[DeepLink] search=$search hash=$hash');

        // Parse standard query string (e.g. ?tenant=1&table=2)
        if (search.isNotEmpty && search.length > 1) {
          final q = Uri.splitQueryString(search.substring(1));
          queryParams.addAll(q);
        }

        // Parse hash fragment (e.g. #/?tenant=1&table=2)
        if (hash.isNotEmpty && hash.contains('?')) {
          final hashQuery = hash.substring(hash.indexOf('?') + 1);
          final q = Uri.splitQueryString(hashQuery);
          queryParams.addAll(q);
        }
      } catch (e) {
        print('[DeepLink] dart:html error: $e');
      }
    }

    // Fallback: widget.initialUri passed from onGenerateRoute
    if (queryParams.isEmpty && widget.initialUri != null) {
      queryParams.addAll(widget.initialUri!.queryParameters);
    }

    print('[DeepLink] Final params = $queryParams');

    final tenantParam = queryParams['tenant'];
    final tableParam = queryParams['table'];
    final empTokenParam = queryParams['empToken'];

    final branding = Provider.of<BrandingProvider>(context, listen: false);
    final cart = Provider.of<CartProvider>(context, listen: false);

    int? effectiveTenantId = tenantParam != null ? int.tryParse(tenantParam) : null;

    // Hybrid Shortcut dari aplikasi karyawan Aivola: tukar empToken (15m) -> sesi 2 jam, lalu arahkan ke Switch Brand
    if (empTokenParam != null && empTokenParam.isNotEmpty) {
      final empRes = await ApiService.exchangeEmployeeLaunchToken(
        empTokenParam,
        merchantId: effectiveTenantId,
      );
      if (empRes['success'] != true) {
        await ApiService.clearEmployeeSession();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: const Color(0xFFD97706),
              content: Text(
                (empRes['message'] ?? 'Tautan diskon karyawan kedaluwarsa. Buka ulang dari aplikasi Aivola.').toString(),
              ),
            ),
          );
        }
      }
      // Hapus empToken (dan tenant dari build lama bila tanpa QR meja) dari address bar browser
      if (kIsWeb) {
        try {
          final cleanParams = Map<String, String>.from(queryParams)..remove('empToken');
          if (tableParam == null) {
            cleanParams.remove('tenant');
          }
          final cleanQuery = cleanParams.isNotEmpty ? '?${Uri(queryParameters: cleanParams).query}' : '';
          html.window.history.replaceState(null, '', '/$cleanQuery');
        } catch (_) {}
      }

      // Masuk ke halaman Switch Brand (Pilih Toko) agar karyawan bebas pilih brand/outlet, kecuali jika scan QR Meja
      if (tableParam == null) {
        if (mounted) {
          Navigator.of(context).pushReplacement(
            MaterialPageRoute(builder: (context) => MerchantSelectionScreen()),
          );
        }
        return;
      }
    }

    if (effectiveTenantId != null) {
      print('[DeepLink] Direct flow: tenant=$effectiveTenantId table=$tableParam');
      final prefs = await SharedPreferences.getInstance();
      await prefs.setInt('selectedMerchantId', effectiveTenantId);
      await branding.loadBranding();

      if (tableParam != null) {
        cart.tableNumber = tableParam;
      }

      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (context) => HomeScreen())
        );
      }
      return;
    }

    if (branding.selectedMerchantId != null) {
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (context) => HomeScreen())
        );
      }
      return;
    }

    if (mounted) {
      setState(() {
        _isProcessingDeepLink = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final authProvider = Provider.of<AuthProvider>(context);
    final brandingProvider = Provider.of<BrandingProvider>(context);
    const primaryColor = Color(0xFF2563EB);

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      resizeToAvoidBottomInset: true,
      body: _isProcessingDeepLink
          ? const Center(child: CircularProgressIndicator(color: primaryColor))
          : SafeArea(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: SingleChildScrollView(
                    physics: const BouncingScrollPhysics(),
                    padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 28.0),
                    child: Container(
                      padding: const EdgeInsets.all(28.0),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                        boxShadow: [
                          BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 18, offset: const Offset(0, 6)),
                        ],
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: primaryColor.withOpacity(0.08),
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: primaryColor.withOpacity(0.2)),
                            ),
                            child: Image.network(
                              "https://aivola.id/logo.png",
                              height: 46,
                              width: 46,
                              errorBuilder: (context, error, stackTrace) => const Icon(Icons.storefront_rounded, size: 46, color: primaryColor),
                            ),
                          ),
                          const SizedBox(height: 22),
                          Text(
                            "Aivola GO",
                            style: GoogleFonts.outfit(
                              fontSize: 30,
                              fontWeight: FontWeight.w800,
                              color: const Color(0xFF0F172A),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            "Masuk untuk memesan lebih cepat & kumpulkan poin",
                            style: GoogleFonts.outfit(
                              fontSize: 14,
                              color: const Color(0xFF64748B),
                            ),
                          ),
                          const SizedBox(height: 28),

                          // Email Field
                          TextField(
                            controller: _emailController,
                            keyboardType: TextInputType.emailAddress,
                            style: const TextStyle(color: Color(0xFF0F172A)),
                            decoration: InputDecoration(
                              labelText: "Alamat Email",
                              labelStyle: const TextStyle(color: Color(0xFF64748B)),
                              filled: true,
                              fillColor: const Color(0xFFF8FAFC),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(14),
                                borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
                              ),
                              focusedBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(14),
                                borderSide: const BorderSide(color: primaryColor, width: 1.5),
                              ),
                              prefixIcon: const Icon(Icons.email_outlined, color: Color(0xFF64748B)),
                            ),
                          ),
                          const SizedBox(height: 16),

                          // Password Field
                          TextField(
                            controller: _passwordController,
                            obscureText: true,
                            style: const TextStyle(color: Color(0xFF0F172A)),
                            decoration: InputDecoration(
                              labelText: "Kata Sandi",
                              labelStyle: const TextStyle(color: Color(0xFF64748B)),
                              filled: true,
                              fillColor: const Color(0xFFF8FAFC),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(14),
                                borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
                              ),
                              focusedBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(14),
                                borderSide: const BorderSide(color: primaryColor, width: 1.5),
                              ),
                              prefixIcon: const Icon(Icons.lock_outline_rounded, color: Color(0xFF64748B)),
                            ),
                          ),
                          const SizedBox(height: 10),
                          Align(
                            alignment: Alignment.centerRight,
                            child: GestureDetector(
                              onTap: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(builder: (_) => ForgotPasswordScreen()),
                                );
                              },
                              child: const Text(
                                "Lupa Kata Sandi?",
                                style: TextStyle(color: primaryColor, fontSize: 13, fontWeight: FontWeight.w600),
                              ),
                            ),
                          ),
                          const SizedBox(height: 22),

                          // Error Message
                          if (authProvider.errorMessage != null)
                            Container(
                              padding: const EdgeInsets.all(12),
                              margin: const EdgeInsets.only(bottom: 14),
                              width: double.infinity,
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF2F2),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: const Color(0xFFFECACA)),
                              ),
                              child: Text(
                                authProvider.errorMessage!,
                                style: const TextStyle(color: Color(0xFFDC2626), fontSize: 13),
                                textAlign: TextAlign.center,
                              ),
                            ),

                          // Login Button
                          SizedBox(
                            width: double.infinity,
                            height: 52,
                            child: ElevatedButton(
                              onPressed: authProvider.isLoading
                                  ? null
                                  : () async {
                                      final success = await authProvider.login(
                                        _emailController.text,
                                        _passwordController.text,
                                      );
                                      if (success) {
                                        if (authProvider.user?['company'] != null) {
                                          final company = authProvider.user!['company'];
                                          brandingProvider.updateBranding(
                                            primaryHex: company['primaryColor'] ?? "#2563EB",
                                            secondaryHex: company['secondaryColor'] ?? "#1E293B",
                                            logoUrl: company['logoUrl'],
                                          );
                                        }
                                        Navigator.of(context).pushReplacement(
                                          MaterialPageRoute(builder: (context) => MerchantSelectionScreen()),
                                        );
                                      }
                                    },
                              style: ElevatedButton.styleFrom(
                                backgroundColor: primaryColor,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                elevation: 0,
                              ),
                              child: authProvider.isLoading
                                  ? const SizedBox(
                                      height: 20,
                                      width: 20,
                                      child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                    )
                                  : Text(
                                      "Masuk",
                                      style: GoogleFonts.outfit(
                                        fontSize: 16,
                                        fontWeight: FontWeight.bold,
                                        color: Colors.white,
                                      ),
                                    ),
                            ),
                          ),

                          const SizedBox(height: 12),

                          // Guest Login Button
                          SizedBox(
                            width: double.infinity,
                            height: 52,
                            child: OutlinedButton(
                              onPressed: () {
                                Navigator.of(context).pushReplacement(
                                  MaterialPageRoute(builder: (context) => MerchantSelectionScreen()),
                                );
                              },
                              style: OutlinedButton.styleFrom(
                                side: const BorderSide(color: primaryColor, width: 1.2),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                              ),
                              child: Text(
                                "Lanjutkan Tanpa Login",
                                style: GoogleFonts.outfit(
                                  fontSize: 15,
                                  fontWeight: FontWeight.bold,
                                  color: primaryColor,
                                ),
                              ),
                            ),
                          ),

                          const SizedBox(height: 26),
                          Center(
                            child: GestureDetector(
                              onTap: () => Navigator.push(
                                context,
                                MaterialPageRoute(builder: (_) => const RegisterScreen()),
                              ),
                              child: RichText(
                                text: const TextSpan(
                                  text: "Belum punya akun? ",
                                  style: TextStyle(color: Color(0xFF64748B), fontSize: 13.5),
                                  children: [
                                    TextSpan(
                                      text: "Daftar Sekarang",
                                      style: TextStyle(color: primaryColor, fontWeight: FontWeight.bold),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
    );
  }
}
