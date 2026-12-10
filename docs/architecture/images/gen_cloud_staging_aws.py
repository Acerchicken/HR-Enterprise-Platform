"""Sinh docs/architecture/images/cloud-staging-aws.svg (sơ đồ cloud staging, icon AWS).

Cách chạy: pip install diagrams pillow, rồi
    python gen_cloud_staging_aws.py cloud-staging-aws.svg
Icon lấy từ thư mục resources/aws của gói `diagrams` đã cài.
"""
import base64, io, sys
from pathlib import Path
from PIL import Image

import diagrams
R = Path(diagrams.__file__).parent.parent / "resources/aws"
OUT = Path(sys.argv[1])
W, H = 1560, 1100
FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
parts = []
_cache = {}


def b64(rel):
    if rel not in _cache:
        im = Image.open(R / rel).convert("RGBA")
        im.thumbnail((112, 112), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "PNG", optimize=True)
        _cache[rel] = base64.b64encode(buf.getvalue()).decode()
    return _cache[rel]


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def text(x, y, lines, size=13, anchor="middle", weight="normal", color="#232F3E", lh=None):
    if isinstance(lines, str):
        lines = lines.split("\n")
    lh = lh or size + 3
    for i, ln in enumerate(lines):
        parts.append(
            f'<text x="{x}" y="{y + i * lh}" font-size="{size}" text-anchor="{anchor}" '
            f'font-weight="{weight}" fill="{color}">{esc(ln)}</text>'
        )


def img(rel, cx, cy, size, opacity=1.0):
    im = Image.open(R / rel)
    w, h = im.size
    iw, ih = (size, size * h / w) if w >= h else (size * w / h, size)
    parts.append(
        f'<image x="{cx - iw / 2:.1f}" y="{cy - ih / 2:.1f}" width="{iw:.1f}" height="{ih:.1f}" '
        f'opacity="{opacity}" href="data:image/png;base64,{b64(rel)}"/>'
    )


GHOST = "#D13212"


def ghost(rel, cx, cy, size):
    """Thành phần best practice, chưa có trên staging: icon mờ + viền đứt màu đỏ."""
    pad = 6
    parts.append(
        f'<rect x="{cx - size / 2 - pad}" y="{cy - size / 2 - pad}" width="{size + 2 * pad}" '
        f'height="{size + 2 * pad}" rx="6" fill="#FFFFFF" fill-opacity="0.6" stroke="{GHOST}" '
        f'stroke-width="1.6" stroke-dasharray="4 3"/>'
    )
    img(rel, cx, cy, size, opacity=0.4)


def node(rel, cx, cy, label, size=56, side="below", **kw):
    img(rel, cx, cy, size)
    if side == "below":
        text(cx, cy + size / 2 + 16, label, **kw)
    elif side == "right":
        n = len(label.split("\n"))
        text(cx + size / 2 + 10, cy - (n - 1) * 8 + 5, label, anchor="start", **kw)
    elif side == "left":
        n = len(label.split("\n"))
        text(cx - size / 2 - 10, cy - (n - 1) * 8 + 5, label, anchor="end", **kw)


def box(x, y, w, h, stroke, fill="none", dash=None, label=None, icon=None, lcolor=None, rx=0, sw=1.6,
        lsize=13, lweight="600"):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    parts.append(
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" '
        f'stroke-width="{sw}"{d}/>'
    )
    if label:
        tx = x + 10
        if icon:
            img(icon, x + 14, y + 14, 26)
            tx = x + 34
        text(tx, y + 19, label, size=lsize, anchor="start", weight=lweight, color=lcolor or stroke)


def arrow(pts, label=None, lx=None, ly=None, anchor="middle", color="#545B64", dash=None, both=False):
    d = " ".join(f"{'M' if i == 0 else 'L'}{x},{y}" for i, (x, y) in enumerate(pts))
    da = f' stroke-dasharray="{dash}"' if dash else ""
    ms = ' marker-start="url(#ah)"' if both else ""
    parts.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="1.8"{da}{ms} marker-end="url(#ah)"/>')
    if label:
        text(lx, ly, label, size=12, anchor=anchor, color="#545B64")


