# Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
"""Builds the two pages, each self-contained: docs/index.html (Gait Bench, what GitHub Pages serves) and docs/stage.html
(Model Stage, for models made elsewhere).

    python bench/build.py
"""
import json
import os
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)


def recipes():
    # the guide for language models and the examples, for the stage's buttons
    read = lambda *p: open(os.path.join(root, *p), encoding='utf-8').read()
    names = ('lamplighter', 'night-baker', 'brass-diver', 'tin-watchman', 'moss-hound', 'reef-lizard', 'post-heron', 'ribbon-snake', 'kettle-crab', 'milking-stool', 'pot-cactus', 'street-sweeper', 'ridge-scout', 'night-courier', 'dune-skimmer', 'tide-creeper', 'hook-slinger', 'fog-walker', 'lantern-burr', 'cellar-bloom', 'red-chalice', 'under-garden')
    assert sorted(names) == sorted(f[:-5] for f in os.listdir(os.path.join(root, 'examples', 'recipes')) if f.endswith('.json'))
    return 'window.StageRecipes = ' + json.dumps({'guide': read('docs', 'recipes.md'), 'examples': {n: read('examples', 'recipes', n + '.json') for n in names}}, ensure_ascii=False).replace('</', '<\\/') + ';\n'


def build(source, out, parts):
    page = open(os.path.join(here, source), encoding='utf-8').read()
    for tag, name in parts:
        path = os.path.join(root, name)
        body = recipes() if name == 'recipes' else open(path, encoding='utf-8').read()
        assert '</script' not in body, name
        assert page.count(tag) == 1, tag
        page = page.replace(tag, body)
    open(os.path.join(root, 'docs', out), 'w', encoding='utf-8').write(page)
    print('docs/' + out, round(len(page) / 1024), 'KB')


CORE = (('/*__CORE__*/', 'js/core.js'), ('/*__TOOLS__*/', 'js/tools.js'), ('/*__RIG__*/', 'js/rig.js'), ('/*__BAKE__*/', 'js/bake.js'))
build('page.html', 'index.html', CORE + (('/*__WINGS__*/', 'js/wings.js'), ('/*__WINGED__*/', 'js/winged.js'), ('/*__EASE__*/', 'js/ease.js'), ('/*__FIGHT__*/', 'js/fight.js'), ('/*__FENCE__*/', 'js/fence.js'), ('/*__GROUP__*/', 'js/group.js'), ('/*__DRAWING__*/', 'js/drawing.js'), ('/*__APP__*/', 'bench/app.js')))
build('stage.html', 'stage.html', CORE + (('/*__FALL__*/', 'js/fall.js'), ('/*__RISE__*/', 'js/rise.js'), ('/*__STUMBLE__*/', 'js/stumble.js'), ('/*__PIECES__*/', 'bench/pieces.js'), ('/*__GROUP__*/', 'js/group.js'), ('/*__ALIVE__*/', 'js/alive.js'), ('/*__WHEELS__*/', 'js/wheels.js'), ('/*__TENTACLES__*/', 'js/tentacles.js'), ('/*__SWARM__*/', 'bench/swarm.js'), ('/*__RIDER__*/', 'js/rider.js'), ('/*__RIDE__*/', 'bench/ride.js'), ('/*__PLAN__*/', 'bench/plan.js'), ('/*__GRIPS__*/', 'bench/grips.js'), ('/*__FENCE__*/', 'js/fence.js'), ('/*__EASE__*/', 'js/ease.js'), ('/*__THING__*/', 'js/thing.js'), ('/*__PROPS__*/', 'js/props.js'), ('/*__GLB__*/', 'js/glb.js'), ('/*__HANDS__*/', 'js/hands.js'), ('/*__FINGERS__*/', 'js/fingers.js'), ('/*__WINGS__*/', 'js/wings.js'), ('/*__WINGED__*/', 'js/winged.js'), ('/*__MOUTH__*/', 'js/mouth.js'), ('/*__CREATURE__*/', 'js/creature.js'), ('/*__TRAIL__*/', 'js/trail.js'), ('/*__MODEL__*/', 'js/model.js'), ('/*__FIGURE__*/', 'js/figure.js'), ('/*__BAT__*/', 'js/bat.js'), ('/*__LOGO__*/', 'bench/logo.js'), ('/*__MP4__*/', 'bench/mp4.js'), ('/*__TAKE__*/', 'bench/take.js'), ('/*__TYPE__*/', 'bench/type.js'), ('/*__BRAND__*/', 'bench/brand.js'), ('/*__RECORD__*/', 'bench/record.js'), ('/*__FILM__*/', 'bench/film.js'), ('/*__BALLISTIC__*/', 'vendor/ballistic/engine.js'), ('/*__FOLEY__*/', 'js/foley.js'), ('/*__SHEET__*/', 'js/soundsheet.js'), ('/*__SOUND__*/', 'bench/sound.js'), ('/*__SITE__*/', 'bench/site.js'), ('/*__FORM__*/', 'js/form.js'), ('/*__UNWRAP__*/', 'js/unwrap.js'), ('/*__PAINT__*/', 'js/paint.js'), ('/*__JPEG__*/', 'js/jpeg.js'), ('/*__RECIPE__*/', 'js/recipe.js'), ('/*__CLIPCHECK__*/', 'js/clipcheck.js'), ('/*__RECIPES__*/', 'recipes'), ('/*__STAGE__*/', 'bench/stage.js')))
