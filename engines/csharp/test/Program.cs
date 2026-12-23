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
            Event.Dismount, Event.Take, Event.Place, Event.Fall, Event.Bump, Event.Impact, Event.Splash, Event.Dart };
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
            var wants = new List<double[]>();
            double[] style = null, ladder = null; string mname = null; double life = 0; int seed = 0;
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
                    case "s": style = Nums(w, 1, 7); life = double.Parse(w[8], CultureInfo.InvariantCulture); seed = (int)double.Parse(w[9], CultureInfo.InvariantCulture); break;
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
            Body Make(string name)
            {
                var body = new Body(name, style);
                if (life != 0 || seed != 0) body.Life(life, seed);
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
                    if (!b.StepNumbers(inp, 1.0 / hz)) return (n, wrong + 1, worst, "step " + i + " failed");
                    b.Events(counts);
                    for (int e = 0; e < counts.Length; e++) tally[e] += counts[e];
                    if (i % every != every - 1) continue;
                    var want = wants[k];
                    bool same = (int)b.Mode == (int)want[want.Length - 1];
                    for (int t = 0; t < Tally.Length; t++) same &= tally[(int)Tally[t]] == (int)want[want.Length - 31 + t];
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
