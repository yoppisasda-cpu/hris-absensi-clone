
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/api_service.dart';
import '../models/order.dart';

class OrderProvider with ChangeNotifier {
  static const String _guestOrdersKey = 'guest_orders_v1';

  List<Order> _orders = [];
  bool _isLoading = false;

  List<Order> get orders => _orders;
  bool get isLoading => _isLoading;

  int get activeOrderCount => _orders
      .where((o) => !['COMPLETED', 'CANCELLED', 'VOID', 'REFUNDED'].contains(o.status.toUpperCase()))
      .length;

  int activeOrderCountFor(int? companyId) {
    return _orders.where((o) {
      if (companyId != null && o.companyId != null && o.companyId != companyId) {
        return false;
      }
      return !['COMPLETED', 'CANCELLED', 'VOID', 'REFUNDED'].contains(o.status.toUpperCase());
    }).length;
  }

  Future<List<Order>> _readGuestOrders() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_guestOrdersKey);
      if (raw == null || raw.isEmpty) return [];
      final decoded = jsonDecode(raw);
      if (decoded is! List) return [];
      return decoded
          .map((item) => Order.fromJson(Map<String, dynamic>.from(item)))
          .toList();
    } catch (e) {
      debugPrint("Failed reading guest orders: $e");
      return [];
    }
  }

  Future<void> _writeGuestOrders(List<Order> guestOrders) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final trimmed = guestOrders.take(30).map((o) => o.toJson()).toList();
      await prefs.setString(_guestOrdersKey, jsonEncode(trimmed));
    } catch (e) {
      debugPrint("Failed saving guest orders: $e");
    }
  }

  Future<void> loadLocalGuestOrders({int? companyId}) async {
    final local = await _readGuestOrders();
    final filtered = companyId == null
        ? local
        : local.where((o) => o.companyId == null || o.companyId == companyId).toList();
    _orders = filtered;
    notifyListeners();
  }

  Future<void> saveGuestOrder(Order order) async {
    final existing = await _readGuestOrders();
    existing.removeWhere((o) => o.invoiceNumber == order.invoiceNumber);
    existing.insert(0, order);
    await _writeGuestOrders(existing);

    _orders.removeWhere((o) => o.invoiceNumber == order.invoiceNumber);
    _orders.insert(0, order);
    notifyListeners();
  }

  Future<void> updateLocalOrderStatus(String invoiceNumber, String newStatus, {String? paymentMethod}) async {
    final existing = await _readGuestOrders();
    bool changed = false;
    for (int i = 0; i < existing.length; i++) {
      if (existing[i].invoiceNumber == invoiceNumber) {
        existing[i] = existing[i].copyWith(status: newStatus, paymentMethod: paymentMethod);
        changed = true;
      }
    }
    if (changed) {
      await _writeGuestOrders(existing);
    }

    for (int i = 0; i < _orders.length; i++) {
      if (_orders[i].invoiceNumber == invoiceNumber) {
        _orders[i] = _orders[i].copyWith(status: newStatus, paymentMethod: paymentMethod);
      }
    }
    notifyListeners();
  }

  Future<void> loadOrders({int? companyId}) async {
    _isLoading = true;
    notifyListeners();

    List<Order> serverOrders = [];
    try {
      final data = await ApiService.fetchOrders();
      serverOrders = data.map((o) => Order.fromJson(Map<String, dynamic>.from(o))).toList();
    } catch (e) {
      debugPrint("Failed to load server orders: $e");
    }

    List<Order> allGuestOrders = await _readGuestOrders();

    // Sinkronkan status live dari server hanya untuk pesanan tamu pada merchant aktif (atau semua jika companyId null)
    if (allGuestOrders.isNotEmpty) {
      bool updatedAny = false;
      final syncFutures = <Future<void>>[];
      for (int i = 0; i < allGuestOrders.length; i++) {
        final g = allGuestOrders[i];
        if (companyId != null && g.companyId != null && g.companyId != companyId) {
          continue;
        }
        final isTerminal = ['COMPLETED', 'CANCELLED', 'VOID', 'REFUNDED'].contains(g.status.toUpperCase());
        if (!isTerminal && g.companyId != null && g.invoiceNumber.isNotEmpty) {
          syncFutures.add(() async {
            final res = await ApiService.checkOnlinePaymentStatus(
              invoiceNumber: g.invoiceNumber,
              companyId: g.companyId!,
            );
            if (res['error'] == true) return;
            final liveStatus = (res['status'] ?? '').toString().trim();
            final liveMethod = res['paymentMethod']?.toString();
            if (liveStatus.isNotEmpty && liveStatus != g.status) {
              allGuestOrders[i] = g.copyWith(status: liveStatus, paymentMethod: liveMethod);
              updatedAny = true;
            }
          }());
        }
      }
      if (syncFutures.isNotEmpty) {
        await Future.wait(syncFutures);
        if (updatedAny) {
          await _writeGuestOrders(allGuestOrders);
        }
      }
    }

    // Gabungkan pesanan login + pesanan tamu khusus merchant aktif (deduplikasi & pertahankan invoiceUrl)
    final mergedByInvoice = <String, Order>{};
    for (final g in allGuestOrders) {
      if (companyId != null && g.companyId != null && g.companyId != companyId) {
        continue;
      }
      mergedByInvoice[g.invoiceNumber] = g;
    }
    for (final s in serverOrders) {
      if (companyId != null && s.companyId != null && s.companyId != companyId) {
        continue;
      }
      final existingGuest = mergedByInvoice[s.invoiceNumber];
      mergedByInvoice[s.invoiceNumber] = (s.invoiceUrl == null && existingGuest?.invoiceUrl != null)
          ? s.copyWith(invoiceUrl: existingGuest!.invoiceUrl)
          : s;
    }
    final merged = mergedByInvoice.values.toList()
      ..sort((a, b) => b.date.compareTo(a.date));

    _orders = merged;
    _isLoading = false;
    notifyListeners();
  }
}
