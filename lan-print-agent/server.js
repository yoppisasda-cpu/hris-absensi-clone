const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const {
    isBeverage,
    buildReceiptBuffer,
    buildKitchenBuffer,
    buildBarBuffer,
    buildTestBuffer,
    buildClosingBuffer
} = require('./escpos');

const AGENT_VERSION = '1.1.0';
const CONFIG_FILE = path.join(__dirname, 'config.json');
const LOGS_DIR = path.join(__dirname, 'logs');
const RECENT_LOGS = [];
const MAX_RECENT_LOGS = 100;

// Per-IP sequential print queue to prevent TCP port 9100 collisions on single-socket thermal printers
const ipQueues = new Map();

function appendLog(level, message, meta = null) {
    const now = new Date();
    const ts = now.toISOString();
    const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
    const line = `[${ts}] [${level}] ${message}${metaStr}`;

    RECENT_LOGS.push(line);
    if (RECENT_LOGS.length > MAX_RECENT_LOGS) RECENT_LOGS.shift();

    if (level === 'ERROR') console.error(line);
    else if (level === 'WARN') console.warn(line);
    else console.log(line);

    try {
        if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });
        const dateStr = ts.slice(0, 10);
        fs.appendFileSync(path.join(LOGS_DIR, `print-${dateStr}.log`), line + '\n', 'utf8');
    } catch (_) {
        // Ignore filesystem logging errors so printing never fails because of logs
    }
}

function enqueueForPrinter(ip, port, taskFn) {
    const key = `${String(ip || '').trim()}:${Number(port) || 9100}`;
    const prev = ipQueues.get(key) || Promise.resolve();
    const next = prev
        .catch(() => {})
        .then(async () => {
            const result = await taskFn();
            // Cooldown 300ms after each job on the same printer IP so the printer can cut & release TCP socket cleanly
            await new Promise(r => setTimeout(r, 300));
            return result;
        });

    // Keep queue tail updated without leaking resolved promises forever
    const tail = next.finally(() => {
        if (ipQueues.get(key) === tail) {
            ipQueues.delete(key);
        }
    });
    ipQueues.set(key, tail);
    return next;
}

// Default Configuration
let config = {
    port: 18181,
    kasir: { enabled: true, ip: '192.168.1.200', port: 9100, copies: 1 },
    dapur: { enabled: true, ip: '192.168.1.201', port: 9100, copies: 1 },
    bar: { enabled: true, ip: '192.168.1.202', port: 9100, copies: 1 }
};

function loadConfig() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
            config = { ...config, ...JSON.parse(raw) };
        }
    } catch (e) {
        appendLog('ERROR', 'Gagal membaca config.json', { error: e.message });
    }
}

function saveConfig(newConfig) {
    if (newConfig.kasir) config.kasir = { ...config.kasir, ...newConfig.kasir };
    if (newConfig.dapur) config.dapur = { ...config.dapur, ...newConfig.dapur };
    if (newConfig.bar) config.bar = { ...config.bar, ...newConfig.bar };
    if (newConfig.port) config.port = newConfig.port;
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
        appendLog('INFO', 'Konfigurasi IP printer diperbarui', {
            kasir: config.kasir?.ip,
            dapur: config.dapur?.ip,
            bar: config.bar?.ip
        });
    } catch (err) {
        appendLog('ERROR', 'Gagal menyimpan config.json', { error: err.message });
    }
}

loadConfig();

