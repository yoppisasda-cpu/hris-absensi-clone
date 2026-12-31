import 'package:flutter/material.dart';
import 'dart:ui';
import 'package:provider/provider.dart';
import 'package:google_fonts/google_fonts.dart';
import '../models/product.dart';
import '../providers/cart_provider.dart';
import '../providers/branding_provider.dart';
import 'package:intl/intl.dart';
import 'package:cached_network_image/cached_network_image.dart';

class CurrencyFormat {
  static String convertToIdr(dynamic number, int decimalDigit) {
    NumberFormat currencyFormatter = NumberFormat.currency(
      locale: 'id',
      symbol: 'Rp',
      decimalDigits: decimalDigit,
    );
    return currencyFormatter.format(number);
  }
}

class ProductDetailScreen extends StatefulWidget {
  final Product product;

  ProductDetailScreen({required this.product});

  @override
  _ProductDetailScreenState createState() => _ProductDetailScreenState();
}

class _ProductDetailScreenState extends State<ProductDetailScreen> {
  final Map<int, CustomizationOption> _selectedOptions = {};
  final TextEditingController _itemNoteController = TextEditingController();
  int _quantity = 1;

  @override
  void dispose() {
    _itemNoteController.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    // Pre-select required single-choice options
    for (var group in widget.product.customizations) {
      if (group.isRequired && group.maxSelection == 1 && group.options.isNotEmpty) {
        _selectedOptions[group.id] = group.options.first;
      }
    }
  }

  double get _totalPrice {
    double total = widget.product.price;
    _selectedOptions.forEach((groupId, option) {
      total += option.price;
    });
    return total * _quantity;
  }

