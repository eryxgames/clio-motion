// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
//
// Test scenes for Unity: the library drives bones through ClioMotionBody, and what Unity then has is measured.
//
//     menu CLIo Motion > Run the test scenes          the measurements go to the Console
//     Unity -batchmode -projectPath <project> -executeMethod ClioMotion.ClioMotionTests.Run -logFile -
//                                                     the same from a shell; exits with 1 if any is out
//     menu CLIo Motion > Make a scene to play         every character walking in a ring: press Play
//
// parade     every character, driven live: Unity's bones against the library's joints
// aim        a target going all the way round a soldier, up and down: the weapon against the line to the target
// ground     bodies cross hills given to the library as a grid: no part under the ground, the lowest on it
// colliders  the capsule colliders on the bones against where the pose has the solid parts
// falls      people pushed over from all sides: which way they go, no part in the ground, up again; a box to trip over
// blades     two with sword and shield, their objects turned any way: a blow is seen coming and stopped by the shield, or lands;
//            a katana drawn with a cut, met by a longsword, and put away
// tools      each tool at work, its object turned any way: where to stand, the blows, the head where it should land, a throw
// flight     a person on wings: off the ground, round and down again, the wings' corners where the library has them
using System;
using System.Collections.Generic;
using System.Globalization;
using UnityEditor;
using UnityEngine;

namespace ClioMotion
{
    public static class ClioMotionTests
    {
        const double Hz = 60.0;
        static readonly string[] Names = { "soldier", "mech", "quad", "hyena", "horse", "raptor", "spider", "scorpion", "mantis", "wasp", "dragon",
            "octopus", "person", "technician", "scientist", "hazmat", "woman", "gunner", "fish", "shark", "commando", "eel", "snake", "worm", "blob" };
        static int failed;

        static void Ok(bool cond, string text)
        {
            if (cond) Debug.Log("ok    " + text); else { failed++; Debug.LogError("FAIL  " + text); }
        }
        static string F(double v, string f) { return v.ToString(f, CultureInfo.InvariantCulture); }

        static ClioMotionBody Make(string character, Vector3 at, float yaw = 0f)
        {
            var go = new GameObject("CLIo " + character);
            var c = go.AddComponent<ClioMotionBody>();
            c.character = character; c.drive = false;
            c.Create();
            if (at != Vector3.zero || yaw != 0f) { c.Place(at, yaw); c.StepAndPose(1 / Hz); }
            return c;
        }
        static void Clear(IEnumerable<ClioMotionBody> list) { foreach (var c in list) if (c != null) UnityEngine.Object.DestroyImmediate(c.gameObject); }

        // how far Unity has each bone from the library's joint, at most (metres, in the body's own space)
        static float BonesOff(ClioMotionBody c)
        {
            float worst = 0;
            for (int j = 0; j < c.JointCount; j++)
            {
                var b = c.Bone(j);
                if (b == null) return 1f;
                worst = Mathf.Max(worst, Vector3.Distance(c.transform.InverseTransformPoint(b.position), c.JointPosition(j)));
            }
            return worst;
        }

        static void Parade()
        {
            var bodies = new List<ClioMotionBody>();
            for (int i = 0; i < Names.Length; i++)
            {
                try { bodies.Add(Make(Names[i], new Vector3((i % 9 - 4) * 3.2f, 0, -5f * (i / 9)))); }
                catch (Exception e) { Debug.LogError(Names[i] + ": " + e.Message); }
            }
            Ok(bodies.Count == Names.Length, "parade: all " + Names.Length + " characters were made (" + bodies.Count + ")");
            float worst = 0; string where = ""; var clock = System.Diagnostics.Stopwatch.StartNew();
            for (int f = 0; f < 150; f++)
            {
                foreach (var c in bodies) { c.Body.Speed = f > 16 ? 1.0 : 0.0; c.StepAndPose(1 / Hz); }
                if (f % 10 != 9) continue;
                foreach (var c in bodies) { float d = BonesOff(c); if (d > worst) { worst = d; where = c.character + ", step " + f; } }
            }
            double per = clock.Elapsed.TotalMilliseconds * 1000.0 / (150.0 * Math.Max(bodies.Count, 1));
            Ok(worst < 1e-3f, "parade: Unity's bones are where the library's joints are, within " + F(worst * 1000, "f3") + " mm (" + where + "); " + F(per, "f0") + " microseconds a body a step");
            string still = "";
            foreach (var c in bodies) if (c.Body.Velocity < 0.02) still += c.character + " ";
            Ok(still == "", "parade: every body is moving" + (still == "" ? "" : " (not: " + still + ")"));
            Clear(bodies);
        }

