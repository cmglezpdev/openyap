#!/bin/sh
# Install or upgrade OpenYap on Apple Silicon. curl downloads have no quarantine flag.
set -eu

repo=https://github.com/cmglezpdev/openyap

fail() {
	echo "install.sh: $1" >&2
	exit 1
}

is_running() {
	# Match the installed path literally, including spaces and regular-expression characters.
	# shellcheck disable=SC2009
	ps -axo comm= | grep -Fqx "$app/Contents/MacOS/OpenYap"
}

main() {
	[ "$(uname -s)" = Darwin ] || fail "OpenYap supports macOS only"
	# A shell under Rosetta reports x86_64, so ask for the hardware architecture.
	[ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] || fail "OpenYap requires Apple Silicon"
	command -v curl >/dev/null || fail "curl is not installed"

	tmp=$(mktemp -d)
	stage=
	trap 'rm -rf "$tmp" ${stage:+"$stage"}' EXIT
	trap 'exit 1' HUP INT TERM

	version=${OPENYAP_VERSION:-}
	if [ -z "$version" ]; then
		url=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$repo/releases/latest")
		version=${url##*/v}
	fi
	version=${version#v}
	case $version in
	''|*[!0-9A-Za-z.+-]*|[!0-9]*) fail "could not find a release version at $repo/releases" ;;
	esac

	echo "Downloading OpenYap $version"
	curl -fL --progress-bar -o "$tmp/OpenYap.zip" "$repo/releases/download/v$version/OpenYap-$version-arm64.zip"
	ditto -x -k "$tmp/OpenYap.zip" "$tmp/unpacked"

	apps=${OPENYAP_INSTALL_DIR:-/Applications}
	mkdir -p "$apps"
	apps=$(cd "$apps" && pwd -P)
	app=$apps/OpenYap.app
	# Stage on the destination volume so replacement uses renames.
	stage=$(mktemp -d "$apps/.openyap.XXXXXX")
	ditto "$tmp/unpacked/OpenYap.app" "$stage/OpenYap.app"
	codesign --verify --deep --strict "$stage/OpenYap.app"

	if is_running; then
		osascript - "$app" <<'APPLESCRIPT'
on run argv
	tell application (item 1 of argv) to quit
end run
APPLESCRIPT
		attempt=0
		while is_running; do
			[ "$attempt" -lt 30 ] || fail "OpenYap did not quit; quit it and run this again"
			sleep 1
			attempt=$((attempt + 1))
		done
	fi

	# Keep the previous copy until the replacement succeeds.
	trap '' HUP INT TERM
	if [ -e "$app" ]; then mv "$app" "$stage/old.app"; fi
	if ! mv "$stage/OpenYap.app" "$app"; then
		if [ -e "$stage/old.app" ] && ! mv "$stage/old.app" "$app"; then
			backup=$stage/old.app
			stage=
			fail "could not restore $app; the previous copy is at $backup"
		fi
		fail "could not write $app"
	fi
	trap 'exit 1' HUP INT TERM
	echo "Installed $app"
	open "$app"
}

main
