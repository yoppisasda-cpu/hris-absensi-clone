
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../providers/order_provider.dart';
import '../providers/branding_provider.dart';
import '../models/order.dart';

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

class OrderHistoryScreen extends StatefulWidget {
  @override
  _OrderHistoryScreenState createState() => _OrderHistoryScreenState();
}

class _OrderHistoryScreenState extends State<OrderHistoryScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final merchantId = Provider.of<BrandingProvider>(context, listen: false).selectedMerchantId;
      Provider.of<OrderProvider>(context, listen: false).loadOrders(companyId: merchantId);
    });
  }

  @override
  Widget build(BuildContext context) {
    final orderProvider = Provider.of<OrderProvider>(context);
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final primaryColor = brandingProvider.primaryColor;
    final merchantId = brandingProvider.selectedMerchantId;

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, thickness: 1, color: Color(0xFFE2E8F0)),
        ),
        iconTheme: const IconThemeData(color: Color(0xFF0F172A)),
        title: Text("Riwayat Pesanan", style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: const Color(0xFF0F172A))),
        centerTitle: true,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded, color: Color(0xFF334155)),
            tooltip: "Perbarui Status",
            onPressed: orderProvider.isLoading ? null : () => orderProvider.loadOrders(companyId: merchantId),
          ),
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 800),
          child: orderProvider.isLoading
              ? Center(child: CircularProgressIndicator(color: primaryColor))
              : orderProvider.orders.isEmpty
                  ? _buildEmptyState(orderProvider, merchantId, primaryColor)
                  : RefreshIndicator(
                      color: primaryColor,
                      onRefresh: () => orderProvider.loadOrders(companyId: merchantId),
                      child: ListView.builder(
                        padding: const EdgeInsets.all(20),
                        itemCount: orderProvider.orders.length,
                        itemBuilder: (context, index) {
                          return _buildOrderCard(orderProvider.orders[index]);
                        },
                      ),
                    ),
        ),
      ),
    );
  }

  Widget _buildEmptyState(OrderProvider orderProvider, int? merchantId, Color primaryColor) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.shopping_bag_outlined, size: 80, color: Color(0xFFCBD5E1)),
          const SizedBox(height: 20),
          const Text("Belum ada pesanan", style: TextStyle(color: Color(0xFF0F172A), fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          const Text("Yuk, pesan menu lezat favoritmu sekarang!", style: TextStyle(color: Color(0xFF64748B))),
          const SizedBox(height: 28),
          ElevatedButton.icon(
            onPressed: () => orderProvider.loadOrders(companyId: merchantId),
            icon: const Icon(Icons.refresh, color: Colors.white),
            label: const Text("Muat Ulang", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
            style: ElevatedButton.styleFrom(
              backgroundColor: primaryColor,
              elevation: 0,
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          )
        ],
      ),
    );
  }

  String _statusLabel(String status) {
    switch (status.toUpperCase()) {
      case 'PAID':
        return 'SUDAH DIBAYAR';
      case 'PROCESSING':
        return 'SEDANG DIPROSES';
      case 'READY':
        return 'SIAP DIAMBIL';
      case 'COMPLETED':
        return 'SELESAI';
      case 'CANCELLED':
      case 'VOID':
        return 'DIBATALKAN';
      case 'PENDING':
        return 'MENUNGGU';
      default:
        return status.toUpperCase();
    }
  }

  Color _statusColor(String status) {
    switch (status.toUpperCase()) {
      case 'PAID':
      case 'COMPLETED':
        return const Color(0xFF059669);
      case 'PROCESSING':
        return const Color(0xFF0284C7);
      case 'READY':
        return const Color(0xFF7C3AED);
      case 'CANCELLED':
      case 'VOID':
        return const Color(0xFFDC2626);
      default:
        return const Color(0xFFD97706);
    }
  }

  Future<void> _openPaymentUrl(String url) async {
    final uri = Uri.parse(url);
    bool launched = false;
    try {
      launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      launched = false;
    }
    if (!launched) {
      try {
        launched = await launchUrl(uri, mode: LaunchMode.platformDefault);
      } catch (_) {
        launched = false;
      }
    }
    if (!launched && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text("Tidak dapat membuka halaman pembayaran."),
          backgroundColor: Colors.redAccent,
        ),
      );
    }
  }

  Widget _buildOrderCard(Order order) {
    final brandingProvider = Provider.of<BrandingProvider>(context);
    final primaryColor = brandingProvider.primaryColor;
    final badgeColor = _statusColor(order.status);
    final grandTotal = order.totalAmount + order.platformFee;

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 12, offset: const Offset(0, 4)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  order.invoiceNumber,
                  style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 13.5),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: badgeColor.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  _statusLabel(order.status),
                  style: TextStyle(color: badgeColor, fontSize: 10, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              const Icon(Icons.access_time, color: Color(0xFF64748B), size: 13),
              const SizedBox(width: 5),
              Text(
                DateFormat('dd MMM yyyy, HH:mm').format(order.date),
                style: const TextStyle(color: Color(0xFF64748B), fontSize: 12),
              ),
              if (order.saleType != null) ...[
                const SizedBox(width: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(color: primaryColor.withOpacity(0.1), borderRadius: BorderRadius.circular(6)),
                  child: Text(order.saleType!, style: TextStyle(color: primaryColor, fontSize: 10, fontWeight: FontWeight.bold)),
                )
              ]
            ],
          ),
          const Divider(color: Color(0xFFE2E8F0), height: 24),
          ...order.items.take(3).map((item) => Padding(
            padding: const EdgeInsets.only(bottom: 6.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(child: Text("${item.quantity}x ${item.productName}", style: const TextStyle(color: Color(0xFF334155), fontSize: 13, fontWeight: FontWeight.w500), overflow: TextOverflow.ellipsis)),
                    Text(CurrencyFormat.convertToIdr(item.total, 0), style: const TextStyle(color: Color(0xFF0F172A), fontSize: 13, fontWeight: FontWeight.w600)),
                  ],
                ),
                if (item.notes != null && item.notes!.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2.0, left: 6.0),
                    child: Text(
                      "Ket: ${item.notes}",
                      style: const TextStyle(color: Color(0xFFB45309), fontSize: 11, fontStyle: FontStyle.italic),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
            ),
          )),
          if (order.items.length > 3)
            Padding(
              padding: const EdgeInsets.only(top: 4.0),
              child: Text("+ ${order.items.length - 3} menu lainnya", style: const TextStyle(color: Color(0xFF64748B), fontSize: 11)),
            ),
          
          if (order.voucherCode != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(color: const Color(0xFFFFF7ED), borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFFED7AA))),
              child: Row(
                children: [
                  const Icon(Icons.confirmation_number_rounded, color: Color(0xFFEA580C), size: 14),
                  const SizedBox(width: 8),
                  Text("Promo: ${order.voucherCode}", style: const TextStyle(color: Color(0xFFEA580C), fontSize: 12, fontWeight: FontWeight.bold)),
                  const Spacer(),
                  Text("- ${CurrencyFormat.convertToIdr(order.voucherDiscountAmount, 0)}", style: const TextStyle(color: Color(0xFFEA580C), fontSize: 12, fontWeight: FontWeight.bold)),
                ],
              ),
            )
          ],

          const Divider(color: Color(0xFFE2E8F0), height: 24),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text("Outlet", style: TextStyle(color: Color(0xFF64748B), fontSize: 11)),
                  Text(order.branchName ?? "Utama", style: const TextStyle(color: Color(0xFF0F172A), fontSize: 13, fontWeight: FontWeight.bold)),
                  if (order.platformFee > 0)
                    Text(
                      "Termasuk biaya layanan ${CurrencyFormat.convertToIdr(order.platformFee, 0)}",
                      style: const TextStyle(color: Color(0xFF64748B), fontSize: 10),
                    ),
                ],
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  const Text("Total Pembayaran", style: TextStyle(color: Color(0xFF64748B), fontSize: 11)),
                  Text(CurrencyFormat.convertToIdr(grandTotal, 0), style: GoogleFonts.outfit(color: primaryColor, fontSize: 18, fontWeight: FontWeight.w800)),
                ],
              ),
            ],
          ),
          if (order.status.toUpperCase() == 'PENDING' && order.invoiceUrl != null && order.invoiceUrl!.isNotEmpty) ...[
            SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              height: 40,
              child: ElevatedButton.icon(
                onPressed: () => _openPaymentUrl(order.invoiceUrl!),
                icon: Icon(Icons.payment_rounded, color: Colors.white, size: 16),
                label: Text("LANJUTKAN PEMBAYARAN", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12)),
                style: ElevatedButton.styleFrom(
                  backgroundColor: primaryColor,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  elevation: 0,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