        static void Aim()
        {
            var c = Make("soldier", Vector3.zero);
            var weapon = c.Bone("Weapon");
            CapsuleCollider barrel = null;
            if (weapon != null)
                foreach (var part in c.PartColliders)             // the longest part the weapon's bone carries is the barrel's line
                {
                    var k = part as CapsuleCollider;
                    if (k != null && k.transform.parent == weapon && (barrel == null || k.height > barrel.height)) barrel = k;
                }
            if (barrel == null) { Ok(false, "aim: the soldier has no Weapon bone with a barrel (rig " + c.Body.Rig + ", " + c.JointCount + " joints, Weapon bone " + (weapon != null ? "there with " + weapon.GetComponentsInChildren<Collider>().Length + " colliders" : "missing") + ")"); Clear(new[] { c }); return; }
            var target = GameObject.CreatePrimitive(PrimitiveType.Sphere).transform;
            target.localScale = Vector3.one * 0.3f;
            c.Body.Armed = true;
            var track = new List<float>(); var shots = new List<float>(); var ev = new int[Body.EventCount];
            float last = 99, worstAfter = 0, off = 0, sign = 1; const float reach = 40f;
            for (int f = 1; f <= (int)(14 * Hz); f++)
            {
                float t = (float)(f / Hz), ang = 2 * Mathf.PI * t / 7f;
                Vector3 at = c.Position;
                target.position = c.transform.TransformPoint(new Vector3(at.x + 8 * Mathf.Sin(ang), 1.4f + 2.6f * Mathf.Sin(2 * Mathf.PI * t / 4.3f), at.z + 8 * Mathf.Cos(ang)));
                Vector3 tl = c.transform.InverseTransformPoint(target.position);
                float want = Mathf.Atan2(tl.x - at.x, tl.z - at.z) * Mathf.Rad2Deg, yaw = c.Yaw;
                c.AimAt(tl);
                if (Mathf.Abs(Mathf.DeltaAngle(yaw, want)) > reach) c.Body.Heading = ClioMotionBody.HeadingOf(want);      // the scene turns his feet
                else if (t > 7f) c.Body.Heading = ClioMotionBody.HeadingOf(yaw);
                else c.Body.Heading = null;
                if (t > 7f)                                   // walk along +z whatever way he faces, firing when on the target
                {
                    c.Body.Speed = 1.4;
                    c.Body.Dir = Mathf.DeltaAngle(yaw, 0f) * Mathf.Deg2Rad;
                    c.Body.Fire = last < 3f;
                }
                c.StepAndPose(1 / Hz);
                c.Body.Events(ev);
                Vector3 up = barrel.transform.up * sign, muzzle = barrel.transform.position + up * (barrel.height * 0.5f - barrel.radius);
                float e = Vector3.Angle(up, target.position - muzzle);
                if (f == (int)Hz && e > 90f) { sign = -1; e = 180f - e; }      // which end is the muzzle
                for (int k = 0; k < ev[(int)Event.Fire]; k++) shots.Add(last);   // where the barrel was as the round left
                last = e;
                if (t > 1f && t <= 7f) track.Add(e); else if (t > 7f) worstAfter = Mathf.Max(worstAfter, e);
                if (f % 20 == 0) off = Mathf.Max(off, BonesOff(c));
            }
            track.Sort(); shots.Sort();
            Ok(off < 1e-3f, "aim: bones on the library's joints within " + F(off * 1000, "f3") + " mm");
            Ok(track[(int)(track.Count * 0.9)] < 5f && track[track.Count - 1] < 8f, "aim: a target going all the way round at 51 degrees a second, up and down - the weapon is within "
               + F(track[track.Count / 2], "f1") + " degrees of it half the time, " + F(track[(int)(track.Count * 0.9)], "f1") + " for nine tenths, " + F(track[track.Count - 1], "f1") + " at worst");
            Ok(shots.Count > 20 && shots[shots.Count - 1] < 5f, "aim: walking one way and facing another he fires " + shots.Count + " rounds; as each leaves the barrel is within "
               + F(shots.Count > 0 ? shots[shots.Count - 1] : 0, "f1") + " degrees of the target at worst; the recoil then throws it up to " + F(worstAfter, "f0") + " degrees off");
            UnityEngine.Object.DestroyImmediate(target.gameObject);
            Clear(new[] { c });
        }

