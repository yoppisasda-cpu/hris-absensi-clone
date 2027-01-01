import 'dart:convert';
import 'dart:async';
import 'dart:math';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../services/printer_service.dart';
import 'pos_order_history_screen.dart';
import 'pos_pending_bills_screen.dart';
import 'pos_closing_screen.dart';
import 'printer_settings_screen.dart';
import '../services/socket_service.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';
import '../services/pos_local_db_service.dart';
import '../services/pos_sync_manager.dart';
import 'qr_scanner_screen.dart';
import 'package:intl/intl.dart';

class POSScreen extends StatefulWidget {
  @override
  _POSScreenState createState() => _POSScreenState();
}

class _POSScreenState extends State<POSScreen> {
  Timer? _autoSyncTimer;
  Timer? _phoneLookupTimer;
  final ApiService _apiService = ApiService();
  final PrinterService _printerService = PrinterService();
  List<dynamic> _products = [];
  List<dynamic> _categories = [];
  List<dynamic> _accounts = [];
  List<dynamic> _salespersons = [];
  int? _selectedSalespersonId;
  List<Map<String, dynamic>> _cart = [];
  bool _isLoading = true;
  bool _isWaiterMode = false;
  static const String _prefWaiterMode = 'pos_waiter_mode';

  int? _selectedCategoryId;
  int? _selectedAccountId;
  String _selectedPaymentMethod = 'Tunai';
  String _searchQuery = "";
  String _saleType = 'DINE_IN';
  int? _activePendingBillId;
  final TextEditingController _customerNameController = TextEditingController();
  final TextEditingController _customerPhoneController = TextEditingController();
  final TextEditingController _cashReceivedController = TextEditingController();
  final TextEditingController _paymentReferenceController = TextEditingController();
  final TextEditingController _aivolaIdController = TextEditingController();
  double _cashReceived = 0;
  bool _isProcessingCheckout = false;

  // Loyalty variables
  int? _activeCustomerId;
  final TextEditingController _voucherController = TextEditingController();
  bool _usePoints = false;
  double _availablePoints = 0;
  
  double _memberDiscountAmount = 0;
  double _employeeDiscountAmount = 0;
  String? _employeeDiscountType;
  double _employeeDiscountValue = 0;
  String? _employeeDiscountLabel;
  double _voucherDiscountAmount = 0;
  double? _voucherBalanceRemaining;
  double _pointsUsed = 0;
  double _pointsEarned = 0;
  double _pointValueUsed = 0;
  double _calculatedFinalTotal = 0;
  
  double _globalTaxRate = 0.0;
  String? _userRole;

