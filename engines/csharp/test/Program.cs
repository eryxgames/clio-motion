// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
//
// Checks the C# binding (../ClioMotion.cs) against the JavaScript reference: every recorded run of spec/body is played
// through the C library from C#, and its skeleton, its events and the mode it is in must come out as recorded.
//
//     make -C c shared
//     LD_LIBRARY_PATH=c/build dotnet run --project engines/csharp/test -- spec          (PATH on Windows)
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;

namespace ClioMotion.Test
{
    static class Program
    {
        const double Tol = 1e-6;
        static readonly Event[] Tally = {
            Event.Fire, Event.Reload, Event.Loaded, Event.Throw, Event.Grab, Event.Putdown, Event.Punch, Event.Strike, Event.Land, Event.Jump,
            Event.Hit, Event.Drop, Event.Bite, Event.Pounce, Event.Pinch, Event.Sting, Event.Ink, Event.Grip, Event.Top, Event.Die, Event.Mount,
            Event.Dismount, Event.Take, Event.Place, Event.Fall, Event.Bump, Event.Impact, Event.Splash, Event.Dart, Event.Pump, Event.Met, Event.Scabbard, Event.Work };
        static int bad;

        static double[] Nums(string[] w, int from, int n = -1)
        {
            if (n < 0) n = w.Length - from;
            var v = new double[Math.Max(n, 0)];
            for (int i = 0; i < v.Length; i++) v[i] = from + i < w.Length ? double.Parse(w[from + i], CultureInfo.InvariantCulture) : 0;
            return v;
        }
        static string[] Words(string line) => line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);

        static void Check(bool ok, string what) { if (!ok) { bad++; Console.WriteLine("FAIL  " + what); } }