        static float Hill(float x, float z)
        {
            return 0.30f * Mathf.Sin(0.40f * z) * Mathf.Cos(0.35f * x) + 0.10f * Mathf.Sin(0.9f * z + 0.6f * x) + 0.03f * z;
        }

        static void Ground()
        {
            string[] names = { "soldier", "hyena", "horse", "raptor", "spider", "scorpion", "mech", "snake" };
            var bodies = new List<ClioMotionBody>(); var parts = new List<Collider[]>();
            for (int i = 0; i < names.Length; i++)
            {
                var c = Make(names[i], Vector3.zero);
                c.SetGround(Hill, new Vector3(-22f, 0f, -6f), 0.25f, 177, 281);
                c.Place(new Vector3((i - 3.5f) * 3f, 0f, 0f));
                c.StepAndPose(1 / Hz);
                bodies.Add(c); parts.Add(c.PartColliders);
            }
            var sink = new float[names.Length]; var lowMin = new float[names.Length]; var lowMax = new float[names.Length]; float off = 0;
            for (int i = 0; i < names.Length; i++) { lowMin[i] = 9; lowMax[i] = -9; }
            for (int f = 1; f <= (int)(8 * Hz); f++)
            {
                for (int i = 0; i < bodies.Count; i++)
                {
                    var c = bodies[i];
                    c.Body.Speed = f > 20 ? 1.2 : 0.0; c.Body.Steer = 0.2 * Math.Sin(f / 80.0);
                    c.StepAndPose(1 / Hz);
                    if (f % 10 != 0 || f <= 60) continue;
                    float low = 9;
                    foreach (var k in parts[i])                 // each solid part's two ends against the hills
                    {
                        if (k == null) continue;
                        var cap = k as CapsuleCollider; float r = cap != null ? cap.radius : ((SphereCollider)k).radius, half = cap != null ? cap.height * 0.5f - cap.radius : 0f;
                        for (int h = -1; h <= 1; h += 2)
                        {
                            Vector3 p = c.transform.InverseTransformPoint(k.transform.position + k.transform.up * (half * h));
                            float up = p.y - Hill(p.x, p.z);
                            sink[i] = Mathf.Max(sink[i], -up); low = Mathf.Min(low, up - r);
                        }
                    }
                    lowMin[i] = Mathf.Min(lowMin[i], low); lowMax[i] = Mathf.Max(lowMax[i], low);
                }
                if (f % 60 == 0) foreach (var c in bodies) off = Mathf.Max(off, BonesOff(c));
            }
            Ok(off < 1e-3f, "ground: bones on the library's joints within " + F(off * 1000, "f3") + " mm, on hills");
            for (int i = 0; i < bodies.Count; i++)
            {
                float went = bodies[i].Position.z;
                Ok(went > 2f, "ground: " + names[i] + " crossed " + F(went, "f1") + " m of hills");
                Ok(sink[i] < 0.04f, "ground: " + names[i] + " - the axis of its deepest part is " + F(Mathf.Max(sink[i], 0) * 1000, "f0") + " mm under the ground");
                Ok(lowMin[i] > -0.12f && lowMax[i] < 0.12f, "ground: " + names[i] + " - its lowest part's skin is between " + F(Mathf.Max(-lowMin[i], 0) * 1000, "f0") + " mm under and "
                   + F(Mathf.Max(lowMax[i], 0) * 1000, "f0") + " mm over the ground");
            }
            Clear(bodies);
        }

