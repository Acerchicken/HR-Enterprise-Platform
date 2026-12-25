#!/usr/bin/env bash
# Kiểm tra nhanh một số NFR bảo mật trên docker compose local (giới hạn tần suất mặc định, không bật RATE_LIMIT_OVERRIDES).
# Chạy: bash tests/nfr/security-checks.sh   (cần curl, jq, docker)
API=${API:-http://localhost:3000/api/v1}
KC=${KC:-http://localhost:8080}
WEB=${WEB:-http://localhost:5173}
tok() { curl -s -d client_id=hr-api-test -d grant_type=password -d username="$1" -d password="${2:-Passw0rd!}" "$KC/realms/hr/protocol/openid-connect/token"; }
kcadm() { curl -s -d client_id=admin-cli -d grant_type=password -d username=admin -d password=admin "$KC/realms/master/protocol/openid-connect/token" | jq -r .access_token; }

echo "== NFR-5.5 thời hạn token (exp - iat) và phiên"
T=$(tok hr); AT=$(echo "$T" | jq -r .access_token)
echo "$AT" | cut -d. -f2 | tr '_-' '/+' | base64 -d 2>/dev/null | jq '{access_lifetime_s: (.exp - .iat)}'
echo "$T" | jq '{expires_in, refresh_expires_in}'

echo "== NFR-5.11 / 5.24 gọi API không token"
curl -s -w '  HTTP %{http_code}\n' "$API/employees"

echo "== NFR-5.8 token bị sửa chữ ký"
BAD="${AT%?????}AAAAA"
curl -s -o /dev/null -w 'HTTP %{http_code}\n' -H "Authorization: Bearer $BAD" "$API/me"

echo "== NFR-5.20 gửi trường không khai báo"
curl -s -w '  HTTP %{http_code}\n' -H "Authorization: Bearer $AT" -H 'Content-Type: application/json' -H 'Idempotency-Key: nfr520' \
  -d '{"leaveType":"UNPAID","startDate":"2027-08-02","endDate":"2027-08-02","isAdmin":true}' "$API/leave-requests"

echo "== NFR-5.22 header API"
curl -s -o /dev/null -D - -H "Authorization: Bearer $AT" -H "Origin: http://evil.example" "$API/me" \
  | grep -iE 'strict-transport|content-security|x-content-type|x-frame|frame-ancestors|access-control-allow-origin|referrer-policy' | tr -d '\r'
echo "== NFR-5.22 header web"
curl -s -o /dev/null -D - "$WEB/" | grep -iE 'strict-transport|content-security|x-content-type|x-frame|referrer-policy' | tr -d '\r'

echo "== NFR-5.2 đặt mật khẩu yếu qua Keycloak admin API"
ADM=$(kcadm)
UID_EMP=$(curl -s -H "Authorization: Bearer $ADM" "$KC/admin/realms/hr/users?username=admin&exact=true" | jq -r '.[0].id')
for pw in 'password' 'Password' 'Passw0r' 'admin@hr.local'; do
  printf '%-16s ' "$pw"; curl -s -o /tmp/pw.json -w '%{http_code} ' -X PUT -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' \
    -d "{\"type\":\"password\",\"value\":\"$pw\",\"temporary\":false}" "$KC/admin/realms/hr/users/$UID_EMP/reset-password"; cat /tmp/pw.json; echo
done

echo "== NFR-5.3 khóa tài khoản sau 5 lần sai (mỗi lần cách 2 giây)"
bash "$(dirname "$0")/lockout-check.sh" admin

echo "== NFR-5.17 đọc thẳng cột nhạy cảm trong database"
docker exec hr-platform-db-1 psql -U hr -d hr -At -c "select column_name from information_schema.columns where table_schema='employee' and table_name='employee' and (column_name ilike '%enc%' or column_name ilike '%national%' or column_name ilike '%bank%' or column_name ilike '%salary%')"

echo "== NFR-5.21 giới hạn 100 request/phút: gọi 110 lần GET /me bằng tài khoản manager"
MT=$(tok manager | jq -r .access_token)
for i in $(seq 1 110); do curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $MT" "$API/me"; done | sort | uniq -c
curl -s -D - -o /tmp/429.json -H "Authorization: Bearer $MT" "$API/me" | grep -iE '^HTTP|retry-after|ratelimit' | tr -d '\r'; cat /tmp/429.json; echo
