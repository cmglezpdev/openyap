#!/bin/sh
# Install or upgrade OpenYap on Apple Silicon. curl downloads have no quarantine flag.
set -eu

repo=https://github.com/cmglezpdev/openyap
# The release workflow checks that it signs with this certificate.
requirement='identifier "io.github.cmglezpdev.openyap" and certificate leaf = H"6fceacb4927882e6ecd31ae4bc77a19ecec5c5ab"'

fail() {
	echo "install.sh: $1" >&2
	exit 1
}

# Counts the running copies of OpenYap, and with "quit" asks each one to quit first.
# Every copy has one bundle ID, wherever it is and whatever its folder is called.
running_copies() {
	osascript -l JavaScript - "$1" <<'JXA'
ObjC.import('AppKit')
function run(argv) {
	const copies = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(
		'io.github.cmglezpdev.openyap',
	)
	// JXA calls a method without arguments when it is read as a property.
	if (argv[0] === 'quit') for (let i = 0; i < copies.count; i++) copies.objectAtIndex(i).terminate
	return copies.count
}
JXA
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
	codesign --verify --deep --strict -R "=$requirement" "$stage/OpenYap.app" ||
		fail "the download is not signed with OpenYap's certificate"

	# Without a count, a copy may still be running, so stop before the app is replaced.
	copies=$(running_copies quit) || fail "could not look for running copies of OpenYap"
	attempt=0
	while [ "$copies" -gt 0 ]; do
		[ "$attempt" -lt 30 ] || fail "OpenYap did not quit; quit it and run this again"
		sleep 1
		attempt=$((attempt + 1))
		copies=$(running_copies count) || fail "could not look for running copies of OpenYap"
	done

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
