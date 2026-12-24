#!/bin/bash
# The bar panel in Omarchy's own shell on a headless desktop: switch Neri's voice with the keyboard, take pictures.
# CI only (.github/workflows/mascot.yml). OMARCHY_PATH is a checkout of omacom/omarchy; pictures go to $1.
set -u
repo=$(cd "$(dirname "$0")/../.." && pwd); out=$1; mkdir -p "$out"
export HOME=$(mktemp -d) QS_DISABLE_FILE_WATCHER=1 QS_NO_RELOAD_POPUP=1 QS_DISABLE_CRASH_HANDLER=1 LIBGL_ALWAYS_SOFTWARE=1
unset XDG_CONFIG_HOME XDG_STATE_HOME XDG_DATA_HOME
export PATH=$OMARCHY_PATH/bin:$PATH
mkdir -p "$HOME"/.config/{auren,omarchy/plugins} "$HOME"/.local/{state/auren,state/omarchy/current,share/auren} "$XDG_RUNTIME_DIR/auren"
ln -s "$repo/omarchy-plugin" "$HOME/.config/omarchy/plugins/kvm404.auren"
ln -s "$repo/mascot" "$HOME/.local/share/auren/mascot"
ln -s "$OMARCHY_PATH/themes/tokyo-night" "$HOME/.local/state/omarchy/current/theme"
prefs=$HOME/.config/auren/mascot.json
echo '{"mascot": "neri"}' > "$prefs"
bash -c 'exec -a auren sleep 600' & daemon=$!
echo "{\"state\": \"idle\", \"detail\": \"\", \"pid\": $daemon}" > "$XDG_RUNTIME_DIR/auren/state.json"
jq -n '{version: 1, bar: {position: "top", layout: {left: [], centerBegin: [], center: [{id: "omarchy.clock", format: "HH:mm"}], centerEnd: [], right: [{id: "kvm404.auren"}]}}, plugins: []}' \
  > "$HOME/.config/omarchy/shell.json"

wtype -s 600000 & keyboard=$!      # a keyboard that stays plugged in: one that comes and goes takes the focus with it
quickshell -p "$OMARCHY_PATH/shell" > "$out/shell.log" 2>&1 & shell=$!
ask() { quickshell ipc -p "$OMARCHY_PATH/shell" call -- "$@"; }
for _ in $(seq 60); do quickshell ipc -p "$OMARCHY_PATH/shell" show 2>/dev/null | grep -q kvm404.auren && break; sleep 0.5; done
sleep 4                                  # the bar builds itself again once the theme is read, and that closes the panel
ask kvm404.auren open
key() { for k in "$@"; do wtype -k "$k"; sleep 0.25; done; }
check() { sleep 0.5; echo "$1: $(jq -c . "$prefs")"; jq -e "$2" "$prefs" > /dev/null || { echo "FAIL $1"; failed=1; }; }
failed=0
sleep 1.5; grim "$out/1-home.png"
key Down Down; sleep 0.5; grim "$out/2-mascot.png"
key Right Down Right Right Return; check "Pip with the keyboard" '.neriVoice == "pip" and .mascot == "neri"'
grim "$out/3-pip.png"
key Down Right; check "a bit louder" '.neriVolume == 0.65'
key Up Right Right Right Return; check "off" '.neriVoice == "off"'
grim "$out/4-off.png"
key Down Return; check "the row after it is still the speech bubble" '.bubble == false'
kill $shell $daemon $keyboard
grep "kvm404" "$out/shell.log" | head -40
grep "Panel.qml" "$out/shell.log" | grep -v "undefined\] to QColor" | grep -q "TypeError\|ReferenceError\|Unable to assign\|Cannot" && failed=1      # the theme's colours arrive a moment late
exit $failed
