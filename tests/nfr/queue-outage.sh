#!/usr/bin/env bash
# NFR-3.4 / NFR-4.3: tắt service gửi mail hoặc message broker, tạo + duyệt đơn vẫn chạy, email gửi bù khi bật lại.
# Chạy: bash tests/nfr/queue-outage.sh notification   hoặc   bash tests/nfr/queue-outage.sh rabbitmq
SVC=${1:-notification}; API=http://localhost:3000/api/v1; KC=http://localhost:8080; MP=http://localhost:8025
DAY=${DAY:-2027-09-15}
tok() { curl -s -d client_id=hr-api-test -d grant_type=password -d username="$1" -d 'password=Passw0rd!' "$KC/realms/hr/protocol/openid-connect/token" | jq -r .access_token; }
E=$(tok employee); M=$(tok manager)
curl -s -X DELETE "$MP/api/v1/messages" >/dev/null
outbox() { docker exec hr-platform-db-1 psql -U hr -d hr -At -c "select count(*) filter (where published_at is null) from leave.outbox" 2>&1; }
echo "$(date +%T) dừng $SVC"; docker compose stop "$SVC" >/dev/null 2>&1
R=$(curl -s -w '\n%{http_code} %{time_total}' -H "Authorization: Bearer $E" -H 'Content-Type: application/json' -H "Idempotency-Key: outage-$SVC-$(date +%s)" \
  -d "{\"leaveType\":\"${TYPE:-ANNUAL}\",\"startDate\":\"$DAY\",\"endDate\":\"$DAY\",\"reason\":\"NFR-3.4 $SVC tắt\"}" "$API/leave-requests")
echo "tạo đơn: $(echo "$R" | tail -1)"; [ "$(echo "$R" | tail -1 | cut -c1-3)" = 201 ] || { echo "$R" | head -1; docker compose start "$SVC" >/dev/null 2>&1; exit 1; }; ID=$(echo "$R" | head -1 | jq -r .id); V=$(echo "$R" | head -1 | jq -r .version)
curl -s -o /dev/null -w "duyệt đơn: %{http_code} %{time_total}\n" -H "Authorization: Bearer $M" -H 'Content-Type: application/json' -d "{\"version\":$V}" "$API/leave-requests/$ID/approve"
sleep 10
echo "sau 10 s: email trong Mailpit = $(curl -s "$MP/api/v1/messages?limit=1" | jq .total), outbox chưa gửi = $(outbox)"
echo "$(date +%T) bật lại $SVC"; T0=$(date +%s%3N); docker compose start "$SVC" >/dev/null 2>&1
until [ "$(curl -s "$MP/api/v1/messages?limit=1" | jq .total)" -ge 2 ] || [ $(( $(date +%s%3N) - T0 )) -gt 180000 ]; do sleep 0.5; done
echo "email gửi bù: $(curl -s "$MP/api/v1/messages?limit=1" | jq .total) thư, $(( $(date +%s%3N) - T0 )) ms sau lệnh bật lại; outbox chưa gửi = $(outbox)"
sleep 5; echo "sau 5 s nữa (kiểm tra gửi trùng): $(curl -s "$MP/api/v1/messages?limit=1" | jq .total) thư"
