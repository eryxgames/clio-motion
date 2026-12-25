// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
//
// CLIo Motion in Unity: a body of the library and the bones that show it.
//
// The library's world is this object's own space: move, turn or parent the object and the whole motion goes with it.
// In that space Unity's x is the body's right, y is up and z is forward (the library has x forward and z to the
// right; a model of templates/3d brought in by glTFast lands the same way round).
//
// With no model below it the component builds a stand-in from the library alone: a bone for every joint and a
// capsule for every solid part, each with a collider (for cloth, hits and pushes).  With a model built on the rig
// (bones named as in templates/3d) below it, set buildStandIn to false: the bones are found by name.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace ClioMotion
{
    [DisallowMultipleComponent]
    [AddComponentMenu("CLIo Motion/Body")]
    public class ClioMotionBody : MonoBehaviour
    {
        [Tooltip("soldier, horse, spider, dragon, fish, snake, blob, ...")]
        public string character = "soldier";
        [Tooltip("Make bones and capsules from the library. Off: use the model below this object, by bone names.")]
        public bool buildStandIn = true;
        [Tooltip("Step every frame from the fields below. Off: call Body's inputs and StepAndPose yourself.")]
        public bool drive = true;
        public float speed;
        [Range(-1f, 1f)] public float steer;
        public bool armed;
        public bool fire;
        [Tooltip("Aimed at (and looked at) when set.")]
        public Transform target;
        [Tooltip("People: how alive. 0: every stride the same. 1: steps that differ, looking about, weight from leg to leg.")]
        [Range(0f, 1f)] public float life = 1f;
        [Tooltip("People: whose ways of moving. 0: a different person for every object.")]
        public int person;
        [Tooltip("People: how they go about walking.")]
        public Manner walksLike = Manner.Anybody;
        [Tooltip("How much of that. 0.5: half way from the average person.")]
        [Range(0f, 1.5f)] public float howMuch = 1f;
        [Tooltip("People: how much of what they carry is felt: how they stand under it, how fast they aim and walk.")]
        [Range(0f, 1f)] public float weightFelt = 1f;
        [Tooltip("People: what they weigh, in kg. 0: 75.")]
        public float bodyMass;
        [Tooltip("People: a pack on the back and armour on the body, in kg.")]
        public float pack, armour;
        [Tooltip("How far the muzzle points down while there is nothing to aim at.")]
        [Range(0f, 1f)] public float muzzleDown;
        [Tooltip("Takes the breaks out of the movement (an offset that wears off; nothing comes late). 0: as it is worked out.")]
        [Range(0f, 1f)] public float smoothing = 1f;
        [Tooltip("People: looked at, without aiming at it, when set.")]
        public Transform lookAt;
        [Tooltip("Turn the feet when the target is further than this off the facing (degrees). 0: never.")]
        public float turnToTargetPast = 40f;
        [Tooltip("People: boxes that lie about and can be tripped over (upright ones; read when the body is made and by SetThings).")]
        public BoxCollider[] things;
        [Tooltip("People: how often they see what lies there, and how careful they are where it is slippery. 0: never.")]
        [Range(0f, 1f)] public float heed = 0.5f;
        [Tooltip("People: how well they catch themselves. 1: as people do.")]
        public float steady = 1f;
        [Tooltip("People: up again after lying still for so many seconds. Below 0: they stay down.")]
        public float getUpAfter = 1.2f;
        [Tooltip("People (and the dragon, in place of its own): a pair of wings. TakeOff() and Land() fly them.")]
        public Wings wings = Wings.None;
        [Tooltip("Tip to tip, in metres. 0: as fits the body.")]
        public float wingSpan;
        [Tooltip("In the air: metres above the ground.")]
        public float height = 2f;
        [Tooltip("For the wings: one that shows vertex colours. None: one is looked for.")]
        public Material wingMaterial;

        public Body Body { get; private set; }
        public int JointCount { get; private set; }
        /// <summary>The collider of each solid part, in the order Body.Capsules lists the parts (null where its bone is missing).</summary>
        public Collider[] PartColliders { get; private set; } = new Collider[0];

        const string StandInName = "CLIo Motion stand-in";
        Transform[] bones = new Transform[0];
        Matrix4x4[] rest = new Matrix4x4[0];
        int[] order = new int[0];
        string mappedRig;
        readonly double[] moves = new double[16 * Body.MaxJoints];
        readonly double[] joints = new double[12 * Body.MaxJoints];

        // ---- axes
        /// <summary>A point of the library's world in this object's space.</summary>
        public static Vector3 FromLibrary(double x, double y, double z) { return new Vector3((float)z, (float)y, (float)x); }
        /// <summary>A point given in glTF's axes (what Capsules and Moves use) in this object's space.</summary>
        public static Vector3 FromGltf(double x, double y, double z) { return new Vector3(-(float)x, (float)y, (float)z); }
        /// <summary>A turn about Unity's up axis, in degrees clockwise from above, as the library's heading.</summary>
        public static double HeadingOf(float yawDegrees) { return yawDegrees * Mathf.Deg2Rad; }

        /// <summary>Joint j's move, glTF's axes turned to Unity's: now = move * rest.</summary>
        public Matrix4x4 Move(int j)
        {
            var m = new Matrix4x4();
            for (int c = 0; c < 4; c++)
                for (int r = 0; r < 4; r++)
                    m[r, c] = (float)moves[16 * j + 4 * c + r] * ((r == 0) != (c == 0) ? -1f : 1f);
            return m;
        }

        void Awake() { if (Body == null) Create(); }
        void OnDestroy() { if (Body != null) { Body.Dispose(); Body = null; } }

        /// <summary>Makes the library's body and maps (or builds) the bones. Call again after changing character.</summary>
        public void Create()
        {
            if (Body != null) Body.Dispose();
            Body = new Body(character);
            Body.Life(life, Person);
            Ways();
            if (things != null && things.Length > 0) SetThings(things);
            Body.Minds(heed, steady, getUpAfter);
            Wear();
            Body.Step(1.0 / 60);
            Map();
        }

        void Ways()
        {
            Body.WalkLike(walksLike, howMuch); Body.Weight(weightFelt, bodyMass, pack, armour); Body.Low(muzzleDown); Body.Ease(smoothing);
        }

        /// <summary>The number that says whose ways of moving these are: person, or this object's own.</summary>
        public int Person { get { return person != 0 ? person : (GetHashCode() & 0x7fffffff) | 1; } }

        void Map()
        {
            int n = Body.Joints(joints);
            JointCount = Math.Max(n, 0);
            mappedRig = Body.Rig;
            bones = new Transform[JointCount]; rest = new Matrix4x4[JointCount];
            var old = transform.Find(StandInName);
            if (old != null) { if (Application.isPlaying) Destroy(old.gameObject); else DestroyImmediate(old.gameObject); }
            if (buildStandIn) BuildStandIn();
            else
            {
                var all = new Dictionary<string, Transform>();
                foreach (var t in GetComponentsInChildren<Transform>(true)) if (!all.ContainsKey(t.name)) all[t.name] = t;
                for (int j = 0; j < JointCount; j++)
                {
                    all.TryGetValue(Body.JointName(j), out bones[j]);
                    if (bones[j] != null) rest[j] = transform.worldToLocalMatrix * bones[j].localToWorldMatrix;
                }
            }
            // parents before children: a bone set in the world moves whatever hangs from it
            var depth = new int[JointCount]; order = new int[JointCount];
            for (int j = 0; j < JointCount; j++) { order[j] = j; for (var t = bones[j]; t != null && t != transform; t = t.parent) depth[j]++; }
            Array.Sort(order, (a, b) => depth[a].CompareTo(depth[b]));
            Pose();
        }

        void BuildStandIn()
        {
            var root = new GameObject(StandInName).transform;
            root.SetParent(transform, false);
            var r12 = new double[12 * Body.MaxJoints];
            Body.Rest(r12);
            for (int j = 0; j < JointCount; j++)
            {
                var b = new GameObject(Body.JointName(j)).transform;
                b.SetParent(root, false);
                b.localPosition = FromLibrary(r12[12 * j], r12[12 * j + 1], r12[12 * j + 2]);
                bones[j] = b;
                rest[j] = Matrix4x4.Translate(b.localPosition);
            }
            AddCapsules(true);
        }

        /// <summary>A capsule collider on its bone for every solid part of the rig (and, if asked, something to
        /// see). For a model of your own: colliders for Unity's Cloth, for hits, for being pushed.</summary>
        public Collider[] AddCapsules(bool visible)
        {
            var caps = new double[9 * Body.MaxParts];
            int np = Math.Max(Body.Capsules(caps), 0);
            var made = new Collider[np];
            var block = new MaterialPropertyBlock();
            for (int i = 0; i < np; i++)
            {
                int j = (int)caps[9 * i];
                if (j < 0 || j >= JointCount || bones[j] == null) continue;
                Vector3 a = FromGltf(caps[9 * i + 1], caps[9 * i + 2], caps[9 * i + 3]), b = FromGltf(caps[9 * i + 4], caps[9 * i + 5], caps[9 * i + 6]);
                float r = (float)caps[9 * i + 7], len = Vector3.Distance(a, b);
                var inv = rest[j].inverse;                       // the template pose, in the bone's own space
                var go = new GameObject("part " + i);
                go.transform.SetParent(bones[j], false);
                go.transform.localPosition = inv.MultiplyPoint3x4((a + b) * 0.5f);
                go.transform.localRotation = inv.rotation * (len > 1e-6f ? Quaternion.FromToRotation(Vector3.up, (b - a) / len) : Quaternion.identity);
                if (len > 1e-6f) { var c = go.AddComponent<CapsuleCollider>(); c.direction = 1; c.radius = r; c.height = len + 2 * r; made[i] = c; }
                else { var s = go.AddComponent<SphereCollider>(); s.radius = r; made[i] = s; }
                if (!visible) continue;
                var look = GameObject.CreatePrimitive(len > 1e-6f ? PrimitiveType.Capsule : PrimitiveType.Sphere);
                var own = look.GetComponent<Collider>();
                if (own != null) { if (Application.isPlaying) Destroy(own); else DestroyImmediate(own); }
                look.name = "look";
                look.transform.SetParent(go.transform, false);
                look.transform.localScale = len > 1e-6f ? new Vector3(2 * r, (len + 2 * r) * 0.5f, 2 * r) : Vector3.one * (2 * r);
                int rgb = (int)caps[9 * i + 8];
                var color = new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f);
                block.SetColor("_BaseColor", color); block.SetColor("_Color", color);
                look.GetComponent<Renderer>().SetPropertyBlock(block);
            }
            PartColliders = made;
            return made;
        }

        // ---- the ground
        /// <summary>The ground as heights sampled on a grid in this object's space: from (corner.x, corner.z), cell
        /// apart, countX by countZ points. The body is stood on it again at its origin.</summary>
        public void SetGround(Func<float, float, float> heightAt, Vector3 corner, float cell, int countX, int countZ)
        {
            var h = new double[countX * countZ];                 // the library: i along its x (Unity's z), j along its z (Unity's x)
            for (int j = 0; j < countX; j++)
                for (int i = 0; i < countZ; i++)
                    h[j * countZ + i] = heightAt(corner.x + cell * j, corner.z + cell * i);
            Body.GroundGrid(corner.z, corner.x, cell, countZ, countX, h);
            Body.Reset();
        }

        /// <summary>The ground from a Unity terrain, sampled every `cell` metres over its whole size.</summary>
        public void SetGround(Terrain terrain, float cell = 0.5f)
        {
            Vector3 size = terrain.terrainData.size, origin = terrain.transform.position;
            Vector3 corner = transform.InverseTransformPoint(origin);
            float floor = origin.y - transform.position.y;       // (this object upright and unscaled)
            SetGround((x, z) => terrain.SampleHeight(transform.TransformPoint(new Vector3(x, 0, z))) + floor,
                      corner, cell, Mathf.FloorToInt(size.x / cell) + 1, Mathf.FloorToInt(size.z / cell) + 1);
        }

        /// <summary>Stands the body at a place of this object's space, facing yawDegrees (clockwise from above, 0: +z).</summary>
        public void Place(Vector3 at, float yawDegrees = 0f) { Body.Place(at.z, at.x, HeadingOf(yawDegrees)); }

        /// <summary>Where the body is in this object's space (its root), and the way it faces in degrees.</summary>
        public Vector3 Position { get { return FromLibrary(Body.X, Body.RootHeight, Body.Z); } }
        /// <summary>Where the shots of the i-th thing in the hands come out, in the scene: the ends of the barrels the last one went through, or of all.</summary>
        public Vector3[] Muzzles(int i = 0, bool all = false)
        {
            var v = new double[24]; var at = new Vector3[Body.Muzzles(i, all, v)];
            for (int k = 0; k < at.Length; k++) at[k] = FromLibrary(v[3 * k], v[3 * k + 1], v[3 * k + 2]);
            return at;
        }

        // ---- two who fight (their objects anywhere in the scene, upright)
        /// <summary>A blow with the blade at a point of the scene.</summary>
        public void Strike(int kind, Vector3 at) { Vector3 p = transform.InverseTransformPoint(at); Body.StrikeAt(p.z, p.y, p.x); Body.Swing(kind); }
        public void Strike(Blow kind, Vector3 at) { Strike((int)kind, at); }
        /// <summary>What his blade is drawn from, in the scene: its mouth, its end, the side the blade's back is on, how much the left hand has it. False: there is none.
        /// (A model on the rig has it as the bone Scabbard.)</summary>
        public bool Scabbard(out Vector3 mouth, out Vector3 end, out Vector3 back, out float held)
        {
            var v = new double[14]; bool any = Body.Scabbard(v);
            mouth = transform.TransformPoint(FromLibrary(v[1], v[2], v[3])); end = transform.TransformPoint(FromLibrary(v[10], v[11], v[12]));
            back = transform.TransformDirection(FromLibrary(v[7], v[8], v[9])); held = (float)v[13];
            return any;
        }
        // ---- work with tools (their places in the scene)
        /// <summary>He works at that point of the scene with the tool in his hands (Body.Kit = Kit.Hammer, Axe, Pickaxe or Shovel) until StopWork, as long as he stands.
        /// into: which way the tool goes into it (down if not given); rate: blows in a second (0: as people do); deep: how deep it goes in (m; below 0: as it does); hold: where
        /// his other hand holds what the hammer hits; to: where he throws what he digs up. Body.Work(): at something before him.</summary>
        public void WorkAt(Vector3 at, Vector3? into = null, float rate = 0, float deep = -1, Vector3? hold = null, Vector3? to = null)
        {
            Vector3 p = transform.InverseTransformPoint(at);
            Body.Work(p.z, p.y, p.x, into == null ? null : Three(transform.InverseTransformDirection(into.Value)), rate, deep, hold == null ? null : Three(transform.InverseTransformPoint(hold.Value)), to == null ? null : Three(transform.InverseTransformPoint(to.Value)));
        }
        public void StopWork() { Body.StopWork(); }
        /// <summary>Where to stand for that, in the scene, and which way to face (degrees, in this object's space); place him there with
        /// Place(transform.InverseTransformPoint(stand), yaw). ground: how high the floor is there, in this object's space. False: that is no tool.</summary>
        public bool StandFor(Kit tool, Vector3 at, Vector3 into, out Vector3 stand, out float yawDegrees, float ground = 0)
        {
            var v = new double[3]; bool any = Body.WorkFrom(tool, Three(transform.InverseTransformPoint(at)), Three(transform.InverseTransformDirection(into)), v, -1, 0, ground) >= 0;
            stand = transform.TransformPoint(FromLibrary(v[0], ground, v[1])); yawDegrees = (float)v[2] * Mathf.Rad2Deg;
            return any;
        }
        /// <summary>What the tool did in the last step, in the scene: at what place, which way it goes (what is thrown: how fast), how fast the tool is (m/s) and what weighs that
        /// much (kg): for sounds, chips and damage. False: nothing to tell.</summary>
        public bool Worked(out ToolWork what, out Vector3 at, out Vector3 way, out float speed, out float mass)
        {
            var v = new double[15]; bool any = Body.Worked(v);
            what = (ToolWork)(int)v[0]; at = transform.TransformPoint(FromLibrary(v[3], v[4], v[5])); way = transform.TransformDirection(FromLibrary(v[6], v[7], v[8])); speed = (float)v[9]; mass = (float)v[10];
            return any;
        }
        static double[] Three(Vector3 p) { return new double[] { p.z, p.y, p.x }; }
        /// <summary>His blade can meet the other one: call it before every step (LateUpdate steps him). null: nobody.</summary>
        public void CanMeet(ClioMotionBody other, int who = 1)
        {
            if (other == null) { Body.Near((double[])null); return; }
            int n = other.Body.Shapes(who, rods);
            var near = new double[10 * n];
            for (int i = 0; i < n; i++)
            {
                for (int e = 0; e < 6; e += 3) Put(near, 10 * i + e, transform.InverseTransformPoint(other.transform.TransformPoint(FromLibrary(rods[10 * i + e], rods[10 * i + e + 1], rods[10 * i + e + 2]))));
                for (int e = 6; e < 10; e++) near[10 * i + e] = rods[10 * i + e];
            }
            Body.Near(near);
        }
        /// <summary>In how many seconds his blow lands that is on its way; 0: there is none.</summary>
        public float Coming { get { return (float)Body.Coming(comes); } }
        /// <summary>Ward off the other one's blow that is on its way. Call it in every frame for as long as he should; false once there is none any more
        /// (he goes on warding where the last one came until StopParry).</summary>
        public bool Parry(ClioMotionBody other, Ward by = Ward.AsItComes)
        {
            if (!(other.Body.Coming(comes) > 0)) return false;
            for (int e = 0; e < 9; e += 3)
            {
                Vector3 v = FromLibrary(comes[e], comes[e + 1], comes[e + 2]);
                Put(comes, e, e == 0 ? transform.InverseTransformPoint(other.transform.TransformPoint(v)) : transform.InverseTransformDirection(other.transform.TransformDirection(v)));
            }
            Body.Parry(comes, by);
            return true;
        }
        public void StopParry() { Body.StopParry(); }
        /// <summary>What the blade met in the last step, in the scene; push: its push there, in newton-seconds. The other one takes it with Struck.</summary>
        public bool Met(out Rod what, out int who, out Vector3 at, out Vector3 push)
        {
            var m = new double[12]; bool any = Body.Met(m);
            what = (Rod)(int)m[1]; who = (int)m[2];
            at = transform.TransformPoint(FromLibrary(m[3], m[4], m[5]));
            push = transform.TransformDirection(FromLibrary(m[6] * m[10], m[7] * m[10], m[8] * m[10]));
            return any;
        }
        /// <summary>He is struck, on his shield, his blade or his body, by a push as Met gives it; much: how much of it he feels (a push of 1 is one that nearly floors him).</summary>
        public void Struck(Rod on, Vector3 push, float much = 0.085f) { Vector3 p = transform.InverseTransformDirection(push) * much; Body.HitOn(p.z, p.y, p.x, on); }
        readonly double[] rods = new double[240], comes = new double[9];
        static void Put(double[] v, int at, Vector3 p) { v[at] = p.z; v[at + 1] = p.y; v[at + 2] = p.x; }
        public float Yaw { get { return (float)Body.Facing * Mathf.Rad2Deg; } }

        public void AimAt(Vector3 local) { Body.Aim(local.z, local.y, local.x); }

        // ---- people: falls, what lies about, wings
        /// <summary>A push in this object's space, in newton-seconds: for a person of 75 kg some 60 a shove in a crowd,
        /// 120 a real one, 250 a tackle, 500 a car. He gets up again after getUpAfter seconds.</summary>
        public Knocked Knock(Vector3 push, Where where = Where.Chest, bool knockedOut = false)
        {
            return Body.Knock(push.z, push.y, push.x, where, getUpAfter, knockedOut, 0, steady);
        }
        public bool GetUp() { return Body.GetUp(); }
        public bool TakeOff() { return Body.TakeOffOnWings(); }
        public bool Land() { return Body.ComeDown(); }

        /// <summary>Boxes that lie about, where they are now (their tilt is not looked at). What a person sees he steps over or
        /// on to, what he does not see he trips over. Call it again when they have moved; null: nothing lies there.</summary>
        public void SetThings(BoxCollider[] boxes)
        {
            var list = new List<double>();
            if (boxes != null)
                foreach (var b in boxes)
                {
                    if (b == null) continue;
                    Vector3 at = transform.InverseTransformPoint(b.transform.TransformPoint(b.center)), s = b.transform.lossyScale;
                    Vector3 ahead = transform.InverseTransformPoint(transform.position + b.transform.rotation * new Vector3(0, 0, 1));
                    list.AddRange(new double[] { at.z, at.x, Mathf.Abs(b.size.z * s.z), Mathf.Abs(b.size.y * s.y), Mathf.Abs(b.size.x * s.x), Mathf.Atan2(ahead.x, ahead.z) });
                }
            Body.Things(list.ToArray());
        }

        /// <summary>Slippery places in this object's space: x and z of the middle, radius, and in w what the floor holds there
        /// (0.25 wet tiles, 0.12 oil, 0.05 ice; it is 0.7 elsewhere).</summary>
        public void SetSlippery(Vector4[] places)
        {
            var list = new List<double>();
            if (places != null) foreach (var p in places) list.AddRange(new double[] { p.y, p.x, p.z, p.w });
            Body.Slippery(list.ToArray());
        }

        Wings worn = Wings.None;
        float wornSpan;
        Mesh[] sails;
        float[] corners, normals;
        Vector3[] at3, up3;
        // the library's x forward, y up, z right to this object's space
        static readonly double[] WingFrame = { 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0 };

        void Wear()
        {
            worn = wings; wornSpan = wingSpan;
            foreach (string n in new[] { "wing R", "wing L" })
            {
                var old = transform.Find(n);
                if (old != null) { if (Application.isPlaying) Destroy(old.gameObject); else DestroyImmediate(old.gameObject); }
            }
            sails = null;
            if (worn != Wings.None || Body.WingCounts(out _, out _)) Body.Wear(worn, wingSpan);
        }

        void MakeSails(int nc, int ni)
        {
            var index = new int[ni]; var rgb = new float[3 * nc]; var both = new int[2 * ni]; var colors = new Color[nc];
            Body.WingLook(index, rgb);
            for (int i = 0; i < ni; i++) { both[i] = index[i]; both[ni + i] = index[ni - 1 - i]; }      // a sail is seen from both sides
            for (int i = 0; i < nc; i++) colors[i] = new Color(rgb[3 * i], rgb[3 * i + 1], rgb[3 * i + 2]);
            corners = new float[3 * nc]; normals = new float[3 * nc]; at3 = new Vector3[nc]; up3 = new Vector3[nc];
            if (wingMaterial == null)
                foreach (string n in new[] { "Universal Render Pipeline/Particles/Lit", "Particles/Standard Surface", "Sprites/Default" })
                {
                    var s = Shader.Find(n);
                    if (s != null) { wingMaterial = new Material(s); break; }
                }
            sails = new Mesh[2];
            for (int k = 0; k < 2; k++)
            {
                var go = new GameObject(k == 0 ? "wing R" : "wing L");
                go.transform.SetParent(transform, false);
                var m = sails[k] = new Mesh();
                m.MarkDynamic();
                Lay(k);
                m.colors = colors; m.triangles = both;
                go.AddComponent<MeshFilter>().sharedMesh = m;
                go.AddComponent<MeshRenderer>().sharedMaterial = wingMaterial;
            }
        }
        void Lay(int side)
        {
            int nc = Body.Wing(side, WingFrame, corners, normals);
            for (int i = 0; i < nc; i++) { at3[i] = new Vector3(corners[3 * i], corners[3 * i + 1], corners[3 * i + 2]); up3[i] = new Vector3(normals[3 * i], normals[3 * i + 1], normals[3 * i + 2]); }
            sails[side].vertices = at3; sails[side].normals = up3; sails[side].RecalculateBounds();
        }
        void PoseWings()
        {
            if (!Body.WingCounts(out int nc, out int ni)) return;
            if (sails == null || at3.Length != nc) MakeSails(nc, ni);
            else for (int k = 0; k < 2; k++) Lay(k);
        }
        /// <summary>The corners of a wing (0 the right, 1 the left) as a mesh; null if none is worn.</summary>
        public Mesh Sail(int side) { return sails != null ? sails[side] : null; }

        // ---- every frame
        void Update()
        {
            if (!drive || Body == null) return;
            Body.Speed = speed; Body.Steer = steer; Body.Armed = armed; Body.Fire = fire;
            if (target != null)
            {
                Vector3 t = transform.InverseTransformPoint(target.position), p = Position;
                AimAt(t);
                float want = Mathf.Atan2(t.x - p.x, t.z - p.z) * Mathf.Rad2Deg;
                if (turnToTargetPast > 0 && Mathf.Abs(Mathf.DeltaAngle(Yaw, want)) > turnToTargetPast) Body.Heading = HeadingOf(want); else Body.Heading = null;
            }
            else { Body.NoAim(); Body.Heading = null; }
            Body.Life(life, Person);
            Ways();
            Body.Minds(heed, steady, getUpAfter);
            if (wings != worn || wingSpan != wornSpan) Wear();
            if (wings != Wings.None) Body.Height = height;
            if (lookAt != null) { Vector3 l = transform.InverseTransformPoint(lookAt.position); Body.LookAt(l.z, l.y, l.x); } else Body.LookAnywhere();
            StepAndPose(Mathf.Min(Time.deltaTime, 0.05f));
        }

        public void StepAndPose(double seconds) { Body.Step(seconds); Pose(); }

        /// <summary>Puts the bones where the pose has the joints.</summary>
        public void Pose()
        {
            int n = Body.Moves(moves);
            PoseWings();
            if (n <= 0) return;
            if (n != JointCount || Body.Rig != mappedRig) { Map(); return; }       // another kit in the hands: another rig
            foreach (int j in order)
            {
                var b = bones[j];
                if (b == null) continue;
                Matrix4x4 w = Move(j) * rest[j];
                b.SetPositionAndRotation(transform.TransformPoint(w.GetColumn(3)), transform.rotation * w.rotation);
            }
        }

        /// <summary>The bone of a joint, by the rig's name for it (null if there is none).</summary>
        public Transform Bone(string joint)
        {
            for (int j = 0; j < JointCount; j++) if (Body.JointName(j) == joint) return bones[j];
            return null;
        }
        public Transform Bone(int j) { return j >= 0 && j < JointCount ? bones[j] : null; }

        /// <summary>Where the library has joint j now, in this object's space.</summary>
        public Vector3 JointPosition(int j)
        {
            Body.Joints(joints);
            return FromLibrary(joints[12 * j], joints[12 * j + 1], joints[12 * j + 2]);
        }
    }
}
