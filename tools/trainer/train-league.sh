#!/bin/sh
# A long run: first a hunter that only learns to beat the model as it is, then the model
# itself against a league with that hunter in it. Then the same with guns only.
#
#   sh train-league.sh              # both, a night's worth
#   MAIN=50000000 sh train-league.sh dogfight
#   GPU=metal sh train-league.sh    # learns on a Mac's graphics card, about twice as fast
#
# What comes out is in runs/league/<mode>/best.bin. The game's own models are not touched.
set -eu
cd "$(dirname "$0")"

HUNT=${HUNT:-20000000}
MAIN=${MAIN:-150000000}

# Metal alone is slower than the processor: fusion joins its many small operations
if [ "${GPU:-}" = metal ]; then
  trainer() { cargo run --release -q --features gpu,burn/metal,burn/fusion,burn/autotune -- "$@" --gpu; }
else
  trainer() { cargo run --release -q -- "$@"; }
fi

mode() {
  name=$1
  model=$2
  shift 2
  run=runs/league/$name
  mkdir -p "$run/league"
  cp rivals/"$name"/*.bin "$run/league/"

  echo "== $name: a hunter of the model as it is"
  trainer train "$@" --from "$model" --against "$model" --rate 0.0003 --patience 0 \
    --decisions "$HUNT" --run "$run/hunter" --out "$run/league/hunter.bin"

  echo "== $name: the model itself, against the league"
  trainer train "$@" --from "$model" --league "$run/league" --rivals rivals/"$name" --rate 0.0004 \
    --patience 0 --decisions "$MAIN" --run "$run/main" --out "$run/best.bin"

  trainer eval "$run/best.bin" "$@" --rivals rivals/"$name" --fights 600 | tee "$run/eval.txt"
}

for name in "${@:-dogfight guns}"; do
  for one in $name; do
    case $one in
      dogfight) mode dogfight ../../crates/combat/models/pilot.bin ;;
      guns) mode guns ../../crates/combat/models/guns.bin --guns ;;
      *) echo "no mode is called $one" >&2; exit 1 ;;
    esac
  done
done
