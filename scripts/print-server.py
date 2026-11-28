#!/usr/bin/env python3
"""
Erlbrew POS Bluetooth Print Server — LEGACY (superseded)

NOTE: This is the original Python print server, kept for reference only.
The live implementation is the Rust binary in `print-server/` (axum + Tokio,
persistent Bluetooth RFCOMM socket). See print-server/README.md. The Rust
server keeps the same HTTP contract (/print, /open-drawer, /health), so no
frontend or backend change was needed when it replaced this script.

Legacy usage:
    python3 print-server.py

The print server URL is configured on the backend side via PRINT_SERVER_URL
(server/.env) or Admin → Print Settings — NOT via a frontend VITE_ variable.
"""
import http.server
import socketserver
import json
import subprocess
import sys
import os
import logging
import socket

# ── Load .env file if present (so BT_PRINTER_MAC etc. can be set there) ───────
ENV_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
if os.path.exists(ENV_FILE):
    with open(ENV_FILE) as f:
        for line in f:
            line = line.strip()
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())

# ── Configuration ──────────────────────────────────────────────────────────────
PORT = int(os.environ.get("PRINT_SERVER_PORT", 9100))
ALLOWED_ORIGINS = os.environ.get("ALLOWED_ORIGINS", "*")
BLUETOOTH_MAC = os.environ.get("BT_PRINTER_MAC", "02:15:BF:C6:F0:E6")
PRINTER_TYPE = os.environ.get("PRINTER_TYPE", "bluetooth")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [print-server] %(levelname)s: %(message)s",
)
log = logging.getLogger("print-server")

# ── Bluetooth helpers (raw Linux sockets — no PyBluez needed) ────────────────────
# AF_BLUETOOTH constants (from <bluetooth/bluetooth.h>)
AF_BLUETOOTH = 31       # Linux: PF_BLUETOOTH
BTPROTO_RFCOMM = 3      # RFCOMM protocol

def _bt_connect(mac: str, channel: int = 1):
    """Create a connected Bluetooth RFCOMM socket. Returns socket or raises."""
    sock = socket.socket(AF_BLUETOOTH, socket.SOCK_STREAM, BTPROTO_RFCOMM)
    # Python's socket module handles sockaddr_rc packing internally —
    # just pass (mac_address_string, channel) as a tuple.
    sock.connect((mac, channel))
    return sock

# ── Bluetooth print helpers ─────────────────────────────────────────────────────
# Primary: ESC p 0 25 120 — most common (Epson/STAR/Thermal)
# Fallback: ESC p 0 19 78  — alternate polarity
CASH_DRAWER_PRIMARY = bytes([0x1B, 0x70, 0x00, 0x19, 0x78])  # 50ms on, 240ms off
CASH_DRAWER_FALLBACK = bytes([0x1B, 0x70, 0x00, 0x13, 0x4E])  # 38ms on, 156ms off
INIT_PRINTER = bytes([0x1B, 0x40])  # ESC @ — initialize printer (clear buffer, ready state)

def open_cash_drawer(mac: str) -> bool:
    """Send cash drawer kick command via Bluetooth. Retries if socket is busy."""
    import time, errno
    for attempt in range(3):
        sock = None
        try:
            log.info(f"Drawer attempt {attempt + 1} via Bluetooth at {mac}...")
            sock = _bt_connect(mac, 1)
            sock.send(INIT_PRINTER)
            time.sleep(0.15)
            sock.send(CASH_DRAWER_PRIMARY)
            sock.close()
            sock = None
            log.info("Drawer kick sent successfully.")
            return True
        except OSError as e:
            if sock is not None and (e.errno == errno.EBUSY or e.errno == errno.EADDRINUSE):
                log.warning(f"Drawer attempt {attempt + 1}: socket busy, retrying in 0.5s...")
                try:
                    sock.close()
                except Exception:
                    pass
                sock = None
                time.sleep(0.5)
                continue
            log.error(f"Drawer attempt {attempt + 1} failed: {e}")
            if sock is not None:
                try:
                    sock.close()
                except Exception:
                    pass
            break
        except Exception as e:
            log.error(f"Drawer attempt {attempt + 1} failed: {e}")
            if sock is not None:
                try:
                    sock.close()
                except Exception:
                    pass
            break
    # Try fallback polarity once
    sock = None
    try:
        log.info("Trying fallback drawer polarity...")
        sock = _bt_connect(mac, 1)
        sock.send(INIT_PRINTER)
        time.sleep(0.15)
        sock.send(CASH_DRAWER_FALLBACK)
        sock.close()
        sock = None
        log.info("Fallback drawer kick sent successfully.")
        return True
    except Exception as e:
        log.error(f"Fallback drawer kick failed: {e}")
        if sock is not None:
            try:
                sock.close()
            except Exception:
                pass
    return False