  @override
  void initState() {
    super.initState();
    _fetchData();
    _printerService.init();
    _loadWaiterMode();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        Provider.of<SocketService>(context, listen: false).ensureStarted();
      }
    });

    // Auto-sync antrean transaksi offline setiap 20 detik jika koneksi internet kembali normal
    _autoSyncTimer = Timer.periodic(Duration(seconds: 20), (timer) {
      if (PosSyncManager.getPendingCount() > 0) {
        PosSyncManager.syncOfflineSales().then((_) {
          if (mounted) setState(() {});
        });
      }
    });
  }

  @override
  void dispose() {
    _autoSyncTimer?.cancel();
    _phoneLookupTimer?.cancel();
    _customerNameController.dispose();
    _customerPhoneController.dispose();
    _cashReceivedController.dispose();
    super.dispose();
  }

  Future<void> _loadWaiterMode() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _isWaiterMode = prefs.getBool(_prefWaiterMode) ?? false;
      _userRole = prefs.getString('userRole');
    });
  }

  Future<void> _toggleWaiterMode(bool val) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefWaiterMode, val);
    setState(() => _isWaiterMode = val);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(val ? 'Mode Pelayan Aktif' : 'Mode Kasir Aktif'), duration: Duration(seconds: 1)),
    );
  }

  Future<void> _fetchData() async {
    setState(() => _isLoading = true);

    try {
      final prefs = await SharedPreferences.getInstance();
      _globalTaxRate = prefs.getDouble('globalTaxRate') ?? 0.0;
    } catch (e) {
      print("Failed to load global tax rate: $e");
    }

    // 1. LOAD FROM LOCAL DB CACHE FIRST (Instant Load)
    try {
      final cachedProducts = PosLocalDbService.getCachedProducts();
      final cachedCategories = PosLocalDbService.getCachedCategories();
      final cachedAccounts = PosLocalDbService.getCachedAccounts();
      final cachedUsers = PosLocalDbService.getCachedUsers();

      if (cachedProducts.isNotEmpty || cachedCategories.isNotEmpty || cachedAccounts.isNotEmpty || cachedUsers.isNotEmpty) {
        setState(() {
          _products = cachedProducts;
          _categories = cachedCategories;
          _accounts = cachedAccounts.where((a) => a['showInPos'] != false).toList();
          _salespersons = cachedUsers;
          if (_accounts.isNotEmpty) {
             _selectedPaymentMethod = 'Tunai';
             final cashAcc = _accounts.firstWhere(
               (a) => a['type'] == 'CASH' || a['name'].toString().toLowerCase().contains('tunai'), 
               orElse: () => _accounts.first
             );
             _selectedAccountId = cashAcc['id'];
          }
          _isLoading = false; // Render catalog instantly
        });
      }
    } catch (e) {
      print("Failed to load cached POS data: $e");
    }

    // 2. BACKGROUND SYNC FROM NETWORK
    try {
      final results = await Future.wait([
        _apiService.getPosProducts(),
        _apiService.getPosCategories(),
        _apiService.getFinancialAccounts(),
        _apiService.getUsers(),
      ]);

      final prods = results[0];
      final cats = results[1];
      final accs = results[2];
      final users = results[3];

      // Update cache
      if (prods.isNotEmpty) {
        await PosLocalDbService.cacheProducts(prods);
      }
      if (cats.isNotEmpty) {
        await PosLocalDbService.cacheCategories(cats);
      }
      if (accs.isNotEmpty) {
        await PosLocalDbService.cacheAccounts(accs);
      }
      if (users.isNotEmpty) {
        await PosLocalDbService.cacheUsers(users);
      }

      setState(() {
        _products = prods;
        _categories = cats;
        _accounts = accs.where((a) => a['showInPos'] != false).toList();
        _salespersons = users;
        if (_accounts.isNotEmpty) {
           _selectedPaymentMethod = 'Tunai';
           final cashAcc = _accounts.firstWhere(
             (a) => a['type'] == 'CASH' || a['name'].toString().toLowerCase().contains('tunai'), 
             orElse: () => _accounts.first
           );
           _selectedAccountId = cashAcc['id'];
        }
      });

      // Background Sync for offline sales
      PosSyncManager.syncOfflineSales().then((_) {
        if (mounted) setState(() {});
      });
    } catch (e) {
      print("Failed to sync fresh POS data: $e");
      // If we don't even have cached data, show the error alert
      if (_products.isEmpty && _categories.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Offline: Gagal mengambil data POS dari server. Koneksi internet terganggu.')),
        );
      }
    } finally {
      setState(() => _isLoading = false);
    }
  }

  List<double> _getQuickCashOptions(double total) {
    if (total <= 0) return [10000, 20000, 50000, 100000];
    
    Set<double> options = {};
    
    options.add(total);
    
    double next1k = (total / 1000).ceil() * 1000.0;
    if (next1k > total) options.add(next1k);

    double next5k = (total / 5000).ceil() * 5000.0;
    if (next5k > total) options.add(next5k);

    double next10k = (total / 10000).ceil() * 10000.0;
    if (next10k > total) options.add(next10k);

    List<double> standardNotes = [20000, 50000, 100000];
    for (var note in standardNotes) {
      if (note > total) options.add(note);
    }

    List<double> result = options.toList()..sort();
    return result.take(4).toList();
  }

  List<dynamic> get _filteredProducts {
    return _products.where((p) {
      final matchesSearch = p['name'].toString().toLowerCase().contains(_searchQuery.toLowerCase());
      final matchesCat = _selectedCategoryId == null || p['categoryId'] == _selectedCategoryId;
      return matchesSearch && matchesCat;
    }).toList();
  }

  double _getItemPrice(Map<String, dynamic> item) {
    double basePrice = 0;
    
    // Convert platform prices safely
    double pGofood = double.tryParse(item['priceGofood']?.toString() ?? '0') ?? 0;
    double pGrabfood = double.tryParse(item['priceGrabfood']?.toString() ?? '0') ?? 0;
    double pShopeefood = double.tryParse(item['priceShopeefood']?.toString() ?? '0') ?? 0;
    double pQpoon = double.tryParse(item['priceQpoon']?.toString() ?? '0') ?? 0;
    double pTiktok = double.tryParse(item['priceTiktok']?.toString() ?? '0') ?? 0;
    double pNormal = double.tryParse(item['price']?.toString() ?? '0') ?? 0;

    if (_saleType == 'GOFOOD' && pGofood > 0) {
      basePrice = pGofood;
    } else if (_saleType == 'GRABFOOD' && pGrabfood > 0) {
      basePrice = pGrabfood;
    } else if (_saleType == 'SHOPEEFOOD' && pShopeefood > 0) {
      basePrice = pShopeefood;
    } else if (_saleType == 'QPOON' && pQpoon > 0) {
      basePrice = pQpoon;
    } else if (_saleType == 'TIKTOK' && pTiktok > 0) {
      basePrice = pTiktok;
    } else {
      basePrice = pNormal;
    }

    double modPrice = 0;
    if (item['modifiers'] is List) {
      for (var m in (item['modifiers'] as List)) {
        if (m is Map && m['price'] != null) {
          modPrice += (m['price'] as num).toDouble();
        }
      }
    } else if (item['modifiers'] is Map) {
      (item['modifiers'] as Map).forEach((_, m) {
        if (m is Map && m['price'] != null) {
          modPrice += (m['price'] as num).toDouble();
        }
      });
    }
    return basePrice + modPrice;
  }

  List<String> _extractDisplayModifiers(dynamic rawModifiers) {
    dynamic mods = rawModifiers;
    if (mods is String && mods.trim().isNotEmpty) {
      try {
        mods = jsonDecode(mods);
      } catch (_) {
        return [];
      }
    }
    final List<String> labels = [];
    if (mods is List) {
      for (final m in mods) {
        if (m is Map) {
          final group = (m['groupName'] ?? m['key'] ?? '').toString().trim();
          if (group.toLowerCase() == 'catatan') continue;
          final name = (m['optionName'] ?? m['name'] ?? '').toString().trim();
          if (name.isNotEmpty) labels.add(name);
        }
      }
    } else if (mods is Map) {
      mods.forEach((k, v) {
        final key = k.toString().trim();
        if (key.toLowerCase() == 'catatan') return;
        final name = v is Map ? (v['optionName'] ?? v['name'] ?? '').toString().trim() : (v ?? '').toString().trim();
        if (name.isNotEmpty) {
          labels.add(RegExp(r'^\d+$').hasMatch(key) ? name : '$key: $name');
        }
      });
    }
    return labels;
  }

  String _extractDisplayNote(dynamic item) {
    if (item is! Map) return '';
    final direct = (item['notes'] ?? '').toString().trim();
    if (direct.isNotEmpty) return direct;
    dynamic mods = item['modifiers'];
    if (mods is String && mods.trim().isNotEmpty) {
      try {
        mods = jsonDecode(mods);
      } catch (_) {
        return '';
      }
    }
    if (mods is Map) {
      for (final entry in mods.entries) {
        if (entry.key.toString().trim().toLowerCase() == 'catatan') {
          final val = entry.value;
          return val is Map ? (val['optionName'] ?? val['name'] ?? '').toString().trim() : (val ?? '').toString().trim();
        }
      }
    } else if (mods is List) {
      for (final m in mods) {
        if (m is Map && (m['groupName'] ?? m['key'] ?? '').toString().trim().toLowerCase() == 'catatan') {
          return (m['optionName'] ?? m['name'] ?? '').toString().trim();
        }
      }
    }
    return '';
  }

  Map<String, dynamic> _normalizePendingCartItem(dynamic raw) {
    final map = Map<String, dynamic>.from(raw as Map);
    final extractedNote = _extractDisplayNote(map);
    List<Map<String, dynamic>>? normalizedMods;
    final rawMods = map['modifiers'];
    if (rawMods is List) {
      final list = rawMods
          .whereType<Map>()
          .where((m) => (m['groupName'] ?? m['key'] ?? '').toString().trim().toLowerCase() != 'catatan')
          .map((m) => Map<String, dynamic>.from(m))
          .toList();
      if (list.isNotEmpty) normalizedMods = list;
    } else if (rawMods is Map) {
      final list = <Map<String, dynamic>>[];
      rawMods.forEach((k, v) {
        final keyStr = k.toString().trim();
        if (keyStr.toLowerCase() == 'catatan') return;
        if (v is Map) {
          final entry = Map<String, dynamic>.from(v);
          entry['groupName'] = entry['groupName'] ?? keyStr;
          entry['optionName'] = entry['optionName'] ?? entry['name'] ?? '';
          entry['price'] = entry['price'] ?? 0;
          list.add(entry);
        } else if (v != null && v.toString().trim().isNotEmpty) {
          list.add({'groupName': keyStr, 'optionName': v.toString().trim(), 'name': v.toString().trim(), 'price': 0});
        }
      });
      if (list.isNotEmpty) normalizedMods = list;
    }
    final dynamic prodId = map['productId'] ?? map['id'];
    final int qty = ((map['quantity'] ?? map['qty'] ?? 1) as num).toInt();
    return {
      ...map,
      'productId': prodId,
      'quantity': qty,
      'modifiers': normalizedMods,
      'notes': extractedNote,
    };
  }

  void _showItemNoteDialog(int index, StateSetter setPanelState) {
    if (index < 0 || index >= _cart.length) return;
    final item = _cart[index];
    final controller = TextEditingController(text: (item['notes'] ?? '').toString());
    showDialog(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Catatan Produk', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.blue[900])),
            SizedBox(height: 2),
            Text(
              item['name']?.toString() ?? '',
              style: TextStyle(fontSize: 12, color: Colors.blueGrey[600], fontWeight: FontWeight.w500),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 120,
          textInputAction: TextInputAction.done,
          decoration: InputDecoration(
            hintText: 'Contoh: tidak pedas, es sedikit, bungkus pisah...',
            hintStyle: TextStyle(fontSize: 13, color: Colors.grey[400]),
            filled: true,
            fillColor: Colors.grey[50],
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          ),
          onSubmitted: (val) {
            final trimmed = val.trim();
            setPanelState(() => _cart[index]['notes'] = trimmed);
            setState(() => _cart[index]['notes'] = trimmed);
            Navigator.pop(dialogCtx);
          },
        ),
        actions: [
          if ((item['notes'] ?? '').toString().trim().isNotEmpty)
            TextButton(
              onPressed: () {
                setPanelState(() => _cart[index]['notes'] = '');
                setState(() => _cart[index]['notes'] = '');
                Navigator.pop(dialogCtx);
              },
              child: Text('Hapus', style: TextStyle(color: Colors.red)),
            ),
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: Text('Batal', style: TextStyle(color: Colors.grey[700])),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.blue[800],
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: () {
              final trimmed = controller.text.trim();
              setPanelState(() => _cart[index]['notes'] = trimmed);
              setState(() => _cart[index]['notes'] = trimmed);
              Navigator.pop(dialogCtx);
            },
            child: Text('Simpan'),
          ),
        ],
      ),
    );
  }

  double get _subtotalAmount {
    return _cart.fold(0, (sum, item) => sum + (_getItemPrice(item) * item['quantity']));
  }

  double get _discountableSubtotalAmount {
    return _cart.fold(0, (sum, item) {
      final val = item['isDiscountable'];
      final bool isDisc = val != false && val != 0 && val != 'false';
      if (isDisc) {
        return sum + (_getItemPrice(item) * item['quantity']);
      }
      return sum;
    });
  }

  double get _taxAmount {
    if (_globalTaxRate <= 0) return 0;
    double base = _subtotalAmount - _memberDiscountAmount - _employeeDiscountAmount - _voucherDiscountAmount - _pointValueUsed;
    if (base < 0) base = 0;
    return base * (_globalTaxRate / 100);
  }

  double get _grandTotal {
    double total = _subtotalAmount;
    total -= _memberDiscountAmount;
    total -= _employeeDiscountAmount;
    total -= _voucherDiscountAmount;
    total -= _pointValueUsed;
    if (total < 0) total = 0;
    return total + _taxAmount;
  }

  void _addToCart(dynamic product, {List<Map<String, dynamic>>? modifiers, String? notes}) {
    bool trackStock = product['trackStock'] == true;
    bool isAutoDeduct = product['isAutoDeduct'] == true;
    
    if (trackStock && (product['stock'] ?? 0) <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Stok habis!'), backgroundColor: Colors.orange),
      );
      return;
    }

    setState(() {
      final String modifiersJson = modifiers != null ? jsonEncode(modifiers) : '[]';
      final String trimmedNote = (notes ?? '').trim();
      
      final index = _cart.indexWhere((item) {
        final itemModifiersJson = item['modifiers'] != null ? jsonEncode(item['modifiers']) : '[]';
        final itemNote = (item['notes'] ?? '').toString().trim();
        return item['productId'] == product['id'] &&
            itemModifiersJson == modifiersJson &&
            itemNote == trimmedNote;
      });

      final rawDisc = product['isDiscountable'];
      final bool isDisc = rawDisc != false && rawDisc != 0 && rawDisc != 'false';
      final int maxStock = int.tryParse(product['stock']?.toString() ?? '0') ?? 0;
      final int totalProductQtyInCart = _cart
          .where((item) => item['productId'] == product['id'])
          .fold<int>(0, (sum, item) => sum + ((item['quantity'] ?? 0) as num).toInt());

      if (trackStock && totalProductQtyInCart >= maxStock) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Stok tidak cukup')),
        );
        return;
      }

      if (index >= 0) {
        _cart[index]['quantity']++;
      } else {
        _cart.add({
          'productId': product['id'],
          'name': product['name'],
          'price': product['price'],
          'priceGofood': product['priceGofood'],
          'priceGrabfood': product['priceGrabfood'],
          'priceShopeefood': product['priceShopeefood'],
          'priceQpoon': product['priceQpoon'],
          'priceTiktok': product['priceTiktok'],
          'quantity': 1,
          'maxStock': product['stock'],
          'trackStock': product['trackStock'] == true,
          'isAutoDeduct': product['isAutoDeduct'] == true,
          'isDiscountable': isDisc,
          'modifiers': modifiers,
          'notes': trimmedNote,
          'fnbType': product['fnbType'] ?? 'OTHER',
          'categoryId': product['categoryId'],
        });
      }
      _recalculateEmployeeDiscount();
      if (_activeCustomerId != null || _voucherController.text.isNotEmpty) {
        _calculateDiscounts(setState);
      }
    });
  }

  void _recalculateEmployeeDiscount() {
    if (_employeeDiscountType == null || _employeeDiscountValue <= 0 || _cart.isEmpty) {
      _employeeDiscountAmount = 0;
      return;
    }
    if (_employeeDiscountType == 'NOMINAL' || _employeeDiscountType == 'FIXED') {
      _employeeDiscountAmount = _employeeDiscountValue > _discountableSubtotalAmount
          ? _discountableSubtotalAmount
          : _employeeDiscountValue;
    } else if (_employeeDiscountType == 'PERCENTAGE') {
      _employeeDiscountAmount = _discountableSubtotalAmount * (_employeeDiscountValue / 100);
    } else {
      _employeeDiscountAmount = _employeeDiscountValue > _discountableSubtotalAmount
          ? _discountableSubtotalAmount
          : _employeeDiscountValue;
    }
    if (_voucherController.text.isEmpty || _voucherController.text == (_employeeDiscountLabel ?? 'DISKON KARYAWAN')) {
      _voucherDiscountAmount = 0; // JANGAN duplikasi ke voucherDiscountAmount agar tidak terpotong 2x di grandTotal
    }
  }

  Future<void> _calculateDiscounts(StateSetter setPanelState) async {
    try {
      double totalQty = _cart.fold(0, (sum, item) => sum + (item['quantity'] as num));
      final res = await _apiService.calculatePosTotal(
        subtotal: _subtotalAmount,
        discountableSubtotal: _discountableSubtotalAmount,
        customerId: _activeCustomerId,
        voucherCode: _voucherController.text.trim(),
        pointsToUse: _usePoints ? _availablePoints : 0,
        totalQuantity: totalQty,
        items: _cart,
      );
      setPanelState(() {
        _memberDiscountAmount = (res['memberDiscountAmount'] ?? 0).toDouble();
        _voucherDiscountAmount = (res['voucherDiscountAmount'] ?? 0).toDouble();
        if (res['voucherBalanceRemaining'] != null) {
          _voucherBalanceRemaining = res['voucherBalanceRemaining'].toDouble();
        } else {
          _voucherBalanceRemaining = null;
        }
        _pointsUsed = (res['pointsUsed'] ?? 0).toDouble();
        _pointValueUsed = (res['pointValueUsed'] ?? 0).toDouble();
        _calculatedFinalTotal = (res['finalTotal'] ?? _subtotalAmount).toDouble();
        _pointsEarned = (res['pointsEarned'] ?? 0).toDouble();
      });
      // also update main screen to reflect grand total
      setState(() {});
    } catch (e) {
      print("Calc Error: $e");
    }
  }

  Future<void> _scanAivolaId(StateSetter setPanelState) async {
    final token = _aivolaIdController.text.trim();
    if (token.isEmpty) return;
    try {
      final res = await _apiService.scanEmployeeQr(token);
      setPanelState(() {
        _customerNameController.text = res['customer']['name'];
        _customerPhoneController.text = res['customer']['phone'] ?? '';
        _activeCustomerId = res['customer']['id'];
        _availablePoints = ((res['customer']?['points'] ?? 0) as num).toDouble();
        
        _employeeDiscountType = res['discount']['type'];
        _employeeDiscountValue = (res['discount']['value'] as num).toDouble();
        _employeeDiscountLabel = res['discount']?['label']?.toString() ?? 'DISKON KARYAWAN';

        _recalculateEmployeeDiscount();
        _voucherController.text = _employeeDiscountLabel!;
        _voucherDiscountAmount = 0; // Diskon karyawan sudah ditangani di _employeeDiscountAmount
      });
      await _calculateDiscounts(setPanelState);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Diskon Karyawan Diterapkan!'), backgroundColor: Colors.green));
      setState(() {});
    } catch (e) {
      // Jika gagal discan sebagai Karyawan, coba jadikan Voucher
      try {
        _voucherController.text = token;
        _aivolaIdController.clear();
        await _calculateDiscounts(setPanelState);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Diterapkan sebagai Voucher/Promo!'), backgroundColor: Colors.teal));
      } catch (err) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Kode tidak valid (Bukan ID maupun Voucher)'), backgroundColor: Colors.red));
      }
    }
  }

  IconData _getPaymentIcon(String name) {
    name = name.toLowerCase();
    if (name.contains('tunai') || name.contains('cash')) return Icons.payments_outlined;
    if (name.contains('qris')) return Icons.qr_code_scanner;
    if (name.contains('debit') || name.contains('credit') || name.contains('edc')) return Icons.credit_card_outlined;
    if (name.contains('transfer')) return Icons.account_balance_outlined;
    if (name.contains('gofood') || name.contains('grabfood') || name.contains('shopeefood') || name.contains('qpoon') || name.contains('tiktok')) return Icons.delivery_dining;
    return Icons.account_balance_wallet_outlined;
  }

  void _updateCartQty(int index, int delta) {
    setState(() {
      if (index >= 0 && index < _cart.length) {
        final newQty = _cart[index]['quantity'] + delta;
        if (newQty <= 0) {
          _cart.removeAt(index);
          if (_cart.isEmpty) {
            _employeeDiscountAmount = 0;
            _employeeDiscountType = null;
            _employeeDiscountValue = 0;
            _employeeDiscountLabel = null;
            _memberDiscountAmount = 0;
            _voucherDiscountAmount = 0;
          } else {
            _recalculateEmployeeDiscount();
            if (_activeCustomerId != null || _voucherController.text.isNotEmpty) {
              _calculateDiscounts(setState);
            }
          }
        } else {
          bool trackStock = _cart[index]['trackStock'] == true;
          int maxStock = int.tryParse(_cart[index]['maxStock']?.toString() ?? '0') ?? 0;
          final dynamic targetProdId = _cart[index]['productId'];
          final int totalProductQtyInCart = _cart
              .where((item) => item['productId'] == targetProdId)
              .fold<int>(0, (sum, item) => sum + ((item['quantity'] ?? 0) as num).toInt());

          if (!trackStock || delta <= 0 || (totalProductQtyInCart + delta) <= maxStock) {
            _cart[index]['quantity'] = newQty;
            _recalculateEmployeeDiscount();
            if (_activeCustomerId != null || _voucherController.text.isNotEmpty) {
              _calculateDiscounts(setState);
            }
          } else {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('Stok tidak cukup')),
            );
          }
        }
      }
    });
  }

  void _showTableLabelDialog() {
    final TextEditingController labelController = TextEditingController();
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Simpan ke Meja / Pelanggan'),
        content: TextField(
          controller: labelController,
          autofocus: true,
          decoration: InputDecoration(
            hintText: 'Contoh: Meja 12 atau Bpk Ahmad',
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text('Batal')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.blue[800], foregroundColor: Colors.white),
            onPressed: () async {
              if (labelController.text.trim().isEmpty) return;
              final name = labelController.text.trim();
              Navigator.pop(context);
              
              try {
                if (_activePendingBillId != null) {
                  try {
                    await _apiService.deletePendingPosBill(_activePendingBillId!);
                  } catch (_) {}
                }
                await _apiService.holdPosBill(name, _cart, 'WALK_IN');
                _clearCartAndInputs();
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Pesanan $name Berhasil Terkirim ke Kasir')));
              } catch (e) {
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Gagal: $e'), backgroundColor: Colors.red));
              }
            },
            child: Text('SIMPAN'),
          ),
        ],
      ),
    );
  }

  Future<void> _handleDirectMemberRegister(StateSetter setPanelState) async {
    final phone = _customerPhoneController.text.trim();
    if (phone.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Masukkan nomor HP terlebih dahulu')));
      return;
    }

    try {
      final result = await _apiService.registerDirectMember(
        phone: phone,
        name: _customerNameController.text.trim().isNotEmpty ? _customerNameController.text.trim() : null,
      );
      final customer = result['customer'];
      if (customer != null) {
        setPanelState(() {
          _activeCustomerId = customer['id'];
          if (_customerNameController.text.trim().isEmpty && customer['name'] != null) {
            _customerNameController.text = customer['name'];
          }
          _availablePoints = (customer['points'] ?? 0).toDouble();
          _calculateDiscounts(setPanelState);
        });
        setState(() {});
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Member "${customer['name']}" aktif! (Poin: ${(customer['points'] ?? 0).toInt()})'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Gagal: $e'), backgroundColor: Colors.red));
    }
  }

  Future<void> _lookupCustomerByPhone(String phone, StateSetter setPanelState) async {
    final cleanPhone = phone.trim();
    if (cleanPhone.length < 8) return;

    try {
      final results = await _apiService.searchCustomers(cleanPhone);
      if (results.isEmpty) return;

      final targetDigits = cleanPhone.replaceAll(RegExp(r'\D'), '');
      dynamic match;
      for (var c in results) {
        final cPhone = (c['phone'] ?? '').toString().replaceAll(RegExp(r'\D'), '');
        if (cPhone.isNotEmpty && (cPhone == targetDigits || (targetDigits.length >= 8 && cPhone.endsWith(targetDigits)))) {
          match = c;
          break;
        }
      }
      match ??= results.first;

      if (match != null) {
        setPanelState(() {
          _activeCustomerId = match['id'];
          if (_customerNameController.text.trim().isEmpty && match['name'] != null) {
            _customerNameController.text = match['name'];
          }
          _availablePoints = (match['points'] ?? 0).toDouble();
          _calculateDiscounts(setPanelState);
        });
        setState(() {});
      }
    } catch (e) {
      print('Auto-lookup customer error: $e');
    }
  }

  void _showCheckoutModal() {
    if (_cart.isEmpty) return;
    
    _saleType = 'DINE_IN';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => StatefulBuilder(
        builder: (context, setModalState) => Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(30)),
          ),
          padding: EdgeInsets.fromLTRB(24, 24, 24, MediaQuery.of(context).viewInsets.bottom + 24),
          child: _buildCheckoutContent(context, setModalState, isModal: true),
        ),
      ),
    );
  }

  Widget _buildCheckoutContent(BuildContext context, StateSetter setPanelState, {bool isModal = true}) {
    return SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.grey[300], borderRadius: BorderRadius.circular(2)))),
                SizedBox(height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Konfirmasi Checkout', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Colors.blue[900])),
                    IconButton(onPressed: () => Navigator.pop(context), icon: Icon(Icons.close, color: Colors.grey)),
                  ],
                ),
                SizedBox(height: 12),

                // Compact Cart Summary with Editable List
                Container(
                  padding: EdgeInsets.all(12),
                  decoration: BoxDecoration(color: Colors.blueGrey[50]?.withOpacity(0.5), borderRadius: BorderRadius.circular(12)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('${_cart.length} Item(s)', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[700])),
                          Text('Rp ${_grandTotal.toStringAsFixed(0)}', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: Colors.blue[800])),
                        ],
                      ),
                      if (_cart.isNotEmpty) ...[
                        Divider(height: 16, color: Colors.blueGrey[100]),
                        Container(
                          constraints: BoxConstraints(maxHeight: 200),
                          child: ListView.builder(
                            shrinkWrap: true,
                            itemCount: _cart.length,
                            itemBuilder: (context, i) {
                              final modLabels = _extractDisplayModifiers(_cart[i]['modifiers']);
                              final String modsStr = modLabels.isNotEmpty ? '\n${modLabels.join(', ')}' : '';
                              final String itemNote = (_cart[i]['notes'] ?? '').toString().trim();
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 10.0),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(_cart[i]['name'], style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12), overflow: TextOverflow.ellipsis),
                                          Text('Rp ${_getItemPrice(_cart[i]).toStringAsFixed(0)} x ${_cart[i]['quantity']}$modsStr', style: TextStyle(fontSize: 10, color: Colors.blueGrey[600])),
                                          SizedBox(height: 4),
                                          InkWell(
                                            onTap: () => _showItemNoteDialog(i, setPanelState),
                                            borderRadius: BorderRadius.circular(6),
                                            child: itemNote.isNotEmpty
                                                ? Container(
                                                    padding: EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                                                    decoration: BoxDecoration(
                                                      color: Colors.amber[50],
                                                      borderRadius: BorderRadius.circular(6),
                                                      border: Border.all(color: Colors.amber[300]!),
                                                    ),
                                                    child: Row(
                                                      mainAxisSize: MainAxisSize.min,
                                                      children: [
                                                        Icon(Icons.edit_note, size: 12, color: Colors.amber[900]),
                                                        SizedBox(width: 3),
                                                        Flexible(
                                                          child: Text(
                                                            'Ket: $itemNote',
                                                            style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Colors.amber[900]),
                                                            maxLines: 2,
                                                            overflow: TextOverflow.ellipsis,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  )
                                                : Padding(
                                                    padding: const EdgeInsets.symmetric(vertical: 2),
                                                    child: Row(
                                                      mainAxisSize: MainAxisSize.min,
                                                      children: [
                                                        Icon(Icons.edit_note, size: 13, color: Colors.blue[700]),
                                                        SizedBox(width: 3),
                                                        Text(
                                                          '+ Catatan',
                                                          style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Colors.blue[700]),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    SizedBox(width: 6),
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        InkWell(
                                          onTap: () => setPanelState(() => _updateCartQty(i, -1)),
                                          child: Container(padding: EdgeInsets.all(4), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(4), border: Border.all(color: Colors.red[200]!)), child: Icon(Icons.remove, size: 14, color: Colors.red)),
                                        ),
                                        SizedBox(width: 8),
                                        Text('${_cart[i]['quantity']}', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                                        SizedBox(width: 8),
                                        InkWell(
                                          onTap: () => setPanelState(() => _updateCartQty(i, 1)),
                                          child: Container(padding: EdgeInsets.all(4), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(4), border: Border.all(color: Colors.green[200]!)), child: Icon(Icons.add, size: 14, color: Colors.green)),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                SizedBox(height: 16),
                
                Text('Tipe Penjualan', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Colors.blueGrey[600], letterSpacing: 0.5)),
                SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _buildCompactSaleTypeChip('DINE_IN', 'Dine In', Icons.restaurant, setPanelState),
                    _buildCompactSaleTypeChip('TAKE_AWAY', 'Take Away', Icons.shopping_bag_outlined, setPanelState),
                    _buildCompactSaleTypeChip('GOFOOD', 'GoFood', Icons.delivery_dining, setPanelState),
                    _buildCompactSaleTypeChip('GRABFOOD', 'GrabFood', Icons.delivery_dining, setPanelState),
                    _buildCompactSaleTypeChip('SHOPEEFOOD', 'ShopeeFood', Icons.delivery_dining, setPanelState),
                    _buildCompactSaleTypeChip('QPOON', 'QPoon', Icons.delivery_dining, setPanelState),
                    _buildCompactSaleTypeChip('TIKTOK', 'Tiktok Go', Icons.delivery_dining, setPanelState),
                  ],
                ),
                SizedBox(height: 24),
                Text('Nama Pelanggan', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                SizedBox(height: 10),
                LayoutBuilder(
                  builder: (context, constraints) => RawAutocomplete<Object>(
                    optionsBuilder: (TextEditingValue textEditingValue) async {
                      if (textEditingValue.text.isEmpty) return const Iterable<Object>.empty();
                      final results = await _apiService.searchCustomers(textEditingValue.text);
                      return results.cast<Object>();
                    },
                    displayStringForOption: (option) => (option as Map<String, dynamic>)['name'],
                    onSelected: (Object selection) {
                      final sel = selection as Map<String, dynamic>;
                      setPanelState(() {
                        _customerNameController.text = sel['name'];
                        _customerPhoneController.text = sel['phone'] ?? '';
                        _activeCustomerId = sel['id'];
                        _availablePoints = (sel['points'] ?? 0).toDouble();
                        _calculateDiscounts(setPanelState);
                      });
                    },
                    fieldViewBuilder: (context, controller, focusNode, onFieldSubmitted) {
                      if (controller.text.isEmpty && _customerNameController.text.isNotEmpty) {
                        controller.text = _customerNameController.text;
                      }
                      controller.addListener(() {
                        _customerNameController.text = controller.text;
                      });

                      return TextField(
                        controller: controller,
                        focusNode: focusNode,
                        decoration: InputDecoration(
                          hintText: 'Cari atau ketik nama pembeli...',
                          contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                          prefixIcon: Icon(Icons.person_search, size: 20, color: Colors.blueGrey[400]),
                        ),
                      );
                    },
                    optionsViewBuilder: (context, onSelected, options) {
                      return Align(
                        alignment: Alignment.topLeft,
                        child: Material(
                          elevation: 4.0,
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            width: constraints.maxWidth,
                            constraints: BoxConstraints(maxHeight: 200),
                            child: ListView.builder(
                              padding: EdgeInsets.zero,
                              shrinkWrap: true,
                              itemCount: options.length,
                              itemBuilder: (BuildContext context, int index) {
                                final dynamic option = options.elementAt(index);
                                final bool isMember = option['isMember'] == true;
                                final int points = ((option['points'] ?? 0) as num).toInt();
                                return ListTile(
                                  title: Row(
                                    children: [
                                      Expanded(child: Text(option['name'], style: TextStyle(fontWeight: FontWeight.bold))),
                                      if (isMember) ...[
                                        SizedBox(width: 6),
                                        Container(
                                          padding: EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(color: Colors.green.shade50, borderRadius: BorderRadius.circular(4), border: Border.all(color: Colors.green.shade300)),
                                          child: Text('MEMBER', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.green.shade800)),
                                        ),
                                      ],
                                    ],
                                  ),
                                  subtitle: Text(
                                    '${option['phone'] ?? 'No HP tidak tersedia'}${isMember ? ' • $points Poin' : ''}',
                                    style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                                  ),
                                  leading: CircleAvatar(
                                    backgroundColor: isMember ? Colors.green.shade50 : Colors.blue[50],
                                    child: Icon(isMember ? Icons.stars_rounded : Icons.person, size: 18, color: isMember ? Colors.green.shade800 : Colors.blue[800]),
                                  ),
                                  onTap: () => onSelected(option),
                                );
                              },
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
                SizedBox(height: 16),
                Text('Pilih Karyawan / Salesperson', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                SizedBox(height: 10),
                DropdownButtonFormField<int?>(
                  decoration: InputDecoration(
                    contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                  ),
                  value: _selectedSalespersonId,
                  hint: Text('-- Tidak Ada / Default Kasir --', style: TextStyle(fontSize: 14)),
                  items: [
                    DropdownMenuItem<int?>(
                      value: null,
                      child: Text('-- Tidak Ada / Default Kasir --', style: TextStyle(fontSize: 14)),
                    ),
                    ..._salespersons.map((sp) {
                      return DropdownMenuItem<int?>(
                        value: sp['id'],
                        child: Text('${sp['name']} ${sp['jobTitle'] != null ? "(${sp['jobTitle']})" : ""}', style: TextStyle(fontSize: 14)),
                      );
                    }).toList(),
                  ],
                  onChanged: (val) {
                    setPanelState(() {
                      _selectedSalespersonId = val;
                    });
                    setState(() {});
                  },
                ),
                SizedBox(height: 16),
                Text('Nomor HP Pelanggan', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                SizedBox(height: 10),
                TextField(
                  controller: _customerPhoneController,
                  keyboardType: TextInputType.phone,
                  onChanged: (val) {
                    _phoneLookupTimer?.cancel();
                    _phoneLookupTimer = Timer(Duration(milliseconds: 600), () {
                      _lookupCustomerByPhone(val, setPanelState);
                    });
                  },
                  decoration: InputDecoration(
                    hintText: '0812xxxxxxxx',
                    contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                    suffixIcon: _activeCustomerId != null
                        ? Icon(Icons.check_circle, color: Colors.green[700])
                        : TextButton(
                            onPressed: () => _handleDirectMemberRegister(setPanelState),
                            child: Text('DAFTAR MEMBER', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.green[700])),
                          ),
                  ),
                ),

                // Card Informasi Member & Poin Pelanggan
                if (_activeCustomerId != null) ...[
                  Container(
                    margin: EdgeInsets.only(top: 10),
                    padding: EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.green.shade50,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: Colors.green.shade300, width: 1.2),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Icon(Icons.stars_rounded, color: Colors.green.shade700, size: 22),
                            SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'MEMBER AKTIF',
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.bold,
                                      letterSpacing: 0.8,
                                      color: Colors.green.shade800,
                                    ),
                                  ),
                                  Text(
                                    _customerNameController.text.isNotEmpty ? _customerNameController.text : 'Pelanggan',
                                    style: TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.green.shade900,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            InkWell(
                              onTap: () {
                                setPanelState(() {
                                  _activeCustomerId = null;
                                  _customerNameController.clear();
                                  _customerPhoneController.clear();
                                  _availablePoints = 0;
                                  _usePoints = false;
                                  _calculateDiscounts(setPanelState);
                                });
                                setState(() {});
                              },
                              child: Container(
                                padding: EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(6),
                                  border: Border.all(color: Colors.grey.shade300),
                                ),
                                child: Text('Ganti / Batal', style: TextStyle(fontSize: 11, color: Colors.grey.shade700)),
                              ),
                            ),
                          ],
                        ),
                        Divider(height: 16, color: Colors.green.shade200),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Icon(Icons.monetization_on_rounded, color: Colors.amber.shade700, size: 20),
                                SizedBox(width: 6),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('Poin Tersedia', style: TextStyle(fontSize: 11, color: Colors.grey.shade700)),
                                    Text(
                                      '${_availablePoints.toStringAsFixed(0)} Poin',
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.bold,
                                        color: _availablePoints > 0 ? Colors.green.shade900 : Colors.grey.shade700,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            if (_availablePoints > 0)
                              Row(
                                children: [
                                  Text(
                                    'Gunakan Poin',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: _usePoints ? Colors.green.shade800 : Colors.grey.shade700,
                                    ),
                                  ),
                                  Switch(
                                    value: _usePoints,
                                    activeColor: Colors.green.shade700,
                                    onChanged: (val) {
                                      setPanelState(() {
                                        _usePoints = val;
                                        _calculateDiscounts(setPanelState);
                                      });
                                    },
                                  ),
                                ],
                              )
                            else
                              Container(
                                padding: EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                decoration: BoxDecoration(
                                  color: Colors.grey.shade200,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text('0 Poin', style: TextStyle(fontSize: 11, color: Colors.grey.shade700, fontWeight: FontWeight.bold)),
                              ),
                          ],
                        ),
                        if (_pointsEarned > 0) ...[
                          SizedBox(height: 6),
                          Text(
                            '+${_pointsEarned.toInt()} Poin baru akan didapat dari transaksi ini',
                            style: TextStyle(fontSize: 11, color: Colors.teal.shade700, fontStyle: FontStyle.italic),
                          ),
                        ],
                      ],
                    ),
                  ),
                ] else if (_customerPhoneController.text.trim().length >= 8) ...[
                  Container(
                    margin: EdgeInsets.only(top: 10),
                    padding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.amber.shade50,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.amber.shade200),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.info_outline, size: 18, color: Colors.amber.shade800),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Nomor belum terdaftar member',
                            style: TextStyle(fontSize: 12, color: Colors.amber.shade900),
                          ),
                        ),
                        TextButton(
                          style: TextButton.styleFrom(
                            padding: EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                            backgroundColor: Colors.amber.shade700,
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                          ),
                          onPressed: () => _handleDirectMemberRegister(setPanelState),
                          child: Text('Daftar Sekarang', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                        ),
                      ],
                    ),
                  ),
                ],
                SizedBox(height: 24),

                // Loyalty Section
                Text('Scan / Input Aivola ID (Karyawan)', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _aivolaIdController,
                        decoration: InputDecoration(
                          hintText: 'Paste token Aivola ID',
                          contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                          suffixIcon: IconButton(
                            icon: Icon(Icons.qr_code_scanner, color: Colors.blueGrey),
                            onPressed: () async {
                              final scannedToken = await Navigator.push(
                                context,
                                MaterialPageRoute(builder: (_) => QRScannerScreen()),
                              );
                              if (scannedToken != null && scannedToken is String) {
                                _aivolaIdController.text = scannedToken;
                                _scanAivolaId(setPanelState); // Auto apply!
                              }
                            },
                          ),
                        ),
                      ),
                    ),
                    SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: () => _scanAivolaId(setPanelState),
                      child: Text('Terapkan'),
                      style: ElevatedButton.styleFrom(
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        padding: EdgeInsets.symmetric(vertical: 14, horizontal: 16),
                        backgroundColor: Colors.teal,
                        foregroundColor: Colors.white,
                      ),
                    ),
                  ],
                ),
                if (_employeeDiscountAmount > 0)
                  Padding(
                    padding: const EdgeInsets.only(top: 8.0),
                    child: Container(
                      padding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: Colors.teal.shade50,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.teal.shade200),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              'Diskon Karyawan Aktif: - Rp ${_employeeDiscountAmount.toStringAsFixed(0)}',
                              style: TextStyle(color: Colors.teal.shade800, fontWeight: FontWeight.bold, fontSize: 12),
                            ),
                          ),
                          InkWell(
                            onTap: () {
                              setPanelState(() {
                                _employeeDiscountAmount = 0;
                                _employeeDiscountType = null;
                                _employeeDiscountValue = 0;
                                _employeeDiscountLabel = null;
                                _aivolaIdController.clear();
                                if (_voucherController.text == 'DISKON KARYAWAN' ||
                                    _voucherController.text.startsWith('DISKON KARYAWAN')) {
                                  _voucherController.clear();
                                  _voucherDiscountAmount = 0;
                                }
                              });
                              setState(() {});
                            },
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 4.0),
                              child: Text(
                                'Hapus',
                                style: TextStyle(color: Colors.red.shade700, fontWeight: FontWeight.bold, fontSize: 12),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                SizedBox(height: 24),

                Text('Kode Voucher', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _voucherController,
                        decoration: InputDecoration(
                          hintText: 'Masukkan kode voucher',
                          contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                        ),
                      ),
                    ),
                    SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: () => _calculateDiscounts(setPanelState),
                      child: Text('Terapkan'),
                      style: ElevatedButton.styleFrom(
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        padding: EdgeInsets.symmetric(vertical: 14, horizontal: 16),
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 24),
                
                Container(
                  padding: EdgeInsets.all(16),
                  decoration: BoxDecoration(color: Colors.blueGrey[50], borderRadius: BorderRadius.circular(16)),
                  child: Column(
                    children: [
                      _buildSummaryRow('Subtotal Items', 'Rp ${_subtotalAmount.toStringAsFixed(0)}'),
                      if (_employeeDiscountAmount > 0)
                        _buildSummaryRow('Diskon Karyawan', '- Rp ${_employeeDiscountAmount.toStringAsFixed(0)}', isPositive: true),
                      if (_memberDiscountAmount > 0)
                        _buildSummaryRow('Diskon Member', '- Rp ${_memberDiscountAmount.toStringAsFixed(0)}', isPositive: true),
                      if (_voucherDiscountAmount > 0)
                        _buildSummaryRow('Voucher Dipakai', '- Rp ${_voucherDiscountAmount.toStringAsFixed(0)}', isPositive: true),
                      if (_voucherBalanceRemaining != null)
                        _buildSummaryRow('Sisa Saldo Giftcard', 'Rp ${_voucherBalanceRemaining!.toStringAsFixed(0)}', isPositive: false),
                      if (_pointValueUsed > 0)
                        _buildSummaryRow('Poin Ditukar', '- Rp ${_pointValueUsed.toStringAsFixed(0)}', isPositive: true),
                      if (_globalTaxRate > 0)
                        _buildSummaryRow('Pajak (${_globalTaxRate.toStringAsFixed(0)}%)', '+ Rp ${_taxAmount.toStringAsFixed(0)}'),
                      Divider(height: 24),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('TOTAL BAYAR', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                          Text('Rp ${_grandTotal.toStringAsFixed(0)}', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Colors.blue[800])),
                        ],
                      ),
                      if (_pointsEarned > 0) ...[
                        SizedBox(height: 8),
                        Text('+ ${_pointsEarned.toStringAsFixed(0)} Poin didapat!', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.orange[700])),
                      ]
                    ],
                  ),
                ),
                
                if (_saleType == 'WALK_IN' || _saleType == 'DINE_IN' || _saleType == 'TAKE_AWAY') ...[
                  SizedBox(height: 24),
                  Text('Metode Pembayaran', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                  SizedBox(height: 10),
                  GridView.count(
                    shrinkWrap: true,
                    physics: NeverScrollableScrollPhysics(),
                    crossAxisCount: 2,
                    childAspectRatio: 2.5,
                    crossAxisSpacing: 12,
                    mainAxisSpacing: 12,
                    children: ['Tunai', 'QRIS', 'EDC', 'Transfer'].map((method) {
                      final bool isSelected = _selectedPaymentMethod == method;
                      return InkWell(
                        onTap: () {
                          setPanelState(() {
                            _selectedPaymentMethod = method;
                            
                            if (method == 'Tunai') {
                               final cashAcc = _accounts.firstWhere(
                                 (a) => a['type'] == 'CASH' || a['name'].toString().toLowerCase().contains('tunai') || a['name'].toString().toLowerCase().contains('kas'),
                                 orElse: () => _accounts.firstWhere((a) => a['type'] == 'CASH', orElse: () => _accounts.isNotEmpty ? _accounts.first : null)
                               );
                               if (cashAcc != null) _selectedAccountId = cashAcc['id'];
                            } else if (method == 'QRIS') {
                               final qrisAcc = _accounts.firstWhere(
                                 (a) => a['name'].toString().toLowerCase().contains('qris'),
                                 orElse: () => _accounts.firstWhere(
                                   (a) => a['type'] == 'BANK',
                                   orElse: () => _accounts.firstWhere(
                                     (a) => a['type'] != 'CASH' && !a['name'].toString().toLowerCase().contains('tunai') && !a['name'].toString().toLowerCase().contains('kas'),
                                     orElse: () => _accounts.isNotEmpty ? _accounts.first : null
                                   )
                                 )
                               );
                               if (qrisAcc != null) _selectedAccountId = qrisAcc['id'];
                            } else {
                               final bankAcc = _accounts.firstWhere(
                                 (a) => a['type'] == 'BANK',
                                 orElse: () => _accounts.firstWhere(
                                   (a) => a['type'] != 'CASH' && !a['name'].toString().toLowerCase().contains('tunai') && !a['name'].toString().toLowerCase().contains('kas'),
                                   orElse: () => _accounts.isNotEmpty ? _accounts.first : null
                                 )
                               );
                               if (bankAcc != null) _selectedAccountId = bankAcc['id'];
                            }
                          });
                          setState(() {});
                        },
                        borderRadius: BorderRadius.circular(16),
                        child: Container(
                          padding: EdgeInsets.symmetric(horizontal: 12),
                          decoration: BoxDecoration(
                            border: Border.all(
                              color: isSelected ? Colors.green[600]! : Colors.grey[200]!,
                              width: isSelected ? 2 : 1.5,
                            ),
                            borderRadius: BorderRadius.circular(16),
                            color: isSelected ? Colors.green[50]?.withOpacity(0.3) : Colors.white,
                          ),
                          child: Row(
                            children: [
                              Icon(
                                _getPaymentIcon(method),
                                color: isSelected ? Colors.green[700] : Colors.grey[600],
                                size: 18,
                              ),
                              SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  method,
                                  style: TextStyle(
                                    fontWeight: isSelected ? FontWeight.w900 : FontWeight.bold,
                                    color: isSelected ? Colors.green[900] : Colors.blueGrey[800],
                                    fontSize: 12,
                                  ),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                ],
                
                SizedBox(height: 32),
                
                ...(() {
                  final bool isCash = _selectedPaymentMethod == 'Tunai';

                  if (!isCash) return <Widget>[];

                  return <Widget>[
                    Text('Uang Tunai Diterima', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                    SizedBox(height: 10),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: _getQuickCashOptions(_grandTotal).map((val) => Padding(
                          padding: const EdgeInsets.only(right: 8.0),
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              side: BorderSide(color: Colors.blue[100]!),
                              padding: EdgeInsets.symmetric(horizontal: 16),
                            ),
                            onPressed: () {
                              setPanelState(() {
                                _cashReceived = val;
                                _cashReceivedController.text = val.toStringAsFixed(0);
                              });
                            },
                            child: Text('Rp ${val.toStringAsFixed(0)}', style: TextStyle(fontSize: 12, color: Colors.blueGrey[700], fontWeight: FontWeight.bold)),
                          ),
                        )).toList(),
                      ),
                    ),
                    SizedBox(height: 16),
                    Text('Input Nominal Manual', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                    SizedBox(height: 10),
                    TextField(
                      controller: _cashReceivedController,
                      keyboardType: TextInputType.number,
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18),
                      onChanged: (val) {
                        setPanelState(() {
                          _cashReceived = double.tryParse(val) ?? 0;
                        });
                      },
                      decoration: InputDecoration(
                        hintText: '0',
                        contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                        filled: true,
                        fillColor: Colors.grey[50],
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                      ),
                    ),
                    SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Kembalian:', style: TextStyle(color: Colors.grey, fontSize: 12, fontWeight: FontWeight.bold)),
                        Text(
                          'Rp ${(_cashReceived - _grandTotal > 0 ? _cashReceived - _grandTotal : 0).toStringAsFixed(0)}',
                          style: TextStyle(fontWeight: FontWeight.w900, color: Colors.green[700], fontSize: 20),
                        ),
                      ],
                    ),
                  ];
                })(),
                
                ...(() {
                  final bool isNonCash = _selectedPaymentMethod != 'Tunai' && _selectedPaymentMethod != 'Aivola Pay' && _selectedPaymentMethod != 'Piutang';
                  if (!isNonCash) return <Widget>[];

                  return <Widget>[
                    Text(_selectedPaymentMethod == 'EDC' ? 'Nomor Referensi / Approval EDC (Opsional)' : 'Nomor Referensi/Approval (Opsional)', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[600])),
                    SizedBox(height: 10),
                    TextField(
                      controller: _paymentReferenceController,
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                      decoration: InputDecoration(
                        hintText: 'Contoh: 123456 (EDC)',
                        contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                        filled: true,
                        fillColor: Colors.grey[50],
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey[300]!)),
                      ),
                    ),
                  ];
                })(),

                SizedBox(height: 24),

                Row(
                  children: [
                    Expanded(
                      child: _isWaiterMode 
                        ? ElevatedButton.icon(
                            onPressed: () {
                              if (isModal) Navigator.pop(context);
                              _showTableLabelDialog();
                            },
                            icon: Icon(Icons.pause_circle_outline, color: Colors.white),
                            label: Text('SIMPAN PESANAN', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.amber[800],
                              padding: EdgeInsets.symmetric(vertical: 20),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            ),
                          )
                        : OutlinedButton.icon(
                            onPressed: () {
                              if (isModal) Navigator.pop(context);
                              _showTableLabelDialog();
                            },
                            icon: Icon(Icons.pause_circle_outline, color: Colors.amber[900]),
                            label: Text('HOLD', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.amber[900])),
                            style: OutlinedButton.styleFrom(
                              padding: EdgeInsets.symmetric(vertical: 20),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                              side: BorderSide(color: Colors.amber[900]!),
                            ),
                          ),
                    ),
                    if (!_isWaiterMode) ...[
                      SizedBox(width: 12),
                      Expanded(
                        flex: 2,
                        child: ElevatedButton(
                          onPressed: _isProcessingCheckout
                            ? null
                            : () {
                              if (_selectedAccountId == null) {
                                showDialog(
                                  context: context,
                                  builder: (context) => AlertDialog(
                                    title: Text('Akun Keuangan Belum Set'),
                                    content: Text('Silahkan buka pengaturan di Web Admin dan tambahkan Akun Keuangan (Kas/Bank) terlebih dahulu agar bisa menerima pembayaran.'),
                                    actions: [
                                      TextButton(onPressed: () => Navigator.pop(context), child: Text('OK')),
                                    ],
                                  ),
                                );
                                return;
                              }
                              _processCheckout(context, isModal: isModal, setPanelState: setPanelState);
                            },
                          style: ElevatedButton.styleFrom(
                            backgroundColor: _isProcessingCheckout ? Colors.grey[600] : Colors.blue[800],
                            padding: EdgeInsets.symmetric(vertical: 20),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            elevation: 4,
                          ),
                          child: _isProcessingCheckout
                            ? Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                  ),
                                  SizedBox(width: 10),
                                  Text('MEMPROSES...', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
                                ],
                              )
                            : Text('BAYAR SEKARANG', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
                        ),
                      ),
                    ],
                  ],
                ),
                SizedBox(height: 20),
              ],
            ),
    );
  }

  Widget _buildCompactSaleTypeChip(String type, String label, IconData icon, StateSetter setPanelState) {
    bool isSelected = _saleType == type;
    Color activeColor = Colors.blue[800]!;
    if (type == 'DINE_IN') activeColor = Colors.blue[800]!;
    if (type == 'TAKE_AWAY') activeColor = Colors.teal[700]!;
    if (type == 'GOFOOD') activeColor = Colors.red[800]!;
    if (type == 'GRABFOOD') activeColor = Colors.green[800]!;
    if (type == 'SHOPEEFOOD') activeColor = Colors.orange[800]!;
    if (type == 'QPOON') activeColor = Colors.amber[600]!;
    if (type == 'TIKTOK') activeColor = Colors.black87;

    return GestureDetector(
      onTap: () {
        setPanelState(() {
          _saleType = type;
          if (type == 'GOFOOD' || type == 'GRABFOOD' || type == 'SHOPEEFOOD' || type == 'QPOON' || type == 'TIKTOK') {
            _selectedPaymentMethod = type == 'GOFOOD' ? 'GoFood' : (type == 'GRABFOOD' ? 'GrabFood' : (type == 'SHOPEEFOOD' ? 'ShopeeFood' : (type == 'QPOON' ? 'QPoon' : 'Tiktok Go')));
            final marketAcc = _accounts.firstWhere(
              (a) => a['name'].toString().toLowerCase().contains('market') || a['name'].toString().toLowerCase().contains('delivery'),
              orElse: () => _accounts.isNotEmpty ? _accounts.first : null
            );
            if (marketAcc != null) _selectedAccountId = marketAcc['id'];
          } else if (type == 'WALK_IN' || type == 'DINE_IN' || type == 'TAKE_AWAY') {
            if (_selectedPaymentMethod == 'GoFood' || _selectedPaymentMethod == 'GrabFood' || _selectedPaymentMethod == 'ShopeeFood' || _selectedPaymentMethod == 'QPoon' || _selectedPaymentMethod == 'Tiktok Go') {
              _selectedPaymentMethod = 'Tunai';
              final cashAcc = _accounts.firstWhere((a) => a['type'] == 'CASH' || a['name'].toString().toLowerCase().contains('tunai'), orElse: () => _accounts.isNotEmpty ? _accounts.first : null);
              if (cashAcc != null) _selectedAccountId = cashAcc['id'];
            }
          }
        });
        setState(() {});
      },
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: isSelected ? activeColor : Colors.white,
          border: Border.all(color: isSelected ? activeColor : Colors.grey[300]!),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: isSelected ? Colors.white : Colors.blueGrey[600], size: 14),
            SizedBox(width: 6),
            Text(label, style: TextStyle(color: isSelected ? Colors.white : Colors.blueGrey[600], fontSize: 11, fontWeight: FontWeight.bold)),
          ],
        ),
      ),
    );
  }

  Widget _buildSaleTypeChip(String type, String label, IconData icon, StateSetter setPanelState) {
    bool isSelected = _saleType == type;
    Color activeColor = Colors.blue[800]!;
    if (type == 'DINE_IN') activeColor = Colors.blue[800]!;
    if (type == 'TAKE_AWAY') activeColor = Colors.teal[700]!;
    if (type == 'GOFOOD') activeColor = Colors.red[800]!;
    if (type == 'GRABFOOD') activeColor = Colors.green[800]!;
    if (type == 'SHOPEEFOOD') activeColor = Colors.orange[800]!;
    if (type == 'QPOON') activeColor = Colors.amber[600]!;
    if (type == 'TIKTOK') activeColor = Colors.black87;

    return Expanded(
      child: GestureDetector(
        onTap: () {
          setPanelState(() {
            _saleType = type;
            if (type == 'GOFOOD' || type == 'GRABFOOD' || type == 'SHOPEEFOOD' || type == 'QPOON' || type == 'TIKTOK') {
              _selectedPaymentMethod = type == 'GOFOOD' ? 'GoFood' : (type == 'GRABFOOD' ? 'GrabFood' : (type == 'SHOPEEFOOD' ? 'ShopeeFood' : (type == 'QPOON' ? 'QPoon' : 'Tiktok Go')));
              
              final marketAcc = _accounts.firstWhere(
                (a) => a['name'].toString().toLowerCase().contains('market') || a['name'].toString().toLowerCase().contains('delivery'),
                orElse: () => _accounts.isNotEmpty ? _accounts.first : null
              );
              if (marketAcc != null) {
                _selectedAccountId = marketAcc['id'];
              }
            } else if (type == 'WALK_IN' || type == 'DINE_IN' || type == 'TAKE_AWAY') {
              if (_selectedPaymentMethod == 'GoFood' || _selectedPaymentMethod == 'GrabFood' || _selectedPaymentMethod == 'ShopeeFood' || _selectedPaymentMethod == 'QPoon' || _selectedPaymentMethod == 'Tiktok Go') {
                _selectedPaymentMethod = 'Tunai';
                final cashAcc = _accounts.firstWhere((a) => a['type'] == 'CASH' || a['name'].toString().toLowerCase().contains('tunai'), orElse: () => _accounts.isNotEmpty ? _accounts.first : null);
                if (cashAcc != null) _selectedAccountId = cashAcc['id'];
              }
            }
          });
          setState(() {});
        },
        child: Container(
          padding: EdgeInsets.symmetric(vertical: 12),
          decoration: BoxDecoration(
            color: isSelected ? activeColor : Colors.white,
            border: Border.all(color: isSelected ? activeColor : Colors.grey[300]!),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            children: [
              Icon(icon, color: isSelected ? Colors.white : Colors.blueGrey[600], size: 20),
              SizedBox(height: 4),
              Text(label, style: TextStyle(color: isSelected ? Colors.white : Colors.blueGrey[600], fontSize: 12, fontWeight: FontWeight.bold)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSummaryRow(String label, String value, {bool isPositive = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(color: Colors.blueGrey[500], fontSize: 13, fontWeight: FontWeight.w500)),
          Text(value, style: TextStyle(color: isPositive ? Colors.blue[700] : Colors.blueGrey[700], fontSize: 13, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }

  Future<void> _processCheckout(BuildContext currentContext, {bool isModal = true, StateSetter? setPanelState}) async {
    if (_isProcessingCheckout) {
      print("[POS] Checkout already in progress, aborting duplicate attempt.");
      return;
    }
    setState(() => _isProcessingCheckout = true);
    if (setPanelState != null) {
      try {
        setPanelState(() => _isProcessingCheckout = true);
      } catch (_) {}
    }
    if (isModal) Navigator.pop(currentContext);

    // 1. Generate unique invoice number immediately on client for instant printing
    final randomSuffix = (100 + Random().nextInt(900)).toString();
    final generatedInvoiceNumber = 'POS-${DateTime.now().millisecondsSinceEpoch}-$randomSuffix';

    final checkoutItems = _cart.map((item) {
      final salePrice = _getItemPrice(item);
      return {
        ...item,
        'price': salePrice,
        'originalPrice': item['price'],
        'total': salePrice * item['quantity'],
      };
    }).toList();

    // Calculate fallback subtotal from items to protect against race conditions
    double itemsTotal = 0;
    for (final it in checkoutItems) {
      itemsTotal += (it['total'] as num? ?? 0).toDouble();
    }

    final deliveryMethod = _saleType == 'TAKE_AWAY'
        ? 'Take Away'
        : (_saleType == 'DINE_IN' ? 'Dine In' : (_saleType == 'WALK_IN' ? 'Walk-in' : _saleType));

    final authUser = Provider.of<AuthProvider>(context, listen: false);
    final cashierName = authUser.userName ?? 'Kasir';

    // SNAPSHOT ALL VALUES IMMUTABLY to avoid race conditions when _clearCartAndInputs runs in background!
    final double snapshotSubtotal = _subtotalAmount > 0 ? _subtotalAmount : itemsTotal;
    final double snapshotMemberDiscount = _memberDiscountAmount;
    final double snapshotEmployeeDiscount = _employeeDiscountAmount;
    final String? snapshotEmployeeDiscountLabel = _employeeDiscountLabel;
    final double snapshotVoucherDiscount = _voucherDiscountAmount > 0 ? _voucherDiscountAmount : _employeeDiscountAmount;
    final String? snapshotVoucherCode = _voucherController.text.trim().isNotEmpty
        ? _voucherController.text.trim()
        : (_employeeDiscountAmount > 0 ? (snapshotEmployeeDiscountLabel ?? 'DISKON KARYAWAN') : null);
    final double snapshotPointsUsed = _pointsUsed;
    final double snapshotPointsEarned = _pointsEarned;
    final double snapshotTaxRate = _globalTaxRate;
    final double snapshotTaxAmount = _taxAmount;
    
    // Protect against 0 total when items are present:
    double snapshotTotalAmount = _grandTotal;
    if (snapshotTotalAmount <= 0 && itemsTotal > 0 && snapshotMemberDiscount <= 0 && snapshotVoucherDiscount <= 0) {
      snapshotTotalAmount = itemsTotal + snapshotTaxAmount;
    }

    final int snapshotAccountId = _selectedAccountId!;
    final int? snapshotCustomerId = _activeCustomerId;
    final String snapshotCustomerName = _customerNameController.text.trim();
    final String snapshotCustomerPhone = _customerPhoneController.text.trim();
    final String snapshotSaleType = _saleType;
    final String snapshotPaymentMethod = _selectedPaymentMethod;
    final String snapshotPaymentRef = _paymentReferenceController.text.trim();
    final int? snapshotSalespersonId = _selectedSalespersonId;
    final String? snapshotNotes = snapshotPaymentMethod != 'Tunai' ? '[Metode: $snapshotPaymentMethod]' : null;
    final double snapshotCashReceived = _cashReceived > 0 ? _cashReceived : snapshotTotalAmount;
    final String snapshotDate = DateTime.now().toIso8601String();
    final int? pendingBillToDelete = _activePendingBillId;

    final saleData = {
      'invoiceNumber': generatedInvoiceNumber,
      'items': checkoutItems,
      'totalAmount': snapshotTotalAmount,
      'cashReceived': snapshotCashReceived,
      'paymentMethod': snapshotPaymentMethod,
      'paymentReference': snapshotPaymentRef,
      'customerName': snapshotCustomerName,
      'cashierName': cashierName,
      'taxRate': snapshotTaxRate,
      'memberDiscountAmount': snapshotMemberDiscount,
      'voucherDiscountAmount': snapshotVoucherDiscount,
      'voucherCode': snapshotVoucherCode,
      'pointsUsed': snapshotPointsUsed,
      'pointsEarned': snapshotPointsEarned,
      'subtotal': snapshotSubtotal,
      'saleType': snapshotSaleType,
      'deliveryMethod': deliveryMethod,
    };

    // 2. INSTANT PRINT: Send command immediately to thermal/label/kitchen/bar printers (<0.1s)
    // Jalankan secara berurutan (sequential) agar tidak terjadi tabrakan koneksi Bluetooth jika mencetak lebih dari 1 tiket.
    _printerService.getAutoPrintSettings().then((settings) async {
      if (settings['receipt'] == true) {
        await _printerService.printReceipt(saleData);
      }
      if (settings['kitchen'] == true) {
        if (settings['receipt'] == true) await Future.delayed(const Duration(milliseconds: 350));
        await _printerService.printKitchenReceipt(saleData);
      }
      if (settings['bar'] == true) {
        if (settings['receipt'] == true || settings['kitchen'] == true) {
          await Future.delayed(const Duration(milliseconds: 350));
        }
        await _printerService.printBarReceipt(saleData);
      }
      if (settings['label'] == true) {
        await Future.delayed(const Duration(milliseconds: 350));
        await _printerService.printStickerLabels(saleData);
      }
    });

    // Unfocus any active text fields to prevent keyboard lag
    FocusScope.of(context).unfocus();

    // 3. WRITE-AHEAD OFFLINE SAFEGUARD:
    // Simpan transaksi ke memori lokal tablet (Hive) TERLEBIH DAHULU sebelum kirim ke server!
    // Jika koneksi internet gantung, tablet mati mendadak, atau aplikasi ditutup paksa sebelum server merespon,
    // transaksi sudah terkunci aman di penyimpanan lokal dan pasti tersinkronisasi otomatis.
    final offlineSaleData = {
      'localInvoiceNumber': generatedInvoiceNumber,
      'invoiceNumber': generatedInvoiceNumber,
      'items': checkoutItems,
      'accountId': snapshotAccountId,
      'totalAmount': snapshotTotalAmount,
      'customerId': snapshotCustomerId,
      'customerName': snapshotCustomerName,
      'customerPhone': snapshotCustomerPhone,
      'saleType': snapshotSaleType,
      'deliveryMethod': deliveryMethod,
      'notes': snapshotNotes,
      'memberDiscountAmount': snapshotMemberDiscount,
      'voucherCode': snapshotVoucherCode,
      'voucherDiscountAmount': snapshotVoucherDiscount,
      'pointsUsed': snapshotPointsUsed,
      'pointsEarned': snapshotPointsEarned,
      'taxRate': snapshotTaxRate,
      'taxAmount': snapshotTaxAmount,
      'paymentMethod': snapshotPaymentMethod,
      'paymentReference': snapshotPaymentRef,
      'date': snapshotDate,
      'salespersonId': snapshotSalespersonId,
      'isSynced': false,
    };
    PosSyncManager.markInFlight(generatedInvoiceNumber);
    PosLocalDbService.saveOfflineSale(offlineSaleData);

    // 4. BACKGROUND STOCK DEDUCTION & CLOUD SYNC:
    // Process server checkout and stock deduction in background so cashier is never blocked!
    _apiService.checkoutPos(
      items: checkoutItems,
      accountId: snapshotAccountId,
      totalAmount: snapshotTotalAmount,
      customerId: snapshotCustomerId,
      customerName: snapshotCustomerName,
      customerPhone: snapshotCustomerPhone,
      saleType: snapshotSaleType,
      deliveryMethod: deliveryMethod,
      serviceFee: 0,
      markupPercentage: 0,
      notes: snapshotNotes,
      memberDiscountAmount: snapshotMemberDiscount,
      voucherCode: snapshotVoucherCode,
      voucherDiscountAmount: snapshotVoucherDiscount,
      pointsUsed: snapshotPointsUsed,
      pointsEarned: snapshotPointsEarned,
      offlineInvoiceNumber: generatedInvoiceNumber,
      taxRate: snapshotTaxRate,
      taxAmount: snapshotTaxAmount,
      pendingBillId: pendingBillToDelete,
      salespersonId: snapshotSalespersonId,
      paymentMethod: snapshotPaymentMethod,
      paymentReference: snapshotPaymentRef.isNotEmpty ? snapshotPaymentRef : null,
    ).then((response) async {
      print("=== [POS] BACKGROUND SYNC SUCCESS for $generatedInvoiceNumber ===");
      PosSyncManager.unmarkInFlight(generatedInvoiceNumber);
      await PosLocalDbService.removeOfflineSale(generatedInvoiceNumber);
      if (pendingBillToDelete != null) {
        _apiService.deletePendingPosBill(pendingBillToDelete).catchError((_) {});
      }
      if (mounted) {
        setState(() {});
      }
    }).catchError((e) async {
      print("=== [POS] SYNC FAILED, KEEPING IN OFFLINE QUEUE: $e ===");
      PosSyncManager.unmarkInFlight(generatedInvoiceNumber);
      await PosLocalDbService.saveOfflineSale(offlineSaleData);
      if (mounted) {
        setState(() {}); // refresh badge di icon cloud
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                Icon(Icons.cloud_off, color: Colors.white, size: 24),
                SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Koneksi Internet Terputus!\nTransaksi #$generatedInvoiceNumber tersimpan di tablet (Antrean Offline). Struk sudah tercetak & JANGAN input ulang. Sistem akan otomatis sinkron ke cloud saat internet kembali.',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                  ),
                ),
              ],
            ),
            backgroundColor: Colors.orange[900],
            duration: Duration(seconds: 7),
          ),
        );
      }
    });
      
      // Show success dialog and wait for user to click OK
      await showDialog(
        context: context,
        builder: (context) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          title: Column(
            children: [
              Icon(Icons.check_circle, color: Colors.green, size: 64),
              SizedBox(height: 16),
              Text('Transaksi Berhasil!', style: TextStyle(fontWeight: FontWeight.bold)),
            ],
          ),
          content: Text('Pesanan #$generatedInvoiceNumber telah sukses diproses.', textAlign: TextAlign.center, style: TextStyle(color: Colors.blueGrey)),
          actionsAlignment: MainAxisAlignment.center,
          actions: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ElevatedButton.icon(
                  onPressed: () => _printerService.printReceipt(saleData),
                  icon: Icon(Icons.print, color: Colors.white),
                  label: Text('CETAK STRUK', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.blue[800],
                    padding: EdgeInsets.symmetric(vertical: 16),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
                SizedBox(height: 8),
                ElevatedButton.icon(
                  onPressed: () => _printerService.printKitchenReceipt(saleData),
                  icon: Icon(Icons.restaurant, color: Colors.white),
                  label: Text('CETAK DAPUR (MAKANAN)', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                  style: ElevatedButton.styleFrom(
                    padding: EdgeInsets.symmetric(vertical: 16),
                    backgroundColor: Colors.orange[800],
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
                SizedBox(height: 8),
                ElevatedButton.icon(
                  onPressed: () => _printerService.printBarReceipt(saleData),
                  icon: Icon(Icons.local_cafe, color: Colors.white),
                  label: Text('CETAK BAR (MINUMAN)', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                  style: ElevatedButton.styleFrom(
                    padding: EdgeInsets.symmetric(vertical: 16),
                    backgroundColor: Colors.teal[800],
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
                SizedBox(height: 8),
                ElevatedButton.icon(
                  onPressed: () => _printerService.printStickerLabels(saleData),
                  icon: Icon(Icons.label_important_outline, color: Colors.white),
                  label: Text('CETAK LABEL STICKER', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                  style: ElevatedButton.styleFrom(
                    padding: EdgeInsets.symmetric(vertical: 16),
                    backgroundColor: Colors.amber[800],
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
                SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: () => _printerService.generateReceiptPreview(saleData),
                  icon: Icon(Icons.remove_red_eye_outlined),
                  label: Text('LIHAT PREVIEW', style: TextStyle(fontWeight: FontWeight.bold)),
                  style: OutlinedButton.styleFrom(
                    padding: EdgeInsets.symmetric(vertical: 16),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    side: BorderSide(color: Colors.blue[800]!),
                    foregroundColor: Colors.blue[800],
                  ),
                ),
                SizedBox(height: 8),
                TextButton(
                  onPressed: () {
                    Navigator.pop(context);
                  },
                  child: Text('OK, KEMBALI', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.blueGrey)),
                ),
              ],
            )
          ],
        ),
      );

    _clearCartAndInputs();
  }

  void _clearCartAndInputs() {
    setState(() {
      _isProcessingCheckout = false;
      _cart.clear();
      _activePendingBillId = null;
      _customerNameController.clear();
      _customerPhoneController.clear();
      _activeCustomerId = null;
      _aivolaIdController.clear();
      _voucherController.clear();
      _usePoints = false;
      _availablePoints = 0;
      _memberDiscountAmount = 0;
      _employeeDiscountAmount = 0;
      _employeeDiscountType = null;
      _employeeDiscountValue = 0;
      _employeeDiscountLabel = null;
      _voucherDiscountAmount = 0;
      _voucherBalanceRemaining = null;
      _pointsUsed = 0;
      _pointsEarned = 0;
      _pointValueUsed = 0;
      _calculatedFinalTotal = 0;
      _cashReceived = 0;
      _cashReceivedController.clear();
      _paymentReferenceController.clear();
    });
  }

  void _handleProductTap(dynamic p) {
    if (p['customizations'] != null && (p['customizations'] as List).isNotEmpty) {
      _showCustomizationDialog(p);
    } else {
      _addToCart(p);
    }
  }

  void _showCustomizationDialog(dynamic p) {
    List<Map<String, dynamic>> selectedModifiers = [];
    final TextEditingController itemNoteController = TextEditingController();
    
    showDialog(
      context: context,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              title: Text('Kustomisasi: ${p['name']}'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    ...(p['customizations'] as List).map<Widget>((pc) {
                      final group = pc['Group'];
                      if (group == null) return SizedBox();
                      
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8.0),
                            child: Text(
                              '${group['name']} ${group['isRequired'] == true ? "(Wajib)" : ""}',
                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                            ),
                          ),
                          ...(group['options'] ?? []).map<Widget>((opt) {
                            final int idx = selectedModifiers.indexWhere((m) => m['optionId'] == opt['id']);
                            final bool isSelected = idx >= 0;
                            
                            return CheckboxListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(opt['name']),
                              subtitle: (opt['price'] ?? 0) > 0 ? Text('+Rp ${opt['price']}') : null,
                              value: isSelected,
                              onChanged: (bool? val) {
                                if (val == true) {
                                  int currentSelected = selectedModifiers.where((m) => m['groupId'] == group['id']).length;
                                  if (group['maxSelections'] > 1 && currentSelected >= group['maxSelections']) {
                                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Maksimal ${group['maxSelections']} pilihan untuk ${group['name']}')));
                                    return;
                                  }
                                }
                                setDialogState(() {
                                  if (val == true) {
                                    if (group['maxSelections'] == 1) {
                                      selectedModifiers.removeWhere((m) => m['groupId'] == group['id']);
                                    }
                                    selectedModifiers.add({
                                      'groupId': group['id'],
                                      'groupName': group['name'],
                                      'optionId': opt['id'],
                                      'id': opt['id'],
                                      'optionName': opt['name'],
                                      'name': opt['name'],
                                      'price': opt['price'],
                                    });
                                  } else {
                                    selectedModifiers.removeWhere((m) => m['optionId'] == opt['id']);
                                  }
                                });
                              },
                            );
                          }).toList(),
                          Divider(),
                        ],
                      );
                    }).toList(),
                    SizedBox(height: 6),
                    TextField(
                      controller: itemNoteController,
                      maxLength: 120,
                      decoration: InputDecoration(
                        labelText: 'Catatan (opsional)',
                        hintText: 'Contoh: tidak pedas, es sedikit...',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                        contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      ),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: Text('Batal'),
                ),
                ElevatedButton(
                  onPressed: () {
                    for (var pc in (p['customizations'] as List)) {
                      final group = pc['Group'];
                      if (group != null && group['isRequired'] == true) {
                        int selectedInGroup = selectedModifiers.where((m) => m['groupId'] == group['id']).length;
                        if (selectedInGroup < (group['minSelections'] ?? 1)) {
                          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Kustomisasi ${group['name']} wajib dipilih!')));
                          return;
                        }
                      }
                      if (group != null) {
                        int selectedInGroup = selectedModifiers.where((m) => m['groupId'] == group['id']).length;
                        if (selectedInGroup > (group['maxSelections'] ?? 1)) {
                          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Kustomisasi ${group['name']} maksimal ${group['maxSelections']} pilihan!')));
                          return;
                        }
                      }
                    }
                    Navigator.pop(context);
                    _addToCart(p, modifiers: selectedModifiers, notes: itemNoteController.text.trim());
                  },
                  child: Text('Tambah'),
                )
              ],
            );
          }
        );
      }
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Color(0xFFF7F8FA),
      appBar: AppBar(
        automaticallyImplyLeading: false,
        leading: IconButton(
          icon: Icon(Icons.arrow_back),
          onPressed: () => Navigator.pop(context),
        ),
        title: Text('POS', style: TextStyle(fontWeight: FontWeight.w900)),
        backgroundColor: Colors.white,
        elevation: 0.5,
        foregroundColor: Colors.black,
        actions: [
          (() {
            final int pendingSyncCount = PosSyncManager.getPendingCount();
            if (pendingSyncCount == 0) {
              return IconButton(
                icon: Icon(Icons.cloud_done_rounded, color: Colors.teal[600], size: 22),
                tooltip: 'Cloud: Semua transaksi tersinkron',
                onPressed: () {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Row(
                        children: [
                          Icon(Icons.check_circle, color: Colors.white, size: 20),
                          SizedBox(width: 8),
                          Text('Semua transaksi kasir sudah tersinkron ke cloud.'),
                        ],
                      ),
                      backgroundColor: Colors.teal[700],
                      duration: Duration(seconds: 2),
                    ),
                  );
                },
              );
            }

            return IconButton(
              icon: Badge(
                label: Text(pendingSyncCount.toString()),
                child: Icon(Icons.cloud_upload_rounded, color: Colors.orange[900], size: 24),
              ),
              tooltip: 'Sinkronkan $pendingSyncCount Transaksi Offline',
              onPressed: () async {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Row(
                      children: [
                        SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        ),
                        SizedBox(width: 12),
                        Text('Menyinkronkan transaksi offline...'),
                      ],
                    ),
                    duration: Duration(seconds: 1),
                  ),
                );
                final lastError = await PosSyncManager.syncOfflineSales(force: true);
                setState(() {});
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(
                      PosSyncManager.getPendingCount() == 0
                          ? 'Semua transaksi offline berhasil disinkronkan!'
                          : (lastError != null 
                              ? 'Gagal sinkron: $lastError'
                              : 'Beberapa transaksi gagal disinkronkan. Periksa koneksi internet.'),
                    ),
                    backgroundColor: PosSyncManager.getPendingCount() == 0 ? Colors.green : Colors.red,
                  ),
                );
              },
            );
          })(),
          Consumer<SocketService>(
            builder: (context, socket, _) => IconButton(
              icon: Badge(
                label: Text(socket.newOrders.length.toString()),
                isLabelVisible: socket.newOrders.isNotEmpty,
                child: Icon(Icons.shopping_bag_outlined, color: Colors.orange[800]),
              ),
              onPressed: () => _showIncomingOrdersModal(context),
            ),
          ),
          IconButton(
            icon: Icon(Icons.sync_rounded, color: Colors.blue[800]),
            tooltip: 'Perbarui Menu & Promo',
            onPressed: () async {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Row(
                    children: [
                      SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)),
                      SizedBox(width: 12),
                      Text('Memperbarui data produk & promo dari server...'),
                    ],
                  ),
                  duration: Duration(seconds: 1),
                ),
              );
              await _fetchData();
              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Katalog produk & diskon berhasil disinkronkan!'), backgroundColor: Colors.green),
                );
              }
            },
          ),
          IconButton(
            icon: Icon(Icons.print_outlined, color: Colors.blue[800]),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (context) => PrinterSettingsScreen())),
          ),
          IconButton(
            icon: Icon(Icons.pause_circle_outline, color: Colors.blue[800]),
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (context) => PosPendingBillsScreen()),
              ).then((selectedBill) {
                if (selectedBill != null) {
                  setState(() {
                    _cart = ((selectedBill['items'] as List?) ?? [])
                        .map((it) => _normalizePendingCartItem(it))
                        .toList();
                    _activePendingBillId = selectedBill['id'];
                  });
                }
              });
            },
          ),
          IconButton(
            icon: Icon(_isWaiterMode ? Icons.person_outline : Icons.point_of_sale),
            onPressed: () => _toggleWaiterMode(!_isWaiterMode),
          ),
          PopupMenuButton<String>(
            onSelected: (val) {
              if (val == 'history') Navigator.push(context, MaterialPageRoute(builder: (context) => PosOrderHistoryScreen()));
              if (val == 'closing') Navigator.push(context, MaterialPageRoute(builder: (context) => PosClosingScreen()));
              if (val == 'refresh') _fetchData();
              if (val == 'test_sound') Provider.of<SocketService>(context, listen: false).testNotificationSound();
            },
            itemBuilder: (context) => [
              if (_userRole != 'OPERATIONAL' && _userRole != 'CASHIER')
                PopupMenuItem(value: 'history', child: ListTile(leading: Icon(Icons.history), title: Text('Riwayat Pesanan'), dense: true)),
              PopupMenuItem(value: 'closing', child: ListTile(leading: Icon(Icons.lock_clock), title: Text('Tutup Kasir (Closing)'), dense: true)),
              PopupMenuItem(value: 'refresh', child: ListTile(leading: Icon(Icons.refresh), title: Text('Sinkronisasi Data'), dense: true)),
              PopupMenuItem(value: 'test_sound', child: ListTile(leading: Icon(Icons.volume_up), title: Text('Tes Suara'), dense: true)),
            ],
          ),
        ],
      ),
      body: _isLoading
          ? Center(child: CircularProgressIndicator())
          : Column(
              children: [
                // Top Search & Categories
                Padding(
                  padding: const EdgeInsets.all(16.0),
                  child: TextField(
                    onChanged: (val) => setState(() => _searchQuery = val),
                    decoration: InputDecoration(
                      hintText: 'Cari menu...',
                      prefixIcon: Icon(Icons.search),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      filled: true,
                      fillColor: Colors.grey[50],
                    ),
                  ),
                ),
                
                Container(
                  height: 40,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    padding: EdgeInsets.symmetric(horizontal: 16),
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(right: 8.0),
                        child: ChoiceChip(
                          label: Text('Semua'),
                          selected: _selectedCategoryId == null,
                          onSelected: (val) => setState(() => _selectedCategoryId = null),
                          selectedColor: Colors.green[100],
                          backgroundColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10), side: BorderSide(color: Colors.grey[300]!)),
                        ),
                      ),
                      ..._categories.map((cat) => Padding(
                        padding: const EdgeInsets.only(right: 8.0),
                        child: ChoiceChip(
                          label: Text(cat['name']),
                          selected: _selectedCategoryId == cat['id'],
                          onSelected: (val) => setState(() => _selectedCategoryId = val ? cat['id'] : null),
                          selectedColor: Colors.green[100],
                          backgroundColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10), side: BorderSide(color: Colors.grey[300]!)),
                        ),
                      )).toList(),
                    ],
                  ),
                ),

                SizedBox(height: 16),

                // Grid of Products
                Expanded(
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final bool isLargeScreen = constraints.maxWidth > 900;
                      int cols = 2;
                      
                      // Calculate columns considering side panel space if large screen
                      double availableWidth = isLargeScreen ? constraints.maxWidth - 400 : constraints.maxWidth;
                      
                      if (availableWidth > 1400) cols = 10;
                      else if (availableWidth > 1200) cols = 8;
                      else if (availableWidth > 1000) cols = 6;
                      else if (availableWidth > 800) cols = 4;
                      else if (availableWidth > 600) cols = 3;
                      
                      Widget mainContent = _filteredProducts.isEmpty
                          ? Center(child: Text('Tidak ada produk ditemukan'))
                          : GridView.builder(
                              padding: EdgeInsets.all(12),
                              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                crossAxisCount: cols,
                                childAspectRatio: 0.68,
                                crossAxisSpacing: 8,
                                mainAxisSpacing: 8,
                                ),
                          itemCount: _filteredProducts.length,
                          itemBuilder: (context, i) {
                            final p = _filteredProducts[i];
                            final int cartQty = _cart.where((item) => item['productId'] == p['id']).fold(0, (sum, item) => sum + (item['quantity'] as int));
                            final bool trackStock = p['trackStock'] == true;
                            final bool isAutoDeduct = p['isAutoDeduct'] == true;
                            final double currentStock = double.tryParse(p['stock']?.toString() ?? '0') ?? 0;
                            final bool isOutOfStock = trackStock && currentStock <= 0;

                            return GestureDetector(
                              onTap: isOutOfStock 
                                ? () => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Stok habis!'), duration: Duration(milliseconds: 500))) 
                                : () => _handleProductTap(p),
                              child: Container(
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(16),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withOpacity(0.04),
                                      blurRadius: 8,
                                      offset: Offset(0, 2),
                                    ),
                                  ],
                                  border: Border.all(color: Colors.grey[100]!, width: 1),
                                ),
                                child: Stack(
                                  children: [
                                    // Vertical Stripe Background
                                    Positioned.fill(
                                      child: Align(
                                        alignment: Alignment.center,
                                        child: Container(
                                          width: constraints.maxWidth / cols * 0.3,
                                          color: Color(0xFFEDF2F7),
                                        ),
                                      ),
                                    ),
                                    Center(
                                      child: Column(
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        crossAxisAlignment: CrossAxisAlignment.center,
                                        children: [
                                          // Product Image Area (Iconic)
                                          Icon(Icons.coffee, size: 28, color: Color(0xFF2D3748)),
                                          SizedBox(height: 12),
                                          // Name
                                          Padding(
                                            padding: const EdgeInsets.symmetric(horizontal: 8.0),
                                            child: Text(
                                              p['name'], 
                                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF1A202C)),
                                              textAlign: TextAlign.center,
                                              maxLines: 2,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ),
                                          SizedBox(height: 4),
                                          // Price
                                          Text(
                                            'Rp ${p['price']}', 
                                            style: TextStyle(fontWeight: FontWeight.w900, fontSize: 13, color: Color(0xFF2D3748)),
                                            textAlign: TextAlign.center,
                                          ),
                                          SizedBox(height: 8),
                                        ],
                                      ),
                                    ),
                                    if (cartQty > 0)
                                      Positioned(
                                        top: 8,
                                        right: 8,
                                        child: CircleAvatar(
                                          radius: 10,
                                          backgroundColor: Colors.blue[800],
                                          child: Text('$cartQty', style: TextStyle(fontSize: 9, color: Colors.white, fontWeight: FontWeight.bold)),
                                        ),
                                      ),
                                    if (isOutOfStock)
                                      Positioned.fill(
                                        child: Container(
                                          decoration: BoxDecoration(
                                            color: Colors.white.withOpacity(0.7),
                                            borderRadius: BorderRadius.circular(16),
                                          ),
                                          child: Center(
                                            child: Container(
                                              padding: EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                                              decoration: BoxDecoration(
                                                color: Colors.red[600],
                                                borderRadius: BorderRadius.circular(8),
                                                boxShadow: [BoxShadow(color: Colors.black12, blurRadius: 4, offset: Offset(0, 2))],
                                              ),
                                              child: Text('HABIS', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12, letterSpacing: 1)),
                                            ),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            );
                          },
                        );

                      if (isLargeScreen) {
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(child: mainContent),
                            Container(
                              width: 400,
                              decoration: BoxDecoration(
                                color: Colors.white,
                                border: Border(left: BorderSide(color: Colors.grey[300]!, width: 2)),
                                boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.05), blurRadius: 10, offset: Offset(-2, 0))],
                              ),
                              child: _cart.isEmpty
                                  ? Center(child: Column(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        Icon(Icons.shopping_basket_outlined, size: 64, color: Colors.grey[300]),
                                        SizedBox(height: 16),
                                        Text('Keranjang Kosong', style: TextStyle(color: Colors.grey[500], fontWeight: FontWeight.bold)),
                                      ],
                                    ))
                                  : Padding(
                                      padding: const EdgeInsets.all(16.0),
                                      child: _buildCheckoutContent(context, setState, isModal: false),
                                    ),
                            ),
                          ],
                        );
                      }

                      return mainContent;
                    },
                  ),
                ),
              ],
            ),
      floatingActionButton: LayoutBuilder(
        builder: (context, constraints) {
          final bool isLargeScreen = constraints.maxWidth > 900;
          if (isLargeScreen) return SizedBox();
          
          return _cart.isNotEmpty
              ? FloatingActionButton.extended(
                  onPressed: _showCheckoutModal,
                  backgroundColor: Colors.blue[800],
                  label: Text('LIHAT KERANJANG (${_cart.length})', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                  icon: Icon(Icons.shopping_basket, color: Colors.white),
                )
              : SizedBox();
        },
      ),
    );
  }

  void _updateMobileOrderStatus(int orderId, String newStatus) async {
    showDialog(
      context: context,
      builder: (context) => Center(child: CircularProgressIndicator()),
    );

    try {
      Map<String, dynamic> data = {'status': newStatus};
      if (newStatus == 'PAID' || newStatus == 'PROCESSING') {
        data['accountId'] = _selectedAccountId;
      }

      await _apiService.patch('/sales/$orderId/status', data);
      Navigator.pop(context); // Close loading

      final socketService = Provider.of<SocketService>(context, listen: false);
      
      if (newStatus == 'PAID' || newStatus == 'COMPLETED' || newStatus == 'CANCELLED') {
        socketService.removeOrder(orderId);
      } else {
        // Update local status in the list so UI reflects the change
        final index = socketService.newOrders.indexWhere((o) => o['id'] == orderId);
        if (index != -1) {
          socketService.newOrders[index]['status'] = newStatus;
          socketService.notifyListeners(); // Trigger UI update
          // Auto-cetak tiket Dapur, Bar & Label Cup saat kasir klik TERIMA (sesuai setting printer)
          if (newStatus == 'PROCESSING') {
            _printMobileOrderTickets(
              Map<String, dynamic>.from(socketService.newOrders[index]),
              printKasir: false,
              printKitchen: true,
              printBar: true,
              printLabel: true,
              respectAutoPrintSettings: true,
              silentIfNoPrinter: true,
            );
          }
        }
      }

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Pesanan diperbarui ke $newStatus'), backgroundColor: Colors.green),
      );
    } catch (e) {
      Navigator.pop(context);
      if (newStatus == 'CANCELLED' || newStatus == 'COMPLETED' || e.toString().contains('404')) {
        Provider.of<SocketService>(context, listen: false).removeOrder(orderId);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Pesanan telah dihapus dari daftar.'), backgroundColor: Colors.orange),
        );
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal memperbarui: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  void _completeMobileOrderWithPayment({
    required Map<String, dynamic> order,
    required String paymentMethod,
    required double paidAmount,
    required double changeAmount,
    String? reference,
    bool shouldPrint = true,
  }) async {
    final orderId = order['id'];
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (context) => Center(child: CircularProgressIndicator()),
    );

    try {
      String normMethod = 'TUNAI';
      final pmUpper = paymentMethod.toUpperCase();
      if (pmUpper.contains('QRIS')) normMethod = 'QRIS';
      else if (pmUpper.contains('TRANSFER')) normMethod = 'TRANSFER';
      else if (pmUpper.contains('EDC')) normMethod = 'EDC';

      final Map<String, dynamic> data = {
        'status': 'COMPLETED',
        'paymentMethod': normMethod,
        'paidAmount': paidAmount,
        'changeAmount': changeAmount,
      };
      if (reference != null && reference.isNotEmpty) {
        data['paymentReference'] = reference;
      }
      if (_selectedAccountId != null) {
        data['accountId'] = _selectedAccountId;
      }

      await _apiService.patch('/sales/$orderId/status', data);
      Navigator.pop(context); // Close loading

      final socketService = Provider.of<SocketService>(context, listen: false);
      socketService.removeOrder(orderId);

      if (shouldPrint) {
        final String prevStatus = (order['status'] ?? '').toString().toUpperCase();
        final bool alreadySentToKitchen = prevStatus == 'PROCESSING' || prevStatus == 'READY';
        _printMobileOrderTickets(
          order,
          printKasir: true,
          printKitchen: !alreadySentToKitchen,
          printBar: !alreadySentToKitchen,
          printLabel: !alreadySentToKitchen,
          respectAutoPrintSettings: true,
          paymentMethodOverride: normMethod,
          paidAmountOverride: paidAmount,
          changeAmountOverride: changeAmount,
        );
      }

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Pembayaran #${order['invoiceNumber']} berhasil diselesaikan!'),
          backgroundColor: Colors.green,
        ),
      );
    } catch (e) {
      Navigator.pop(context); // Close loading
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Gagal menyelesaikan pembayaran: $e'), backgroundColor: Colors.red),
      );
    }
  }

  String _formatMobileOrderPaymentLabel(Map<String, dynamic> order) {
    final pm = (order['paymentMethod'] ?? '').toString().trim();
    final pmUpper = pm.toUpperCase();
    final rawNotes = (order['notes'] ?? '').toString();
    if (pmUpper == 'POIN') return 'POIN';
    if (rawNotes.contains('[MIDTRANS]') ||
        rawNotes.contains('[XENDIT]') ||
        (order['platformFee'] is num && (order['platformFee'] as num) > 0) ||
        pmUpper.contains('ONLINE')) {
      return 'ONLINE (AIVOLA)';
    }
    return pm.isNotEmpty ? pm : 'Bayar di Kasir';
  }

  Map<String, dynamic> _buildMobileOrderPrintPayload(
    Map<String, dynamic> order, {
    String? paymentMethodOverride,
    double? paidAmountOverride,
    double? changeAmountOverride,
  }) {
    final payload = Map<String, dynamic>.from(order);
    final totalAmt = (order['totalAmount'] is num)
        ? (order['totalAmount'] as num).toDouble()
        : double.tryParse(order['totalAmount']?.toString() ?? '0') ?? 0.0;
    payload['notes'] = PrinterService.sanitizeOrderNotes(order['notes']);
    payload['paymentMethod'] = paymentMethodOverride ?? _formatMobileOrderPaymentLabel(order);
    payload['paidAmount'] = paidAmountOverride ?? totalAmt;
    payload['cashReceived'] = paidAmountOverride ?? totalAmt;
    payload['changeAmount'] = changeAmountOverride ?? 0.0;
    payload['cashierName'] = order['salespersonName'] ?? 'Pesanan Online';
    return payload;
  }

  Future<void> _printMobileOrderTickets(
    Map<String, dynamic> order, {
    bool printKasir = true,
    bool printKitchen = true,
    bool printBar = true,
    bool printLabel = false,
    bool respectAutoPrintSettings = false,
    bool silentIfNoPrinter = false,
    String? paymentMethodOverride,
    double? paidAmountOverride,
    double? changeAmountOverride,
  }) async {
    try {
      final settings = await _printerService.getAutoPrintSettings();
      final doKasir = printKasir && (!respectAutoPrintSettings || (settings['receipt'] ?? true));
      final doKitchen = printKitchen && (!respectAutoPrintSettings || (settings['kitchen'] ?? false));
      final doBar = printBar && (!respectAutoPrintSettings || (settings['bar'] ?? false));
      final doLabel = printLabel && (!respectAutoPrintSettings || (settings['label'] ?? false));

      final payload = _buildMobileOrderPrintPayload(
        order,
        paymentMethodOverride: paymentMethodOverride,
        paidAmountOverride: paidAmountOverride,
        changeAmountOverride: changeAmountOverride,
      );

      final List<String> printed = [];
      if (doKasir) {
        final ok = await _printerService.printReceipt(payload);
        if (ok) printed.add('Kasir');
      }
      if (doKitchen) {
        final ok = await _printerService.printKitchenReceipt(payload);
        if (ok) printed.add('Dapur');
      }
      if (doBar) {
        final ok = await _printerService.printBarReceipt(payload);
        if (ok) printed.add('Bar');
      }
      if (doLabel) {
        final ok = await _printerService.printStickerLabels(payload);
        if (ok) printed.add('Label Cup');
      }

      if (!mounted) return;
      if (printed.isNotEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Struk ${printed.join(' + ')} berhasil dicetak!'),
            backgroundColor: Colors.green[700],
            duration: const Duration(seconds: 3),
          ),
        );
      } else if (!silentIfNoPrinter) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Printer belum terhubung. Cek pengaturan printer di POS.'),
            backgroundColor: Colors.orange,
          ),
        );
      }
    } catch (e) {
      if (!silentIfNoPrinter && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal mencetak struk: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  void _showMobilePrintOptionsSheet(Map<String, dynamic> order) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (sheetCtx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Cetak Struk • ${order['invoiceNumber'] ?? ''}',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.blueGrey[900]),
              ),
              const SizedBox(height: 12),
              ListTile(
                leading: Icon(Icons.print_rounded, color: Colors.blue[800]),
                title: const Text('Cetak Semua (Kasir + Dapur + Bar + Label)', style: TextStyle(fontWeight: FontWeight.w600)),
                subtitle: const Text('Cetak struk pelanggan sekaligus tiket produksi & stiker cup'),
                onTap: () {
                  Navigator.pop(sheetCtx);
                  _printMobileOrderTickets(order, printKasir: true, printKitchen: true, printBar: true, printLabel: true);
                },
              ),
              ListTile(
                leading: Icon(Icons.receipt_long_rounded, color: Colors.teal[700]),
                title: const Text('Struk Kasir Saja', style: TextStyle(fontWeight: FontWeight.w600)),
                onTap: () {
                  Navigator.pop(sheetCtx);
                  _printMobileOrderTickets(order, printKasir: true, printKitchen: false, printBar: false);
                },
              ),
              ListTile(
                leading: Icon(Icons.restaurant_rounded, color: Colors.orange[800]),
                title: const Text('Tiket Dapur & Bar Saja', style: TextStyle(fontWeight: FontWeight.w600)),
                onTap: () {
                  Navigator.pop(sheetCtx);
                  _printMobileOrderTickets(order, printKasir: false, printKitchen: true, printBar: true);
                },
              ),
              ListTile(
                leading: Icon(Icons.label_outline_rounded, color: Colors.purple[700]),
                title: const Text('Stiker Label Cup Saja', style: TextStyle(fontWeight: FontWeight.w600)),
                onTap: () {
                  Navigator.pop(sheetCtx);
                  _printMobileOrderTickets(order, printKasir: false, printKitchen: false, printBar: false, printLabel: true);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showMobileOrderPaymentModal(Map<String, dynamic> order) {
    final double totalAmount = (order['totalAmount'] is num)
        ? (order['totalAmount'] as num).toDouble()
        : double.tryParse(order['totalAmount']?.toString() ?? '0') ?? 0;

    String selectedMethod = 'Tunai';
    double cashReceived = totalAmount;
    final TextEditingController cashCtrl = TextEditingController(text: totalAmount.toStringAsFixed(0));
    final TextEditingController refCtrl = TextEditingController();
    bool autoPrint = true;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(30))),
      builder: (modalCtx) => StatefulBuilder(
        builder: (context, setModalState) {
          final double change = (cashReceived - totalAmount > 0) ? (cashReceived - totalAmount) : 0;
          final bool isCashShort = selectedMethod == 'Tunai' && cashReceived < totalAmount;

          return Padding(
            padding: EdgeInsets.fromLTRB(24, 24, 24, MediaQuery.of(context).viewInsets.bottom + 24),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.payment, color: Colors.blue[800]),
                          SizedBox(width: 8),
                          Text('Pembayaran Mobile Order', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.blue[900])),
                        ],
                      ),
                      IconButton(onPressed: () => Navigator.pop(context), icon: Icon(Icons.close)),
                    ],
                  ),
                  Text('Invoice #${order['invoiceNumber']} • ${order['customerName'] ?? 'Pelanggan'}', style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                  SizedBox(height: 16),

                  // Total Tagihan Box
                  Container(
                    padding: EdgeInsets.all(16),
                    decoration: BoxDecoration(color: Colors.blue[50], borderRadius: BorderRadius.circular(16)),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('TOTAL TAGIHAN', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.blue[900])),
                        Text('Rp ${NumberFormat('#,###', 'id_ID').format(totalAmount)}', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Colors.blue[800])),
                      ],
                    ),
                  ),
                  SizedBox(height: 16),

                  Text('Pilih Metode Pembayaran', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[700])),
                  SizedBox(height: 10),

                  // Method Selection Grid
                  GridView.count(
                    shrinkWrap: true,
                    physics: NeverScrollableScrollPhysics(),
                    crossAxisCount: 2,
                    childAspectRatio: 2.6,
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                    children: ['Tunai', 'QRIS', 'Transfer', 'EDC'].map((m) {
                      final isSelected = selectedMethod == m;
                      return InkWell(
                        onTap: () {
                          setModalState(() {
                            selectedMethod = m;
                            if (m == 'Tunai') {
                              cashReceived = totalAmount;
                              cashCtrl.text = totalAmount.toStringAsFixed(0);
                            }
                          });
                        },
                        child: Container(
                          padding: EdgeInsets.symmetric(horizontal: 12),
                          decoration: BoxDecoration(
                            border: Border.all(
                              color: isSelected ? Colors.green[700]! : Colors.grey[300]!,
                              width: isSelected ? 2 : 1,
                            ),
                            borderRadius: BorderRadius.circular(12),
                            color: isSelected ? Colors.green[50] : Colors.white,
                          ),
                          child: Row(
                            children: [
                              Icon(
                                m == 'Tunai' ? Icons.money : (m == 'QRIS' ? Icons.qr_code : (m == 'Transfer' ? Icons.account_balance : Icons.credit_card)),
                                color: isSelected ? Colors.green[800] : Colors.grey[600],
                                size: 20,
                              ),
                              SizedBox(width: 8),
                              Text(m, style: TextStyle(fontWeight: isSelected ? FontWeight.bold : FontWeight.w600, color: isSelected ? Colors.green[900] : Colors.black87)),
                            ],
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  SizedBox(height: 16),

                  if (selectedMethod == 'Tunai') ...[
                    Text('Uang Tunai Diterima', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blueGrey[700])),
                    SizedBox(height: 8),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: _getQuickCashOptions(totalAmount).map((val) => Padding(
                          padding: const EdgeInsets.only(right: 8.0),
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                              padding: EdgeInsets.symmetric(horizontal: 14),
                            ),
                            onPressed: () {
                              setModalState(() {
                                cashReceived = val;
                                cashCtrl.text = val.toStringAsFixed(0);
                              });
                            },
                            child: Text(val == totalAmount ? 'Uang Pas' : 'Rp ${val.toStringAsFixed(0)}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                          ),
                        )).toList(),
                      ),
                    ),
                    SizedBox(height: 10),
                    TextField(
                      controller: cashCtrl,
                      keyboardType: TextInputType.number,
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                      onChanged: (val) {
                        setModalState(() {
                          cashReceived = double.tryParse(val) ?? 0;
                        });
                      },
                      decoration: InputDecoration(
                        prefixText: 'Rp ',
                        contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                    SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Kembalian:', style: TextStyle(fontSize: 12, color: Colors.grey[600], fontWeight: FontWeight.bold)),
                        Text('Rp ${change.toStringAsFixed(0)}', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.green[700])),
                      ],
                    ),
                    if (isCashShort)
                      Padding(
                        padding: const EdgeInsets.only(top: 4.0),
                        child: Text('* Nominal uang diterima kurang dari total belanja', style: TextStyle(fontSize: 11, color: Colors.red)),
                      ),
                  ] else ...[
                    Text(selectedMethod == 'QRIS' ? 'Nomor Ref / RRN QRIS (Opsional)' : (selectedMethod == 'Transfer' ? 'Nama Bank / No. Ref Transfer (Opsional)' : 'Approval Code (Opsional)'), style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Colors.blueGrey[700])),
                    SizedBox(height: 8),
                    TextField(
                      controller: refCtrl,
                      decoration: InputDecoration(
                        hintText: 'Contoh: REF-123456 / BCA',
                        contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ],
                  SizedBox(height: 14),

                  Row(
                    children: [
                      Checkbox(
                        value: autoPrint,
                        activeColor: Colors.blue[800],
                        onChanged: (val) => setModalState(() => autoPrint = val ?? true),
                      ),
                      Text('Cetak Struk Otomatis', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                    ],
                  ),
                  SizedBox(height: 16),

                  ElevatedButton.icon(
                    onPressed: isCashShort ? null : () {
                      Navigator.pop(context); // Close modal
                      _completeMobileOrderWithPayment(
                        order: order,
                        paymentMethod: selectedMethod,
                        paidAmount: selectedMethod == 'Tunai' ? cashReceived : totalAmount,
                        changeAmount: change,
                        reference: refCtrl.text.trim(),
                        shouldPrint: autoPrint,
                      );
                    },
                    icon: Icon(Icons.check_circle, color: Colors.white),
                    label: Text('KONFIRMASI BAYAR & SELESAI', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 14)),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.green[700],
                      padding: EdgeInsets.symmetric(vertical: 16),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _showIncomingOrdersModal(BuildContext context) {
    // Auto-fetch latest active orders from API upon opening modal
    Provider.of<SocketService>(context, listen: false).fetchActiveOrders();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(30))),
      builder: (context) => Consumer<SocketService>(
        builder: (context, socket, _) => Container(
          height: MediaQuery.of(context).size.height * 0.8,
          padding: EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Text('Pesanan Mobile Aktif', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                      SizedBox(width: 8),
                      IconButton(
                        icon: Icon(Icons.refresh, color: Colors.blue[700]),
                        tooltip: 'Segarkan Pesanan',
                        onPressed: () {
                          socket.fetchActiveOrders();
                        },
                      ),
                    ],
                  ),
                  IconButton(onPressed: () => Navigator.pop(context), icon: Icon(Icons.close)),
                ],
              ),
              Divider(),
              if (socket.newOrders.isEmpty)
                Expanded(child: Center(child: Text('Belum ada pesanan mobile aktif.')))
              else
                Expanded(
                  child: ListView.builder(
                    itemCount: socket.newOrders.length,
                    itemBuilder: (context, i) {
                      final order = socket.newOrders[i];
                      final status = order['status'] ?? 'PENDING';
                      
                      return Card(
                        margin: EdgeInsets.only(bottom: 16),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
                        elevation: 2,
                        color: status == 'READY' ? Colors.green[50] : (status == 'PROCESSING' ? Colors.blue[50] : Colors.white),
                        child: Padding(
                          padding: const EdgeInsets.all(16.0),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(order['invoiceNumber'] ?? 'No Inv', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.blue[800])),
                                  Text('Rp ${order['totalAmount']}', style: TextStyle(fontWeight: FontWeight.bold)),
                                ],
                              ),
                              SizedBox(height: 8),
                              Text('Pelanggan: ${order['customerName']}', style: TextStyle(color: Colors.grey[600])),
                              SizedBox(height: 4),
                              _buildStatusBadge(status),
                              SizedBox(height: 8),
                              Row(
                                children: [
                                  Icon(Icons.payment, size: 16, color: Colors.grey[600]),
                                  SizedBox(width: 8),
                                  Text('Pembayaran: ${_formatMobileOrderPaymentLabel(Map<String, dynamic>.from(order))}',
                                    style: TextStyle(color: Colors.grey[700], fontWeight: FontWeight.w500)),
                                ],
                              ),
                              SizedBox(height: 12),
                              // NEW: Items List Display
                              Container(
                                padding: EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: Colors.grey[50],
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: Colors.grey[200]!),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('ITEM PESANAN:', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.grey[600])),
                                    SizedBox(height: 8),
                                    ...((order['items'] as List?) ?? []).map((item) {
                                      final modLabels = _extractDisplayModifiers(item['modifiers']);
                                      final itemNote = _extractDisplayNote(item);
                                      return Padding(
                                        padding: const EdgeInsets.only(bottom: 8.0),
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                              children: [
                                                Expanded(child: Text('${item['name']}', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13))),
                                                Text('x${item['quantity']}', style: TextStyle(fontWeight: FontWeight.bold)),
                                              ],
                                            ),
                                            if (modLabels.isNotEmpty)
                                              Padding(
                                                padding: const EdgeInsets.only(left: 8.0, top: 2),
                                                child: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: modLabels.map((label) => Text(
                                                    '- $label',
                                                    style: TextStyle(fontSize: 11, color: Colors.blueGrey[600], fontStyle: FontStyle.italic),
                                                  )).toList(),
                                                ),
                                              ),
                                            if (itemNote.isNotEmpty)
                                              Padding(
                                                padding: const EdgeInsets.only(left: 8.0, top: 2),
                                                child: Text(
                                                  'Ket: $itemNote',
                                                  style: TextStyle(fontSize: 11, color: Colors.amber[900], fontWeight: FontWeight.w600),
                                                ),
                                              ),
                                          ],
                                        ),
                                      );
                                    }).toList(),
                                  ],
                                ),
                              ),
                              SizedBox(height: 16),
                              Row(
                                children: [
                                  Icon(Icons.restaurant, size: 16, color: Colors.grey[600]),
                                  SizedBox(width: 8),
                                  Text('Pengambilan: ${order['deliveryMethod'] ?? 'Dine-in'}', 
                                    style: TextStyle(color: Colors.grey[700], fontWeight: FontWeight.w500)),
                                ],
                              ),
                              if (PrinterService.sanitizeOrderNotes(order['notes']).isNotEmpty) ...[
                                SizedBox(height: 8),
                                Row(
                                  children: [
                                    Icon(Icons.notes, size: 16, color: Colors.blue),
                                    SizedBox(width: 8),
                                    Expanded(
                                      child: Text('Catatan: ${PrinterService.sanitizeOrderNotes(order['notes'])}',
                                        style: TextStyle(color: Colors.blue[800], fontWeight: FontWeight.bold)),
                                    ),
                                  ],
                                ),
                              ],
                              SizedBox(height: 16),
                              Row(
                                children: [
                                  Expanded(
                                    child: OutlinedButton.icon(
                                      onPressed: () => _showMobilePrintOptionsSheet(Map<String, dynamic>.from(order)),
                                      icon: Icon(Icons.print, size: 16),
                                      label: Text('STRUK', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                      style: OutlinedButton.styleFrom(
                                        padding: EdgeInsets.symmetric(vertical: 12),
                                        foregroundColor: Colors.blueGrey[800],
                                        side: BorderSide(color: Colors.grey[300]!),
                                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                      ),
                                    ),
                                  ),
                                  SizedBox(width: 8),
                                  if (status == 'PENDING') ...[
                                    Expanded(
                                      child: OutlinedButton(
                                        onPressed: () => _updateMobileOrderStatus(order['id'], 'CANCELLED'),
                                        style: OutlinedButton.styleFrom(
                                          padding: EdgeInsets.symmetric(vertical: 12),
                                          foregroundColor: Colors.red,
                                          side: BorderSide(color: Colors.red),
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                        ),
                                        child: Text('TOLAK', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                      ),
                                    ),
                                    SizedBox(width: 8),
                                    Expanded(
                                      child: ElevatedButton(
                                        onPressed: () => _updateMobileOrderStatus(order['id'], 'PROCESSING'),
                                        style: ElevatedButton.styleFrom(
                                          padding: EdgeInsets.symmetric(vertical: 12),
                                          backgroundColor: Colors.green[700],
                                          foregroundColor: Colors.white,
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                        ),
                                        child: Text('TERIMA', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                      ),
                                    ),
                                    SizedBox(width: 8),
                                    Expanded(
                                      child: ElevatedButton(
                                        onPressed: () => _showMobileOrderPaymentModal(order),
                                        style: ElevatedButton.styleFrom(
                                          padding: EdgeInsets.symmetric(vertical: 12),
                                          backgroundColor: Colors.blue[800],
                                          foregroundColor: Colors.white,
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                        ),
                                        child: Text('BAYAR', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                      ),
                                    ),
                                  ] else if (status == 'PROCESSING') ...[
                                    Expanded(
                                      child: OutlinedButton(
                                        onPressed: () => _updateMobileOrderStatus(order['id'], 'READY'),
                                        style: OutlinedButton.styleFrom(
                                          padding: EdgeInsets.symmetric(vertical: 12),
                                          foregroundColor: Colors.purple,
                                          side: BorderSide(color: Colors.purple),
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                        ),
                                        child: Text('SIAP DIAMBIL', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold)),
                                      ),
                                    ),
                                    SizedBox(width: 8),
                                    Expanded(
                                      flex: 2,
                                      child: ElevatedButton.icon(
                                        onPressed: () => _showMobileOrderPaymentModal(order),
                                        icon: Icon(Icons.payment, size: 16),
                                        label: Text('BAYAR & SELESAI', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                        style: ElevatedButton.styleFrom(
                                          padding: EdgeInsets.symmetric(vertical: 12),
                                          backgroundColor: Colors.blue[800],
                                          foregroundColor: Colors.white,
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                        ),
                                      ),
                                    ),
                                  ] else if (status == 'READY') ...[
                                    Expanded(
                                      flex: 2,
                                      child: ElevatedButton.icon(
                                        onPressed: () => _showMobileOrderPaymentModal(order),
                                        icon: Icon(Icons.payment, size: 16),
                                        label: Text('BAYAR & SELESAI', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                        style: ElevatedButton.styleFrom(
                                          padding: EdgeInsets.symmetric(vertical: 12),
                                          backgroundColor: Colors.blue[800],
                                          foregroundColor: Colors.white,
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                        ),
                                      ),
                                    ),
                                  ] else if (status == 'PAID') ...[
                                    Expanded(
                                      flex: 2,
                                      child: ElevatedButton.icon(
                                        onPressed: () => _updateMobileOrderStatus(order['id'], 'COMPLETED'),
                                        icon: Icon(Icons.check_circle, size: 16),
                                        label: Text('SELESAI / DIAMBIL', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                        style: ElevatedButton.styleFrom(
                                          padding: EdgeInsets.symmetric(vertical: 12),
                                          backgroundColor: Colors.green[700],
                                          foregroundColor: Colors.white,
                                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ],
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
    );
  }

  Widget _buildStatusBadge(String status) {
    Color color;
    switch (status) {
      case 'PENDING': color = Colors.orange; break;
      case 'PROCESSING': color = Colors.blue; break;
      case 'READY': color = Colors.purple; break;
      case 'PAID': color = Colors.green; break;
      case 'CANCELLED': color = Colors.red; break;
      default: color = Colors.grey;
    }
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: color.withOpacity(0.1), borderRadius: BorderRadius.circular(6), border: Border.all(color: color.withOpacity(0.5))),
      child: Text(status, style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.bold)),
    );
  }
}