# ---------- khung ----------
text(40, 40, "HRHelper – môi trường staging trên AWS", size=24, anchor="start", weight="700")

box(160, 60, 1260, 1010, "#232F3E", label=None, sw=2)
img("aws.png", 186, 78, 40)
text(214, 83, "AWS Cloud", size=14, anchor="start", weight="700")

box(180, 105, 1220, 945, "#00A4A6", dash="6 4", label="Region ap-southeast-1 (Singapore)")

# VPC + AZ + subnet
box(210, 300, 800, 735, "#8C4FFF", label="VPC 10.0.0.0/16", icon="network/vpc.png", sw=2)
box(230, 335, 360, 670, "#00A4A6", dash="7 5")
box(630, 335, 360, 670, "#00A4A6", dash="7 5")
text(410, 1024, "Availability Zone ap-southeast-1a", size=13, color="#00A4A6", weight="600")
text(810, 1024, "Availability Zone ap-southeast-1b", size=13, color="#00A4A6", weight="600")

box(245, 350, 330, 150, "#7AA116", fill="#F2F6E8", label="Public subnet 10.0.1.0/24", icon="network/public-subnet.png")
box(645, 350, 330, 150, "#7AA116", fill="#F2F6E8", label="Public subnet 10.0.2.0/24", icon="network/public-subnet.png")
box(245, 530, 330, 460, "#00A4A6", fill="#E6F6F7", label="Private subnet 10.0.11.0/24", icon="network/private-subnet.png")
box(645, 530, 330, 460, "#00A4A6", fill="#E6F6F7", label="Private subnet 10.0.12.0/24", icon="network/private-subnet.png")

# ---------- chú giải ----------
box(1000, 14, 540, 40, "#879196", fill="#FFFFFF", rx=6, sw=1)
img("compute/fargate.png", 1022, 34, 24)
text(1042, 39, "Đang chạy trên staging", size=12, anchor="start")
ghost("compute/fargate.png", 1222, 34, 20)
text(1242, 39, "Best practice, chưa triển khai (đề xuất)", size=12, anchor="start", color=GHOST)

# ---------- hàng trên: dịch vụ ở biên / toàn vùng ----------
node("general/users.png", 80, 205, "Người dùng\n(trình duyệt)", size=52)
node("network/cloudfront.png", 330, 200, "CloudFront\n(1 domain cho web + API)")
node("storage/simple-storage-service-s3-bucket.png", 520, 200, "S3 – web tĩnh")
node("security/cognito.png", 700, 200, "Cognito User Pool\n(OIDC + PKCE, MFA)")
node("compute/ec2-container-registry.png", 880, 200, "ECR\n(3 image)")

arrow([(108, 200), (298, 200)], "HTTPS", 200, 192)
arrow([(80, 176), (80, 148), (700, 148), (700, 168)], "đăng nhập, MFA", 600, 141)
arrow([(362, 200), (488, 200)], "mặc định", 425, 192)

# ---------- VPC ----------
node("network/internet-gateway.png", 610, 300, "", size=40)
text(636, 322, "Internet gateway", size=12, anchor="start", color="#545B64")
arrow([(330, 262), (330, 278), (560, 278), (588, 290)], "/api/*", 455, 272)

node("network/elb-application-load-balancer.png", 610, 430, "", size=56)
text(648, 422, "Application", size=13, anchor="start", weight="600")
text(648, 439, "Load Balancer", size=13, anchor="start", weight="600")

# Best practice: mỗi AZ một NAT Gateway
ghost("network/nat-gateway.png", 905, 425, 44)
text(905, 472, "NAT Gateway", size=12, color=GHOST, weight="600")
text(905, 487, "(mỗi AZ một cái)", size=11, color=GHOST)
arrow([(610, 320), (610, 400)])

node("compute/ec2-instance.png", 525, 435, "", size=44)
text(495, 430, "NAT instance", size=13, anchor="end", weight="600")
text(495, 447, "t4g.nano", size=12, anchor="end", color="#545B64")

# ECS cluster
box(270, 570, 680, 300, "#ED7100", dash="6 4", label="ECS Fargate",
    icon="compute/elastic-container-service.png", rx=6)