// Send raw ESC/POS Buffer to TCP/IP Thermal Printer (Single hardened attempt)
function sendToPrinterOnce(ip, port = 9100, buffer, timeoutMs = 4000) {
    return new Promise((resolve) => {
        const cleanIp = String(ip || '').trim();
        if (!cleanIp || cleanIp === '0.0.0.0') {
            return resolve({ success: false, error: 'IP printer belum disetel' });
        }

        const socket = new net.Socket();
        let isDone = false;
        let writeCompleted = false;
        let closeTimer = null;
        let halfOpenTimer = null;

        const finish = (result) => {
            if (isDone) return;
            isDone = true;
            if (closeTimer) clearTimeout(closeTimer);
            if (halfOpenTimer) clearTimeout(halfOpenTimer);
            resolve(result);
        };

        socket.setNoDelay(true);
        socket.setTimeout(timeoutMs);

        socket.connect(Number(port) || 9100, cleanIp, () => {
            socket.write(buffer, (writeErr) => {
                if (writeErr) {
                    socket.destroy();
                    return finish({ success: false, error: `Gagal menulis ke printer: ${writeErr.message}` });
                }
                writeCompleted = true;
                // Wait 150ms before TCP FIN so slower thermal printer NICs flush the full buffer before close
                closeTimer = setTimeout(() => {
                    try {
                        socket.end();
                    } catch (_) {}
                    // Some thermal printers print immediately but keep TCP half-open without sending FIN back.
                    // Wait up to 500ms for clean close or RST/error; if still quiet, destroy & treat as delivered.
                    halfOpenTimer = setTimeout(() => {
                        if (!isDone) {
                            try {
                                socket.destroy();
                            } catch (_) {}
                            finish({ success: true });
                        }
                    }, 500);
                }, 150);
            });
        });

        socket.on('close', (hadError) => {
            if (hadError) {
                return finish({ success: false, error: 'Koneksi TCP terputus dengan error' });
            }
            if (!writeCompleted) {
                return finish({ success: false, error: 'Printer menutup koneksi sebelum data selesai dikirim' });
            }
            finish({ success: true });
        });

        socket.on('error', (err) => {
            socket.destroy();
            finish({ success: false, error: err.message });
        });

        socket.on('timeout', () => {
            socket.destroy();
            if (writeCompleted) {
                return finish({ success: true });
            }
            finish({ success: false, error: 'Koneksi timeout (Printer sibuk / mati / kabel LAN kendor)' });
        });
    });
}

// Send raw ESC/POS Buffer with Per-IP Queue + Progressive Auto-Retry (Up to 4 attempts)
function sendToPrinter(ip, port = 9100, buffer, timeoutMs = 4000, maxRetries = 3) {
    const retryDelays = [500, 1000, 1500];
    return enqueueForPrinter(ip, port, async () => {
        let lastResult = { success: false, error: 'Unknown' };
        const startedAt = Date.now();
        for (let attempt = 1; attempt <= 1 + maxRetries; attempt++) {
            lastResult = await sendToPrinterOnce(ip, port, buffer, timeoutMs);
            if (lastResult.success) {
                if (attempt > 1) {
                    appendLog('INFO', `Sukses kirim ke ${ip}:${port} pada percobaan ke-${attempt}`, {
                        durationMs: Date.now() - startedAt
                    });
                }
                return { ...lastResult, attempts: attempt, durationMs: Date.now() - startedAt };
            }
            if (attempt <= maxRetries) {
                const delay = retryDelays[attempt - 1] || 1500;
                appendLog('WARN', `Percobaan ke-${attempt} ke ${ip}:${port} gagal (${lastResult.error}), mengulang dalam ${delay}ms...`);
                await new Promise(r => setTimeout(r, delay));
            }
        }
        appendLog('ERROR', `Gagal kirim ke ${ip}:${port} setelah ${1 + maxRetries} percobaan`, {
            error: lastResult.error,
            durationMs: Date.now() - startedAt
        });
        return { ...lastResult, attempts: 1 + maxRetries, durationMs: Date.now() - startedAt };
    });
}

