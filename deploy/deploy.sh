#!/usr/bin/env bash
set -e

PROJECT_DIR="/www/live-h5-project"

cd "$PROJECT_DIR"
git pull

cd server
npm install --production
pm2 restart live-h5-server
