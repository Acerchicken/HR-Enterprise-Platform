"""Sinh docs/architecture/images/software-architecture.svg (kiến trúc phần mềm: các module chức năng chính).

Cách chạy: python gen_software_architecture.py software-architecture.svg  (chỉ cần Python, không cần thư viện ngoài)
"""
import sys
from pathlib import Path

OUT = Path(sys.argv[1])
W, H = 1400, 760
FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
INK, MUTED, LINE = "#1E293B", "#64748B", "#475569"
parts = []


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def text(x, y, s, size=13, anchor="middle", weight="normal", color=INK):
    parts.append(f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}" font-weight="{weight}" '
                 f'fill="{color}">{esc(s)}</text>')


def rect(x, y, w, h, stroke, fill="#FFFFFF", dash=None, rx=8, sw=1.5):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" '
                 f'stroke-width="{sw}"{d}/>')


def group(x, y, w, h, label, color, dash=None, fill="none"):
    rect(x, y, w, h, color, fill=fill, dash=dash, sw=1.8)
    text(x + 14, y + 24, label, size=14, anchor="start", weight="700", color=color)


def card(x, y, w, h, title, sub, stroke, fill):
    rect(x, y, w, h, stroke, fill=fill, rx=8, sw=1.4)
    if sub:
        text(x + w / 2, y + h / 2 - 2, title, size=15, weight="700")
        text(x + w / 2, y + h / 2 + 18, sub, size=12, color=MUTED)
    else:
        text(x + w / 2, y + h / 2 + 5, title, size=15, weight="700")


def arrow(pts, label=None, lx=None, ly=None, anchor="middle", dash=None):
    d = " ".join(f"{'M' if i == 0 else 'L'}{x},{y}" for i, (x, y) in enumerate(pts))
    da = f' stroke-dasharray="{dash}"' if dash else ""
    parts.append(f'<path d="{d}" fill="none" stroke="{LINE}" stroke-width="1.8"{da} marker-end="url(#ah)"/>')
    if label:
        text(lx, ly, label, size=12, anchor=anchor, color=MUTED)


BIZ, BIZ_F = "#0D9488", "#E6F6F4"
CORE, CORE_F = "#475569", "#F1F5F9"
EVT, EVT_F = "#C2410C", "#FFF4E8"
SVC, SVC_F = "#7C3AED", "#F5F0FF"
EXT, EXT_F = "#94A3B8", "#F8FAFC"
DATA, DATA_F = "#1D4ED8", "#EFF6FF"

text(40, 44, "HRHelper – kiến trúc phần mềm", size=24, anchor="start", weight="700")
rect(1010, 20, 360, 36, "#CBD5E1", rx=6, sw=1)
arrow([(1025, 38), (1065, 38)])
text(1072, 43, "gọi trực tiếp", size=12, anchor="start")
arrow([(1175, 38), (1215, 38)], dash="6 4")
text(1222, 43, "event qua queue", size=12, anchor="start")

# Client
card(40, 250, 150, 70, "Web SPA", "React", CORE, CORE_F)
card(40, 470, 150, 60, "Identity Provider", None, EXT, EXT_F)
arrow([(190, 285), (258, 285)])
arrow([(115, 320), (115, 468)], "đăng nhập", 123, 400, anchor="start")

# Backend
group(260, 80, 700, 560, "Backend – Modular Monolith (NestJS)", INK)
group(280, 115, 660, 345, "API", BIZ, dash="6 4")
cw, ch, gx = 200, 76, 20
mods = [
    [("Identity", "xác thực, phân quyền"), ("Employee", "hồ sơ nhân viên"), ("Organization", "sơ đồ tổ chức")],
    [("Leave", "nghỉ phép, phê duyệt"), ("Document", "kho tài liệu"), ("Policy Q&A", "kiểm quyền, chuyển câu hỏi")],
]
for r, row in enumerate(mods):
    for c, (t, s) in enumerate(row):
        card(300 + c * (cw + gx), 155 + r * (ch + 18), cw, ch, t, s, BIZ, BIZ_F)
card(300, 349, 310, 60, "Audit", "nhật ký không sửa được", CORE, CORE_F)
card(630, 349, 290, 60, "Outbox", "event ghi cùng transaction", EVT, EVT_F)

group(280, 480, 660, 140, "Worker", EVT, dash="6 4")
card(300, 520, 300, 76, "Account Sync", "to Identity Provider", EVT, EVT_F)
card(620, 520, 300, 76, "Scheduled Jobs", "transfers, leave", EVT, EVT_F)

arrow([(280, 558), (225, 558), (225, 515), (192, 515)])

# Queue + services
card(1000, 349, 120, 60, "Queue", None, EVT, EVT_F)
arrow([(920, 379), (998, 379)], dash="6 4")
arrow([(1060, 409), (1060, 558), (942, 558)], dash="6 4")

group(1150, 115, 220, 345, "Service tách riêng", SVC, dash="6 4")
card(1170, 155, 180, 76, "Notification", "gửi email", SVC, SVC_F)
card(1170, 300, 180, 76, "AI Assistant", "RAG, gọi LLM", SVC, SVC_F)
arrow([(1080, 349), (1080, 193), (1168, 193)], dash="6 4")
arrow([(1120, 379), (1145, 379), (1145, 355), (1168, 355)], dash="6 4")
arrow([(940, 287), (1133, 287), (1133, 325), (1168, 325)], "HTTP nội bộ", 1010, 280)

# Data
card(260, 670, 460, 60, "PostgreSQL", "mỗi module một schema", DATA, DATA_F)
card(760, 670, 200, 60, "Object storage", "S3", DATA, DATA_F)
arrow([(450, 640), (450, 668)])
arrow([(860, 640), (860, 668)])
arrow([(1260, 460), (1260, 655), (700, 655), (700, 668)])
arrow([(1300, 460), (1300, 700), (962, 700)])

svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
    f'font-family="{FONT}">\n'
    '<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
    'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#475569"/></marker></defs>\n'
    f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>\n' + "\n".join(parts) + "\n</svg>\n"
)
OUT.write_text(svg, encoding="utf-8")
print(OUT, len(svg) // 1024, "KiB")