const server = http.createServer((req, res) => {
    // CORS & Private Network Access (PNA) Headers
    // Header Access-Control-Allow-Private-Network wajib agar web browser HTTPS (aivola.id)
    // diizinkan melakukan fetch/preflight ke localhost / IP privat di jaringan lokal
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Access-Control-Request-Private-Network');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');

    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, Access-Control-Request-Private-Network',
            'Access-Control-Allow-Private-Network': 'true'
        });
        return res.end();
    }

    const sendJson = (statusCode, data) => {
        res.writeHead(statusCode, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
    };

    // 1. GET /status or /health
    if (req.method === 'GET' && (req.url === '/status' || req.url === '/health' || req.url === '/')) {
        return sendJson(200, {
            status: 'online',
            agent: 'Aivola LAN Print Agent',
            version: AGENT_VERSION,
            config
        });
    }

    // 1b. GET /logs - Inspect recent print logs for troubleshooting
    if (req.method === 'GET' && req.url === '/logs') {
        return sendJson(200, {
            version: AGENT_VERSION,
            count: RECENT_LOGS.length,
            logs: RECENT_LOGS
        });
    }

    // Parse JSON Body for POST
    if (req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', async () => {
            try {
            let payload = {};
            try {
                payload = body ? JSON.parse(body) : {};
            } catch (e) {
                return sendJson(400, { error: 'Invalid JSON body' });
            }
            if (!payload || typeof payload !== 'object') {
                payload = {};
            }

            // 2. POST /config - Update Configuration
            if (req.url === '/config') {
                saveConfig(payload);
                return sendJson(200, { success: true, message: 'Konfigurasi disimpan', config });
            }

            // Helper to send buffer N times sequentially (per-IP queue already provides 300ms cooldown)
            const sendCopiesToPrinter = async (ip, port, buf, copies = 1) => {
                const count = Math.max(1, Math.min(5, Number(copies) || 1));
                let lastResult = { success: false };
                for (let i = 0; i < count; i++) {
                    lastResult = await sendToPrinter(ip, port, buf);
                    if (!lastResult.success) return lastResult;
                }
                return { ...lastResult, copiesPrinted: count };
            };

            // 3. POST /test-print - Test Print per Target
            if (req.url === '/test-print') {
                const target = payload.target || 'kasir'; // 'kasir' | 'dapur' | 'bar'
                const targetConfig = config[target] || {};
                const ip = payload.ip || targetConfig.ip;
                const port = payload.port || targetConfig.port || 9100;
                const copies = payload.copies || targetConfig.copies || 1;

                const buffer = buildTestBuffer(target.toUpperCase(), ip);
                const result = await sendCopiesToPrinter(ip, port, buffer, copies);
                appendLog(result.success ? 'INFO' : 'ERROR', `Test print ${target.toUpperCase()}`, { ip, result });
                return sendJson(result.success ? 200 : 500, { ...result, target, ip });
            }

            // 4. POST /print - 1 Button Multi-Printer Dispatch!
            if (req.url === '/print') {
                const sale = (payload.sale && typeof payload.sale === 'object') ? payload.sale : {};
                const cart = Array.isArray(payload.cart) ? payload.cart : [];
                const companyName = payload.companyName || 'AIVOLA POS';
                const store = (payload.store && typeof payload.store === 'object') ? payload.store : {};
                const overrideConfig = (payload.config && typeof payload.config === 'object') ? payload.config : null;
                const targets = payload.targets || null;
                const hasSpecificTargets = Array.isArray(targets) && targets.length > 0;

                // Hanya persist ke config.json jika request full-print (bukan target parsial seperti Hold Bill / cetak ulang 1 printer)
                if (overrideConfig && !hasSpecificTargets) {
                    saveConfig(overrideConfig);
                }

                const effConfig = {
                    kasir: { ...config.kasir, ...(overrideConfig?.kasir || {}) },
                    dapur: { ...config.dapur, ...(overrideConfig?.dapur || {}) },
                    bar: { ...config.bar, ...(overrideConfig?.bar || {}) }
                };

                const results = {};

                // Filter target spesifik jika diminta (contoh: ['dapur'] atau ['bar'] atau ['kasir'])
                const shouldPrint = (targetName) => {
                    if (!hasSpecificTargets) return true;
                    return targets.includes(targetName);
                };

                const invLabel = sale.invoiceNumber || '-';
                const custLabel = sale.customerName || '-';

                // Dispatch Kasir, Dapur, Bar in parallel (different IPs print simultaneously; same IP is serialized by per-IP queue)
                const tasks = [];

                // A. Kasir Receipt (All Items)
                if (shouldPrint('kasir')) {
                    tasks.push((async () => {
                        try {
                            const kasirIp = String(effConfig.kasir?.ip || '').trim();
                            if (effConfig.kasir && effConfig.kasir.enabled !== false && kasirIp) {
                                const receiptBuf = buildReceiptBuffer(sale, cart, companyName, store);
                                results.kasir = await sendCopiesToPrinter(kasirIp, effConfig.kasir.port, receiptBuf, effConfig.kasir.copies);
                            } else {
                                results.kasir = { skipped: true, reason: 'Kasir dinonaktifkan' };
                            }
                        } catch (err) {
                            results.kasir = { success: false, error: `Error format struk kasir: ${err.message}` };
                        }
                    })());
                }

                // B. Kitchen Ticket (Food Only, atau Semua Item jika Printer Bar dinonaktifkan)
                if (shouldPrint('dapur')) {
                    tasks.push((async () => {
                        try {
                            const barIp = String(effConfig.bar?.ip || '').trim();
                            const dapurIp = String(effConfig.dapur?.ip || '').trim();
                            const barActive = effConfig.bar && effConfig.bar.enabled !== false && Boolean(barIp);
                            const foodItems = barActive ? cart.filter(it => !isBeverage(it)) : cart;
                            if (effConfig.dapur && effConfig.dapur.enabled !== false && dapurIp && foodItems.length > 0) {
                                const kitchenBuf = buildKitchenBuffer(sale, foodItems);
                                if (kitchenBuf) {
                                    results.dapur = await sendCopiesToPrinter(dapurIp, effConfig.dapur.port, kitchenBuf, effConfig.dapur.copies);
                                }
                            } else {
                                results.dapur = { skipped: true, reason: foodItems.length === 0 ? 'Tidak ada makanan' : 'Dapur dinonaktifkan' };
                            }
                        } catch (err) {
                            results.dapur = { success: false, error: `Error format tiket dapur: ${err.message}` };
                        }
                    })());
                }

                // C. Bar Ticket (Beverage Only)
                if (shouldPrint('bar')) {
                    tasks.push((async () => {
                        try {
                            const barIp = String(effConfig.bar?.ip || '').trim();
                            const beverageItems = cart.filter(it => isBeverage(it));
                            if (effConfig.bar && effConfig.bar.enabled !== false && barIp && beverageItems.length > 0) {
                                const barBuf = buildBarBuffer(sale, beverageItems);
                                if (barBuf) {
                                    results.bar = await sendCopiesToPrinter(barIp, effConfig.bar.port, barBuf, effConfig.bar.copies);
                                }
                            } else {
                                results.bar = { skipped: true, reason: beverageItems.length === 0 ? 'Tidak ada minuman' : 'Bar dinonaktifkan' };
                            }
                        } catch (err) {
                            results.bar = { success: false, error: `Error format tiket bar: ${err.message}` };
                        }
                    })());
                }

                await Promise.all(tasks);

                const anyError = Object.values(results).some(r => r && r.error);
                appendLog(anyError ? 'ERROR' : 'INFO', `Print job ${invLabel} (${custLabel})`, {
                    targets: hasSpecificTargets ? targets : ['all'],
                    items: cart.length,
                    results
                });

                return sendJson(200, {
                    success: true,
                    agentVersion: AGENT_VERSION,
                    message: 'Perintah cetak dikirim ke printer jaringan',
                    results
                });
            }

            // 5. POST /print-closing - Cetak Struk Closing Kasir
            if (req.url === '/print-closing') {
                const { closing = {}, cashierName = '-', companyName = 'AIVOLA POS', store = {} } = payload;
                if (!config.kasir || !config.kasir.ip) {
                    return sendJson(400, { success: false, error: 'Printer kasir belum dikonfigurasi' });
                }
                const buffer = buildClosingBuffer(closing, cashierName, companyName, store);
                const result = await sendToPrinter(config.kasir.ip, config.kasir.port, buffer);
                appendLog(result.success ? 'INFO' : 'ERROR', 'Print closing shift', { ip: config.kasir.ip, result });
                return sendJson(result.success ? 200 : 500, {
                    ...result,
                    target: 'kasir',
                    ip: config.kasir.ip
                });
            }

            return sendJson(404, { error: 'Endpoint tidak ditemukan' });
            } catch (err) {
                appendLog('ERROR', `Unhandled request error on ${req.url}`, { error: err?.message || String(err) });
                if (!res.headersSent) {
                    return sendJson(500, { success: false, error: `Internal Print Agent error: ${err?.message || 'Unknown error'}` });
                }
            }
        });
        return;
    }

    sendJson(404, { error: 'Not Found' });
});

