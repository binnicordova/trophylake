#!/bin/sh
# Rebuilds the app icons from the Play Store icon (store/graphics/icon-512.png).
# Needs ImageMagick 7 (`brew install imagemagick`). Run from the repo root: sh scripts/make-icons.sh
set -eu
SRC=store/graphics/icon-512.png
MONO=store/graphics/source/android-icon-monochrome.svg

# iOS / Expo Go / legacy icon: the store art at 1024.
magick "$SRC" -filter Lanczos -resize 1024x1024 -strip assets/icon.png

# Adaptive foreground (108dp canvas): the whole art fills the 72dp visible square in the
# centre, so the fish stays inside the 66dp safe circle on every launcher mask.
magick -size 1024x1024 xc:none \( "$SRC" -filter Lanczos -resize 683x683 \) \
  -gravity center -composite -depth 8 -strip assets/android-icon-foreground.png

# Adaptive background: the same scene, full bleed and softened, so parallax and
# oversized masks show matching colour instead of a hard edge.
magick "$SRC" -filter Lanczos -resize 1024x1024 -blur 0x12 -strip assets/android-icon-background.png

# Monochrome (Android 13+ themed icons): a flat silhouette on transparent.
magick -background none -density 96 "$MONO" -resize 1024x1024 \
  -alpha extract -background black -alpha shape -define png:color-type=6 -strip assets/android-icon-monochrome.png

# Web favicon.
magick "$SRC" -filter Lanczos -resize 48x48 -strip assets/favicon.png
