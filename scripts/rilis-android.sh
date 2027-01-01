#!/usr/bin/env bash
# Membuat APK bertanda tangan ke rilis-android/v<versi>/. Versi diatur di android/versi.properties.
# Pakai: FOCUS_LEDGER_KUNCI=/lokasi/keystore.properties ANDROID_HOME=/lokasi/sdk scripts/rilis-android.sh
set -euo pipefail
cd "$(dirname "$0")/.."
nilai() { grep "^$2=" "$1" | cut -d= -f2; }
gagal() { echo "GAGAL: $1" >&2; exit 1; }

nama=$(nilai android/versi.properties versiNama)
kode=$(nilai android/versi.properties versiKode)
tujuan="rilis-android/v$nama"
apk="$tujuan/FocusLedger-v$nama.apk"

[[ $nama =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || gagal "versiNama harus seperti 1.2.0"
[ -f "${FOCUS_LEDGER_KUNCI:-android/keystore.properties}" ] || gagal "kunci tanda tangan tidak ditemukan (FOCUS_LEDGER_KUNCI)"
[ ! -e "$apk" ] || gagal "v$nama sudah pernah dibuat; naikkan versi di android/versi.properties"
[ -f "$tujuan/CATATAN.md" ] || gagal "tulis dulu isi perubahan di $tujuan/CATATAN.md"
terakhir=$(cat rilis-android/*/versiKode.txt 2>/dev/null | sort -n | tail -1 || true)
[ "$kode" -gt "${terakhir:-0}" ] || gagal "versiKode harus lebih besar dari ${terakhir:-0}"

(cd android && ./gradlew --quiet lintRelease assembleRelease)
hasil=android/app/build/outputs/apk/release/app-release.apk
alat=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
sidik=$("$alat/apksigner" verify --print-certs "$hasil" | grep -m1 -oiE 'SHA-256 digest: [0-9a-f]+' | awk '{print $3}')
[ -n "$sidik" ] || gagal "APK tidak bertanda tangan"
tr -d ':' < public/.well-known/assetlinks.json | grep -qi "$sidik" || gagal "kunci berbeda dari assetlinks.json; aplikasi tidak akan satu layar penuh dan tidak bisa menimpa versi lama"

"$alat/aapt2" dump xmltree --file AndroidManifest.xml "$hasil" 2>/dev/null | grep -c ManageDataLauncherActivity >/dev/null || gagal "ManageDataLauncherActivity tidak ada di manifest; aplikasi akan tertutup saat dibuka"

cp "$hasil" "$apk"
echo "$kode" > "$tujuan/versiKode.txt"
(cd "$tujuan" && sha256sum "$(basename "$apk")" > SHA256.txt)

# Tombol unduh di Settings selalu menunjuk ke versi terbaru.
mkdir -p public/unduh
rm -f public/unduh/FocusLedger-v*.apk
cp "$apk" public/unduh/
cat > src/lib/android-app.json <<JSON
{ "version": "$nama", "size": "$(( ($(stat -c %s "$apk") + 1023) / 1024 )) KB", "file": "/unduh/$(basename "$apk")" }
JSON
echo "Jadi: $apk"