        static void Colliders()
        {
            var c = Make("person", Vector3.zero);
            var caps = new double[9 * Body.MaxParts]; int np = c.Body.Capsules(caps);
            var made = c.PartColliders; int there = 0;
            foreach (var k in made) if (k != null) there++;
            Ok(made.Length == np && there == np && np > 10, "colliders: a collider on a bone for each of the person's " + np + " solid parts (" + there + ")");
            float worst = 0;
            for (int f = 0; f < 90 && there == np; f++)
            {
                c.Body.Speed = f < 10 ? 0.0 : f < 50 ? 1.4 : 4.0; c.Body.Steer = f > 60 ? 0.5 : 0.0;
                c.StepAndPose(1 / Hz);
                for (int i = 0; i < np; i++)
                {
                    Matrix4x4 m = c.Move((int)caps[9 * i]);
                    Vector3 a = m.MultiplyPoint3x4(ClioMotionBody.FromGltf(caps[9 * i + 1], caps[9 * i + 2], caps[9 * i + 3])), b = m.MultiplyPoint3x4(ClioMotionBody.FromGltf(caps[9 * i + 4], caps[9 * i + 5], caps[9 * i + 6]));
                    var cap = made[i] as CapsuleCollider; float half = cap != null ? cap.height * 0.5f - cap.radius : 0f;
                    Vector3 p0 = c.transform.InverseTransformPoint(made[i].transform.position - made[i].transform.up * half), p1 = c.transform.InverseTransformPoint(made[i].transform.position + made[i].transform.up * half);
                    worst = Mathf.Max(worst, Mathf.Max(Vector3.Distance(p0, a), Vector3.Distance(p1, b)));
                }
            }
            Ok(worst < 2e-3f, "colliders: standing, walking, running and turning, Unity has each collider within " + F(worst * 1000, "f2") + " mm of where the pose has the part");
            Clear(new[] { c });
        }

