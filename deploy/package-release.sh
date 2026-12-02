#!/bin/sh
set -eu
sha=${1:?Supply the full validated commit SHA}
output=${2:?Supply a new output directory outside the checkout}
case "$sha" in *[!0-9a-f]*|'') exit 2;; esac
[ "${#sha}" -eq 40 ] || exit 2
[ ! -e "$output" ] || { echo 'Output already exists' >&2; exit 2; }
git cat-file -e "$sha^{commit}"
mkdir -p "$output"
git archive --format=tar --prefix=orderx/ "$sha" | gzip -n >"$output/orderx-source.tar.gz"
printf '%s\n' "$sha" >"$output/COMMIT"
(cd "$output" && sha256sum orderx-source.tar.gz >SHA256SUMS)
