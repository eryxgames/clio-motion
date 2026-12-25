# Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
"""Builds the two pages, each self-contained: docs/index.html (Gait Bench, what GitHub Pages serves) and docs/stage.html
(Model Stage, for models made elsewhere).

    python bench/build.py
"""
import os
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)


def build(source, out, parts):
    page = open(os.path.join(here, source), encoding='utf-8').read()
    for tag, name in parts:
        path = os.path.join(root, name)
        body = open(path, encoding='utf-8').read()
        assert '</script' not in body, name
        assert page.count(tag) == 1, tag
        page = page.replace(tag, body)
    open(os.path.join(root, 'docs', out), 'w', encoding='utf-8').write(page)
    print('docs/' + out, round(len(page) / 1024), 'KB')


CORE = (('/*__CORE__*/', 'js/core.js'), ('/*__TOOLS__*/', 'js/tools.js'), ('/*__RIG__*/', 'js/rig.js'), ('/*__BAKE__*/', 'js/bake.js'))
build('page.html', 'index.html', CORE + (('/*__WINGS__*/', 'js/wings.js'), ('/*__WINGED__*/', 'js/winged.js'), ('/*__EASE__*/', 'js/ease.js'), ('/*__FIGHT__*/', 'js/fight.js'), ('/*__FENCE__*/', 'js/fence.js'), ('/*__DRAWING__*/', 'js/drawing.js'), ('/*__APP__*/', 'bench/app.js')))
build('stage.html', 'stage.html', CORE + (('/*__FALL__*/', 'js/fall.js'), ('/*__RISE__*/', 'js/rise.js'), ('/*__STUMBLE__*/', 'js/stumble.js'), ('/*__FENCE__*/', 'js/fence.js'), ('/*__EASE__*/', 'js/ease.js'), ('/*__THING__*/', 'js/thing.js'), ('/*__PROPS__*/', 'js/props.js'), ('/*__GLB__*/', 'js/glb.js'), ('/*__HANDS__*/', 'js/hands.js'), ('/*__FINGERS__*/', 'js/fingers.js'), ('/*__WINGS__*/', 'js/wings.js'), ('/*__WINGED__*/', 'js/winged.js'), ('/*__CREATURE__*/', 'js/creature.js'), ('/*__MODEL__*/', 'js/model.js'), ('/*__FIGURE__*/', 'js/figure.js'), ('/*__BAT__*/', 'js/bat.js'), ('/*__LOGO__*/', 'bench/logo.js'), ('/*__MP4__*/', 'bench/mp4.js'), ('/*__TAKE__*/', 'bench/take.js'), ('/*__FILM__*/', 'bench/film.js'), ('/*__BALLISTIC__*/', 'vendor/ballistic/engine.js'), ('/*__FOLEY__*/', 'js/foley.js'), ('/*__SHEET__*/', 'js/soundsheet.js'), ('/*__SOUND__*/', 'bench/sound.js'), ('/*__SITE__*/', 'bench/site.js'), ('/*__STAGE__*/', 'bench/stage.js')))
