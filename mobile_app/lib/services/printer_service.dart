import 'dart:convert';
import 'dart:io';
import 'package:image/image.dart' as img;
import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';
import 'package:esc_pos_utils_plus/esc_pos_utils_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

class PrinterService {
  static final PrinterService _instance = PrinterService._internal();
  factory PrinterService() => _instance;
  PrinterService._internal();

  // Settings Keys
  static const String _prefReceiptPrinterName = 'receipt_printer_name';
  static const String _prefReceiptPrinterAddress = 'receipt_printer_address';
  static const String _prefReceiptPrinterType = 'receipt_printer_type'; // 'bluetooth' or 'wifi'
  
  static const String _prefKitchenPrinterName = 'kitchen_printer_name';
  static const String _prefKitchenPrinterAddress = 'kitchen_printer_address';
  static const String _prefKitchenPrinterType = 'kitchen_printer_type'; // 'wifi' or 'bluetooth'

  static const String _prefBarPrinterName = 'bar_printer_name';
  static const String _prefBarPrinterAddress = 'bar_printer_address';
  static const String _prefBarPrinterType = 'bar_printer_type'; // 'wifi' or 'bluetooth'

  static const String _prefLabelPrinterName = 'label_printer_name';
  static const String _prefLabelPrinterAddress = 'label_printer_address';
  static const String _prefLabelPrinterType = 'label_printer_type'; // 'bluetooth' or 'wifi'

  static const String _prefAutoPrint = 'auto_print_receipt';
  static const String _prefAutoPrintKitchen = 'auto_print_kitchen';
  static const String _prefAutoPrintBar = 'auto_print_bar';

