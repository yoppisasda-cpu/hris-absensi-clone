
import 'dart:convert';

class Order {
  final int id;
  final int? companyId;
  final String invoiceNumber;
  final DateTime date;
  final double totalAmount;
  final double platformFee;
  final String status;
  final String? branchName;
  final String? saleType;
  final String? paymentMethod;
  final String? invoiceUrl;
  final String? voucherCode;
  final double voucherDiscountAmount;
  final bool isGuestLocal;
  final List<OrderItem> items;

  Order({
    required this.id,
    this.companyId,
    required this.invoiceNumber,
    required this.date,
    required this.totalAmount,
    this.platformFee = 0,
    required this.status,
    this.branchName,
    this.saleType,
    this.paymentMethod,
    this.invoiceUrl,
    this.voucherCode,
    this.voucherDiscountAmount = 0,
    this.isGuestLocal = false,
    required this.items,
  });

  Order copyWith({
    String? status,
    String? paymentMethod,
    String? invoiceUrl,
  }) {
    return Order(
      id: id,
      companyId: companyId,
      invoiceNumber: invoiceNumber,
      date: date,
      totalAmount: totalAmount,
      platformFee: platformFee,
      status: status ?? this.status,
      branchName: branchName,
      saleType: saleType,
      paymentMethod: paymentMethod ?? this.paymentMethod,
      invoiceUrl: invoiceUrl ?? this.invoiceUrl,
      voucherCode: voucherCode,
      voucherDiscountAmount: voucherDiscountAmount,
      isGuestLocal: isGuestLocal,
      items: items,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'companyId': companyId,
      'invoiceNumber': invoiceNumber,
      'date': date.toIso8601String(),
      'totalAmount': totalAmount,
      'platformFee': platformFee,
      'status': status,
      'branchName': branchName,
      'saleType': saleType,
      'paymentMethod': paymentMethod,
      'invoiceUrl': invoiceUrl,
      'voucherCode': voucherCode,
      'voucherDiscountAmount': voucherDiscountAmount,
      'isGuestLocal': isGuestLocal,
      'items': items.map((i) => i.toJson()).toList(),
    };
  }

  static String? _extractGatewayUrl(dynamic json) {
    final direct = (json['invoiceUrl'] ?? '').toString().trim();
    if (direct.isNotEmpty) return direct;
    final notes = (json['notes'] ?? '').toString();
    final match = RegExp(r'\[(?:MIDTRANS|XENDIT)\]\s*(https?://\S+)').firstMatch(notes);
    return match?.group(1);
  }

  factory Order.fromJson(Map<String, dynamic> json) {
    var itemsList = (json['SaleItem'] as List?) ?? (json['items'] as List?) ?? [];
    List<OrderItem> items = itemsList.map((i) => OrderItem.fromJson(Map<String, dynamic>.from(i))).toList();

    return Order(
      id: (json['id'] as num?)?.toInt() ?? 0,
      companyId: (json['companyId'] as num?)?.toInt(),
      invoiceNumber: json['invoiceNumber'] ?? "INV-UNKNOWN",
      date: json['date'] != null ? DateTime.parse(json['date']).toLocal() : DateTime.now(),
      totalAmount: (json['totalAmount'] as num?)?.toDouble() ?? 0.0,
      platformFee: (json['platformFee'] as num?)?.toDouble() ?? 0.0,
      status: json['status'] ?? "UNKNOWN",
      branchName: json['branch'] != null ? json['branch']['name'] : json['branchName'],
      saleType: json['saleType'],
      paymentMethod: json['paymentMethod'],
      invoiceUrl: _extractGatewayUrl(json),
      voucherCode: json['voucherCode'],
      voucherDiscountAmount: (json['voucherDiscountAmount'] as num?)?.toDouble() ?? 0.0,
      isGuestLocal: json['isGuestLocal'] == true,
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

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'productName': productName,
      'quantity': quantity,
      'price': price,
      'total': total,
      'notes': notes,
    };
  }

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
      id: (json['id'] as num?)?.toInt() ?? 0,
      productName: json['product'] != null ? json['product']['name'] : (json['productName'] ?? "Product"),
      quantity: (json['quantity'] as num?)?.toInt() ?? 0,
      price: (json['price'] as num?)?.toDouble() ?? 0.0,
      total: (json['total'] as num?)?.toDouble() ?? 0.0,
      notes: _parseNote(json),
    );
  }
}
