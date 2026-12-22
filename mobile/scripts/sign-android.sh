#!/usr/bin/env bash
set -euo pipefail
: "${HC_ANDROID_KEYSTORE:?Set the path to the owner-controlled upload keystore}"
: "${HC_ANDROID_KEY_ALIAS:?Set the upload key alias}"
unsigned="${1:?Pass the validated unsigned .aab path}"
signed="${2:?Pass a new output .aab path}"
[[ -f "$unsigned" && "$signed" = *.aab && ! -e "$signed" ]] || { echo "Choose an existing input and a new .aab output." >&2; exit 1; }
# jarsigner prompts securely when the passwords are not supplied by the runner.
args=()
if [[ -n "${HC_ANDROID_STORE_PASSWORD:-}" ]]; then args+=(-storepass:env HC_ANDROID_STORE_PASSWORD); fi
if [[ -n "${HC_ANDROID_KEY_PASSWORD:-}" ]]; then args+=(-keypass:env HC_ANDROID_KEY_PASSWORD); fi
jarsigner -keystore "$HC_ANDROID_KEYSTORE" "${args[@]}" -signedjar "$signed" "$unsigned" "$HC_ANDROID_KEY_ALIAS"
jarsigner -verify "$signed"
keytool -printcert -jarfile "$signed"