def send_via_bluetooth(mac: str, data: bytes) -> bool:
    """Send raw bytes to a Bluetooth RFCOMM socket (for ESC/POS printers)."""
    try:
        log.info(f"Connecting to Bluetooth printer at {mac}...")
        sock = _bt_connect(mac, 1)
        sock.send(data)
        sock.close()
        log.info("Print job sent via Bluetooth successfully.")
        return True
    except Exception as e:
        log.error(f"Bluetooth send failed: {e}")
        return False

def send_via_cups(printer_name: str, data: bytes) -> bool:
    """Print raw ESC/POS bytes to a CUPS printer via lpr."""
    try:
        proc = subprocess.run(
            ["lpr", "-P", printer_name],
            input=data,
            capture_output=True,
        )
        if proc.returncode == 0:
            log.info(f"Print job sent to CUPS printer '{printer_name}'.")
            return True
        else:
            log.error(f"lpr failed: {proc.stderr.decode()}")
            return False
    except Exception as e:
        log.error(f"CUPS send failed: {e}")
        return False

# ── Receipt formatting ─────────────────────────────────────────────────────────
def wrap_text(text: str, width: int = 32) -> str:
    """Word-wrap text to fit within `width` columns."""
    words = text.split()
    lines, current = [], ""
    for word in words:
        test = (current + " " + word).strip()
        if len(test) <= width:
            current = test
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return "\n".join(lines)


def make_qr_escpos(data: str, module_size: int = 4) -> bytes:
    """Generate ESC/POS QR code bytes using GS ( k command.

    References:
      - GS ( k <Fn> <a> <params> <data>
      - Fn=67(0x43): select model (model 2 = QR Model 2)
      - Fn=69(0x45): set error correction (0x31=L 0x32=M 0x33=Q 0x34=H)
      - Fn=81(0x51): set module size (1-16)
      - Fn=80(0x50): store QR data
      - Fn=82(0x52): print stored QR

    Args:
        data: String to encode in QR code
        module_size: Dot size per QR module (3-8 is typical; 4 works well on 58mm)

    Returns:
        bytes containing complete ESC/POS QR command sequence
    """
    if not data:
        return b""

    data_bytes = data.encode("utf-8", errors="replace")
    n = len(data_bytes) + 3  # data length + pL + pH + fn
    pL = n % 256
    pH = n // 256

    parts = []
    # 1. Select QR model (Model 2)
    parts.append(bytes([0x1D, 0x28, 0x6B, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]))
    # 2. Set error correction level: M (0x32) — good balance
    parts.append(bytes([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x45, 0x32]))
    # 3. Set module size
    ms = max(3, min(8, module_size))
    parts.append(bytes([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x43, ms]))
    # 4. Store QR data
    parts.append(bytes([0x1D, 0x28, 0x6B, pL, pH, 0x31, 0x50, 0x30]) + data_bytes)
    # 5. Print stored QR
    parts.append(bytes([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x51, 0x30]))

    return b"".join(parts)


def format_receipt_58mm(lines: list[str], qr_code_url: str | None = None) -> bytes:
    """Format receipt lines for a 58mm thermal printer (384 pixels @ 96dpi ≈ 58mm)."""
    ESC = bytes([0x1B, 0x40])  # Initialize printer
    LF = b"\n"

    out = [ESC]  # Init

    # Track if we've already inserted the QR code
    qr_inserted = False

    for line in lines:
        # Strip leading spaces for centering detection
        stripped = line.strip()
        is_center = (line == line.lstrip() and len(stripped) > 0)

        # ESC/POS alignment: 0=left, 1=center, 2=right
        align_cmd = bytes([0x1B, 0x61, (1 if is_center else 0)])

        # Bold on/off
        if stripped.startswith("===") or stripped.startswith("---"):
            bold_on = bytes([0x1B, 0x45, 0x01])
            bold_off = bytes([0x1B, 0x45, 0x00])
            out.append(bold_on)
            out.append(align_cmd)
            out.append(line.strip().encode("utf-8"))
            out.append(LF)
            out.append(bold_off)
        else:
            out.append(align_cmd)
            out.append(line.encode("utf-8"))
            out.append(LF)

    # Insert QR code after all text lines (before feed/cut) if URL is provided
    if qr_code_url and not qr_inserted:
        qr_bytes = make_qr_escpos(qr_code_url, module_size=4)
        if qr_bytes:
            # Center-align the QR code
            out.append(bytes([0x1B, 0x61, 0x01]))  # Center
            out.append(qr_bytes)
            out.append(LF)
            # Add label
            out.append(b"Scan QR for more info")
            out.append(LF)
            out.append(LF)

    # Feed and cut
    out.append(bytes([0x1B, 0x64, 0x04]))  # Feed 4 lines
    out.append(bytes([0x1D, 0x56, 0x00]))  # Full cut
    return b"".join(out)