  @override
  Widget build(BuildContext context) {
    final cartProvider = Provider.of<CartProvider>(context, listen: false);
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final primaryColor = brandingProvider.primaryColor;
    final screenWidth = MediaQuery.of(context).size.width;
    // Adapt height with extra headroom so tall and square product photos have generous breathing room
    final double headerHeight = screenWidth > 600 ? 480.0 : (screenWidth * 1.05).clamp(360.0, 520.0);

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: CustomScrollView(
        slivers: [
          SliverAppBar(
            expandedHeight: headerHeight,
            pinned: true,
            backgroundColor: Colors.white,
            surfaceTintColor: Colors.white,
            leading: Padding(
              padding: const EdgeInsets.all(8.0),
              child: CircleAvatar(
                backgroundColor: Colors.white.withOpacity(0.92),
                child: IconButton(
                  icon: const Icon(Icons.arrow_back_ios_new_rounded, color: Color(0xFF0F172A), size: 18),
                  onPressed: () => Navigator.pop(context),
                ),
              ),
            ),
            flexibleSpace: FlexibleSpaceBar(
              background: widget.product.imageUrl != null
                  ? Stack(
                      fit: StackFit.expand,
                      children: [
                        // 1. Soft ambient blurred backdrop
                        CachedNetworkImage(
                          imageUrl: widget.product.imageUrl!,
                          fit: BoxFit.cover,
                          alignment: Alignment.center,
                          errorWidget: (context, url, error) => Container(color: const Color(0xFFF1F5F9)),
                        ),
                        BackdropFilter(
                          filter: ImageFilter.blur(sigmaX: 25, sigmaY: 25),
                          child: Container(
                            color: Colors.white.withOpacity(0.45),
                          ),
                        ),
                        // 2. Full uncropped product photo with safe vertical headroom
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16.0, 38.0, 16.0, 14.0),
                          child: Center(
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(18),
                              child: CachedNetworkImage(
                                imageUrl: widget.product.imageUrl!,
                                fit: BoxFit.contain,
                                alignment: Alignment.center,
                                placeholder: (context, url) => Container(color: Colors.transparent),
                                errorWidget: (context, url, error) => const Icon(Icons.broken_image_outlined, color: Color(0xFFCBD5E1)),
                              ),
                            ),
                          ),
                        ),
                      ],
                    )
                  : Container(
                      color: const Color(0xFFF1F5F9),
                      child: Center(child: Icon(Icons.restaurant_rounded, size: 96, color: primaryColor.withOpacity(0.35))),
                    ),
            ),
          ),
          SliverToBoxAdapter(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 800),
                child: Container(
                  decoration: const BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                  ),
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: primaryColor.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      widget.product.categoryName ?? "Menu",
                      style: TextStyle(color: primaryColor, fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    widget.product.name,
                    style: GoogleFonts.outfit(fontSize: 26, fontWeight: FontWeight.bold, color: const Color(0xFF0F172A)),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    CurrencyFormat.convertToIdr(widget.product.price, 0),
                    style: GoogleFonts.outfit(fontSize: 22, color: primaryColor, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    widget.product.description ?? "Nikmati hidangan lezat buatan kami dengan bahan-bahan premium pilihan.",
                    style: const TextStyle(color: Color(0xFF475569), fontSize: 14, height: 1.5),
                  ),
                  const Divider(color: Color(0xFFE2E8F0), height: 42),
                  
                  // Customizations
                  if (widget.product.customizations.isNotEmpty)
                    ...widget.product.customizations.map((group) => _buildCustomizationGroup(group, primaryColor)),

                  // Optional Per-Item Note
                  const Text(
                    "Catatan Menu (Opsional)",
                    style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _itemNoteController,
                    maxLength: 120,
                    style: const TextStyle(color: Color(0xFF0F172A), fontSize: 14),
                    decoration: InputDecoration(
                      hintText: "Contoh: tidak pedas, es sedikit, kuah pisah...",
                      hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
                      filled: true,
                      fillColor: const Color(0xFFF8FAFC),
                      counterStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 11),
                      prefixIcon: Icon(Icons.edit_note_rounded, color: primaryColor, size: 20),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide(color: primaryColor, width: 1.5),
                      ),
                    ),
                  ),

                  const SizedBox(height: 150),
                ],
              ),
            ),
              ),
            ),
          )
        ],
      ),
      bottomSheet: _buildBottomBar(primaryColor, cartProvider, brandingProvider),
    );
  }

  Widget _buildCustomizationGroup(CustomizationGroup group, Color primaryColor) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(group.name, style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 16)),
            if (group.isRequired)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(color: primaryColor.withOpacity(0.1), borderRadius: BorderRadius.circular(8)),
                child: Text("Wajib", style: TextStyle(color: primaryColor, fontSize: 10, fontWeight: FontWeight.bold)),
              )
          ],
        ),
        const SizedBox(height: 12),
        ...group.options.map((option) {
          bool isSelected = _selectedOptions[group.id]?.id == option.id;
          return Padding(
            padding: const EdgeInsets.only(bottom: 10.0),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () {
                setState(() {
                  _selectedOptions[group.id] = option;
                });
              },
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isSelected ? primaryColor.withOpacity(0.08) : const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: isSelected ? primaryColor : const Color(0xFFE2E8F0), width: isSelected ? 1.5 : 1),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      option.name,
                      style: TextStyle(
                        color: isSelected ? const Color(0xFF0F172A) : const Color(0xFF475569),
                        fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                      ),
                    ),
                    Row(
                      children: [
                        if (option.price > 0)
                          Text("+${CurrencyFormat.convertToIdr(option.price, 0)} ", style: TextStyle(color: primaryColor, fontSize: 12, fontWeight: FontWeight.w600)),
                        Icon(
                          isSelected ? Icons.radio_button_checked : Icons.radio_button_off,
                          color: isSelected ? primaryColor : const Color(0xFFCBD5E1),
                          size: 20,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        }),
        const SizedBox(height: 24),
      ],
    );
  }


  Widget _buildBottomBar(Color primaryColor, CartProvider cartProvider, BrandingProvider brandingProvider) {
    final bool isAvailable = !widget.product.trackStock || widget.product.stock > 0;
    final bool canOrder = brandingProvider.isStoreOpen && isAvailable;
    final int maxQty = widget.product.trackStock ? widget.product.stock.floor().clamp(1, 999) : 999;

    return Container(
      width: double.infinity,
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
        boxShadow: [BoxShadow(color: Color(0x14000000), blurRadius: 20, offset: Offset(0, -5))],
      ),
      child: Center(
        heightFactor: 1.0,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 800),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(22, 18, 22, 22),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        _buildQtyBtn(Icons.remove, () {
                          if (_quantity > 1) setState(() => _quantity--);
                        }),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 18.0),
                          child: Text("$_quantity", style: const TextStyle(color: Color(0xFF0F172A), fontSize: 18, fontWeight: FontWeight.bold)),
                        ),
                        _buildQtyBtn(Icons.add, () {
                          if (_quantity < maxQty) setState(() => _quantity++);
                        }),
                      ],
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        const Text("Total Harga", style: TextStyle(color: Color(0xFF64748B), fontSize: 12)),
                        Text(CurrencyFormat.convertToIdr(_totalPrice, 0), style: GoogleFonts.outfit(color: const Color(0xFF0F172A), fontSize: 22, fontWeight: FontWeight.bold)),
                      ],
                    )
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 52,
                  child: ElevatedButton(
                    onPressed: canOrder
                        ? () {
                            cartProvider.addItem(
                              widget.product,
                              quantity: _quantity,
                              notes: _itemNoteController.text.trim(),
                            );
                            Navigator.pop(context);
                          }
                        : null,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: canOrder ? primaryColor : const Color(0xFFCBD5E1),
                      disabledBackgroundColor: const Color(0xFFCBD5E1),
                      elevation: 0,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    child: Text(
                      !brandingProvider.isStoreOpen
                          ? "TOKO SEDANG TUTUP"
                          : (!isAvailable ? "STOK HABIS" : "TAMBAH KE KERANJANG"),
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
                    ),
                  ),
                )
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildQtyBtn(IconData icon, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: const Color(0xFFF1F5F9),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Icon(icon, color: const Color(0xFF0F172A), size: 20),
      ),
    );
  }
}
