
import 'dart:convert';

class Order {
  final int id;
  final String invoiceNumber;
  final DateTime date;
  final double totalAmount;
  final String status;
  final String? branchName;
  final String? saleType;
  final String? voucherCode;
  final double voucherDiscountAmount;
  final List<OrderItem> items;

  Order({
    required this.id,
    required this.invoiceNumber,
    required this.date,
    required this.totalAmount,
    required this.status,
    this.branchName,
    this.saleType,
    this.voucherCode,
    this.voucherDiscountAmount = 0,
    required this.items,
  });

  factory Order.fromJson(Map<String, dynamic> json) {
    var itemsList = json['SaleItem'] as List? ?? [];
    List<OrderItem> items = itemsList.map((i) => OrderItem.fromJson(i)).toList();

    return Order(
      id: json['id'] ?? 0,
      invoiceNumber: json['invoiceNumber'] ?? "INV-UNKNOWN",
      date: json['date'] != null ? DateTime.parse(json['date']).toLocal() : DateTime.now(),
      totalAmount: (json['totalAmount'] as num?)?.toDouble() ?? 0.0,
      status: json['status'] ?? "UNKNOWN",
      branchName: json['branch'] != null ? json['branch']['name'] : null,
      saleType: json['saleType'],
      voucherCode: json['voucherCode'],
      voucherDiscountAmount: (json['voucherDiscountAmount'] as num?)?.toDouble() ?? 0.0,
      items: items,
    );
  }
}

class OrderItem {
  final int id;
  final String productName;
  final int quantity;
  final double price;
  final double total;
  final String? notes;

  OrderItem({
    required this.id,
    required this.productName,
    required this.quantity,
    required this.price,
    required this.total,
    this.notes,
  });

  static String? _parseNote(dynamic json) {
    final direct = (json['notes'] ?? '').toString().trim();
    if (direct.isNotEmpty) return direct;
    dynamic mods = json['modifiers'];
    if (mods is String && mods.trim().isNotEmpty) {
      try {
        mods = jsonDecode(mods);
      } catch (_) {
        return null;
      }
    }
    if (mods is Map) {
      for (final entry in mods.entries) {
        if (entry.key.toString().trim().toLowerCase() == 'catatan') {
          final val = entry.value;
          final txt = val is Map ? (val['optionName'] ?? val['name'] ?? '').toString().trim() : (val ?? '').toString().trim();
          if (txt.isNotEmpty) return txt;
        }
      }
    } else if (mods is List) {
      for (final mod in mods) {
        if (mod is Map && (mod['groupName'] ?? mod['key'] ?? '').toString().trim().toLowerCase() == 'catatan') {
          final txt = (mod['optionName'] ?? mod['name'] ?? '').toString().trim();
          if (txt.isNotEmpty) return txt;
        }
      }
    }
    return null;
  }

  factory OrderItem.fromJson(Map<String, dynamic> json) {
    return OrderItem(
      id: json['id'] ?? 0,
      productName: json['product'] != null ? json['product']['name'] : "Product",
      quantity: (json['quantity'] as num?)?.toInt() ?? 0,
      price: (json['price'] as num?)?.toDouble() ?? 0.0,
      total: (json['total'] as num?)?.toDouble() ?? 0.0,
      notes: _parseNote(json),
    );
  }
}