rows = [("API", True), ("worker", False), ("notification", False), ("assistant", False)]
y = 608
for name, two in rows:
    box(290, y, 640, 56, "#ED7100", fill="#FFF7EF", dash="4 3", rx=6, sw=1.2)
    img("compute/fargate.png", 360, y + 28, 38)
    if two:  # API tự co giãn 1–5 task, ECS rải task sang AZ b
        img("compute/fargate.png", 860, y + 28, 38)
    else:  # best practice: tối thiểu 2 task, mỗi AZ một task
        ghost("compute/fargate.png", 860, y + 28, 34)
    text(610, y + 33, name, size=14, weight="700")
    y += 64

# ALB -> API (cả 2 AZ)
arrow([(610, 460), (610, 518), (480, 518), (480, 606)])
arrow([(610, 518), (740, 518), (740, 606)])
text(618, 512, "/api/*", size=12, anchor="start", color="#545B64")

# ECS -> NAT -> IGW
arrow([(525, 570), (525, 460)])
text(533, 552, "ra ngoài", size=12, anchor="start", color="#545B64")
arrow([(525, 412), (525, 318), (588, 304)])

# RDS
node("database/rds.png", 360, 930, "", size=56)
text(398, 912, "RDS PostgreSQL 16 + pgvector", size=13, anchor="start", weight="600")
text(398, 929, "db.t4g.micro, Single-AZ", size=12, anchor="start", color="#545B64")
text(398, 945, "TLS bắt buộc", size=12, anchor="start", color="#545B64")
arrow([(360, 870), (360, 898)])
ghost("database/rds.png", 880, 925, 48)
text(840, 917, "RDS standby", size=13, anchor="end", weight="600", color=GHOST)
text(840, 934, "Multi-AZ, failover tự động", size=12, anchor="end", color=GHOST)
arrow([(360, 960), (360, 972), (880, 972), (880, 957)], color=GHOST, dash="5 4")
parts.append('<rect x="558" y="962" width="104" height="18" fill="#FFFFFF"/>')
text(610, 975, "sao chép đồng bộ", size=12, color=GHOST)

# ---------- cột phải: dịch vụ AWS gọi qua API ----------
box(1040, 330, 345, 700, "#545B64", dash="5 4", label="Dịch vụ AWS mà các task gọi qua API", rx=6,
    lcolor="#232F3E")
items = [
    ("integration/simple-queue-service-sqs.png", "SQS: notification,\nidentity, assistant\n(mỗi queue 1 DLQ)"),
    ("engagement/simple-email-service-ses.png", "Amazon SES\n(email, sandbox)"),
    ("storage/simple-storage-service-s3-bucket.png", "S3 – tài liệu\n(SSE-KMS)"),
    ("storage/simple-storage-service-s3-bucket.png", "S3 – file hồ sơ\n(SSE-KMS)"),
    ("security/secrets-manager.png", "Secrets Manager"),
    ("security/key-management-service.png", "KMS"),
    ("management/cloudwatch.png", "CloudWatch\nLogs, dashboard, alarm"),
    ("devtools/x-ray.png", "X-Ray\n(lấy mẫu 10%)"),
    ("integration/simple-notification-service-sns.png", "SNS – email\ncảnh báo"),
    ("cost/budgets.png", "AWS Budgets\n25 / 40 / 50 USD"),
]
for i, (ic, lb) in enumerate(items):
    cx = 1130 if i % 2 == 0 else 1300
    cy = 410 + (i // 2) * 128
    node(ic, cx, cy, lb, size=52)

# IGW -> Internet (LLM API) và các dịch vụ AWS
arrow([(632, 292), (1470, 292), (1470, 312)])
text(1020, 284, "qua NAT ra Internet (không dùng VPC endpoint)", size=12, color="#545B64")
arrow([(1212, 292), (1212, 328)])
node("general/internet-alt1.png", 1485, 345, "LLM API\n(ngoài AWS)", size=52)

svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
    f'font-family="{FONT}">\n'
    '<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
    'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#545B64"/></marker></defs>\n'
    f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>\n' + "\n".join(parts) + "\n</svg>\n"
)
OUT.write_text(svg, encoding="utf-8")
print(OUT, len(svg) // 1024, "KiB")
