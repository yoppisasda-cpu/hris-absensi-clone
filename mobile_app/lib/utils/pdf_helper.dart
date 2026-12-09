import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

class PdfHelper {
  static String _getMonthName(int month) {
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

  static double _toNum(dynamic val) {
    if (val == null) return 0;
    if (val is num) return val.toDouble();
    return double.tryParse(val.toString()) ?? 0;
  }

  static String _formatCurrency(dynamic amount) {
    final rounded = _toNum(amount).round();
    final isNeg = rounded < 0;
    final digits = rounded.abs().toString().replaceAllMapped(
      RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'),
      (Match m) => '${m[1]}.',
    );
    return '${isNeg ? '-' : ''}Rp $digits';
  }

  static String _formatTaxStatus(dynamic payroll) {
    final user = payroll['user'];
    if (user is Map && user['isTaxable'] == false) return 'Bebas Pajak';
    final raw = (user is Map ? user['taxStatus'] : null)?.toString() ?? 'TK/0';
    return raw.trim().toUpperCase().replaceAll('-', '/');
  }

  static Future<void> generatePayrollPdf(dynamic payroll) async {
    final pdf = pw.Document();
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
    final taxStatus = _formatTaxStatus(payroll);
    final user = payroll['user'];
    final employeeName = (user is Map && user['name'] != null)
        ? user['name'].toString()
        : null;

    pdf.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.a4,
        build: (pw.Context context) {
          return pw.Padding(
            padding: const pw.EdgeInsets.all(36),
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Center(
                  child: pw.Text(
                    'SLIP GAJI KARYAWAN',
                    style: pw.TextStyle(
                      fontSize: 22,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                ),
                pw.SizedBox(height: 4),
                pw.Center(
                  child: pw.Text(
                    '${_getMonthName(_toNum(payroll['month']).toInt())} ${payroll['year'] ?? ''} | Status: ${payroll['status'] ?? 'DRAFT'} | PTKP: $taxStatus',
                    style: const pw.TextStyle(fontSize: 11, color: PdfColors.grey700),
                  ),
                ),
                if (employeeName != null) ...[
                  pw.SizedBox(height: 6),
                  pw.Center(
                    child: pw.Text(
                      employeeName,
                      style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold),
                    ),
                  ),
                ],
                pw.SizedBox(height: 20),
                pw.Divider(thickness: 1),
                pw.SizedBox(height: 12),

                // I. Pendapatan
                pw.Text(
                  'I. PENDAPATAN',
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontWeight: pw.FontWeight.bold,
                    color: PdfColors.green800,
                  ),
                ),
                pw.SizedBox(height: 8),
                _pdfRow('Gaji Pokok', _formatCurrency(payroll['basicSalary'])),
                if (allowance > 0)
                  _pdfRow('Tunjangan', '+ ${_formatCurrency(allowance)}'),
                if (mealAllowance > 0)
                  _pdfRow('Uang Makan', '+ ${_formatCurrency(mealAllowance)}'),
                if (transportAllowance > 0)
                  _pdfRow('Uang Transport', '+ ${_formatCurrency(transportAllowance)}'),
                if (overtimePay > 0)
                  _pdfRow(
                    'Lembur (${payroll['overtimeHours'] ?? 0} Jam)',
                    '+ ${_formatCurrency(overtimePay)}',
                  ),
                if (reimbursementPay > 0)
                  _pdfRow('Reimbursement', '+ ${_formatCurrency(reimbursementPay)}'),
                if (bonusDetails.isNotEmpty)
                  ...bonusDetails.map(
                    (b) => _pdfRow(
                      '${b['description'] ?? b['type'] ?? 'Bonus'}',
                      '+ ${_formatCurrency(b['amount'])}',
                    ),
                  )
                else if (bonusPay > 0)
                  _pdfRow('Bonus & THR', '+ ${_formatCurrency(bonusPay)}'),

                pw.SizedBox(height: 12),
                pw.Divider(thickness: 0.5),
                pw.SizedBox(height: 12),

                // II. Kehadiran & Potongan
                pw.Text(
                  'II. KEHADIRAN & POTONGAN',
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontWeight: pw.FontWeight.bold,
                    color: PdfColors.red800,
                  ),
                ),
                pw.SizedBox(height: 8),
                _pdfRow('Total Hadir', '${_toNum(payroll['attendanceCount']).toInt()} Hari'),
                _pdfRow('Total Terlambat', '${_toNum(payroll['lateCount']).toInt()} Kali'),
                _pdfRow(
                  'Potongan Absen / Telat',
                  '- ${_formatCurrency(deductions)}',
                ),
                if (sickLeaveDeduction > 0)
                  _pdfRow(
                    'Potongan Izin Sakit',
                    '- ${_formatCurrency(sickLeaveDeduction)}',
                  ),
                if (loanDeduction > 0)
                  _pdfRow(
                    'Potongan Pinjaman / Kasbon',
                    '- ${_formatCurrency(loanDeduction)}',
                  ),
                if (bpjsKes > 0)
                  _pdfRow('BPJS Kesehatan (1%)', '- ${_formatCurrency(bpjsKes)}'),
                if (bpjsTk > 0)
                  _pdfRow('BPJS Ketenagakerjaan (JHT+JP)', '- ${_formatCurrency(bpjsTk)}'),
                if (pph21 > 0)
                  _pdfRow('Pajak PPh 21 ($taxStatus)', '- ${_formatCurrency(pph21)}'),

                if (bpjsCompany > 0) ...[
                  pw.SizedBox(height: 12),
                  pw.Container(
                    padding: const pw.EdgeInsets.all(10),
                    decoration: pw.BoxDecoration(
                      color: PdfColors.grey100,
                      border: pw.Border.all(color: PdfColors.grey400),
                    ),
                    child: pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        _pdfRow(
                          'Tanggungan BPJS Perusahaan (Non-Potongan)',
                          _formatCurrency(bpjsCompany),
                        ),
                        pw.Text(
                          'Iuran BPJS porsi perusahaan (Kes 4%, JKK, JKM, JHT 3,7%, JP 2%) - tidak memotong Gaji Bersih.',
                          style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700),
                        ),
                      ],
                    ),
                  ),
                ],

