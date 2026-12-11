#!/bin/zsh
# The side-by-side screenshots, both apps and both themes, in /tmp/framework-test/shots. Each app draws its own
# window to a PNG in-process (gpui --shot, Tauri --shot: WKWebView's snapshot), so nothing comes to the front and
# it works with the screen locked, where screencapture -l gets nothing.
#   <side>.<view>.<theme>.png   side gpui|tauri; view voyage, lab, or <component>.<state>.<mode>
set -uo pipefail
tauri=${0:A:h:h}/target/release/tauri-voyage
gpui=/tmp/framework-test/bin/design-lab
out=/tmp/framework-test/shots
mkdir -p $out
crop=/tmp/framework-test/tools/croptop
[[ -x $crop ]] || { mkdir -p ${crop:h} && swiftc -O ${0:A:h}/croptop.swift -o $crop; }
sides=${SIDES:-gpui tauri}

shoot() {
  local name=$1; shift
  for theme in midnight fieldnotes; do
    if [[ $sides == *gpui* ]]; then
      (cd /tmp/marlotte-gpui-test && $gpui --app --crew expedition --theme $theme "$@" --shot $out/gpui.$name.$theme.png >/dev/null 2>&1)
    fi
    if [[ $sides == *tauri* ]]; then
      (cd /tmp && $tauri --theme $theme "$@" --shot $out/tauri.$name.$theme.png >/dev/null 2>&1)
      # The Tauri page is 1440 x 868 pt at the top of the 900 pt view (WKWebView keeps 32 pt); keep the page.
      $crop $out/tauri.$name.$theme.png 1736
    fi
    echo "$name $theme"
  done
}

shoot voyage --place above-deck
shoot lab --place design-lab
for spec in segmented-control:chosen nav-row:selected crew-avatar:neutral action-card:requested live-output:streaming; do
  for mode in preview compare; do
    shoot ${spec/:/.}.$mode --place design-lab --component ${spec%%:*} --state ${spec##*:} --mode $mode
  done
done
