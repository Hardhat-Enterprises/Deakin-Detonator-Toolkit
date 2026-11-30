#!/bin/bash

#Have to load cargo into the env because only god knows
#shellcheck source=/dev/null
#source "$HOME/.cargo/env" I shouldnt need this because of update_path.sh
# Install dependencies using yarn
#yarn install
# Run Tauri development server

WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 corepack yarn tauri dev

