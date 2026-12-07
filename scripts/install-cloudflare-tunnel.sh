#!/usr/bin/env bash
set -euo pipefail

tunnel_id="${1:-}"
if [[ ! "$tunnel_id" =~ ^[0-9a-fA-F-]{36}$ ]]; then
  echo "Ange UUID för en permanent namngiven Cloudflare Tunnel." >&2
  exit 2
fi
binary="$HOME/.local/bin/cloudflared"
config_dir="$HOME/.cloudflared"
credentials="$config_dir/$tunnel_id.json"
if [[ ! -x "$binary" || ! -f "$credentials" ]]; then
  echo "cloudflared eller tunnelns privata credentials-fil saknas." >&2
  exit 2
fi
mkdir -p -m 700 "$config_dir" "$HOME/.config/systemd/user"
cat > "$config_dir/matrik.yml" <<EOF
tunnel: $tunnel_id
credentials-file: $credentials
ingress:
  - hostname: matrik.se
    service: http://127.0.0.1:4173
  - service: http_status:404
EOF
chmod 600 "$config_dir/matrik.yml"
"$binary" --config "$config_dir/matrik.yml" tunnel ingress validate
cat > "$HOME/.config/systemd/user/matrik-cloudflared.service" <<EOF
[Unit]
Description=Cloudflare Tunnel for Matrik
After=network-online.target matrik.service
Wants=network-online.target

[Service]
Type=simple
ExecStart=$binary --config $config_dir/matrik.yml tunnel run
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
echo "Tjänsten är förberedd. Aktivera först efter DNS, OAuth och säkerhetskontroll:"
echo "systemctl --user enable --now matrik-cloudflared.service"