        static void Blades()
        {
            var met = new Rod[2]; var off = new float[2]; float seen = 0, knocked = 0; Vector3 aim = Vector3.zero;
            for (int wards = 1; wards >= 0; wards--)
            {
                var a = Make("soldier", Vector3.zero); var b = Make("soldier", Vector3.zero); var turn = Quaternion.Euler(0, 40, 0);
                a.transform.SetPositionAndRotation(new Vector3(3, 1, -2), turn); b.transform.SetPositionAndRotation(a.transform.position + turn * new Vector3(0, 0, 1.62f), turn * Quaternion.Euler(0, 180, 0));
                a.Body.Armed = true; a.Body.Kit = Kit.Sword; b.Body.Kit = wards == 1 ? Kit.Sword : Kit.Hands; b.Body.Armed = wards == 1;
                for (int f = 0; f < 300; f++)
                {
                    aim = a.transform.position + turn * new Vector3(0, 1.62f, 1.62f);
                    if (f == 180) a.Strike(1, aim);
                    a.CanMeet(b); a.StepAndPose(1 / Hz); seen = Mathf.Max(seen, a.Coming);
                    if (wards == 1 && !b.Parry(a)) b.StopParry();
                    if (a.Met(out Rod what, out int who, out Vector3 at, out Vector3 push)) { met[wards] = what; off[wards] = Vector3.Distance(at, aim); b.Struck(what, push); }
                    Vector3 p = b.Position; b.StepAndPose(1 / Hz); knocked = Mathf.Max(knocked, Mathf.Abs(b.Position.z - p.z));
                }
                Clear(new[] { a, b });
            }
            Ok(met[1] == Rod.Shield && met[0] == Rod.Head && off[0] < 0.25f && off[1] < 0.8f && seen > 0.3f && seen < 0.8f && knocked > 1e-4f,
               "blades: a blow is seen " + F(seen, "f2") + " s before it lands; warded off it meets the " + met[1] + ", and otherwise the " + met[0] + ", " + F(off[0] * 100, "f0") + " cm from where it was aimed");
            // a katana out of its scabbard with a cut, a longsword in the way of the next one, and home again
            var k = Make("soldier", Vector3.zero); var l = Make("soldier", Vector3.zero); l.transform.SetPositionAndRotation(new Vector3(0, 0, 1.7f), Quaternion.Euler(0, 180, 0));
            k.Body.Kit = Kit.Katana; l.Body.Kit = Kit.Longsword; l.Body.Armed = true; l.Body.HoldSword(Stance.High); k.Body.Armed = false;
            var ways = new List<int>(); var counts = new double[11 * 16]; Rod by = Rod.None; float gap = 0, drawn = 0; bool cut = false; Vector3 mouth = Vector3.zero, end, back; float held = 0, most = 0;
            for (int f = 0; f < 800; f++)
            {
                if (f == 200) { k.Body.Armed = true; k.Body.Swing(Blow.Draw); }
                if (f == 420) k.Strike(Blow.Chop, new Vector3(0, 1.62f, 1.7f));
                if (f == 560) k.Body.Armed = false;
                if (f > 300 && f < 560) k.CanMeet(l); else k.CanMeet(null);
                k.StepAndPose(1 / Hz); if (f > 300 && !l.Parry(k)) l.StopParry();
                if (k.Met(out Rod what, out int who, out Vector3 at, out Vector3 push)) { by = what; l.Struck(what, push); }
                int many = k.Body.Happened(counts); for (int e = 0; e < many; e++) { if ((int)counts[11 * e] - 1 == (int)Event.Scabbard) ways.Add((int)counts[11 * e + 6]); if ((int)counts[11 * e] - 1 == (int)Event.Strike && ways.Count == 2) cut = true; }
                if (k.Scabbard(out mouth, out end, out back, out held)) { gap = Mathf.Max(gap, Mathf.Abs(Vector3.Distance(mouth, end) - 0.77f)); most = Mathf.Max(most, held); }
                drawn = Mathf.Max(drawn, (float)k.Body.Drawn); l.StepAndPose(1 / Hz);
            }
            Ok(cut && by == Rod.Sword && ways.Count == 4 && ways[0] == 0 && ways[1] == 1 && ways[2] == 2 && ways[3] == 3 && drawn == 1f && k.Body.Drawn == 0 && gap < 1e-4f && most > 0.99f && mouth.y > 0.8f && k.Body.ReachOf(Kit.Longsword) > k.Body.ReachOf(Kit.Katana),
               "blades: a katana is drawn with a cut (" + cut + "), its next blow meets the longsword's " + by + ", and it goes home: " + string.Join(" ", ways) + ", drawn " + F(drawn, "f2") + ", then " + F((float)k.Body.Drawn, "f2"));
            Clear(new[] { k, l });
        }