process.on('uncaughtException', (err) => {
    appendLog('ERROR', 'Uncaught exception in Print Agent', { error: err?.message || String(err) });
});

process.on('unhandledRejection', (reason) => {
    appendLog('ERROR', 'Unhandled promise rejection in Print Agent', { error: String(reason) });
});

const PORT = config.port || 18181;
// Listen tanpa host mengaktifkan dual-stack (IPv4 0.0.0.0 & IPv6 ::),
// sehingga localhost ([::1]) maupun 127.0.0.1 keduanya bisa menerima koneksi dari browser di Windows.
server.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`  🚀 AIVOLA LAN PRINT AGENT v${AGENT_VERSION} AKTIF di Port: ${PORT}`);
    console.log(`  🔗 Status Endpoint: http://127.0.0.1:${PORT}/status`);
    console.log(`  📜 Logs Endpoint  : http://127.0.0.1:${PORT}/logs`);
    console.log(`  🖨️  Printer Kasir : ${config.kasir?.ip || '-'}:${config.kasir?.port || 9100}`);
    console.log(`  🍳 Printer Dapur : ${config.dapur?.ip || '-'}:${config.dapur?.port || 9100}`);
    console.log(`  ☕ Printer Bar   : ${config.bar?.ip || '-'}:${config.bar?.port || 9100}`);
    console.log(`====================================================`);
});
