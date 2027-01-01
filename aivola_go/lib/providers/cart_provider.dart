import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/product.dart';
import '../models/voucher.dart';
import '../services/api_service.dart';

class CartItem {
  final String cartKey;
  final Product product;
  int quantity;
  String notes;

  CartItem({
    required this.cartKey,
    required this.product,
    this.quantity = 1,
    this.notes = '',
  });
}

class CartProvider with ChangeNotifier {
  final Map<String, CartItem> _items = {};
  Voucher? _selectedVoucher;
  bool _isUsingPoints = false;
  int _availablePoints = 0;
  String? tableNumber;
  int _keySeq = 0;

  CartProvider() {
    _loadPoints();
  }

  Future<void> _loadPoints() async {
    final prefs = await SharedPreferences.getInstance();
    final empSession = await ApiService.getValidEmployeeSession();
    final authToken = prefs.getString('token');
    if (empSession != null) {
      _availablePoints = prefs.getInt('emp_points') ?? prefs.getInt('userPoints') ?? 0;
    } else if (authToken != null && authToken.isNotEmpty) {
      _availablePoints = prefs.getInt('userPoints') ?? 0;
    } else {
      _availablePoints = 0;
    }
    notifyListeners();
  }

  Future<void> refreshPoints({int? merchantId}) async {
    final prefs = await SharedPreferences.getInstance();
    final empSession = await ApiService.getValidEmployeeSession(forMerchantId: merchantId);
    if (empSession != null) {
      final livePts = await ApiService.fetchEmployeePoints(merchantId: merchantId);
      if (livePts != null) {
        _availablePoints = livePts;
      } else {
        _availablePoints = prefs.getInt('emp_points') ?? prefs.getInt('userPoints') ?? 0;
      }
      if (_availablePoints <= 0) _isUsingPoints = false;
      notifyListeners();
      return;
    }

    final authToken = prefs.getString('token');
    if (authToken != null && authToken.isNotEmpty) {
      try {
        final res = await ApiService.get('/customers/me');
        if (res.statusCode == 200 && res.data != null) {
          final livePts = (res.data['points'] as num?)?.toInt() ?? 0;
          _availablePoints = livePts < 0 ? 0 : livePts;
          await prefs.setInt('userPoints', _availablePoints);
          if (_availablePoints <= 0) _isUsingPoints = false;
          notifyListeners();
          return;
        }
      } catch (_) {}
      _availablePoints = prefs.getInt('userPoints') ?? 0;
      if (_availablePoints <= 0) _isUsingPoints = false;
      notifyListeners();
      return;
    }

    _availablePoints = 0;
    _isUsingPoints = false;
    notifyListeners();
  }

  Future<void> applyRemainingPoints(int? remainingPoints, {int usedFallback = 0, int? merchantId}) async {
    final prefs = await SharedPreferences.getInstance();
    if (remainingPoints != null) {
      _availablePoints = remainingPoints < 0 ? 0 : remainingPoints;
    } else if (usedFallback > 0) {
      _availablePoints = (_availablePoints - usedFallback) < 0 ? 0 : (_availablePoints - usedFallback);
    }
    final empSession = await ApiService.getValidEmployeeSession(forMerchantId: merchantId);
    if (empSession != null) {
      await prefs.setInt('emp_points', _availablePoints);
    }
    final authToken = prefs.getString('token');
    if (empSession != null || (authToken != null && authToken.isNotEmpty)) {
      await prefs.setInt('userPoints', _availablePoints);
    }
    if (_availablePoints <= 0) _isUsingPoints = false;
    notifyListeners();
  }

  Map<String, CartItem> get items => _items;
  Voucher? get selectedVoucher => _selectedVoucher;
  bool get isUsingPoints => _isUsingPoints;
  int get availablePoints => _availablePoints;

  int get itemCount => _items.length;

  int get totalQuantity =>
      _items.values.fold(0, (sum, item) => sum + item.quantity);

