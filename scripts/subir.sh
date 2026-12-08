#!/usr/bin/env bash
# Casca: a lógica está em scripts/subir.mjs (Node, roda igual no Linux e no macOS).
exec node "$(dirname "$0")/subir.mjs" "$@"
