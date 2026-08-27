#!/usr/bin/env sh
set -eu
corepack enable
pnpm install
pnpm build
pnpm link --global
acre setup
