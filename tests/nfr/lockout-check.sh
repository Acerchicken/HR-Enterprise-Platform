#!/usr/bin/env bash
# NFR-5.3: sai mật khẩu N lần, mỗi lần cách 2 giây (tránh quick-login check 1 s của Keycloak), rồi thử mật khẩu đúng.
KC=${KC:-http://localhost:8080}; USER=${1:-admin}
tok() { curl -s -d client_id=hr-api-test -d grant_type=password -d username="$USER" -d password="$1" "$KC/realms/hr/protocol/openid-connect/token"; }
ADM=$(curl -s -d client_id=admin-cli -d grant_type=password -d username=admin -d password=admin "$KC/realms/master/protocol/openid-connect/token" | jq -r .access_token)
ID=$(curl -s -H "Authorization: Bearer $ADM" "$KC/admin/realms/hr/users?username=$USER&exact=true" | jq -r '.[0].id')
unlock() { curl -s -o /dev/null -X DELETE -H "Authorization: Bearer $ADM" "$KC/admin/realms/hr/attack-detection/brute-force/users/$ID"; }
for n in 4 5; do
  unlock
  for i in $(seq 1 $n); do tok 'Sai-mat-khau-1' >/dev/null; sleep 2; done
  printf 'sai %s lần rồi nhập đúng: ' $n; tok 'Passw0rd!' | jq -c '{ok: (.access_token != null), error}'
  curl -s -H "Authorization: Bearer $ADM" "$KC/admin/realms/hr/attack-detection/brute-force/users/$ID" \
    | jq -c '{numFailures, disabled, lock_seconds: (if .failedLoginNotBefore > 0 then (.failedLoginNotBefore - (.lastFailure/1000|floor)) else 0 end)}'
done
unlock; echo "đã mở khóa $USER"
