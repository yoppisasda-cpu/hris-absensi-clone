import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/product.dart';
import '../models/voucher.dart';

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
    _availablePoints = prefs.getInt('userPoints') ?? 0;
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

  double get pointsDiscount {
    if (!_isUsingPoints) return 0.0;
    return _availablePoints.toDouble(); // 1 point = Rp 1
  }

  double get totalAmount {
    double total = subtotal - discountAmount - pointsDiscount;
    return total < 0 ? 0 : total;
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
    notifyListeners();
  }
}