def format_receipt_80mm(lines: list[str]) -> bytes:
    """Format receipt lines for an 80mm thermal printer."""
    ESC = bytes([0x1B, 0x40])
    LF = b"\n"

    out = [ESC]
    for line in lines:
        stripped = line.strip()
        is_center = (line == line.lstrip() and len(stripped) > 0)
        align_cmd = bytes([0x1B, 0x61, (1 if is_center else 0)])

        if stripped.startswith("==="):
            bold_on = bytes([0x1B, 0x45, 0x01])
            bold_off = bytes([0x1B, 0x45, 0x00])
            out.append(bold_on)
            out.append(align_cmd)
            out.append(line.strip().center(48).encode("utf-8"))
            out.append(LF)
            out.append(bold_off)
        else:
            out.append(align_cmd)
            out.append(line.encode("utf-8"))
            out.append(LF)

    out.append(bytes([0x1B, 0x64, 0x05]))
    out.append(bytes([0x1D, 0x56, 0x00]))
    return b"".join(out)

# ── HTTP Handler ───────────────────────────────────────────────────────────────
class PrintHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        log.info(format % args)

    def send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        # Private Network Access — required for Chrome to allow browser→Pi requests
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_cors_headers()
        self.end_headers()

    def do_open_drawer(self):
        """POST /open-drawer — send cash drawer kick pulse to printer via Bluetooth."""
        self.send_response(200)
        self.send_cors_headers()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        if not BLUETOOTH_MAC:
            self.wfile.write(json.dumps({"error": "No BLUETOOTH_MAC configured"}).encode())
            return
        log.info("=== CASH DRAWER REQUEST RECEIVED ===")
        success = open_cash_drawer(BLUETOOTH_MAC)
        log.info(f"Cash drawer result: {success}")
        self.wfile.write(json.dumps({"ok": success, "drawer": "opened" if success else "failed"}).encode())

    def do_POST(self):
        if self.path == "/open-drawer":
            self.do_open_drawer()
            return
        if self.path != "/print":
            self.send_response(404)
            self.send_cors_headers()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Not found"}).encode())
            return

        try:
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length)
            payload = json.loads(body.decode("utf-8"))

            lines = payload.get("lines", [])
            paper = payload.get("paperSize", "80mm")
            qr_code_url = payload.get("qrCodeUrl")

            log.info(f"Received print job: {len(lines)} lines, paper={paper}, qr={'yes' if qr_code_url else 'no'}")

            if paper == "58mm":
                raw = format_receipt_58mm(lines, qr_code_url)
            else:
                raw = format_receipt_80mm(lines)

            success = False
            if PRINTER_TYPE == "bluetooth" and BLUETOOTH_MAC:
                success = send_via_bluetooth(BLUETOOTH_MAC, raw)
            elif PRINTER_TYPE == "cups":
                success = send_via_cups(os.environ.get("CUPS_PRINTER", "thermal"), raw)
            else:
                log.info("=== RECEIPT PREVIEW ===")
                for line in lines:
                    log.info(line)
                log.info("=== END RECEIPT ===")
                success = True

            if success:
                self.send_response(200)
                self.send_cors_headers()
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": True}).encode())
            else:
                self.send_response(500)
                self.send_cors_headers()
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": "Print failed"}).encode())

        except json.JSONDecodeError:
            self.send_response(400)
            self.send_cors_headers()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Invalid JSON"}).encode())
        except Exception as e:
            log.error(f"Print error: {e}")
            self.send_response(500)
            self.send_cors_headers()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode())

    def do_GET(self):
        """Health check + test endpoints."""
        if self.path == "/health":
            self.send_response(200)
            self.send_cors_headers()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({
                "status": "ok",
                "printer_type": PRINTER_TYPE,
                "bluetooth_mac": BLUETOOTH_MAC[:12] + "****" if BLUETOOTH_MAC else "not set",
            }).encode())
        elif self.path == "/open-drawer":
            # GET /open-drawer — test cash drawer kick directly from browser
            self.do_open_drawer()
        else:
            self.send_response(404)
            self.send_cors_headers()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Not found"}).encode())

