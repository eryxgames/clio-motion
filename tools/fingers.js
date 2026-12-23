#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Gives a rigged model finger bones where its hands have none, and writes it out again with everything else as it was
   (its clips too), for use in an engine or a modelling program. The Model Stage and gaitbake --fit do this by themselves.

     node tools/fingers.js my.glb [out.glb]        writes my_fingers.glb */
const fs = require('fs'), M = require('../js/core.js'), G = require('../js/glb.js'), Models = require('../js/model.js')(M, G);
const [from, to] = process.argv.slice(2);
if (!from) { console.log('node tools/fingers.js my.glb [out.glb]'); process.exit(2); }
let m; try { m = Models.open(fs.readFileSync(from)); } catch (e) { console.error(from + ': ' + e.message); process.exit(1); }
if (!m.madeFingers) { console.log(from + (m.bones.arm.some((a) => a.fingers.length) ? ': its hands have finger bones already.' : ': no fingers found in the shape of its hands.')); process.exit(m.bones.arm.some((a) => a.fingers.length) ? 0 : 1); }
const out = to || from.replace(/\.glb$/i, '') + '_fingers.glb'; fs.writeFileSync(out, G.write(m.glb.json, m.glb.bin));
m.madeFingers.forEach((h) => console.log(h.side + ' hand: ' + h.fingers.join(', ') + ' (' + h.how + ')')); console.log('wrote ' + out);
