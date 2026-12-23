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
        [Tooltip("People: looked at, without aiming at it, when set.")]
        public Transform lookAt;
        [Tooltip("Turn the feet when the target is further than this off the facing (degrees). 0: never.")]
        public float turnToTargetPast = 40f;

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
            Body.Step(1.0 / 60);
            Map();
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
        public float Yaw { get { return (float)Body.Facing * Mathf.Rad2Deg; } }

        public void AimAt(Vector3 local) { Body.Aim(local.z, local.y, local.x); }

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
            if (lookAt != null) { Vector3 l = transform.InverseTransformPoint(lookAt.position); Body.LookAt(l.z, l.y, l.x); } else Body.LookAnywhere();
            StepAndPose(Mathf.Min(Time.deltaTime, 0.05f));
        }

        public void StepAndPose(double seconds) { Body.Step(seconds); Pose(); }

        /// <summary>Puts the bones where the pose has the joints.</summary>
        public void Pose()
        {
            int n = Body.Moves(moves);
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
