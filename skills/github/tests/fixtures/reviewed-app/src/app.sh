#!/bin/sh

# SPDX-FileCopyrightText: 2026 Caleb Cushing
#
# SPDX-License-Identifier: MIT

set -eu

main() {
  name="$1"
  validate "$name"
  run "$name" --strict
  report "$name"
}

main "$@"
