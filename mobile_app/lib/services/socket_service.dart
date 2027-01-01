
import 'package:socket_io_client/socket_io_client.dart' as IO;
import 'package:flutter/foundation.dart';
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

  SocketService() {
    _initSocket();
    fetchActiveOrders();
  }

  Future<void> _playNotificationSound() async {
    print('[Socket] Attempting to play notification sound (WAV)...');
    try {
      await HapticFeedback.heavyImpact();
    } catch (_) {}
    try {
      // Stop playback sebelumnya agar pesanan beruntun tetap selalu berbunyi
      await _audioPlayer.stop();
      // Gunakan WAV PCM 16-bit agar pasti berbunyi keras di Android maupun iOS
      await _audioPlayer.play(
        AssetSource('sounds/notification.wav'),
        volume: 1.0,
        mode: PlayerMode.mediaPlayer,
      );
      print('[Socket] Sound playback commands sent');
    } catch (e) {
      print('[Socket] Error playing WAV sound: $e — falling back to system alert');
      try {
        await SystemSound.play(SystemSoundType.alert);
      } catch (_) {}
    }
  }

  void testNotificationSound() {
    _playNotificationSound();
  }

  Future<void> fetchActiveOrders() async {
    try {
      final activeOrders = await ApiService().getActiveOrders();
      newOrders = List<Map<String, dynamic>>.from(activeOrders);
      notifyListeners();
      print('[Socket] Loaded ${newOrders.length} active orders from API');
    } catch (e) {
      print('[Socket] Failed to fetch active orders: $e');
    }
  }

  void reconnect() {
    socket?.disconnect();
    socket?.dispose();
    _initSocket();
    fetchActiveOrders();
  }

  void _initSocket() async {
    final prefs = await SharedPreferences.getInstance();
    var branchId = prefs.getInt('branchId'); // POS should have branchId saved
    
    // Fallback: If no branchId (like for Owner), try to fetch first branch from API
    if (branchId == null) {
      print('[Socket] No branchId found in prefs, fetching from API...');
      final branches = await ApiService().getBranches();
      if (branches.isNotEmpty) {
        branchId = branches[0]['id'];
        print('[Socket] Using fallback branchId: $branchId');
        await prefs.setInt('branchId', branchId!);
      }
    }

    // Extract base domain from ApiService.baseUrl (e.g. http://192.168.0.219:5005)
    String socketUrl = ApiService.baseUrl.replaceAll('/api', '');

    socket = IO.io(socketUrl, 
      IO.OptionBuilder()
        .setTransports(['websocket', 'polling'])
        .setQuery({'branchId': branchId})
        .enableAutoConnect()
        .build()
    );

    socket!.onConnect((_) {
      print('[Socket] Connected to server');
      isConnected = true;
      if (branchId != null) {
        socket!.emit('register_branch', branchId);
      }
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

      // Verify branch: ignore order if intended for a different branch
      final orderBranchId = safeData['branchId'];
      if (branchId != null && orderBranchId != null) {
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

      final incomingId = safeData['id'] ?? safeData['saleId'];
      final existingIdx = incomingId != null
          ? newOrders.indexWhere((o) => (o['id'] ?? o['saleId']).toString() == incomingId.toString())
          : -1;
      if (existingIdx >= 0) {
        newOrders[existingIdx] = safeData;
        notifyListeners();
        return;
      }

      // Visual feedback via SnackBar (hanya sekali per order ID agar tidak dobel dari room + socketId)
      scaffoldMessengerKey.currentState?.showSnackBar(
        SnackBar(
          content: Row(
            children: [
              Icon(Icons.notifications_active, color: Colors.white),
              SizedBox(width: 12),
              Text('PESANAN BARU MASUK!', style: TextStyle(fontWeight: FontWeight.bold)),
            ],
          ),
          backgroundColor: Colors.blue[800],
          duration: Duration(seconds: 5),
          behavior: SnackBarBehavior.floating,
        ),
      );

      newOrders.insert(0, safeData);
      _playNotificationSound();
      notifyListeners();
    });
  }

  void clearOrders() {
    newOrders.clear();
    notifyListeners();
  }

  void removeOrder(int id) {
    newOrders.removeWhere((o) => o['id'] == id);
    notifyListeners();
  }

  @override
  void dispose() {
    socket?.dispose();
    _audioPlayer.dispose();
    super.dispose();
  }
}