        // one recorded run: skeletons compared, how many wrong, the largest difference, what was wrong first
        static (int n, int wrong, double worst, string first) Replay(string path)
        {
            var lines = File.ReadAllLines(path);
            var head = Words(lines[0]);
            int hz = int.Parse(head[3]), steps = int.Parse(head[4]), every = int.Parse(head[5]);
            var g = Nums(Words(lines[1]), 1);
            int nw = (int)g[0];
            var waves = g.Skip(1).Take(4 * nw).ToArray();
            bool wall = g[1 + 4 * nw] != 0;
            var changes = new Dictionary<int, double[]>(); var mchanges = new Dictionary<int, double[]>();
            var more = new Dictionary<int, double[]>();
            var calls = new Dictionary<int, List<double[]>>(); var mcalls = new Dictionary<int, List<double[]>>();
            var wants = new List<double[]>(); double[] things = null, foeAt = null; string foe = null; var fchanges = new Dictionary<int, double[]>();      // what a blade can meet; one who fights him
            double[] style = null, ladder = null; string mname = null; double life = 0; int seed = 0; double[] ways = null, body_of = new double[3]; var own = new List<double[]>();
            foreach (var ln in lines.Skip(2))
            {
                var w = Words(ln);
                if (w.Length == 0) continue;
                switch (w[0])
                {
                    case "i": changes[int.Parse(w[1])] = Nums(w, 2, Body.InputCount); more[int.Parse(w[1])] = Nums(w, 2 + Body.InputCount); break;
                    case "j": mchanges[int.Parse(w[1])] = Nums(w, 2, Body.InputCount); break;
                    case "c": case "d":
                        var d = w[0] == "c" ? calls : mcalls; int at = int.Parse(w[1]);
                        if (!d.ContainsKey(at)) d[at] = new List<double[]>();
                        d[at].Add(Nums(w, 2)); break;
                    case "s": style = Nums(w, 1, 7); life = double.Parse(w[8], CultureInfo.InvariantCulture); seed = (int)double.Parse(w[9], CultureInfo.InvariantCulture); if (w.Length > 13) ways = Nums(w, 10, 4); break;
                    case "o": body_of = Nums(w, 1, 3); break;
                    case "h": own.Add(Nums(w, 1)); break;
                    case "n": var nv = Nums(w, 1); things = new double[10 * (int)nv[0]]; for (int q = 0; q < (int)nv[0]; q++) Array.Copy(nv, 1 + 9 * q, things, 10 * q, 9); break;
                    case "f": foe = w[1]; foeAt = Nums(w, 2, 3); break;
                    case "q": fchanges[int.Parse(w[1])] = Nums(w, 2); break;
                    case "m": mname = w[1]; break;
                    case "l": ladder = Nums(w, 1, 6); break;
                    case "p": wants.Add(Nums(w, 2)); break;
                }
            }
            var skel = new Dictionary<int, (string name, int nj, double[] nums)>();
            string spath = Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(Path.GetFullPath(path))), "skeleton", Path.GetFileName(path));
            foreach (var ln in File.ReadLines(spath))
            {
                var w = Words(ln);
                if (w.Length > 0 && w[0] == "k") skel[int.Parse(w[1])] = (w[2], int.Parse(w[3]), Nums(w, 4));
            }
            Body Make(string name, bool own_seed = true)
            {
                var body = new Body(name, style);
                if (life != 0 || seed != 0) body.Life(life, own_seed ? seed : 0);
                if (name == head[2] && ways != null)        // with 0.40: weight felt, easing, a manner, things of one's own
                {
                    if (ways[2] != 0) body.WalkLike((Manner)(int)ways[2], ways[3]);
                    body.Weight(ways[0], body_of[0], body_of[1], body_of[2]); if (ways[1] != 0) body.Ease(ways[1]);
                    foreach (var h in own) { body.Hold((Thing)(int)h[0], h.Skip(1).Take(26).ToArray()); body.Shoulder((Thing)(int)h[0], h[27], h[28], h[29], h[30]); if (h.Length > 32) { int nb = (int)h[31]; body.Barrels((Thing)(int)h[0], h.Skip(32).Take(3 * nb).ToArray(), (int)h[32 + 3 * nb]); } }
                }
                body.GroundWaves(waves, wall, wall ? g[2 + 4 * nw] : 0, wall ? g[3 + 4 * nw] : 0);
                if (g.Length > 11 + 4 * nw && g[6 + 4 * nw] != 0) body.GroundSteps(g[7 + 4 * nw], g[8 + 4 * nw], g[9 + 4 * nw], (int)g[10 + 4 * nw], g[11 + 4 * nw]);
                if (g.Length > 5 + 4 * nw && g[4 + 4 * nw] != 0) body.Water(g[5 + 4 * nw]);
                body.Reset();
                return body;
            }
            using (var b = Make(head[2]))
            using (var m = mname != null ? Make(mname) : null)
            {
                void Do(Body body, double[] c)
                {
                    int code = (int)c[0];
                    if (code == 10) b.Mount(m);
                    else if (code == 5) body.Call(5, ladder);
                    else body.Call(code, c.Skip(1).ToArray());
                }
                double[] zero = new double[Body.InputCount], inp = zero, minp = zero, extra = new double[0];
                var joints = new double[12 * Body.MaxJoints]; var moves = new double[16 * Body.MaxJoints];
                var counts = new int[Body.EventCount]; var tally = new int[Body.EventCount];
                int n = 0, wrong = 0, k = 0; double worst = 0; string first = null;
                Facing here = new Facing(), there = new Facing(); Body other = foe == null ? null : Make(foe, false); double[] fin = zero;
                if (other != null) other.Place(foeAt[0], foeAt[1], foeAt[2]);
                for (int i = 0; i < steps; i++)
                {
                    if (mcalls.TryGetValue(i, out var mc)) foreach (var c in mc) Do(m, c);
                    if (calls.TryGetValue(i, out var bc)) foreach (var c in bc) Do(b, c);
                    if (m != null) { if (mchanges.TryGetValue(i, out var mi)) minp = mi; m.StepNumbers(minp, 1.0 / hz); }
                    if (changes.TryGetValue(i, out var ni)) inp = ni;
                    if (more.TryGetValue(i, out var ne)) extra = ne;
                    if (extra.Length >= 10 && extra[0] != 0) b.Take(extra[1], extra[2], extra[3], (Item)(int)extra[5], (int)extra[4]);
                    if (extra.Length >= 10 && extra[6] != 0) b.Put(extra[7], extra[8], extra[9]);
                    if (extra.Length >= 12) { b.Dive(extra[10]); if (extra[11] != 0) b.Dart(); }
                    if (extra.Length >= 16) { if (extra[12] != 0) b.LookAt(extra[13], extra[14], extra[15]); else b.LookAnywhere(); }
                    if (extra.Length >= 18) { b.Low(extra[16]); b.Parcel(extra[17]); } if (extra.Length >= 20) b.Blows(extra[18], extra[19] != 0);
                    if (other != null)                       // the other one first
                    {
                        if (fchanges.TryGetValue(i, out var nf)) fin = nf;
                        there.Go(other, b, fin.Take(Body.InputCount).ToArray(), fin.Skip(Body.InputCount).ToArray(), things, 1.0 / hz); here.Struck(other);
                    }
                    if (!here.Go(b, other, inp, extra, things, 1.0 / hz)) return (n, wrong + 1, worst, "step " + i + " failed");
                    if (other != null) there.Struck(b);
                    b.Events(counts);
                    for (int e = 0; e < counts.Length; e++) tally[e] += counts[e];
                    if (i % every != every - 1) continue;
                    var want = wants[k];
                    bool same = (int)b.Mode == (int)want[want.Length - 1];
                    for (int t = 0; t < Tally.Length; t++) same &= tally[(int)Tally[t]] == (int)want[want.Length - 2 - Tally.Length + t];
                    if (!same) { wrong++; first = first ?? "sample " + k + ": events or mode"; }
                    if (skel.TryGetValue(k, out var sk))
                    {
                        n++;
                        int nj = b.Joints(joints), nm = b.Moves(moves);
                        if (b.Rig != sk.name || nj != sk.nj || nm != sk.nj) { wrong++; first = first ?? "sample " + k + ": rig " + b.Rig + " with " + nj + " joints, expected " + sk.name + " with " + sk.nj; }
                        else
                        {
                            double e = 0, sum = 0;
                            for (int j = 0; j < nj; j++)
                            {
                                int o = 12 * j;
                                double a = joints[o] + 0.7 * joints[o + 1] + 0.3 * joints[o + 2];
                                double c = 0.9 * joints[o + 3] + 0.5 * joints[o + 4] + 0.2 * joints[o + 5] + 0.4 * joints[o + 6] + joints[o + 7] + 0.6 * joints[o + 8]
                                         + 0.3 * joints[o + 9] + 0.8 * joints[o + 10] + 1.1 * joints[o + 11];
                                e = Math.Max(e, Math.Abs(a - sk.nums[2 * j]) / (1 + Math.Abs(sk.nums[2 * j])));
                                e = Math.Max(e, Math.Abs(c - sk.nums[2 * j + 1]) / (1 + Math.Abs(sk.nums[2 * j + 1])));
                                for (int q = 0; q < 16; q++) sum += moves[16 * j + q] * ((q % 4) + 1);
                            }
                            double last = sk.nums[sk.nums.Length - 1];
                            e = Math.Max(e, Math.Abs(sum / nj - last) / (1 + Math.Abs(last)));
                            if (!(e <= Tol)) { wrong++; first = first ?? "sample " + k + ": the skeleton is off by " + e.ToString("g3", CultureInfo.InvariantCulture); }
                            else worst = Math.Max(worst, e);
                        }
                    }
                    k++;
                }
                return (n, wrong, worst, first);
            }
        }

        // two who face each other: where the blow goes, what one sees coming, what his blade can meet, and what he was struck by
        sealed class Facing
        {
            double[] seen, blow; Rod on;
            public bool Go(Body me, Body him, double[] v, double[] x, double[] things, double dt)
            {
                if (x.Length < 38) return me.StepNumbers(v, dt);
                if (x[20] != 0) me.StrikeAt(x[21], x[22], x[23]); else me.StrikeAhead();
                if (x[24] == 2) { var c = new double[9]; if (him.Coming(c) > 0) seen = c; if (seen != null) me.Parry(seen); else me.StopParry(); }
                else { seen = null; if (x[24] != 0) me.Parry(new[] { x[25], x[26], x[27], x[28], x[29], x[30], x[31] * x[32], x[31] * x[33], x[31] * x[34] }, (Ward)(int)x[35]); else me.StopParry(); }
                if (x.Length > 38) me.HoldSword((Stance)(int)x[38]);
                if (x.Length > 57) { double[] Three(int at) => x[at] != 0 ? new[] { x[at + 1], x[at + 2], x[at + 3] } : null; if (x[39] == 2) me.Work(x[40], x[41], x[42], Three(43), x[47], x[52] != 0 ? x[53] : -1, Three(48), Three(54)); else if (x[39] == 1) me.Work(); else me.StopWork(); }
                if (x[37] == 2) me.Near(him); else me.Near(x[37] != 0 ? things : null);
                if (x[36] != 0) me.HitOn(v[8], v[9], v[10], x[36] == 1 ? Rod.Shield : x[36] == 2 ? Rod.Sword : Rod.None);
                if (blow != null) { v = (double[])v.Clone(); v[7] = 1; Array.Copy(blow, 0, v, 8, 3); me.HitOn(blow[0], blow[1], blow[2], on); blow = null; }
                return me.StepNumbers(v, dt);
            }
            public void Struck(Body by) { var m = new double[12]; if (by.Met(m) && m[2] == 1) { blow = new[] { 0.085 * m[10] * m[6], 0.085 * m[10] * m[7], 0.085 * m[10] * m[8] }; on = (Rod)(int)m[1]; } }
        }

        // a recorded fall, trip, slip or flight (spec/falls): where he is, his mode and his skeleton
        static (int n, int wrong, double worst, string first) Fall(string path)
        {
            var lines = File.ReadAllLines(path); var head = Words(lines[0]);
            int hz = int.Parse(head[3]), steps = int.Parse(head[4]), every = int.Parse(head[5]), at = 2, n = 0, wrong = 0; double worst = 0; string first = null;
            var g = Nums(Words(lines[1]), 1); int nw = (int)g[0];
            var things = new List<double>(); var wet = new List<double>(); double[] style = null, minds = null, bulk = null; bool hull = false; double life = 0; int seed = 0;
            for (; at < lines.Length && "shbtwn".Contains(lines[at][0]); at++)
            {
                var v = Nums(Words(lines[at]), 1);
                switch (lines[at][0]) { case 's': style = v.Take(7).ToArray(); life = v[7]; seed = (int)v[8]; break; case 'h': hull = true; break; case 'b': bulk = v; break; case 't': things.AddRange(v); break; case 'w': wet.AddRange(v); break; case 'n': minds = v; break; }
            }
            using (var b = new Body(head[2], style))
            {
                b.Life(life, seed);
                bool wall = g[1 + 4 * nw] != 0; b.GroundWaves(g.Skip(1).Take(4 * nw).ToArray(), wall, wall ? g[2 + 4 * nw] : 0, wall ? g[3 + 4 * nw] : 0);
                if (g.Length > 11 + 4 * nw && g[6 + 4 * nw] != 0) b.GroundSteps(g[7 + 4 * nw], g[8 + 4 * nw], g[9 + 4 * nw], (int)g[10 + 4 * nw], g[11 + 4 * nw]);
                b.Things(things.ToArray()); b.Slippery(wet.ToArray()); if (!hull) b.Surface(new double[0]);
                if (minds != null) b.Minds(minds[0], minds[1], minds[2], (Way)(int)minds[3], minds[4], minds[5] != 0);
                if (bulk != null) b.Build(bulk[0], bulk[1], bulk[2], bulk[3], bulk[4]);
                b.Reset(); var inp = new double[Body.InputCount]; var joints = new double[12 * Body.MaxJoints];
                for (int i = 0; i < steps; i++)
                {
                    for (; at < lines.Length && (lines[at][0] == 'c' || lines[at][0] == 'i') && int.Parse(Words(lines[at])[1]) == i; at++)
                    {
                        var w = Words(lines[at]);
                        if (w[0] == "i") { inp = Nums(w, 2, Body.InputCount); continue; }
                        var a = Nums(w, 3); double? to(int k) => a[k] != 0 ? a[k + 1] : (double?)null;
                        switch (int.Parse(w[2]))
                        {
                            case 20: b.Knock(a[0], a[1], a[2], (Where)(int)a[3], a[7], a[4] != 0, a[5], a[6], to(8), (Way)(int)a[10], a[11], a[12] != 0); break;
                            case 21: b.GetUp(to(0), (Way)(int)a[2], a[3], a[4] != 0); break;
                            case 22: b.Wear((Wings)(int)a[0], a[1]); break; case 23: b.TakeOffOnWings(); break; case 24: b.ComeDown(); break;
                        }
                    }
                    if (!b.StepNumbers(inp, 1.0 / hz)) return (n, wrong + 1, worst, "step " + i + " failed");
                    if (i % every != every - 1) continue;
                    var p = Nums(Words(lines[at++]), 2); int mode = b.Mode == Mode.Fallen ? 1 : b.Mode == Mode.Rising ? 2 : b.Mode == Mode.OnWings ? 3 : 0;
                    double e = Math.Max(Math.Max(Math.Abs(b.X - p[0]), Math.Abs(b.Z - p[1])), Math.Abs(b.RootHeight - p[4])); n++;
                    if (mode != (int)p[7]) { wrong++; first = first ?? "step " + i + ": mode " + b.Mode; }
                    if (at < lines.Length && lines[at][0] == 'k')
                    {
                        var w = Words(lines[at++]); var want = Nums(w, 3); int nj = b.Joints(joints);
                        if (b.Rig != w[1] || nj != int.Parse(w[2])) { wrong++; first = first ?? "step " + i + ": rig " + b.Rig; }
                        else for (int j = 0; j < nj; j++) { int o = 12 * j; e = Math.Max(e, Math.Abs(joints[o] + 0.7 * joints[o + 1] + 0.3 * joints[o + 2] - want[2 * j]) / (1 + Math.Abs(want[2 * j]))); }
                    }
                    if (!(e <= Tol)) { wrong++; first = first ?? "step " + i + ": off by " + e.ToString("g3", CultureInfo.InvariantCulture); } else worst = Math.Max(worst, e);
                }
            }
            return (n, wrong, worst, first);
        }

        static int Main(string[] argv)
        {
            string spec = argv.Length > 0 ? argv[0] : "spec";
            Console.WriteLine("CLIo Motion " + Body.Version + " under .NET " + Environment.Version);
            int runs = 0, samples = 0, wrongRuns = 0; double worst = 0;
            foreach (var path in Directory.GetFiles(Path.Combine(spec, "body"), "*.txt").OrderBy(p => p, StringComparer.Ordinal))
            {
                var r = Replay(path);
                runs++; samples += r.n; worst = Math.Max(worst, r.worst);
                if (r.wrong > 0) { wrongRuns++; Check(false, Path.GetFileNameWithoutExtension(path) + ": " + r.wrong + " wrong; " + r.first); }
            }
            Check(runs > 100, "the recorded runs were found (" + runs + " in " + spec + "/body)");

            int falls = 0, fsamples = 0; double fworst = 0;
            foreach (var path in Directory.GetFiles(Path.Combine(spec, "falls"), "*.txt").OrderBy(p => p, StringComparer.Ordinal))
            {
                var r = Fall(path); falls++; fsamples += r.n; fworst = Math.Max(fworst, r.worst);
                Check(r.wrong == 0, Path.GetFileNameWithoutExtension(path) + ": " + r.wrong + " wrong; " + r.first);
            }
            Check(falls > 10, "the recorded falls were found (" + falls + ")");
            Console.WriteLine(falls + " falls and flights from C#, " + fsamples + " samples, largest difference " + fworst.ToString("g3", CultureInfo.InvariantCulture));
            // a wing's corners in another frame are the same corners there
            using (var a = new Body("person"))
            {
                Check(a.Wear(Wings.Bat, 4) && !a.WingCounts(out _, out _), "wings are worn; their corners come with the first step"); a.Speed = 1; for (int i = 0; i < 40; i++) a.Step(1.0 / 60);
                a.WingCounts(out int nc, out int ni); var p = new float[3 * nc]; var n = new float[3 * nc]; var q = new float[3 * nc]; var ix = new int[ni]; var rgb = new float[3 * nc]; a.WingLook(ix, rgb);
                a.Wing(0, null, p, n); a.Wing(0, new double[] { 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 2, 3 }, q, n); double off = 0;
                for (int i = 0; i < nc; i++) off = Math.Max(off, Math.Abs(q[3 * i] - p[3 * i + 2] - 1) + Math.Abs(q[3 * i + 1] - p[3 * i + 1] - 2) + Math.Abs(q[3 * i + 2] - p[3 * i] - 3));
                Check(nc > 100 && ix.All(k => k >= 0 && k < nc) && rgb.All(c => c >= 0 && c <= 1) && off < 1e-5, "a wing of " + nc + " corners, in another frame the same (" + off + ")");
                var hap = new double[11 * 32]; Check(a.Knock(260, 0, 0, upAfter: -1) == Knocked.Falls && a.Knock(0, 0, 10) == Knocked.Not, "a tackle floors him, and a man who falls is not knocked down again");
                int thuds = 0; for (int i = 0; i < 200; i++) { a.Step(1.0 / 60); int k = a.Happened(hap); for (int j = 0; j < k; j++) if ((int)hap[11 * j] == (int)Event.Thud + 1 && hap[11 * j + 4] > 0) thuds++; }
                Check(thuds > 2 && a.Mode == Mode.Fallen, "and how hard each part met the ground is told (" + thuds + ")");
            }

            // the named inputs are the numbers; what is asked for once is asked once
            using (var a = new Body("soldier"))
            using (var b = new Body("soldier"))
            {
                var raw = new double[Body.InputCount]; var ja = new double[12 * Body.MaxJoints]; var jb = new double[12 * Body.MaxJoints]; double off = 0;
                raw[0] = 1.4; raw[24] = 1; raw[19] = 3; raw[20] = 8; raw[21] = 1.4; raw[22] = 2; raw[3] = 1; raw[4] = 0.3;
                a.Speed = 1.4; a.Armed = true; a.Aim(8, 1.4, 2); a.Heading = 0.3;
                for (int i = 0; i < 240; i++)
                {
                    if (i == 60) { a.Jump(); raw[6] = 1; }
                    a.Step(1.0 / 60); b.StepNumbers(raw, 1.0 / 60); raw[6] = 0;
                    int n = a.Joints(ja); b.Joints(jb);
                    for (int q = 0; q < 12 * n; q++) off = Math.Max(off, Math.Abs(ja[q] - jb[q]));
                }
                var ev = new int[Body.EventCount]; a.Events(ev);
                Check(off == 0 && ev[(int)Event.Jump] == 1 && ev[(int)Event.Land] > 0 && a.X > 3 && a.Mode == Mode.Ground,
                      "named inputs: the same as the numbers (off by " + off + "); asked once, one jump (" + ev[(int)Event.Jump] + ")");
            }

            // a tree felled: where to stand for it, the blows, and the axe on his shoulder afterwards
            using (var w = new Body("person"))
            {
                var at = new[] { 3.0, 0.8, -1.0 }; var into = new[] { 0.0, -0.35, -1.0 }; var place = new double[3]; var told = new double[15]; var spot = new double[9]; int hits = 0, swings = 0; double fast = 0, off = 0;
                double far = w.WorkFrom(Kit.Axe, at, into, place); w.Place(place[0], place[1], place[2]); w.Kit = Kit.Axe; w.Armed = true;
                bool none = !w.WorkSpot(spot); for (int i = 0; i < 120; i++) w.Step(1.0 / 60);
                bool some = w.WorkSpot(spot, true); w.Work(at[0], at[1], at[2], into);
                for (int i = 0; i < 600; i++)
                {
                    w.Step(1.0 / 60); if (!w.Worked(told)) continue;
                    if ((ToolWork)(int)told[0] == ToolWork.Swing) swings++; else { hits++; fast = Math.Max(fast, told[9]); off = Math.Max(off, Math.Abs(told[3] - 3) + Math.Abs(told[4] - 0.8) + Math.Abs(told[5] + 1)); }
                }
                w.StopWork(); w.HoldSword(Stance.OnShoulder); for (int i = 0; i < 180; i++) w.Step(1.0 / 60);
                Check(none && some && far > 0.3 && far < 1.5 && hits >= 3 && swings >= hits && fast > 7 && off < 1e-9 && !w.Worked(told) && told[1] == (int)Thing.Axe && w.WorkFrom(Kit.Sword, at, into, place) < 0,
                      "a tree is felled: " + hits + " blows in ten seconds, the axe at " + fast.ToString("f1", CultureInfo.InvariantCulture) + " m/s");
            }

            // the skeleton from the library alone: names, parents, the template, the solid parts
            using (var d = new Body("horse"))
            {
                d.Step(1.0 / 60);
                var jn = new double[12 * Body.MaxJoints]; var rs = new double[12 * Body.MaxJoints]; var cp = new double[9 * Body.MaxParts]; var mv = new double[16 * Body.MaxJoints];
                int n = d.Joints(jn), np = d.Capsules(cp), roots = 0; bool named = d.Rest(rs) == n && d.Moves(mv) == n && d.Capsules(null) == np; double off = 0;
                for (int j = 0; j < n; j++) { named &= d.JointName(j).Length > 0 && d.JointParent(j) < n; if (d.JointParent(j) < 0) roots++; }
                for (int q = 0; q < np; q++)            // a part's first end, moved by its joint's move, is on the joint or carried by it
                {
                    int j = (int)cp[9 * q]; named &= j >= 0 && j < n && cp[9 * q + 7] > 0;
                    double x = mv[16 * j] * cp[9 * q + 1] + mv[16 * j + 4] * cp[9 * q + 2] + mv[16 * j + 8] * cp[9 * q + 3] + mv[16 * j + 12];
                    if (q == 0) off = Math.Abs(x - (-jn[12 * j + 2]));
                }
                Check(named && roots >= 1 && np > 5 && d.JointName(n) == "" && off < 1e-4, "the skeleton from the library alone: " + n + " joints by name, " + np + " solid parts (first part off its joint by " + off.ToString("g2", CultureInfo.InvariantCulture) + ")");
            }

            // a ground given as a grid: a ramp of 1 in 10 is climbed
            using (var c = new Body("hyena"))
            {
                int nx = 60, nz = 9; var h = new double[nx * nz];
                for (int i = 0; i < nx; i++) for (int j = 0; j < nz; j++) h[j * nx + i] = 0.1 * (i * 0.5 - 2);
                c.GroundGrid(-2, -2, 0.5, nx, nz, h); c.Reset();
                double y0 = c.RootHeight; c.Speed = 2;
                for (int i = 0; i < 300; i++) c.Step(1.0 / 60);
                Check(Math.Abs((c.RootHeight - y0) - 0.1 * c.X) < 0.05 && c.X > 7, "a grid for ground: over " + c.X.ToString("f1", CultureInfo.InvariantCulture) + " m of a 1 in 10 ramp the body rose "
                      + (c.RootHeight - y0).ToString("f2", CultureInfo.InvariantCulture) + " m");
            }
            Console.WriteLine("C library under C#: " + runs + " replays, " + samples + " skeletons, " + wrongRuns + " replays wrong, largest difference "
                              + worst.ToString("g3", CultureInfo.InvariantCulture));
            Console.WriteLine(bad == 0 ? "csharp: all passed" : "csharp: FAILED " + bad);
            return bad == 0 ? 0 : 1;
        }
    }
}