class ReuseAddrTCPServer(socketserver.TCPServer):
    allow_reuse_address = True

if __name__ == "__main__":
    import ssl

    # ── Generate self-signed TLS cert at startup (no OpenSSL needed) ───────────
    CERT_FILE = "cert.pem"
    KEY_FILE  = "key.pem"
    try:
        # Only regenerate if cert is missing or older than 7 days
        import time, os
        if not os.path.exists(KEY_FILE) or \
           os.path.getmtime(CERT_FILE) < time.time() - 7 * 86400:
            from cryptography import x509
            from cryptography.x509.oid import NameOID
            from cryptography.hazmat.primitives import hashes
            from cryptography.hazmat.primitives.asymmetric import rsa
            from cryptography.hazmat.primitives import serialization
            from cryptography.hazmat.backends import default_backend

            log.info("Generating self-signed TLS certificate...")
            import datetime as dt, ipaddress
            import datetime
            now = dt.datetime.now(datetime.UTC)
            key = rsa.generate_private_key(
                public_exponent=65537,
                key_size=2048,
                backend=default_backend(),
            )
            cert = (
                x509.CertificateBuilder()
                .subject_name(x509.Name([
                    x509.NameAttribute(NameOID.COUNTRY_NAME, "PH"),
                    x509.NameAttribute(NameOID.STATE_OR_PROVINCE_NAME, "Metro Manila"),
                    x509.NameAttribute(NameOID.LOCALITY_NAME, "Taguig"),
                    x509.NameAttribute(NameOID.COMMON_NAME, "192.168.75.101"),
                ]))
                .issuer_name(x509.Name([
                    x509.NameAttribute(NameOID.COUNTRY_NAME, "PH"),
                    x509.NameAttribute(NameOID.COMMON_NAME, "erlbrew-cafe"),
                ]))
                .public_key(key.public_key())
                .serial_number(x509.random_serial_number())
                .not_valid_before(now)
                .not_valid_after(now + dt.timedelta(days=365))
                .add_extension(
                    x509.SubjectAlternativeName([
                        x509.IPAddress(ipaddress.ip_address("192.168.75.101")),
                        x509.DNSName("localhost"),
                    ]),
                    critical=False,
                )
                .sign(key, hashes.SHA256(), default_backend())
            )
            with open(CERT_FILE, "wb") as f:
                f.write(cert.public_bytes(serialization.Encoding.PEM))
            with open(KEY_FILE, "wb") as f:
                f.write(key.private_bytes(
                    encoding=serialization.Encoding.PEM,
                    format=serialization.PrivateFormat.TraditionalOpenSSL,
                    encryption_algorithm=serialization.NoEncryption(),
                ))
            log.info("TLS certificate generated.")
    except ImportError as e:
        log.warning(f"cryptography not available ({e}), using http instead of https")
        CERT_FILE = None

    # ── Build SSL context ──────────────────────────────────────────────────────
    scheme = "http"
    if CERT_FILE and os.path.exists(KEY_FILE):
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(CERT_FILE, KEY_FILE)
        log.info("HTTPS enabled")
        scheme = "https"
    else:
        log.warning("Running on plain HTTP (no TLS) — tablets must allow insecure origin")

    print(f"""
╔════════════════════════════════════════════════╗
║       Erlbrew POS Print Server (TLS)            ║
║                                                  ║
║  Listening on {scheme}://0.0.0.0:{PORT}/print  ║
║  Printer type : {PRINTER_TYPE or 'none (logging only)'}
║  BT MAC       : {BLUETOOTH_MAC or 'not set'}
║                                                  ║
║  Set env vars before running:                    ║
║    BT_PRINTER_MAC=XX:XX:XX:XX:XX:XX             ║
║    PRINTER_TYPE=bluetooth|cups|none              ║
╚════════════════════════════════════════════════╝
""")

    server = ReuseAddrTCPServer(("", PORT), PrintHandler)
    if CERT_FILE:
        server.socket = context.wrap_socket(server.socket, server_side=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down print server.")
        server.shutdown()