  int quantityForProduct(int productId) => _items.values
      .where((item) => item.product.id == productId)
      .fold(0, (sum, item) => sum + item.quantity);

  double get subtotal {
    double total = 0.0;
    _items.forEach((key, cartItem) {
      total += cartItem.product.price * cartItem.quantity;
    });
    return total;
  }

  double get discountAmount {
    if (_selectedVoucher == null) return 0.0;
    
    // Check min purchase
    if (subtotal < _selectedVoucher!.minPurchase) {
      // Auto remove if min purchase no longer met
      _selectedVoucher = null;
      return 0.0;
    }

    double discount = 0.0;
    if (_selectedVoucher!.discountType == 'PERCENTAGE') {
      discount = subtotal * (_selectedVoucher!.discountValue / 100);
      if (_selectedVoucher!.maxDiscount != null && discount > _selectedVoucher!.maxDiscount!) {
        discount = _selectedVoucher!.maxDiscount!;
      }
    } else {
      discount = _selectedVoucher!.discountValue;
    }

    return discount;
  }

  int get effectivePointsToUse {
    if (!_isUsingPoints || _availablePoints <= 0) return 0;
    final remainingInt = (subtotal - discountAmount).round();
    if (remainingInt <= 0) return 0;
    return _availablePoints > remainingInt ? remainingInt : _availablePoints;
  }

  double get pointsDiscount => effectivePointsToUse.toDouble();

  bool get isFullyPaidByPoints => _isUsingPoints && effectivePointsToUse > 0 && totalAmount <= 0;

  double get totalAmount {
    final remainingInt = (subtotal - discountAmount).round();
    final total = remainingInt - effectivePointsToUse;
    return total < 0 ? 0.0 : total.toDouble();
  }

  void addItem(Product product, {int quantity = 1, String notes = ''}) {
    final trimmedNote = notes.trim();
    // Merge only with an existing line of the same product AND identical note
    String? existingKey;
    for (final entry in _items.entries) {
      if (entry.value.product.id == product.id && entry.value.notes.trim() == trimmedNote) {
        existingKey = entry.key;
        break;
      }
    }

    if (existingKey != null) {
      _items[existingKey]!.quantity += quantity;
    } else {
      _keySeq++;
      final key = '${product.id}_$_keySeq';
      _items[key] = CartItem(
        cartKey: key,
        product: product,
        quantity: quantity,
        notes: trimmedNote,
      );
    }
    notifyListeners();
  }

  void incrementByKey(String cartKey) {
    if (!_items.containsKey(cartKey)) return;
    _items[cartKey]!.quantity += 1;
    notifyListeners();
  }

  void decrementByKey(String cartKey) {
    if (!_items.containsKey(cartKey)) return;
    if (_items[cartKey]!.quantity > 1) {
      _items[cartKey]!.quantity -= 1;
    } else {
      _items.remove(cartKey);
    }
    notifyListeners();
  }

  void updateItemNote(String cartKey, String notes) {
    if (!_items.containsKey(cartKey)) return;
    _items[cartKey]!.notes = notes.trim();
    notifyListeners();
  }

  void removeItem(int productId) {
    _items.removeWhere((_, item) => item.product.id == productId);
    notifyListeners();
  }

  void decrementItem(int productId) {
    String? targetKey;
    for (final entry in _items.entries) {
      if (entry.value.product.id == productId) {
        targetKey = entry.key;
      }
    }
    if (targetKey == null) return;
    decrementByKey(targetKey);
  }

  void selectVoucher(Voucher? voucher) {
    _selectedVoucher = voucher;
    notifyListeners();
  }

  void toggleUsingPoints(bool value) {
    _isUsingPoints = value;
    notifyListeners();
  }

  void clearCart() {
    _items.clear();
    _selectedVoucher = null;
    _isUsingPoints = false;
    notifyListeners();
  }
}
