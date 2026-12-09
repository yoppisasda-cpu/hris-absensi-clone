import 'package:flutter/material.dart';
import '../utils/pdf_helper.dart';

class PayrollDetailScreen extends StatelessWidget {
  final dynamic payroll;

  PayrollDetailScreen({required this.payroll});

  String _getMonthName(int month) {
    const months = [
      'Januari',
      'Februari',
      'Maret',
      'April',
      'Mei',
      'Juni',
      'Juli',
      'Agustus',
      'September',
      'Oktober',
      'November',
      'Desember',
    ];
    if (month < 1 || month > 12) return '-';
    return months[month - 1];
  }

  double _toNum(dynamic val) {
    if (val == null) return 0;
    if (val is num) return val.toDouble();
    return double.tryParse(val.toString()) ?? 0;
  }

  String _formatCurrency(dynamic amount) {
    final rounded = _toNum(amount).round();
    final isNeg = rounded < 0;
    final digits = rounded.abs().toString().replaceAllMapped(
      RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'),
      (Match m) => '${m[1]}.',
    );
    return '${isNeg ? '-' : ''}Rp $digits';
  }

  String _formatTaxStatus() {
    final user = payroll['user'];
    if (user is Map && user['isTaxable'] == false) {
      return 'Bebas Pajak';
    }
    final raw = (user is Map ? user['taxStatus'] : null)?.toString() ?? 'TK/0';
    return raw.trim().toUpperCase().replaceAll('-', '/');
  }

  String _formatPtkpBadge() {
    final user = payroll['user'];
    if (user is Map && user['isTaxable'] == false) {
      return 'PTKP: Bebas Pajak';
    }
    final status = _formatTaxStatus();
    final parts = status.split('/');
    final dep = parts.isNotEmpty ? parts.last : '0';
    final isMarried = status.startsWith('K/');
    if (RegExp(r'^\d+$').hasMatch(dep)) {
      return 'PTKP: $status (${isMarried ? 'Kawin' : 'Tdk Kawin'}, $dep Tg)';
    }
    return 'PTKP: $status';
  }