  // Parse modifiers safely whether they come as List (mobile_app), Map (POS Web / DB), or JSON string
  List<String> _extractModifierLabels(dynamic rawModifiers) {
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
      for (final mod in mods) {
        if (mod is Map) {
          final group = (mod['groupName'] ?? mod['key'] ?? '').toString().trim();
          if (group.toLowerCase() == 'catatan') continue;
          final name = (mod['optionName'] ?? mod['name'] ?? '').toString().trim();
          if (name.isNotEmpty) labels.add(name);
        } else if (mod != null && mod.toString().trim().isNotEmpty) {
          labels.add(mod.toString().trim());
        }
      }
    } else if (mods is Map) {
      mods.forEach((key, val) {
        final k = key.toString().trim();
        if (k.toLowerCase() == 'catatan') return;
        String valName = '';
        if (val is Map) {
          valName = (val['optionName'] ?? val['name'] ?? '').toString().trim();
        } else if (val != null) {
          valName = val.toString().trim();
        }
        if (valName.isNotEmpty) {
          final isNumericKey = RegExp(r'^\d+$').hasMatch(k);
          labels.add(isNumericKey ? valName : '$k: $valName');
        }
      });
    }
    return labels;
  }

  // Extract optional per-item note from item['notes'] or modifiers['Catatan'] without duplicating
  String _extractItemNote(dynamic item) {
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
          if (val is Map) {
            return (val['optionName'] ?? val['name'] ?? '').toString().trim();
          }
          return (val ?? '').toString().trim();
        }
      }
    } else if (mods is List) {
      for (final mod in mods) {
        if (mod is Map && (mod['groupName'] ?? mod['key'] ?? '').toString().trim().toLowerCase() == 'catatan') {
          return (mod['optionName'] ?? mod['name'] ?? '').toString().trim();
        }
      }
    }
    return '';
  }
  static const String _prefAutoPrintLabel = 'auto_print_label';
  
  // Store Metadata keys
  static const String prefStoreName = 'print_store_name';
  static const String prefStoreAddress = 'print_store_address';
  static const String prefStorePhone = 'print_store_phone';
  static const String prefStoreFooter = 'print_store_footer';
  static const String prefStoreLogo = 'print_store_logo_path';

  bool _isConnected = false;
  String? _connectedName;
  String? _activeBtAddress;

  bool get isConnected => _isConnected;
  String? get connectedName => _connectedName;

  Future<Map<String, String>> getStoreData() async {
    final prefs = await SharedPreferences.getInstance();
    return {
      'name': prefs.getString(prefStoreName) ?? 'TOKO KITA',
      'address': prefs.getString(prefStoreAddress) ?? 'Jl. Raya Sukses No. 123',
      'phone': prefs.getString(prefStorePhone) ?? '0812-3456-7890',
      'footer': prefs.getString(prefStoreFooter) ?? 'Terima Kasih Atas Kunjungan Anda',
      'logoPath': prefs.getString(prefStoreLogo) ?? '',
    };
  }

  Future<Map<String, String?>> getPrinterConfig() async {
    final prefs = await SharedPreferences.getInstance();
    return {
      'receiptName': prefs.getString(_prefReceiptPrinterName),
      'receiptAddress': prefs.getString(_prefReceiptPrinterAddress),
      'receiptType': prefs.getString(_prefReceiptPrinterType) ?? 'bluetooth',
      'kitchenName': prefs.getString(_prefKitchenPrinterName),
      'kitchenAddress': prefs.getString(_prefKitchenPrinterAddress),
      'kitchenType': prefs.getString(_prefKitchenPrinterType) ?? 'wifi',
      'barName': prefs.getString(_prefBarPrinterName),
      'barAddress': prefs.getString(_prefBarPrinterAddress),
      'barType': prefs.getString(_prefBarPrinterType) ?? 'wifi',
      'labelName': prefs.getString(_prefLabelPrinterName),
      'labelAddress': prefs.getString(_prefLabelPrinterAddress),
      'labelType': prefs.getString(_prefLabelPrinterType) ?? 'bluetooth',
    };
  }

  Future<void> updateStoreData(Map<String, String> data) async {
    final prefs = await SharedPreferences.getInstance();
    if (data.containsKey('name')) await prefs.setString(prefStoreName, data['name']!);
    if (data.containsKey('address')) await prefs.setString(prefStoreAddress, data['address']!);
    if (data.containsKey('phone')) await prefs.setString(prefStorePhone, data['phone']!);
    if (data.containsKey('footer')) await prefs.setString(prefStoreFooter, data['footer']!);
    if (data.containsKey('logoPath')) await prefs.setString(prefStoreLogo, data['logoPath']!);
  }

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    final rAddress = prefs.getString(_prefReceiptPrinterAddress);
    final rType = prefs.getString(_prefReceiptPrinterType) ?? 'bluetooth';
    if (rAddress != null) {
      await connectReceipt(prefs.getString(_prefReceiptPrinterName) ?? 'Printer', rAddress, type: rType);
    }
  }

  Future<List<BluetoothInfo>> getBluetoothDevices() async {
    if (Platform.isIOS) return [];
    return await PrintBluetoothThermal.pairedBluetooths;
  }

  Future<bool> connectReceipt(String name, String address, {String type = 'bluetooth'}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefReceiptPrinterName, name);
    await prefs.setString(_prefReceiptPrinterAddress, address);
    await prefs.setString(_prefReceiptPrinterType, type);
    
    if (type == 'wifi') {
      _isConnected = true;
      _connectedName = name;
      return true;
    }

    if (Platform.isIOS) {
      _isConnected = true;
      _connectedName = name;
      return true; // Mock success on iOS
    }

    final bool result = await PrintBluetoothThermal.connect(macPrinterAddress: address);
    if (result) {
      _isConnected = true;
      _connectedName = name;
      _activeBtAddress = address.trim();
    }
    return result;
  }

  Future<void> connectKitchen(String name, String address, String type) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefKitchenPrinterName, name);
    await prefs.setString(_prefKitchenPrinterAddress, address);
    await prefs.setString(_prefKitchenPrinterType, type);
  }

  Future<void> disconnectKitchen() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_prefKitchenPrinterName);
    await prefs.remove(_prefKitchenPrinterAddress);
    await prefs.remove(_prefKitchenPrinterType);
  }

  Future<void> connectBar(String name, String address, String type) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefBarPrinterName, name);
    await prefs.setString(_prefBarPrinterAddress, address);
    await prefs.setString(_prefBarPrinterType, type);
  }

  Future<void> disconnectBar() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_prefBarPrinterName);
    await prefs.remove(_prefBarPrinterAddress);
    await prefs.remove(_prefBarPrinterType);
  }

  Future<void> connectLabel(String name, String address, String type) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefLabelPrinterName, name);
    await prefs.setString(_prefLabelPrinterAddress, address);
    await prefs.setString(_prefLabelPrinterType, type);
  }

  Future<void> disconnectLabel() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_prefLabelPrinterName);
    await prefs.remove(_prefLabelPrinterAddress);
    await prefs.remove(_prefLabelPrinterType);
  }

  Future<void> disconnectReceipt() async {
    final prefs = await SharedPreferences.getInstance();
    final type = prefs.getString(_prefReceiptPrinterType) ?? 'bluetooth';
    
    if (type == 'bluetooth') {
      if (!Platform.isIOS) {
        await PrintBluetoothThermal.disconnect;
      }
    }
    _isConnected = false;
    _connectedName = null;
    
    await prefs.remove(_prefReceiptPrinterName);
    await prefs.remove(_prefReceiptPrinterAddress);
    await prefs.remove(_prefReceiptPrinterType);
  }

  // Shim to maintain compatibility with existing code that might call .disconnect()
  Future<void> disconnect() => disconnectReceipt();
  // Shim for .connect()
  Future<bool> connect(String name, String address) => connectReceipt(name, address);

  Future<bool> isAutoPrintEnabled() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_prefAutoPrint) ?? false;
  }

  Future<void> setAutoPrint(bool value) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefAutoPrint, value);
  }

  Future<bool> printTest() async {
    if (!_isConnected) return false;
    
    List<int> bytes = [];
    final profile = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm58, profile);

    bytes += generator.text('TEST RECEIPT', styles: PosStyles(align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.feed(1);
    bytes += generator.text('Receipt Printer OK (Bluetooth)', styles: PosStyles(align: PosAlign.center));
    bytes += generator.text(DateFormat('dd/MM/yyyy HH:mm:ss').format(DateTime.now()), styles: PosStyles(align: PosAlign.center));
    bytes += generator.feed(1);
    bytes += generator.cut();

    final prefs = await SharedPreferences.getInstance();
    final type = prefs.getString(_prefReceiptPrinterType) ?? 'bluetooth';
    final address = prefs.getString(_prefReceiptPrinterAddress);
    
    if (type == 'wifi' && address != null) {
      await _sendToWifiPrinter(address, bytes);
      return true;
    }

    if (Platform.isIOS) return true; // Bypass on iOS

    return await PrintBluetoothThermal.writeBytes(bytes);
  }

  Future<void> _sendToWifiPrinter(String ip, List<int> bytes) async {
    int maxRetries = 3;
    for (int i = 0; i < maxRetries; i++) {
      try {
        final socket = await Socket.connect(ip, 9100, timeout: Duration(seconds: i == 0 ? 3 : 5));
        socket.add(bytes);
        await socket.flush();
        await socket.close();
        return; // Berhasil, keluar dari loop
      } catch (e) {
        print('Wifi print attempt ${i + 1} failed: $e');
        if (i == maxRetries - 1) {
          throw e; // Lempar error jika ini adalah percobaan terakhir
        }
        // Tunggu sejenak sebelum mencoba lagi (berguna jika printer sedang sibuk)
        await Future.delayed(Duration(milliseconds: 800));
      }
    }
  }

  Future<bool> _sendBytesToTarget(String address, String type, List<int> bytes) async {
    final cleanAddr = address.trim();
    if (cleanAddr.isEmpty) return false;
    if (type == 'wifi') {
      await _sendToWifiPrinter(cleanAddr, bytes);
      return true;
    } else {
      if (Platform.isIOS) return true;
      try {
        final bool isBtConnected = await PrintBluetoothThermal.connectionStatus;
        if (!isBtConnected || _activeBtAddress != cleanAddr) {
          final bool connected = await PrintBluetoothThermal.connect(macPrinterAddress: cleanAddr);
          if (connected) {
            _isConnected = true;
            _activeBtAddress = cleanAddr;
          }
        }
      } catch (_) {}
      return await PrintBluetoothThermal.writeBytes(bytes);
    }
  }

  bool _isBeverage(String name, String cat) {
    final lowerName = name.toLowerCase();
    final lowerCat = cat.toLowerCase();
    final bevCatKeywords = [
      'minum', 'beverage', 'drink', 'kopi', 'coffee', 'tea', 'teh', 'jus', 'juice', 'milk', 'susu', 'bar'
    ];
    for (var kw in bevCatKeywords) {
      if (lowerCat.contains(kw)) return true;
    }
    final bevWordRegex = RegExp(
      r'\b(minum|minuman|beverage|drink|kopi|coffee|tea|teh|jus|juice|latte|espresso|cappuccino|americano|matcha|boba|smoothie|soda|syrup|ice|iced|es|shake|mocktail|cocktail|water|mineral|air|susu|milk)\b',
      caseSensitive: false,
    );
    return bevWordRegex.hasMatch(lowerName);
  }

  double _parseNum(dynamic val) {
    if (val == null) return 0.0;
    if (val is num) return val.toDouble();
    return double.tryParse(val.toString()) ?? 0.0;
  }

  Future<Map<String, bool>> getAutoPrintSettings() async {
    final prefs = await SharedPreferences.getInstance();
    return {
      'receipt': prefs.getBool(_prefAutoPrint) ?? false,
      'label': prefs.getBool(_prefAutoPrintLabel) ?? false,
      'kitchen': prefs.getBool(_prefAutoPrintKitchen) ?? false,
      'bar': prefs.getBool(_prefAutoPrintBar) ?? false,
    };
  }

  Future<void> saveAutoPrintSettings(bool receipt, bool label, bool kitchen, [bool bar = false]) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefAutoPrint, receipt);
    await prefs.setBool(_prefAutoPrintLabel, label);
    await prefs.setBool(_prefAutoPrintKitchen, kitchen);
    await prefs.setBool(_prefAutoPrintBar, bar);
  }

  /// Bersihkan URL Midtrans/Xendit & metadata internal agar struk thermal tetap rapi dan hemat kertas
  static String sanitizeOrderNotes(dynamic rawNotes) {
    if (rawNotes == null) return '';
    String cleaned = rawNotes.toString();
    cleaned = cleaned.replaceAll(RegExp(r'\[(?:MIDTRANS|XENDIT)\]\s*https?:\/\/\S+', caseSensitive: false), '');
    cleaned = cleaned.replaceAll(RegExp(r'\[Metode:\s*[^\]]+\]', caseSensitive: false), '');
    cleaned = cleaned.replaceAll(RegExp(r'\[Ref:\s*[^\]]+\]', caseSensitive: false), '');
    cleaned = cleaned.replaceAll(RegExp(r'Pre-Order from Aivola GO', caseSensitive: false), '');
    cleaned = cleaned.replaceAll(RegExp(r'Order from Aivola GO', caseSensitive: false), '');
    cleaned = cleaned.replaceAll(RegExp(r'\r?\n\s*\r?\n'), '\n').trim();
    return cleaned;
  }

  Future<bool> printReceipt(Map<String, dynamic> saleData) async {
    final prefs = await SharedPreferences.getInstance();
    final savedAddress = prefs.getString(_prefReceiptPrinterAddress);
    final savedType = prefs.getString(_prefReceiptPrinterType) ?? 'bluetooth';
    if (!_isConnected && (savedAddress == null || savedAddress.isEmpty)) return false;

    try {
      final store = await getStoreData();
      List<int> bytes = [];
      final profile = await CapabilityProfile.load();
      final generator = Generator(PaperSize.mm58, profile);

      // Header Logo
      if (store['logoPath'] != null && store['logoPath']!.isNotEmpty) {
        try {
          final File file = File(store['logoPath']!);
          if (await file.exists()) {
            final img.Image? image = img.decodeImage(await file.readAsBytes());
            if (image != null) {
              final img.Image resized = img.copyResize(image, width: 200);
              bytes += generator.imageRaster(resized, align: PosAlign.center);
            }
          }
        } catch (e) {
          print('Failed to print logo: $e');
        }
      }

      // Header Text
      bytes += generator.text(store['name'] ?? 'Toko', styles: PosStyles(align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
      bytes += generator.text(store['address'] ?? '', styles: PosStyles(align: PosAlign.center));
      bytes += generator.text('Telp: ${store['phone'] ?? ''}', styles: PosStyles(align: PosAlign.center));
      bytes += generator.hr();

      // Order Info
      bytes += generator.text('Invoice: ${saleData['invoiceNumber'] ?? '-'}');
      if (saleData['customerName'] != null && saleData['customerName'].toString().isNotEmpty) {
        bytes += generator.text('Pelanggan: ${saleData['customerName']}');
      }
      bytes += generator.text('Tanggal: ${DateFormat('dd-MM-yyyy HH:mm').format(DateTime.now())}');
      bytes += generator.text('Kasir  : ${saleData['cashierName'] ?? 'Admin'}');
      final String orderType = (saleData['deliveryMethod'] ?? (saleData['saleType'] == 'TAKE_AWAY' ? 'TAKE AWAY' : (saleData['saleType'] == 'DINE_IN' ? 'DINE IN' : (saleData['saleType'] ?? 'DINE IN')))).toString().toUpperCase();
      bytes += generator.feed(1);
      bytes += generator.text('TIPE: $orderType', styles: const PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2, align: PosAlign.center));
      bytes += generator.feed(1);
      bytes += generator.hr();

      // Items
      final List items = saleData['items'] ?? [];
      for (var item in items) {
        bytes += generator.text(item['name'] ?? 'Produk', styles: PosStyles(bold: true));
        final double qty = _parseNum(item['quantity']);
        final double price = _parseNum(item['price']);
        bytes += generator.row([
          PosColumn(text: '${qty.toStringAsFixed(0)} x ${price.toStringAsFixed(0)}', width: 8),
          PosColumn(text: (qty * price).toStringAsFixed(0), width: 4, styles: PosStyles(align: PosAlign.right)),
        ]);
        
        // Add Modifiers/Customizations
        final modifierLabels = _extractModifierLabels(item['modifiers']);
        for (final label in modifierLabels) {
          bytes += generator.text(' - $label', styles: PosStyles(fontType: PosFontType.fontB));
        }
        final itemNote = _extractItemNote(item);
        if (itemNote.isNotEmpty) {
          bytes += generator.text('  Ket: $itemNote', styles: PosStyles(fontType: PosFontType.fontB));
        }
      }
      bytes += generator.hr();

      // Totals
      final double memberDiscount = _parseNum(saleData['memberDiscountAmount']);
      final double voucherDiscount = _parseNum(saleData['voucherDiscountAmount']);
      final double taxAmount = _parseNum(saleData['taxAmount']);
      final double taxRate = _parseNum(saleData['taxRate']);
      final double pointsUsed = _parseNum(saleData['pointsUsed']);
      final double totalAmount = _parseNum(saleData['totalAmount']);
      
      // Calculate true subtotal if not provided
      final double subtotal = saleData['subtotal'] != null 
          ? _parseNum(saleData['subtotal'])
          : (totalAmount - taxAmount + memberDiscount + voucherDiscount + pointsUsed);

      // Print Subtotal if there are taxes or discounts
      if (memberDiscount > 0 || voucherDiscount > 0 || taxAmount > 0 || pointsUsed > 0) {
        bytes += generator.row([
          PosColumn(text: 'Subtotal', width: 6),
          PosColumn(text: subtotal.toStringAsFixed(0), width: 6, styles: PosStyles(align: PosAlign.right)),
        ]);
      }
      
      if (memberDiscount > 0) {
        bytes += generator.row([
          PosColumn(text: 'Diskon Member', width: 6),
          PosColumn(text: '-${memberDiscount.toStringAsFixed(0)}', width: 6, styles: PosStyles(align: PosAlign.right)),
        ]);
      }
      
      if (voucherDiscount > 0) {
        bytes += generator.row([
          PosColumn(text: 'Diskon Voucher', width: 6),
          PosColumn(text: '-${voucherDiscount.toStringAsFixed(0)}', width: 6, styles: PosStyles(align: PosAlign.right)),
        ]);
      }
      
      if (pointsUsed > 0) {
        bytes += generator.row([
          PosColumn(text: 'Tukar Poin', width: 6),
          PosColumn(text: '-${pointsUsed.toStringAsFixed(0)}', width: 6, styles: PosStyles(align: PosAlign.right)),
        ]);
      }
      
      if (taxAmount > 0) {
        bytes += generator.row([
          PosColumn(text: 'Pajak (${taxRate.toStringAsFixed(0)}%)', width: 6),
          PosColumn(text: taxAmount.toStringAsFixed(0), width: 6, styles: PosStyles(align: PosAlign.right)),
        ]);
      }

      bytes += generator.hr();
      bytes += generator.row([
        PosColumn(text: 'TOTAL', width: 6, styles: PosStyles(bold: true)),
        PosColumn(text: totalAmount.toStringAsFixed(0), width: 6, styles: PosStyles(align: PosAlign.right, bold: true)),
      ]);
      
      if (saleData['paymentMethod'] != null) {
        final double cashReceived = _parseNum(saleData['cashReceived']);
        final double finalCash = cashReceived > 0 ? cashReceived : totalAmount;
        bytes += generator.text('Bayar (${saleData['paymentMethod']}): ${finalCash.toStringAsFixed(0)}', styles: PosStyles(align: PosAlign.right));
        if (saleData['paymentReference'] != null && saleData['paymentReference'].toString().trim().isNotEmpty) {
          bytes += generator.text('Ref/EDC: ${saleData['paymentReference']}', styles: PosStyles(align: PosAlign.right, bold: true));
        }
        final change = finalCash - totalAmount;
        if (change > 0) {
          bytes += generator.text('Kembali: ${change.toStringAsFixed(0)}', styles: PosStyles(align: PosAlign.right));
        }
      }

      final double pointsEarned = _parseNum(saleData['pointsEarned']);
      if (pointsEarned > 0) {
        bytes += generator.text('Poin Diperoleh: +${pointsEarned.toStringAsFixed(0)} Poin', styles: PosStyles(align: PosAlign.center, bold: true));
      }

      bytes += generator.feed(1);
      bytes += generator.text(store['footer'] ?? '', styles: PosStyles(align: PosAlign.center, fontType: PosFontType.fontB));
      bytes += generator.feed(1);
      bytes += generator.cut();

      final type = savedType;
      final address = savedAddress;
      if (address == null || address.isEmpty) return false;

      return await _sendBytesToTarget(address, type, bytes);
    } catch (e) {
      print('Exception in printReceipt: $e');
      return false;
    }
  }

  Future<bool> printTestKitchen() async {
    final prefs = await SharedPreferences.getInstance();
    final type = prefs.getString(_prefKitchenPrinterType) ?? 'wifi';
    final address = prefs.getString(_prefKitchenPrinterAddress) ?? prefs.getString(_prefReceiptPrinterAddress);
    if (address == null || address.isEmpty) return false;

    final profile = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm58, profile);
    List<int> bytes = [];

    bytes += generator.text('TEST PRINTER DAPUR', styles: PosStyles(align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.feed(1);
    bytes += generator.text('Target: DAPUR (FOOD)', styles: PosStyles(align: PosAlign.center, bold: true));
    bytes += generator.text('Koneksi: $type ($address)', styles: PosStyles(align: PosAlign.center));
    bytes += generator.text(DateFormat('dd/MM/yyyy HH:mm:ss').format(DateTime.now()), styles: PosStyles(align: PosAlign.center));
    bytes += generator.feed(1);
    bytes += generator.cut();

    return await _sendBytesToTarget(address, type, bytes);
  }

  Future<bool> printTestBar() async {
    final prefs = await SharedPreferences.getInstance();
    final type = prefs.getString(_prefBarPrinterType) ?? 'wifi';
    final address = prefs.getString(_prefBarPrinterAddress) ?? prefs.getString(_prefReceiptPrinterAddress);
    if (address == null || address.isEmpty) return false;

    final profile = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm58, profile);
    List<int> bytes = [];

    bytes += generator.text('TEST PRINTER BAR', styles: PosStyles(align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.feed(1);
    bytes += generator.text('Target: BAR (BEVERAGE)', styles: PosStyles(align: PosAlign.center, bold: true));
    bytes += generator.text('Koneksi: $type ($address)', styles: PosStyles(align: PosAlign.center));
    bytes += generator.text(DateFormat('dd/MM/yyyy HH:mm:ss').format(DateTime.now()), styles: PosStyles(align: PosAlign.center));
    bytes += generator.feed(1);
    bytes += generator.cut();

    return await _sendBytesToTarget(address, type, bytes);
  }

  Future<bool> printKitchenReceipt(Map<String, dynamic> saleData) async {
    final prefs = await SharedPreferences.getInstance();
    final kitchenAddress = prefs.getString(_prefKitchenPrinterAddress);
    final kitchenType = prefs.getString(_prefKitchenPrinterType) ?? 'wifi';

    final targetAddress = (kitchenAddress != null && kitchenAddress.isNotEmpty)
        ? kitchenAddress
        : prefs.getString(_prefReceiptPrinterAddress);
    final targetType = (kitchenAddress != null && kitchenAddress.isNotEmpty)
        ? kitchenType
        : (prefs.getString(_prefReceiptPrinterType) ?? 'bluetooth');

    if (targetAddress == null || targetAddress.isEmpty) return false;

    final List allItems = saleData['items'] ?? [];
    final barAddress = prefs.getString(_prefBarPrinterAddress);
    final autoPrintBar = prefs.getBool(_prefAutoPrintBar) ?? false;
    final bool hasSeparateBarPrinter = autoPrintBar || (barAddress != null && barAddress.trim().isNotEmpty);

    final List foodItems = hasSeparateBarPrinter
        ? allItems.where((item) {
            final fnb = item['fnbType']?.toString().toUpperCase();
            if (fnb == 'FOOD') return true;
            if (fnb == 'BEVERAGE') return false;
            final name = (item['name'] ?? '').toString();
            final cat = (item['categoryName'] ?? item['category'] ?? '').toString();
            return !_isBeverage(name, cat);
          }).toList()
        : allItems;

    if (foodItems.isEmpty) return true;

    List<int> bytes = [];
    final profile = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm58, profile);

    // Header
    bytes += generator.text('*** DAPUR / KITCHEN ***', styles: PosStyles(align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.feed(1);
    
    bytes += generator.text('Inv: ${saleData['invoiceNumber'] ?? '-'}', styles: PosStyles(bold: true));
    if (saleData['customerName'] != null && saleData['customerName'].toString().isNotEmpty) {
      bytes += generator.text('Tamu/Meja: ${saleData['customerName']}', styles: PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    }
    bytes += generator.text('Waktu: ${DateFormat('dd-MM HH:mm').format(DateTime.now())}');
    final String kitchenTypeStr = (saleData['deliveryMethod'] ?? (saleData['saleType'] == 'TAKE_AWAY' ? 'TAKE AWAY' : (saleData['saleType'] == 'DINE_IN' ? 'DINE IN' : (saleData['saleType'] ?? 'DINE IN')))).toString().toUpperCase();
    bytes += generator.feed(1);
    bytes += generator.text('TIPE: $kitchenTypeStr', styles: const PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.feed(1);
    
    final String cleanTicketNotes = sanitizeOrderNotes(saleData['notes']);
    if (cleanTicketNotes.isNotEmpty) {
      bytes += generator.feed(1);
      bytes += generator.text('Catatan: $cleanTicketNotes', styles: PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    }
    bytes += generator.hr();

    // Items
    for (var item in foodItems) {
       bytes += generator.text('${item['quantity']}x ${item['name']}', styles: PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
       
       // Add Modifiers
       final modifierLabels = _extractModifierLabels(item['modifiers']);
       for (final label in modifierLabels) {
         bytes += generator.text('  [ ] $label', styles: PosStyles(bold: true, fontType: PosFontType.fontB));
       }
       final itemNote = _extractItemNote(item);
       if (itemNote.isNotEmpty) {
         bytes += generator.text('  Ket: $itemNote', styles: PosStyles(bold: true, fontType: PosFontType.fontB));
       }
       bytes += generator.feed(1);
    }
    bytes += generator.hr();
    bytes += generator.feed(1);
    bytes += generator.cut();

    return await _sendBytesToTarget(targetAddress, targetType, bytes);
  }

  Future<bool> printBarReceipt(Map<String, dynamic> saleData) async {
    final prefs = await SharedPreferences.getInstance();
    final barAddress = prefs.getString(_prefBarPrinterAddress);
    final barType = prefs.getString(_prefBarPrinterType) ?? 'wifi';

    final targetAddress = (barAddress != null && barAddress.isNotEmpty)
        ? barAddress
        : prefs.getString(_prefReceiptPrinterAddress);
    final targetType = (barAddress != null && barAddress.isNotEmpty)
        ? barType
        : (prefs.getString(_prefReceiptPrinterType) ?? 'bluetooth');

    if (targetAddress == null || targetAddress.isEmpty) return false;

    final List allItems = saleData['items'] ?? [];
    final List beverageItems = allItems.where((item) {
      final fnb = item['fnbType']?.toString().toUpperCase();
      if (fnb == 'BEVERAGE') return true;
      if (fnb == 'FOOD') return false;
      final name = (item['name'] ?? '').toString();
      final cat = (item['categoryName'] ?? item['category'] ?? '').toString();
      return _isBeverage(name, cat);
    }).toList();

    if (beverageItems.isEmpty) return true;

    List<int> bytes = [];
    final profile = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm58, profile);

    // Header
    bytes += generator.text('*** BAR / MINUMAN ***', styles: PosStyles(align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.feed(1);
    
    bytes += generator.text('Inv: ${saleData['invoiceNumber'] ?? '-'}', styles: PosStyles(bold: true));
    if (saleData['customerName'] != null && saleData['customerName'].toString().isNotEmpty) {
      bytes += generator.text('Tamu/Meja: ${saleData['customerName']}', styles: PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    }
    bytes += generator.text('Waktu: ${DateFormat('dd-MM HH:mm').format(DateTime.now())}');
    final String barTypeStr = (saleData['deliveryMethod'] ?? (saleData['saleType'] == 'TAKE_AWAY' ? 'TAKE AWAY' : (saleData['saleType'] == 'DINE_IN' ? 'DINE IN' : (saleData['saleType'] ?? 'DINE IN')))).toString().toUpperCase();
    bytes += generator.feed(1);
    bytes += generator.text('TIPE: $barTypeStr', styles: const PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.feed(1);

    final String cleanTicketNotes = sanitizeOrderNotes(saleData['notes']);
    if (cleanTicketNotes.isNotEmpty) {
      bytes += generator.feed(1);
      bytes += generator.text('Catatan: $cleanTicketNotes', styles: PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    }
    bytes += generator.hr();

    // Items
    for (var item in beverageItems) {
       bytes += generator.text('${item['quantity']}x ${item['name']}', styles: PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
       
       // Add Modifiers
       final modifierLabels = _extractModifierLabels(item['modifiers']);
       for (final label in modifierLabels) {
         bytes += generator.text('  [ ] $label', styles: PosStyles(bold: true, fontType: PosFontType.fontB));
       }
       final itemNote = _extractItemNote(item);
       if (itemNote.isNotEmpty) {
         bytes += generator.text('  Ket: $itemNote', styles: PosStyles(bold: true, fontType: PosFontType.fontB));
       }
       bytes += generator.feed(1);
    }
    bytes += generator.hr();
    bytes += generator.feed(1);
    bytes += generator.cut();

    return await _sendBytesToTarget(targetAddress, targetType, bytes);
  }


  // Ringkas nomor invoice agar hemat ruang di stiker cup (contoh: POS-1797305845163-976 -> #976, SLS/2026/12/ID1-ZNW4 -> #ZNW4)
  static String _shortStickerInvoice(String rawInvoice) {
    final trimmed = rawInvoice.trim();
    if (trimmed.isEmpty || trimmed == '-') return '-';
    final lastDash = trimmed.lastIndexOf('-');
    if (lastDash != -1 && lastDash < trimmed.length - 1) {
      final suffix = trimmed.substring(lastDash + 1).trim();
      if (suffix.isNotEmpty && suffix.length <= 8) {
        return '#$suffix';
      }
    }
    if (trimmed.length > 10) {
      return '#${trimmed.substring(trimmed.length - 6)}';
    }
    return trimmed.startsWith('#') ? trimmed : '#$trimmed';
  }

  Future<bool> printStickerLabels(Map<String, dynamic> saleData) async {
    final prefs = await SharedPreferences.getInstance();
    final type = prefs.getString(_prefLabelPrinterType) ?? 'bluetooth';
    final address = prefs.getString(_prefLabelPrinterAddress);

    if (address == null || address.trim().isEmpty) return false;

    final List items = saleData['items'] ?? [];
    if (items.isEmpty) return false;

    List<int> bytes = [];
    final profile = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm58, profile);

    // Reset state printer agar alignment & spasi selalu konsisten
    bytes += generator.reset();

    final String invoice = (saleData['invoiceNumber'] ?? '-').toString();
    final String shortInv = _shortStickerInvoice(invoice);
    final String rawCustomerName = saleData['customerName']?.toString().trim() ?? '';
    final String customerName = rawCustomerName.toLowerCase() == 'guest' ? '' : rawCustomerName;
    final String time = DateFormat('HH:mm').format(DateTime.now());
    final String stickerOrderType = (saleData['deliveryMethod'] ?? (saleData['saleType'] == 'TAKE_AWAY' ? 'TAKE AWAY' : (saleData['saleType'] == 'DINE_IN' ? 'DINE IN' : (saleData['saleType'] ?? '')))).toString().trim().toUpperCase();

    int totalCups = 0;
    for (var item in items) {
      if ((item['name'] ?? '').toString().trim().isEmpty) continue;
      final int q = _parseNum(item['quantity'] ?? item['qty'] ?? 1).round();
      totalCups += q > 0 ? q : 1;
    }
    int cupIndex = 0;

    for (var item in items) {
      final int parsedQty = _parseNum(item['quantity'] ?? item['qty'] ?? 1).round();
      final int qty = parsedQty > 0 ? parsedQty : 1;
      final String itemName = (item['name'] ?? '').toString().trim();
      if (itemName.isEmpty) continue;
      final List<String> modifierLabels = _extractModifierLabels(item['modifiers']);
      final String itemNote = _extractItemNote(item);

      for (int i = 1; i <= qty; i++) {
        cupIndex++;
        // Rapatkan line spacing untuk Font B (17 dot) -> 22 dot (hemat margin vertikal)
        bytes += [27, 51, 22]; // ESC 3 22

        // 1. Header ringkas 1 baris: #976 | DINE IN | 10:37 (1/3)
        final List<String> headerParts = [shortInv];
        if (stickerOrderType.isNotEmpty) headerParts.add(stickerOrderType);
        headerParts.add('$time ($cupIndex/$totalCups)');
        bytes += generator.text(
          headerParts.join(' | '),
          styles: const PosStyles(align: PosAlign.center, bold: true, fontType: PosFontType.fontB),
        );

        // 2. Nama Pelanggan (jika ada & bukan Guest)
        if (customerName.isNotEmpty) {
          bytes += generator.text(
            customerName,
            styles: const PosStyles(align: PosAlign.center, bold: true, fontType: PosFontType.fontB),
          );
        }

        // 3. Nama Produk: Tegas & mudah dibaca barista (height size2, width size1 agar tidak boros lebar)
        bytes += [27, 50]; // ESC 2 (spasi standar aman untuk font tinggi 2x)
        bytes += generator.text(
          itemName.toUpperCase(),
          styles: const PosStyles(
            align: PosAlign.center,
            bold: true,
            height: PosTextSize.size2,
            width: PosTextSize.size1,
          ),
        );

        // 4. Modifiers digabung ringkas dalam 1 baris (dipisah koma) agar tidak boros tinggi stiker
        if (modifierLabels.isNotEmpty || itemNote.isNotEmpty) {
          bytes += [27, 51, 22]; // ESC 3 22
          if (modifierLabels.isNotEmpty) {
            bytes += generator.text(
              modifierLabels.join(', '),
              styles: const PosStyles(align: PosAlign.center, fontType: PosFontType.fontB),
            );
          }
          if (itemNote.isNotEmpty) {
            bytes += generator.text(
              'Ket: $itemNote',
              styles: const PosStyles(align: PosAlign.center, bold: true, fontType: PosFontType.fontB),
            );
          }
          bytes += [27, 50]; // ESC 2 (kembalikan spasi default)
        }

        // 5. Langsung potong tanpa feed(1) ekstra (hemat ~4-5mm space bawah)
        bytes += [29, 86, 66, 0]; // GS V 66 0 (feed minimal ke cutter + partial cut)
      }
    }

    if (cupIndex == 0) return false;
    return await _sendBytesToTarget(address, type, bytes);
  }

  Future<void> generateReceiptPreview(Map<String, dynamic> saleData) async {
    final pdf = pw.Document();
    final store = await getStoreData();
    
    pw.MemoryImage? logoImage;
    if (store['logoPath']!.isNotEmpty) {
      final file = File(store['logoPath']!);
      if (await file.exists()) {
        logoImage = pw.MemoryImage(await file.readAsBytes());
      }
    }

    pdf.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.roll57,
        margin: pw.EdgeInsets.all(4),
        build: (pw.Context context) {
          return pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              if (logoImage != null)
                pw.Center(
                  child: pw.Image(logoImage, width: 40, height: 40),
                ),
              pw.Center(
                child: pw.Text(store['name']!, textAlign: pw.TextAlign.center, style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 13)),
              ),
              pw.Center(child: pw.Text(store['address']!, textAlign: pw.TextAlign.center, style: pw.TextStyle(fontSize: 8))),
              pw.Center(child: pw.Text('Telp: ${store['phone']}', textAlign: pw.TextAlign.center, style: pw.TextStyle(fontSize: 8))),
              pw.Divider(thickness: 0.5),
              pw.Text('Invoice: ${saleData['invoiceNumber'] ?? '-'}', style: pw.TextStyle(fontSize: 8)),
              if (saleData['customerName'] != null && saleData['customerName'].toString().isNotEmpty)
                pw.Text('Pelanggan: ${saleData['customerName']}', style: pw.TextStyle(fontSize: 8)),
              pw.Text('Tanggal: ${DateFormat('dd-MM-yyyy HH:mm').format(DateTime.now())}', style: pw.TextStyle(fontSize: 8)),
              pw.Text('Kasir  : ${saleData['cashierName'] ?? 'Admin'}', style: pw.TextStyle(fontSize: 8)),
              pw.Text('Tipe   : ${saleData['deliveryMethod'] ?? (saleData['saleType'] == 'TAKE_AWAY' ? 'TAKE AWAY' : (saleData['saleType'] == 'DINE_IN' ? 'DINE IN' : (saleData['saleType'] ?? 'DINE IN')))}', style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
              pw.Divider(thickness: 0.5),
              ...((saleData['items'] as List?) ?? []).map((item) {
                return pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(item['name'], style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 9)),
                    pw.Row(
                      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                      children: [
                        pw.Text('${item['quantity']} x ${item['price']}', style: pw.TextStyle(fontSize: 8)),
                        pw.Text((item['quantity'] * item['price']).toStringAsFixed(0), style: pw.TextStyle(fontSize: 8)),
                      ],
                    ),
                    // Add Modifiers/Customizations & Item Note
                    ..._extractModifierLabels(item['modifiers']).map((label) {
                      return pw.Padding(
                        padding: const pw.EdgeInsets.only(left: 8.0),
                        child: pw.Text('- $label', style: pw.TextStyle(fontSize: 7, fontStyle: pw.FontStyle.italic)),
                      );
                    }).toList(),
                    if (_extractItemNote(item).isNotEmpty)
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(left: 8.0),
                        child: pw.Text('Ket: ${_extractItemNote(item)}', style: pw.TextStyle(fontSize: 7, fontWeight: pw.FontWeight.bold)),
                      ),
                  ],
                );
              }).toList(),
              pw.Divider(thickness: 1),
              
              // Totals
              if ((saleData['memberDiscountAmount'] ?? 0) > 0 || (saleData['voucherDiscountAmount'] ?? 0) > 0 || (saleData['taxAmount'] ?? 0) > 0 || (saleData['pointsUsed'] ?? 0) > 0)
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text('Subtotal', style: pw.TextStyle(fontSize: 10)),
                    pw.Text((saleData['subtotal'] != null ? saleData['subtotal'] : ((saleData['totalAmount'] ?? 0) - (saleData['taxAmount'] ?? 0) + (saleData['memberDiscountAmount'] ?? 0) + (saleData['voucherDiscountAmount'] ?? 0) + (saleData['pointsUsed'] ?? 0))).toStringAsFixed(0), style: pw.TextStyle(fontSize: 10)),
                  ],
                ),
                
              if ((saleData['memberDiscountAmount'] ?? 0) > 0)
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text('Diskon Member', style: pw.TextStyle(fontSize: 10)),
                    pw.Text('-${(saleData['memberDiscountAmount'] ?? 0).toStringAsFixed(0)}', style: pw.TextStyle(fontSize: 10)),
                  ],
                ),
                
              if ((saleData['voucherDiscountAmount'] ?? 0) > 0)
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text('Diskon Voucher', style: pw.TextStyle(fontSize: 10)),
                    pw.Text('-${(saleData['voucherDiscountAmount'] ?? 0).toStringAsFixed(0)}', style: pw.TextStyle(fontSize: 10)),
                  ],
                ),
                
              if ((saleData['pointsUsed'] ?? 0) > 0)
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text('Tukar Poin', style: pw.TextStyle(fontSize: 10)),
                    pw.Text('-${(saleData['pointsUsed'] ?? 0).toStringAsFixed(0)}', style: pw.TextStyle(fontSize: 10)),
                  ],
                ),
                
              if ((saleData['taxAmount'] ?? 0) > 0)
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text('Pajak (${(saleData['taxRate'] ?? 0).toStringAsFixed(0)}%)', style: pw.TextStyle(fontSize: 10)),
                    pw.Text((saleData['taxAmount'] ?? 0).toStringAsFixed(0), style: pw.TextStyle(fontSize: 10)),
                  ],
                ),
                
              if ((saleData['memberDiscountAmount'] ?? 0) > 0 || (saleData['voucherDiscountAmount'] ?? 0) > 0 || (saleData['taxAmount'] ?? 0) > 0 || (saleData['pointsUsed'] ?? 0) > 0)
                pw.Divider(thickness: 1),

              pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Text('TOTAL', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 10)),
                  pw.Text((saleData['totalAmount'] ?? 0).toStringAsFixed(0), style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 10)),
                ],
              ),
              if (saleData['paymentMethod'] != null) ...[
                pw.Align(
                  alignment: pw.Alignment.centerRight,
                  child: pw.Text('Bayar (${saleData['paymentMethod']}): ${(saleData['cashReceived'] ?? saleData['totalAmount']).toStringAsFixed(0)}', style: pw.TextStyle(fontSize: 8)),
                ),
                if (saleData['paymentReference'] != null && saleData['paymentReference'].toString().trim().isNotEmpty)
                  pw.Align(
                    alignment: pw.Alignment.centerRight,
                    child: pw.Text('Ref/EDC: ${saleData['paymentReference']}', style: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold)),
                  ),
                pw.Align(
                  alignment: pw.Alignment.centerRight,
                  child: pw.Text('Kembali: ${((saleData['cashReceived'] ?? 0) - (saleData['totalAmount'] ?? 0)).toStringAsFixed(0)}', style: pw.TextStyle(fontSize: 8)),
                ),
              ],
              pw.SizedBox(height: 10),
              pw.Center(child: pw.Text(store['footer']!, textAlign: pw.TextAlign.center, style: pw.TextStyle(fontSize: 7))),
              pw.Center(child: pw.Text('Powered by HRIS Absensi', textAlign: pw.TextAlign.center, style: pw.TextStyle(fontSize: 6))),
            ],
          );
        },
      ),
    );

    await Printing.layoutPdf(onLayout: (PdfPageFormat format) async => pdf.save());
  }
}
