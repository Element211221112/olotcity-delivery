#!/usr/bin/env bash
# Serverdagi kodni GitHub'dagi eng so'nggi versiyaga yangilash:
#   bash /opt/olotcity/deploy/update.sh
set -euo pipefail
APP=/opt/olotcity
SVC=olotcity
cd "$APP"
sudo -u "$SVC" git pull --ff-only
sudo -u "$SVC" npm ci --omit=dev
systemctl restart "$SVC"
sleep 2
systemctl --no-pager --lines=5 status "$SVC"