  @override
  Widget build(BuildContext context) {
    final allowance = _toNum(payroll['allowance']);
    final mealAllowance = _toNum(payroll['mealAllowance']);
    final transportAllowance = _toNum(payroll['transportAllowance']);
    final overtimePay = _toNum(payroll['overtimePay']);
    final reimbursementPay = _toNum(payroll['reimbursementPay']);
    final bonusPay = _toNum(payroll['bonusPay']);
    final bonusDetails = (payroll['bonusDetails'] is List)
        ? (payroll['bonusDetails'] as List)
        : <dynamic>[];

    final deductions = _toNum(payroll['deductions']);
    final sickLeaveDeduction = _toNum(payroll['sickLeaveDeduction']);
    final loanDeduction = _toNum(payroll['loanDeduction']);
    final bpjsKes = _toNum(payroll['bpjsKesehatanDeduction']);
    final bpjsTk = _toNum(payroll['bpjsKetenagakerjaanDeduction']);
    final pph21 = _toNum(payroll['pph21Deduction']);
    final bpjsCompany = _toNum(payroll['bpjsCompanyContribution']);

    final isPaid = payroll['status'] == 'PAID';
    final taxStatusShort = _formatTaxStatus();

    return Scaffold(
      backgroundColor: Colors.blue[600],
      appBar: AppBar(
        title: Text('Rincian Slip Gaji', style: TextStyle(color: Colors.white)),
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: IconThemeData(color: Colors.white),
        actions: [
          IconButton(
            icon: Icon(Icons.picture_as_pdf),
            onPressed: () => PdfHelper.generatePayrollPdf(payroll),
            tooltip: 'Download PDF',
          ),
        ],
      ),
      body: SingleChildScrollView(
        child: Column(
          children: [
            SizedBox(height: 16),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20.0),
              child: Container(
                width: double.infinity,
                padding: EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(24),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black26,
                      blurRadius: 10,
                      offset: Offset(0, 5),
                    ),
                  ],
                ),
                child: Column(
                  children: [
                    Text(
                      'SLIP GAJI DIGITAL',
                      style: TextStyle(
                        letterSpacing: 2,
                        color: Colors.grey,
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                      ),
                    ),
                    SizedBox(height: 6),
                    Text(
                      '${_getMonthName(_toNum(payroll['month']).toInt())} ${payroll['year'] ?? ''}',
                      style: TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      alignment: WrapAlignment.center,
                      children: [
                        Container(
                          padding: EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: isPaid
                                ? Colors.green[50]
                                : Colors.amber[50],
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: isPaid
                                  ? Colors.green[300]!
                                  : Colors.amber[300]!,
                            ),
                          ),
                          child: Text(
                            isPaid ? 'STATUS: LUNAS' : 'STATUS: DRAFT',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: isPaid
                                  ? Colors.green[800]
                                  : Colors.amber[900],
                            ),
                          ),
                        ),
                        Container(
                          padding: EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.indigo[50],
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: Colors.indigo[200]!),
                          ),
                          child: Text(
                            _formatPtkpBadge(),
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: Colors.indigo[800],
                            ),
                          ),
                        ),
                      ],
                    ),
                    SizedBox(height: 24),

                    // === I. PENDAPATAN ===
                    _buildSectionHeader('PENDAPATAN', Colors.green[700]!),
                    SizedBox(height: 8),
                    _buildRow(
                      'Gaji Pokok',
                      _formatCurrency(payroll['basicSalary']),
                    ),
                    if (allowance > 0)
                      _buildRow(
                        'Tunjangan',
                        '+ ${_formatCurrency(allowance)}',
                        isValueGreen: true,
                      ),
                    if (mealAllowance > 0)
                      _buildRow(
                        'Uang Makan',
                        '+ ${_formatCurrency(mealAllowance)}',
                        isValueGreen: true,
                      ),
                    if (transportAllowance > 0)
                      _buildRow(
                        'Uang Transport',
                        '+ ${_formatCurrency(transportAllowance)}',
                        isValueGreen: true,
                      ),
                    if (overtimePay > 0)
                      _buildRow(
                        'Lembur (${payroll['overtimeHours'] ?? 0} Jam)',
                        '+ ${_formatCurrency(overtimePay)}',
                        isValueGreen: true,
                      ),
                    if (reimbursementPay > 0)
                      _buildRow(
                        'Reimbursement',
                        '+ ${_formatCurrency(reimbursementPay)}',
                        isValueGreen: true,
                      ),
                    if (bonusDetails.isNotEmpty)
                      ...bonusDetails.map(
                        (b) => _buildRow(
                          '${b['description'] ?? b['type'] ?? 'Bonus'}',
                          '+ ${_formatCurrency(b['amount'])}',
                          isValueGreen: true,
                        ),
                      )
                    else if (bonusPay > 0)
                      _buildRow(
                        'Bonus & THR',
                        '+ ${_formatCurrency(bonusPay)}',
                        isValueGreen: true,
                      ),

                    Divider(height: 28),

                    // === II. KEHADIRAN & POTONGAN ===
                    _buildSectionHeader('KEHADIRAN & POTONGAN', Colors.red[700]!),
                    SizedBox(height: 8),
                    _buildRow(
                      'Total Hadir',
                      '${_toNum(payroll['attendanceCount']).toInt()} Hari',
                    ),
                    _buildRow(
                      'Keterlambatan',
                      '${_toNum(payroll['lateCount']).toInt()} Kali',
                      isValueRed: _toNum(payroll['lateCount']) > 0,
                    ),
                    _buildRow(
                      'Potongan Absen / Telat',
                      '- ${_formatCurrency(deductions)}',
                      isValueRed: deductions > 0,
                    ),
                    if (sickLeaveDeduction > 0)
                      _buildRow(
                        'Potongan Izin Sakit',
                        '- ${_formatCurrency(sickLeaveDeduction)}',
                        isValueRed: true,
                      ),
                    if (loanDeduction > 0)
                      _buildRow(
                        'Potongan Pinjaman / Kasbon',
                        '- ${_formatCurrency(loanDeduction)}',
                        isValueRed: true,
                      ),
                    if (bpjsKes > 0)
                      _buildRow(
                        'BPJS Kesehatan (1%)',
                        '- ${_formatCurrency(bpjsKes)}',
                        isValueRed: true,
                      ),
                    if (bpjsTk > 0)
                      _buildRow(
                        'BPJS Ketenagakerjaan (JHT+JP)',
                        '- ${_formatCurrency(bpjsTk)}',
                        isValueRed: true,
                      ),
                    if (pph21 > 0)
                      _buildRow(
                        'Pajak PPh 21 ($taxStatusShort)',
                        '- ${_formatCurrency(pph21)}',
                        isValueBlue: true,
                      ),

                    if (bpjsCompany > 0) ...[
                      SizedBox(height: 16),
                      Container(
                        width: double.infinity,
                        padding: EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.indigo[50],
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.indigo[100]!),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    'Tanggungan BPJS Perusahaan',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.indigo[900],
                                    ),
                                  ),
                                ),
                                Text(
                                  _formatCurrency(bpjsCompany),
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.bold,
                                    color: Colors.indigo[900],
                                  ),
                                ),
                              ],
                            ),
                            SizedBox(height: 4),
                            Text(
                              'Dibayarkan perusahaan (Kes 4%, JKK, JKM, JHT 3,7%, JP 2%) — tidak memotong Gaji Bersih.',
                              style: TextStyle(
                                fontSize: 10,
                                color: Colors.indigo[700],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],

                    SizedBox(height: 20),
                    Container(
                      padding: EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: Colors.blue[50],
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              'Gaji Bersih',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 18,
                                color: Colors.blue[900],
                              ),
                            ),
                          ),
                          Flexible(
                            child: Text(
                              _formatCurrency(payroll['netSalary']),
                              textAlign: TextAlign.right,
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 18,
                                color: Colors.blue[900],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    SizedBox(height: 32),
                    Image.network(
                      'https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=PAYROLL-${payroll['id']}',
                      height: 80,
                    ),
                    SizedBox(height: 8),
                    Text(
                      'Verified by HRIS SaaS',
                      style: TextStyle(fontSize: 10, color: Colors.grey),
                    ),
                    SizedBox(height: 12),
                  ],
                ),
              ),
            ),
            SizedBox(height: 32),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24.0),
              child: Text(
                'Slip gaji ini sah dan diterbitkan secara otomatis oleh sistem penggajian perusahaan.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white70, fontSize: 12),
              ),
            ),
            SizedBox(height: 36),
          ],
        ),
      ),
    );
  }

  Widget _buildSectionHeader(String title, Color color) {
    return Align(
      alignment: Alignment.centerLeft,
      child: Text(
        title,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w800,
          letterSpacing: 1.2,
          color: color,
        ),
      ),
    );
  }

  Widget _buildRow(
    String label,
    String value, {
    bool isValueRed = false,
    bool isValueGreen = false,
    bool isValueBlue = false,
  }) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              label,
              style: TextStyle(color: Colors.grey[700], fontSize: 13),
              overflow: TextOverflow.ellipsis,
              maxLines: 1,
              softWrap: false,
            ),
          ),
          SizedBox(width: 8),
          Text(
            value,
            style: TextStyle(
              fontWeight: FontWeight.w600,
              fontSize: 13,
              color: isValueRed
                  ? Colors.red[700]
                  : (isValueGreen
                      ? Colors.green[700]
                      : (isValueBlue ? Colors.blue[700] : Colors.black87)),
            ),
          ),
        ],
      ),
    );
  }
}
