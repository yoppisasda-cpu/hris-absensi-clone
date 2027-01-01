import 'package:socket_io_client/socket_io_client.dart' as IO;
import 'api_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:async';
import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/services.dart';
import '../main.dart';
import 'package:flutter/material.dart';

class SocketService extends ChangeNotifier {
  IO.Socket? socket;
  bool isConnected = false;
  List<Map<String, dynamic>> newOrders = [];
  final AudioPlayer _audioPlayer = AudioPlayer();
  final Set<String> _seenOrderIds = {};
  bool _hasSeededInitialOrders = false;
  bool _isFetchingOrders = false;
  Timer? _pollTimer;
  String? _activeCompanyId;
  int? _activeBranchId;

  SocketService() {
    _startPolling();
    _initSocket();
    fetchActiveOrders(notifyOnNew: false);
  }

  /// Pastikan socket & polling aktif dengan companyId/branchId terbaru (dipanggil saat POS dibuka)
  void ensureStarted() {
    _startPolling();
    _checkSessionAndReconnectIfNeeded();
  }

  Future<void> _checkSessionAndReconnectIfNeeded() async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('jwt_token');
    if (token == null || token.isEmpty) return;

    final companyId = prefs.getString('companyId');
    final branchId = prefs.getInt('branchId');
    final sessionChanged =
        (companyId != null && companyId != _activeCompanyId) ||
        (branchId != null && branchId != _activeBranchId);