                pw.SizedBox(height: 16),
                pw.Divider(thickness: 1),
                pw.SizedBox(height: 8),
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text(
                      'TOTAL GAJI BERSIH (THP)',
                      style: pw.TextStyle(
                        fontSize: 15,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                    pw.Text(
                      _formatCurrency(payroll['netSalary']),
                      style: pw.TextStyle(
                        fontSize: 15,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                  ],
                ),
                pw.Spacer(),
                pw.Divider(thickness: 0.5),
                pw.SizedBox(height: 8),
                pw.Text(
                  'Dokumen ini diterbitkan secara otomatis oleh Aivola Digital SaaS System.',
                  style: const pw.TextStyle(
                    fontSize: 9,
                    color: PdfColors.grey700,
                  ),
                ),
                pw.Text(
                  'Dicetak pada: ${DateTime.now().toLocal().toString().split('.')[0]}',
                  style: const pw.TextStyle(
                    fontSize: 9,
                    color: PdfColors.grey700,
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );

    await Printing.layoutPdf(
      onLayout: (PdfPageFormat format) async => pdf.save(),
      name: 'Slip_Gaji_${_getMonthName(_toNum(payroll['month']).toInt())}_${payroll['year'] ?? ''}',
    );
  }

  static pw.Widget _pdfRow(String label, String value) {
    return pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 3),
      child: pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        children: [
          pw.Text(label, style: const pw.TextStyle(fontSize: 11)),
          pw.Text(
            value,
            style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold),
          ),
        ],
      ),
    );
  }
}
