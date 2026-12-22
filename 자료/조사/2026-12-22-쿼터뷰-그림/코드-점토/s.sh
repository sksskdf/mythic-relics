#!/bin/bash
cd "$(dirname "$0")/../../.."; node test-results/3d-clay/app/serve.mjs; timeout 100 node test-results/3d-clay/app/shot.mjs "$@"