    if (socket == null || !isConnected || sessionChanged) {
      reconnect();
    } else {
      fetchActiveOrders(notifyOnNew: true);
    }
  }

  void _startPolling() {
    _pollTimer?.cancel();
    // Polling cadangan setiap 6 detik agar pesanan baru tetap masuk & berbunyi meski WebSocket sempat putus
    _pollTimer = Timer.periodic(const Duration(seconds: 6), (_) {
      fetchActiveOrders(notifyOnNew: true);
    });
  }

  Future<void> _playNotificationSound() async {
    print('[Socket] Attempting to play notification sound (WAV)...');
    try {
      await HapticFeedback.heavyImpact();
    } catch (_) {}

    // 1. Prioritas utama: WAV PCM 16-bit (kompatibel penuh di Android, iOS, & macOS)
    try {
      await _audioPlayer.stop();
      await _audioPlayer.play(
        AssetSource('sounds/notification.wav'),
        volume: 1.0,
        mode: PlayerMode.mediaPlayer,
      );
      print('[Socket] WAV playback started');
      return;
    } catch (e) {
      print('[Socket] WAV playback failed ($e), trying AIFF fallback...');
    }

    // 2. Fallback: AIFF (jika aplikasi belum full restart setelah aset WAV ditambahkan)
    try {
      await _audioPlayer.stop();
      await _audioPlayer.play(
        AssetSource('sounds/notification.aiff'),
        volume: 1.0,
      );
      print('[Socket] AIFF playback started');
      return;
    } catch (e) {
      print('[Socket] AIFF playback failed ($e), trying SystemSound fallback...');
    }

    // 3. Fallback terakhir: suara sistem perangkat
    try {
      await SystemSound.play(SystemSoundType.alert);
    } catch (_) {}
  }

  void _showNewOrderBanner({int count = 1}) {
    scaffoldMessengerKey.currentState?.showSnackBar(
      SnackBar(
        content: Row(
          children: [
            const Icon(Icons.notifications_active, color: Colors.white),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                count > 1 ? '$count PESANAN ONLINE BARU MASUK!' : 'PESANAN ONLINE BARU MASUK!',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        backgroundColor: Colors.blue[800],
        duration: const Duration(seconds: 5),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void testNotificationSound() {
    _playNotificationSound();
  }

  Future<void> fetchActiveOrders({bool notifyOnNew = true}) async {
    if (_isFetchingOrders) return;
    _isFetchingOrders = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final token = prefs.getString('jwt_token');
      if (token == null || token.isEmpty) return;

      final activeOrders = await ApiService().getActiveOrders();
      final fetched = List<Map<String, dynamic>>.from(
        activeOrders.map((o) => Map<String, dynamic>.from(o as Map)),
      );

      final incomingIds = fetched
          .map((o) => (o['id'] ?? o['saleId'])?.toString())
          .whereType<String>()
          .toList();

      if (!_hasSeededInitialOrders) {
        _seenOrderIds.addAll(incomingIds);
        _hasSeededInitialOrders = true;
      } else {
        final trulyNewIds = incomingIds.where((id) => !_seenOrderIds.contains(id)).toList();
        _seenOrderIds.addAll(trulyNewIds);
        if (notifyOnNew && trulyNewIds.isNotEmpty) {
          _showNewOrderBanner(count: trulyNewIds.length);
          _playNotificationSound();
        }
      }

      newOrders = fetched;
      notifyListeners();
      print('[Socket] Loaded ${newOrders.length} active orders from API');
    } catch (e) {
      print('[Socket] Failed to fetch active orders: $e');
    } finally {
      _isFetchingOrders = false;
    }
  }

  void reconnect() {
    socket?.disconnect();
    socket?.dispose();
    socket = null;
    _initSocket();
    fetchActiveOrders(notifyOnNew: _hasSeededInitialOrders);
  }

  void _initSocket() async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('jwt_token');
    if (token == null || token.isEmpty) return;

    final companyId = prefs.getString('companyId');
    var branchId = prefs.getInt('branchId');

    // Fallback: If no branchId (like for Owner), try to fetch first branch from API
    if (branchId == null) {
      print('[Socket] No branchId found in prefs, fetching from API...');
      try {
        final branches = await ApiService().getBranches();
        if (branches.isNotEmpty) {
          branchId = branches[0]['id'];
          print('[Socket] Using fallback branchId: $branchId');
          await prefs.setInt('branchId', branchId!);
        }
      } catch (_) {}
    }

    _activeCompanyId = companyId;
    _activeBranchId = branchId;

    String socketUrl = ApiService.baseUrl.replaceAll('/api', '');

    final queryMap = <String, dynamic>{};
    if (branchId != null) queryMap['branchId'] = branchId;
    if (companyId != null && companyId.isNotEmpty) queryMap['companyId'] = companyId;

    socket = IO.io(
      socketUrl,
      IO.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .setQuery(queryMap)
          .enableAutoConnect()
          .enableReconnection()
          .build(),
    );

    socket!.onConnect((_) {
      print('[Socket] Connected to server (company=$companyId, branch=$branchId)');
      isConnected = true;
      socket!.emit('register_branch', {
        'branchId': branchId,
        'companyId': companyId,
      });
      notifyListeners();
    });

    socket!.onDisconnect((_) {
      print('[Socket] Disconnected');
      isConnected = false;
      notifyListeners();
    });

    socket!.on('new_mobile_order', (data) {
      print('[Socket] New Order Received: $data');
      if (data == null) return;

      Map<String, dynamic> safeData = Map<String, dynamic>.from(data);

      // Verify branch: ignore order only if both sides specify different branches
      final orderBranchId = safeData['branchId'];
      if (branchId != null && orderBranchId != null && orderBranchId.toString() != '0') {
        if (orderBranchId.toString() != branchId.toString()) {
          print('[Socket] Ignored order for branch $orderBranchId (current: $branchId)');
          return;
        }
      }

      // Force totalAmount to be a double and handle null
      var rawAmount = safeData['totalAmount'];
      if (rawAmount == null) {
        safeData['totalAmount'] = 0.0;
      } else {
        safeData['totalAmount'] = double.tryParse(rawAmount.toString()) ?? 0.0;
      }

      final incomingId = (safeData['id'] ?? safeData['saleId'])?.toString();
      final alreadySeen = incomingId != null && _seenOrderIds.contains(incomingId);
      final existingIdx = incomingId != null
          ? newOrders.indexWhere((o) => (o['id'] ?? o['saleId']).toString() == incomingId)
          : -1;

      if (existingIdx >= 0) {
        newOrders[existingIdx] = safeData;
        notifyListeners();
        return;
      }

      if (incomingId != null) {
        _seenOrderIds.add(incomingId);
      }
      _hasSeededInitialOrders = true;
      newOrders.insert(0, safeData);
      if (!alreadySeen) {
        _showNewOrderBanner();
        _playNotificationSound();
      }
      notifyListeners();
    });
  }

  void clearOrders() {
    newOrders.clear();
    notifyListeners();
  }

  void removeOrder(int id) {
    newOrders.removeWhere((o) => (o['id'] ?? o['saleId']).toString() == id.toString());
    notifyListeners();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    socket?.disconnect();
    socket?.dispose();
    _audioPlayer.dispose();
    super.dispose();
  }
}
