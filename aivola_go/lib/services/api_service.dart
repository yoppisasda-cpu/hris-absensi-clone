import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiService {
  static String get host {
    if (kIsWeb) return "localhost";
    return "10.0.2.2"; // Standard for Android Emulator to hit Localhost
  }

  // Gunakan domain live api.aivola.id untuk koneksi backend
  static String get baseUrl => "https://api.aivola.id/api"; // Production Backend

  // Helper for images and other direct URLs
  static String? resolveUrl(String? path) {
    if (path == null || path.isEmpty) return null;
    if (path.startsWith('http') || path.startsWith('data:')) return path;
    
    // Ensure path starts with a slash
    String cleanPath = path.startsWith('/') ? path : "/$path";
    
    // Karena baseUrl diarahkan ke live server, gambar juga harus diambil dari live server
    final domain = "https://api.aivola.id";
    return "$domain$cleanPath";
  }

  static Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('token');
  }

  static Future<Map<String, dynamic>> login(String email, String password) async {
    try {
      final response = await http.post(
        Uri.parse("$baseUrl/auth/login"),
        headers: {"Content-Type": "application/json"},
        body: jsonEncode({"email": email, "password": password}),
      );

      final data = jsonDecode(response.body);
      if (response.statusCode == 200) {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('token', data['token']);
        if (data['user'] != null) {
          await prefs.setInt('userId', data['user']['id']);
          await prefs.setString('userName', data['user']['name']);
          await prefs.setString('userEmail', data['user']['email']);
          
          // Save Customer Data if exists
          if (data['user']['customerData'] != null) {
            final c = data['user']['customerData'];
            await prefs.setInt('customerId', c['id']);
            await prefs.setInt('userPoints', (c['points'] as num).toInt());
            await prefs.setBool('isMember', c['isMember'] ?? false);
          }
        }
        return {"success": true, "data": data};
      }
      return {"success": false, "message": data['error'] ?? "Login failed"};
    } catch (e) {
      return {"success": false, "message": "Connection error: $e"};
    }
  }

  static Future<void> logout() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.clear();
  }

  // --- REGISTRASI CUSTOMER AIVOLA GO ---

  static Future<Map<String, dynamic>> sendOtp(String phone) async {
    try {
      final response = await http.post(
        Uri.parse("$baseUrl/customer/send-otp"),
        headers: {"Content-Type": "application/json"},
        body: jsonEncode({"phone": phone}),
      );
      final data = jsonDecode(response.body);
      if (response.statusCode == 200) return {"success": true};
      return {"success": false, "message": data['error'] ?? "Gagal mengirim OTP"};
    } catch (e) {
      return {"success": false, "message": "Koneksi gagal: $e"};
    }
  }

  static Future<Map<String, dynamic>> registerCustomer({
    required String name,
    required String email,
    required String phone,
    required String password,
  }) async {
    try {
      final response = await http.post(
        Uri.parse("$baseUrl/customer/register"),
        headers: {"Content-Type": "application/json"},
        body: jsonEncode({
          "name": name,
          "email": email,
          "phone": phone,
          "password": password,
        }),
      );
      final data = jsonDecode(response.body);
      if (response.statusCode == 201) {
        // Auto-save token & user data
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('token', data['token']);
        await prefs.setInt('customerId', data['customer']['id']);
        await prefs.setString('userName', data['customer']['name']);
        await prefs.setString('userEmail', data['customer']['email']);
        return {"success": true, "data": data};
      }
      return {"success": false, "message": data['error'] ?? "Pendaftaran gagal"};
    } catch (e) {
      return {"success": false, "message": "Koneksi gagal: $e"};
    }
  }

  static Future<Map<String, dynamic>> requestPasswordReset(String email) async {
    try {
      final response = await http.post(
        Uri.parse("$baseUrl/customer/forgot-password"),
        headers: {"Content-Type": "application/json"},
        body: jsonEncode({"email": email}),
      );
      final data = jsonDecode(response.body);
      if (response.statusCode == 200) {
        return {"success": true, "message": data['message'] ?? "Kode OTP terkirim"};
      }
      return {"success": false, "message": data['error'] ?? "Gagal meminta OTP"};
    } catch (e) {
      return {"success": false, "message": "Koneksi gagal: $e"};
    }
  }

  static Future<Map<String, dynamic>> submitNewPassword(String email, String otp, String newPassword) async {
    try {
      final response = await http.post(
        Uri.parse("$baseUrl/customer/reset-password"),
        headers: {"Content-Type": "application/json"},
        body: jsonEncode({
          "email": email,
          "otp": otp,
          "newPassword": newPassword,
        }),
      );
      final data = jsonDecode(response.body);
      if (response.statusCode == 200) {
        return {"success": true, "message": data['message'] ?? "Password berhasil diubah"};
      }
      return {"success": false, "message": data['error'] ?? "Gagal mereset password"};
    } catch (e) {
      return {"success": false, "message": "Koneksi gagal: $e"};
    }
  }

  static Future<List<dynamic>> fetchProducts({int? branchId, int? companyId}) async {
    try {
      final token = await getToken();
      String url = "$baseUrl/inventory/products";
      
      // If companyId is provided, use the public ecosystem endpoint
      if (companyId != null) {
        url = "$baseUrl/companies/public/$companyId/products";
        if (branchId != null) {
          url += "?branchId=$branchId";
        }
      } else if (branchId != null) {
        url += "?branchId=$branchId";
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: {
          if (token != null) "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
      return [];
    } catch (e) {
      print("Error fetching products: $e");
      return [];
    }
  }

  static Future<List<dynamic>> fetchCategories({int? companyId}) async {
    try {
      final token = await getToken();
      String url = "$baseUrl/pos/categories";

      // If companyId is provided, use the public ecosystem endpoint
      if (companyId != null) {
        url = "$baseUrl/companies/public/$companyId/categories";
      }

      final response = await http.get(
        Uri.parse(url),
        headers: {
          if (token != null) "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
      return [];
    } catch (e) {
      print("Error fetching categories: $e");
      return [];
    }
  }

  static Future<List<dynamic>> fetchBranches({int? companyId}) async {
    try {
      final token = await getToken();
      String url = "$baseUrl/branches";
      
      // If companyId is provided, use the public ecosystem endpoint
      if (companyId != null) {
        url = "$baseUrl/companies/public/$companyId/branches";
      }

      final response = await http.get(
        Uri.parse(url),
        headers: {
          if (token != null) "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
      return [];
    } catch (e) {
      print("Error fetching branches: $e");
      return [];
    }
  }

  static Future<Map<String, dynamic>> createOrder({
    required List<Map<String, dynamic>> items,
    required int companyId,
    int? customerId,
    int? branchId,
    String? notes,
    int? voucherId,
    int? customerAddressId,
    String? deliveryMethod,
    String? paymentMethod,
    int pointsUsed = 0,
    String saleType = "ONLINE",
  }) async {
    try {
      final token = await getToken();
      Map<String, String> headers = {
        "Content-Type": "application/json",
        "x-tenant-id": companyId.toString(),
      };
      if (token != null && token.isNotEmpty && token != "null" && token != "undefined") {
        headers["Authorization"] = "Bearer $token";
      }

      final response = await http.post(
        Uri.parse("$baseUrl/sales"),
        headers: headers,
        body: jsonEncode({
          "items": items,
          "companyId": companyId,
          "customerId": customerId,
          "branchId": branchId,
          "voucherId": voucherId,
          "customerAddressId": customerAddressId,
          "deliveryMethod": deliveryMethod,
          "paymentMethod": paymentMethod ?? "Bayar di Kasir",
          "pointsUsed": pointsUsed,
          "notes": notes ?? "Order from Aivola GO",
          "status": "PENDING",
          "saleType": saleType,
          "accountId": 1,
          "date": DateTime.now().toIso8601String(),
        }),
      );
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {
          "success": true,
          "invoiceNumber": data['invoiceNumber'],
          "platformFee": data['platformFee'],
          "grandTotalWithFee": data['grandTotalWithFee'],
          "invoiceUrl": data['invoiceUrl'],
          "qrisUrl": data['qrisUrl'],
          "paymentInstructions": data['paymentInstructions']
        };
      }
      if (response.statusCode == 401) {
        final prefs = await SharedPreferences.getInstance();
        await prefs.remove('jwt_token');
        await prefs.remove('token');
      }
      final errData = jsonDecode(response.body);
      return {"success": false, "message": errData["error"] ?? "Terjadi kesalahan sistem"};
    
    } catch (e) {
      print("Error creating order: $e");
      return {"success": false, "message": e.toString()};
    }
  }

  static Future<Map<String, dynamic>> createPreOrder({
    required List<Map<String, dynamic>> items,
    required int companyId,
    int? customerId,
    int? branchId,
    String? notes,
    int? voucherId,
    int? customerAddressId,
    String? deliveryMethod,
    String? paymentMethod,
    int pointsUsed = 0,
    String saleType = "ONLINE",
  }) async {
    try {
      final token = await getToken();
      Map<String, String> headers = {
        "Content-Type": "application/json",
        "x-tenant-id": companyId.toString(),
      };
      if (token != null && token.isNotEmpty && token != "null" && token != "undefined") {
        headers["Authorization"] = "Bearer $token";
      }

      final response = await http.post(
        Uri.parse("$baseUrl/sales/orders"),
        headers: headers,
        body: jsonEncode({
          "items": items,
          "companyId": companyId,
          "customerId": customerId,
          "branchId": branchId,
          "voucherId": voucherId,
          "customerAddressId": customerAddressId,
          "deliveryMethod": deliveryMethod,
          "paymentMethod": paymentMethod ?? "Bayar di Kasir",
          "pointsUsed": pointsUsed,
          "notes": notes ?? "Pre-Order from Aivola GO",
          "status": "PENDING",
          "date": DateTime.now().toIso8601String(),
        }),
      );
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {
          "success": true,
          "qrisUrl": data['qrisUrl'],
          "paymentInstructions": data['paymentInstructions']
        };
      }
      if (response.statusCode == 401) {
        final prefs = await SharedPreferences.getInstance();
        await prefs.remove('jwt_token');
        await prefs.remove('token');
      }
      final errData = jsonDecode(response.body);
      return {"success": false, "message": errData["error"] ?? "Terjadi kesalahan sistem"};
    
    } catch (e) {
      print("Error creating pre-order: $e");
      return {"success": false, "message": e.toString()};
    }
  }

  static Future<List<dynamic>> fetchOrders() async {
    try {
      final token = await getToken();
      if (token == null || token.isEmpty || token == "null" || token == "undefined") {
        return [];
      }
      final response = await http.get(
        Uri.parse("$baseUrl/sales/my-orders"),
        headers: {
          "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
      return [];
    } catch (e) {
      print("Error fetching orders: $e");
      return [];
    }
  }

  static Future<ApiResponse> get(String path, {Map<String, String>? headers}) async {
    try {
      final token = await getToken();
      final response = await http.get(
        Uri.parse("$baseUrl$path"),
        headers: {
          if (token != null) "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      return ApiResponse(
        statusCode: response.statusCode,
        data: jsonDecode(response.body),
      );
    } catch (e) {
      print("Error in GET $path: $e");
      return ApiResponse(statusCode: 500, data: {"error": e.toString()});
    }
  }

  static Future<ApiResponse> post(String path, dynamic body) async {
    try {
      final token = await getToken();
      final response = await http.post(
        Uri.parse("$baseUrl$path"),
        headers: {
          if (token != null) "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
        body: jsonEncode(body),
      );
      return ApiResponse(
        statusCode: response.statusCode,
        data: jsonDecode(response.body),
      );
    } catch (e) {
      print("Error in POST $path: $e");
      return ApiResponse(statusCode: 500, data: {"error": e.toString()});
    }
  }

  static Future<ApiResponse> patch(String path, dynamic body) async {
    try {
      final token = await getToken();
      final response = await http.patch(
        Uri.parse("$baseUrl$path"),
        headers: {
          if (token != null) "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
        body: jsonEncode(body),
      );
      return ApiResponse(
        statusCode: response.statusCode,
        data: jsonDecode(response.body),
      );
    } catch (e) {
      print("Error in PATCH $path: $e");
      return ApiResponse(statusCode: 500, data: {"error": e.toString()});
    }
  }

  static Future<ApiResponse> delete(String path) async {
    try {
      final token = await getToken();
      final response = await http.delete(
        Uri.parse("$baseUrl$path"),
        headers: {
          if (token != null) "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      return ApiResponse(
        statusCode: response.statusCode,
        data: jsonDecode(response.body),
      );
    } catch (e) {
      print("Error in DELETE $path: $e");
      return ApiResponse(statusCode: 500, data: {"error": e.toString()});
    }
  }

  static Future<Map<String, dynamic>> updateProfile({String? name, String? email, String? phone, String? avatarUrl}) async {
    try {
      final token = await getToken();
      final response = await http.patch(
        Uri.parse("$baseUrl/users/me"),
        headers: {
          "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
        body: jsonEncode({
          if (name != null) "name": name,
          if (email != null) "email": email,
          if (phone != null) "phone": phone,
          if (avatarUrl != null) "avatarUrl": avatarUrl,
        }),
      );
      
      if (response.statusCode == 200) return {"success": true};
      final data = jsonDecode(response.body);
      return {"success": false, "message": data['error'] ?? "Gagal memperbarui profil"};
    } catch (e) {
      print("Error updating profile: $e");
      return {"success": false, "message": "Kesalahan koneksi: $e"};
    }
  }

  static Future<String?> uploadAvatar(String filePath) async {
    try {
      final token = await getToken();
      var request = http.MultipartRequest('POST', Uri.parse("$baseUrl/users/me/avatar"));
      request.headers.addAll({
        "Authorization": "Bearer $token",
      });
      request.files.add(await http.MultipartFile.fromPath('avatar', filePath));
      
      var streamedResponse = await request.send();
      var response = await http.Response.fromStream(streamedResponse);
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return data['avatarUrl'];
      }
      return null;
    } catch (e) {
      print("Error uploading avatar: $e");
      return null;
    }
  }

  static Future<List<dynamic>> fetchPointHistory() async {
    try {
      final token = await getToken();
      final response = await http.get(
        Uri.parse("$baseUrl/customers/me/points"),
        headers: {
          "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      if (response.statusCode == 200) return jsonDecode(response.body);
      return [];
    } catch (e) {
      print("Error fetching point history: $e");
      return [];
    }
  }

  static Future<List<dynamic>> fetchClaimedVouchers() async {
    try {
      final token = await getToken();
      final response = await http.get(
        Uri.parse("$baseUrl/customers/me/vouchers"),
        headers: {
          "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      if (response.statusCode == 200) return jsonDecode(response.body);
      return [];
    } catch (e) {
      print("Error fetching claimed vouchers: $e");
      return [];
    }
  }

  static Future<bool> claimVoucher(int voucherId) async {
    try {
      final token = await getToken();
      final response = await http.post(
        Uri.parse("$baseUrl/vouchers/$voucherId/claim"),
        headers: {
          "Authorization": "Bearer $token",
          "Content-Type": "application/json",
        },
      );
      return response.statusCode == 201;
    } catch (e) {
      print("Error claiming voucher: $e");
      return false;
    }
  }

  static Future<Map<String, dynamic>> checkOnlinePaymentStatus({
    required String invoiceNumber,
    required int companyId,
  }) async {
    try {
      final encodedInv = Uri.encodeQueryComponent(invoiceNumber);
      final response = await http.get(
        Uri.parse("$baseUrl/payments/midtrans/status?invoiceNumber=$encodedInv&companyId=$companyId"),
        headers: {"Accept": "application/json"},
      );
      if (response.statusCode == 200) {
        return Map<String, dynamic>.from(jsonDecode(response.body));
      }
      return {"paid": false, "cancelled": false, "status": "PENDING"};
    } catch (e) {
      debugPrint("Error checking payment status: $e");
      return {"paid": false, "cancelled": false, "status": "PENDING", "error": true};
    }
  }
}

class ApiResponse {
  final int statusCode;
  final dynamic data;
  ApiResponse({required this.statusCode, required this.data});
}