        static void Tools()
        {
            var kits = new[] { Kit.Hammer, Kit.Axe, Kit.Pickaxe, Kit.Shovel }; var at = new[] { new Vector3(0.4f, 1.02f, 2), new Vector3(-1, 0.8f, 3), new Vector3(0, 0.1f, 1.5f), new Vector3(0.3f, 0, 1.4f) };
            var into = new[] { Vector3.down, new Vector3(-1, -0.35f, 0), new Vector3(0, -1, 0.3f), new Vector3(0, -0.9f, 0.42f) }; string text = ""; bool good = true;
            for (int i = 0; i < 4; i++)
            {
                var b = Make(i % 2 == 0 ? "soldier" : "person", Vector3.zero); b.transform.SetPositionAndRotation(new Vector3(2, 0.5f, -1), Quaternion.Euler(0, 60 * i, 0));
                Vector3 to = b.transform.TransformPoint(new Vector3(-1.6f, 0, 0.3f)), p = b.transform.TransformPoint(at[i]), way = b.transform.TransformDirection(into[i]); int hits = 0, last = 0; float off = 0, fast = 0;
                good &= b.StandFor(kits[i], p, way, out Vector3 stand, out float yaw); b.Place(b.transform.InverseTransformPoint(stand), yaw); b.Body.Armed = true; b.Body.Kit = kits[i];
                for (int f = 0; f < 600; f++)
                {
                    if (f == 120) b.WorkAt(p, way, 0, -1, null, to); b.StepAndPose(1 / Hz);
                    if (!b.Worked(out ToolWork what, out Vector3 where, out Vector3 v, out float speed, out float mass)) continue;
                    if (what == ToolWork.Hit || what == ToolWork.Dig) { off = Mathf.Max(off, Vector3.Distance(where, p)); fast = Mathf.Max(fast, speed); if (what == ToolWork.Hit) hits++; }
                    if (what == ToolWork.Throw) { hits++; good &= last == (int)ToolWork.Lift && v.y > 0 && v.x * (to - where).x + v.z * (to - where).z > 0; }
                    last = (int)what;
                }
                good &= hits >= (i == 0 ? 10 : i == 3 ? 1 : 3) && off < 1e-3f && (i == 3 || fast > 3); text += (i > 0 ? ", " : "") + kits[i] + " " + hits + " times (" + F(fast, "f1") + " m/s)";
                Clear(new[] { b });
            }
            Ok(good, "tools: in eight seconds " + text);
        }

        static void Falls()
        {
            var bodies = new List<ClioMotionBody>(); int went = 0, up = 0; float sink = 0, off = 0; string deep = ""; const int N = 8;
            for (int i = 0; i < N; i++) { var c = Make(i % 2 == 0 ? "person" : "soldier", new Vector3(4f * (i - 3.5f), 0, 0)); c.getUpAfter = 0.5f; bodies.Add(c); }
            var from = new Vector3[N]; var push = new Vector3[N];
            for (int f = 0; f < (int)(12 * Hz); f++)
                for (int i = 0; i < N; i++)
                {
                    var c = bodies[i]; float a = 2 * Mathf.PI * i / N;
                    if (f == 60) { from[i] = c.Position; push[i] = new Vector3(300 * Mathf.Sin(a), 0, 300 * Mathf.Cos(a)); if (c.Knock(push[i]) != Knocked.Falls) sink = 9; }
                    c.StepAndPose(1 / Hz);
                    if (f == 60 + 110) { Vector3 d = c.Position - from[i]; if (d.x * push[i].x + d.z * push[i].z > 0) went++; }
                    if (f % 10 != 0) continue;
                    off = Mathf.Max(off, BonesOff(c));
                    foreach (var k in c.PartColliders)
                    {
                        var cap = k as CapsuleCollider; if (cap == null) continue;
                        for (int h = -1; h <= 1; h += 2) { float d = -c.transform.InverseTransformPoint(k.transform.position + k.transform.up * ((cap.height * 0.5f - cap.radius) * h)).y; if (d > sink) { sink = d; deep = c.character + "'s " + k.transform.parent.name + " at " + F(f / Hz, "f1") + " s"; } }
                    }
                }
            foreach (var c in bodies) if (c.Body.Mode == Mode.Ground) up++;
            Ok(off < 1e-3f, "falls: bones on the library's joints within " + F(off * 1000, "f3") + " mm, lying down too");
            Ok(went == N, "falls: " + went + " of " + N + " go down the way they were pushed");
            Ok(sink < 0.03f, "falls: the axis of the deepest part is " + F(sink * 1000, "f0") + " mm under the ground (" + deep + ")");
            Ok(up == N, "falls: " + up + " of " + N + " are on their feet again");
            Clear(bodies);
            var w = Make("person", Vector3.zero); var go = new GameObject("box"); var box = go.AddComponent<BoxCollider>(); box.size = new Vector3(1.6f, 0.2f, 0.2f); go.transform.position = new Vector3(0, 0.1f, 3f);
            w.SetThings(new[] { box }); w.Body.Minds(0, 1, 0.5); var ev = new int[Body.EventCount]; int trips = 0; w.Body.Speed = 3;
            for (int f = 0; f < (int)(4 * Hz); f++) { w.StepAndPose(1 / Hz); w.Body.Events(ev); trips += ev[(int)Event.Trip]; }
            Ok(trips > 0, "falls: over a box he does not see he trips"); UnityEngine.Object.DestroyImmediate(go); Clear(new[] { w });
        }

        static void Flight()
        {
            var c = Make("person", Vector3.zero); c.wings = Wings.Feathers; c.Create();
            float top = 0, off = 0; c.StepAndPose(1 / Hz);
            Ok(c.TakeOff(), "flight: he takes off"); c.Body.Speed = 5; c.Body.Height = 2.5;
            for (int f = 0; f < (int)(8 * Hz); f++)
            {
                c.Body.Steer = f > 200 ? 0.6 : 0; c.StepAndPose(1 / Hz); top = Mathf.Max(top, c.Position.y);
                if (f % 20 != 0) continue;
                off = Mathf.Max(off, BonesOff(c)); var m = c.Sail(1); if (m == null) { off = 9; continue; }
                c.Body.WingCounts(out int nc, out _); var p = new float[3 * nc]; c.Body.Wing(1, null, p, null);
                for (int k = 0; k < nc; k += 7) off = Mathf.Max(off, Vector3.Distance(m.vertices[k], ClioMotionBody.FromLibrary(p[3 * k], p[3 * k + 1], p[3 * k + 2])));
            }
            Ok(top > 2f, "flight: he is " + F(top, "f1") + " m up"); Ok(off < 1e-3f, "flight: bones and wings are where the library has them, within " + F(off * 1000, "f3") + " mm");
            c.Land(); c.Body.Speed = 1; c.Body.Steer = 0; for (int f = 0; f < (int)(8 * Hz); f++) c.StepAndPose(1 / Hz);
            Ok(c.Body.Mode == Mode.Ground, "flight: and walks on"); Clear(new[] { c });
        }

        [MenuItem("CLIo Motion/Run the test scenes")]
        public static void Run()
        {
            failed = 0;
            Debug.Log("Unity " + Application.unityVersion + ", CLIo Motion " + Body.Version);
            foreach (Action scene in new Action[] { Parade, Aim, Ground, Colliders, Falls, Blades, Tools, Flight })
            {
                try { scene(); }
                catch (Exception e) { failed++; Debug.LogError("FAIL  " + scene.Method.Name + " stopped: " + e); }
            }
            if (failed == 0) Debug.Log("scenes: all passed"); else Debug.LogError("scenes: FAILED " + failed);
            if (Application.isBatchMode) EditorApplication.Exit(failed == 0 ? 0 : 1);
        }

        [MenuItem("CLIo Motion/Make a scene to play")]
        public static void MakeScene()
        {
            var ring = new GameObject("CLIo Motion parade");
            for (int i = 0; i < Names.Length; i++)
            {
                var go = new GameObject("CLIo " + Names[i]);
                go.transform.SetParent(ring.transform, false);
                go.transform.localPosition = new Vector3((i % 5 - 2) * 9f, 0, (i / 5) * 9f);
                var c = go.AddComponent<ClioMotionBody>();
                c.character = Names[i]; c.speed = 1.2f; c.steer = 0.25f;
                c.Create();
            }
            var floor = GameObject.CreatePrimitive(PrimitiveType.Plane);
            floor.name = "CLIo Motion floor"; floor.transform.localScale = new Vector3(12, 1, 12); floor.transform.position = new Vector3(0, 0, 18);
            Debug.Log("CLIo Motion: " + Names.Length + " bodies made. Press Play; move the camera to look at them.");
        }
    }
}
