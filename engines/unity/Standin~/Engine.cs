// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
//
// Runs the package where there is no Unity:   LD_LIBRARY_PATH=c/build dotnet run --project engines/unity/Standin~
// (Unity itself passes over a folder whose name ends in ~.)  It shows that the package's own arithmetic is right - its
// axes, the grid for the ground, where it puts bones and colliders - not that Unity does what this stand-in does.
//
// A small working stand-in for the parts of UnityEngine the package uses (same names, same meaning: left-handed, y up,
// matrices acting on column vectors), so that the package's own arithmetic can be run where there is no Unity.
using System;
using System.Collections.Generic;
namespace UnityEngine {
  public class Object {
    public string name = ""; internal bool dead;
    public static void Destroy(Object o) { DestroyImmediate(o); }
    public static void DestroyImmediate(Object o) { if (o is null) return; var g = o as GameObject; if (!(g is null)) g.transform.SetParent(null, false); var c = o as Component; if (!(c is null) && !(c is Transform)) c.go.comps.Remove(c); o.dead = true; }
    static bool Gone(Object o) => o is null || o.dead;
    public static bool operator ==(Object a, Object b) => Gone(a) && Gone(b) || ReferenceEquals(a, b);
    public static bool operator !=(Object a, Object b) => !(a == b);
    public static implicit operator bool(Object o) => !Gone(o);
    public override bool Equals(object o) => ReferenceEquals(this, o); public override int GetHashCode() => base.GetHashCode();
  }
  public class Component : Object {
    internal GameObject go; public GameObject gameObject => go; public Transform transform => go.transform;
    public T GetComponent<T>() => go.GetComponent<T>();
    public T[] GetComponentsInChildren<T>() => GetComponentsInChildren<T>(false);
    public T[] GetComponentsInChildren<T>(bool inactive) { var l = new List<T>(); Walk(transform, l); return l.ToArray(); }
    static void Walk<T>(Transform t, List<T> l) { foreach (var c in t.go.comps) if (c is T x) l.Add(x); foreach (var k in t.kids) Walk(k, l); }
  }
  public class Behaviour : Component { public bool enabled = true; }
  public class MonoBehaviour : Behaviour {}
  public enum PrimitiveType { Sphere, Capsule, Cylinder, Cube, Plane, Quad }
  public class GameObject : Object {
    internal List<Component> comps = new List<Component>(); Transform tr;
    public GameObject() : this("GameObject") {}
    public GameObject(string n) { name = n; tr = new Transform { go = this, name = n }; comps.Add(tr); }
    public Transform transform => tr;
    public T AddComponent<T>() where T : Component, new() { var c = new T { go = this, name = name }; comps.Add(c); return c; }
    public T GetComponent<T>() { foreach (var c in comps) if (c is T x) return x; return default(T); }
    public static GameObject CreatePrimitive(PrimitiveType t) { var g = new GameObject(t.ToString()); g.AddComponent<Renderer>(); if (t == PrimitiveType.Capsule) { var c = g.AddComponent<CapsuleCollider>(); c.direction = 1; c.radius = 0.5f; c.height = 2; } else g.AddComponent<SphereCollider>().radius = 0.5f; return g; }
  }
  public class Transform : Component {
    public Vector3 localPosition, localScale = Vector3.one; public Quaternion localRotation = Quaternion.identity;
    Transform par; internal List<Transform> kids = new List<Transform>();
    public Transform parent { get => par; set => SetParent(value, false); }
    public void SetParent(Transform p, bool stays) { if (par != null) par.kids.Remove(this); par = p; if (p != null) p.kids.Add(this); }
    public Transform Find(string n) { foreach (var k in kids) if (k.go.name == n) return k; return null; }
    public Matrix4x4 localToWorldMatrix { get { var m = Matrix4x4.TRS(localPosition, localRotation, localScale); return par != null ? par.localToWorldMatrix * m : m; } }
    public Matrix4x4 worldToLocalMatrix => localToWorldMatrix.inverse;
    public Vector3 TransformPoint(Vector3 p) => localToWorldMatrix.MultiplyPoint3x4(p);
    public Vector3 InverseTransformPoint(Vector3 p) => worldToLocalMatrix.MultiplyPoint3x4(p);
    public Vector3 TransformDirection(Vector3 d) => rotation * d; public Vector3 InverseTransformDirection(Vector3 d) => Quaternion.Inverse(rotation) * d;
    public Quaternion rotation { get => par != null ? par.rotation * localRotation : localRotation; set => localRotation = par != null ? Quaternion.Inverse(par.rotation) * value : value; }
    public Vector3 position { get => par != null ? par.TransformPoint(localPosition) : localPosition; set => localPosition = par != null ? par.InverseTransformPoint(value) : value; }
    public Vector3 up => rotation * Vector3.up; public Vector3 lossyScale => par != null ? new Vector3(par.lossyScale.x * localScale.x, par.lossyScale.y * localScale.y, par.lossyScale.z * localScale.z) : localScale;
    public void SetPositionAndRotation(Vector3 p, Quaternion q) { position = p; rotation = q; }
  }
  public struct Vector3 {
    public float x, y, z; public Vector3(float x, float y, float z) { this.x = x; this.y = y; this.z = z; }
    public static Vector3 zero => new Vector3(0, 0, 0); public static Vector3 one => new Vector3(1, 1, 1); public static Vector3 up => new Vector3(0, 1, 0); public static Vector3 down => new Vector3(0, -1, 0);
    public float magnitude => (float)Math.Sqrt(x * x + y * y + z * z);
    public static float Dot(Vector3 a, Vector3 b) => a.x * b.x + a.y * b.y + a.z * b.z;
    public static Vector3 Cross(Vector3 a, Vector3 b) => new Vector3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
    public static float Distance(Vector3 a, Vector3 b) => (a - b).magnitude;
    public static float Angle(Vector3 a, Vector3 b) { double d = Dot(a, b) / Math.Max(a.magnitude * b.magnitude, 1e-15); return (float)(Math.Acos(Math.Max(-1, Math.Min(1, d))) * 180 / Math.PI); }
    public static Vector3 operator +(Vector3 a, Vector3 b) => new Vector3(a.x + b.x, a.y + b.y, a.z + b.z); public static Vector3 operator -(Vector3 a, Vector3 b) => new Vector3(a.x - b.x, a.y - b.y, a.z - b.z);
    public static Vector3 operator *(Vector3 a, float f) => new Vector3(a.x * f, a.y * f, a.z * f); public static Vector3 operator *(float f, Vector3 a) => a * f; public static Vector3 operator /(Vector3 a, float f) => a * (1 / f);
    public static bool operator ==(Vector3 a, Vector3 b) => (a - b).magnitude < 1e-5f; public static bool operator !=(Vector3 a, Vector3 b) => !(a == b);
    public override bool Equals(object o) => o is Vector3 v && this == v; public override int GetHashCode() => 0;
  }
  public struct Vector4 { public float x, y, z, w; public Vector4(float x, float y, float z, float w) { this.x = x; this.y = y; this.z = z; this.w = w; } public static implicit operator Vector3(Vector4 v) => new Vector3(v.x, v.y, v.z); }
  public struct Quaternion {
    public float x, y, z, w; public Quaternion(float x, float y, float z, float w) { this.x = x; this.y = y; this.z = z; this.w = w; }
    public static Quaternion identity => new Quaternion(0, 0, 0, 1);
    static Quaternion Turn(float x, float y, float z, float deg) { double h = deg * Math.PI / 360; float s = (float)Math.Sin(h); return new Quaternion(x * s, y * s, z * s, (float)Math.Cos(h)); }
    public static Quaternion Euler(float x, float y, float z) => Turn(0, 1, 0, y) * Turn(1, 0, 0, x) * Turn(0, 0, 1, z);
    public static Quaternion Inverse(Quaternion q) => new Quaternion(-q.x, -q.y, -q.z, q.w);
    public static Quaternion operator *(Quaternion a, Quaternion b) => new Quaternion(a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z);
    public static Vector3 operator *(Quaternion q, Vector3 v) { var u = new Vector3(q.x, q.y, q.z); var t = 2 * Vector3.Cross(u, v); return v + q.w * t + Vector3.Cross(u, t); }
    public static Quaternion FromToRotation(Vector3 a, Vector3 b) {
      a = a / a.magnitude; b = b / b.magnitude; float d = Vector3.Dot(a, b);
      if (d > 0.999999f) return identity;
      if (d < -0.999999f) { var o = Math.Abs(a.x) < 0.9f ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1); var ax = Vector3.Cross(a, o); ax = ax / ax.magnitude; return new Quaternion(ax.x, ax.y, ax.z, 0); }
      var c = Vector3.Cross(a, b); var q = new Quaternion(c.x, c.y, c.z, 1 + d); float n = (float)Math.Sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); return new Quaternion(q.x / n, q.y / n, q.z / n, q.w / n);
    }
  }
  public struct Matrix4x4 {
    float[] m; float[] M => m ?? (m = new float[16]);
    public float this[int r, int c] { get => M[4 * c + r]; set => M[4 * c + r] = value; }
    public static Matrix4x4 identity { get { var a = new Matrix4x4(); a[0, 0] = a[1, 1] = a[2, 2] = a[3, 3] = 1; return a; } }
    public static Matrix4x4 Translate(Vector3 v) { var a = identity; a[0, 3] = v.x; a[1, 3] = v.y; a[2, 3] = v.z; return a; }
    public static Matrix4x4 TRS(Vector3 p, Quaternion q, Vector3 s) { var a = identity; Vector3 x = q * new Vector3(s.x, 0, 0), y = q * new Vector3(0, s.y, 0), z = q * new Vector3(0, 0, s.z);
      a[0, 0] = x.x; a[1, 0] = x.y; a[2, 0] = x.z; a[0, 1] = y.x; a[1, 1] = y.y; a[2, 1] = y.z; a[0, 2] = z.x; a[1, 2] = z.y; a[2, 2] = z.z; a[0, 3] = p.x; a[1, 3] = p.y; a[2, 3] = p.z; return a; }
    public static Matrix4x4 operator *(Matrix4x4 a, Matrix4x4 b) { var o = new Matrix4x4(); for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) { float s = 0; for (int k = 0; k < 4; k++) s += a[r, k] * b[k, c]; o[r, c] = s; } return o; }
    public Vector3 MultiplyPoint3x4(Vector3 p) => new Vector3(this[0, 0] * p.x + this[0, 1] * p.y + this[0, 2] * p.z + this[0, 3], this[1, 0] * p.x + this[1, 1] * p.y + this[1, 2] * p.z + this[1, 3], this[2, 0] * p.x + this[2, 1] * p.y + this[2, 2] * p.z + this[2, 3]);
    public Vector4 GetColumn(int i) => new Vector4 { x = this[0, i], y = this[1, i], z = this[2, i], w = this[3, i] };
    public Matrix4x4 inverse { get {                       // of an affine matrix: the 3 x 3 part by cofactors
      double a = this[0, 0], b = this[0, 1], c = this[0, 2], d = this[1, 0], e = this[1, 1], f = this[1, 2], g = this[2, 0], h = this[2, 1], i = this[2, 2];
      double det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); var o = identity;
      o[0, 0] = (float)((e * i - f * h) / det); o[0, 1] = (float)((c * h - b * i) / det); o[0, 2] = (float)((b * f - c * e) / det);
      o[1, 0] = (float)((f * g - d * i) / det); o[1, 1] = (float)((a * i - c * g) / det); o[1, 2] = (float)((c * d - a * f) / det);
      o[2, 0] = (float)((d * h - e * g) / det); o[2, 1] = (float)((b * g - a * h) / det); o[2, 2] = (float)((a * e - b * d) / det);
      var t = new Vector3(this[0, 3], this[1, 3], this[2, 3]);
      o[0, 3] = -(o[0, 0] * t.x + o[0, 1] * t.y + o[0, 2] * t.z); o[1, 3] = -(o[1, 0] * t.x + o[1, 1] * t.y + o[1, 2] * t.z); o[2, 3] = -(o[2, 0] * t.x + o[2, 1] * t.y + o[2, 2] * t.z); return o; } }
    public Quaternion rotation { get {
      Vector3 x = new Vector3(this[0, 0], this[1, 0], this[2, 0]), y = new Vector3(this[0, 1], this[1, 1], this[2, 1]); x = x / x.magnitude; y = y - x * Vector3.Dot(x, y); y = y / y.magnitude; var z = Vector3.Cross(x, y);
      double m00 = x.x, m11 = y.y, m22 = z.z, tr = m00 + m11 + m22, qx, qy, qz, qw;
      if (tr > 0) { double s = Math.Sqrt(tr + 1) * 2; qw = s / 4; qx = (y.z - z.y) / s; qy = (z.x - x.z) / s; qz = (x.y - y.x) / s; }
      else if (m00 > m11 && m00 > m22) { double s = Math.Sqrt(1 + m00 - m11 - m22) * 2; qw = (y.z - z.y) / s; qx = s / 4; qy = (y.x + x.y) / s; qz = (z.x + x.z) / s; }
      else if (m11 > m22) { double s = Math.Sqrt(1 + m11 - m00 - m22) * 2; qw = (z.x - x.z) / s; qx = (y.x + x.y) / s; qy = s / 4; qz = (z.y + y.z) / s; }
      else { double s = Math.Sqrt(1 + m22 - m00 - m11) * 2; qw = (x.y - y.x) / s; qx = (z.x + x.z) / s; qy = (z.y + y.z) / s; qz = s / 4; }
      return new Quaternion((float)qx, (float)qy, (float)qz, (float)qw); } }
  }
  public static class Mathf { public const float Deg2Rad = (float)(Math.PI / 180), Rad2Deg = (float)(180 / Math.PI), PI = (float)Math.PI;
    public static float Atan2(float y, float x) => (float)Math.Atan2(y, x); public static float Abs(float v) => Math.Abs(v); public static float Min(float a, float b) => Math.Min(a, b); public static float Max(float a, float b) => Math.Max(a, b);
    public static float DeltaAngle(float a, float b) { float d = (b - a) % 360f; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }
    public static int FloorToInt(float f) => (int)Math.Floor(f); public static float Sin(float f) => (float)Math.Sin(f); public static float Cos(float f) => (float)Math.Cos(f); }
  public struct Color { public Color(float r, float g, float b) {} }
  public class MaterialPropertyBlock { public void SetColor(string n, Color c) {} }
  public class Renderer : Component { public void SetPropertyBlock(MaterialPropertyBlock b) {} }
  public class Collider : Component {}
  public class CapsuleCollider : Collider { public int direction; public float radius, height; }
  public class SphereCollider : Collider { public float radius; }
  public class BoxCollider : Collider { public Vector3 center, size = Vector3.one; }
  public class Shader : Object { public static Shader Find(string n) => n == "Sprites/Default" ? new Shader() : null; } public class Material : Object { public Material(Shader s) {} }
  public class Mesh : Object { public Vector3[] vertices, normals; public Color[] colors; public int[] triangles; public void MarkDynamic() {} public void RecalculateBounds() {} }
  public class MeshFilter : Component { public Mesh sharedMesh; } public class MeshRenderer : Renderer { public Material sharedMaterial; }
  public class TerrainData : Object { public Vector3 size; }
  public class Terrain : Behaviour { public TerrainData terrainData; public float SampleHeight(Vector3 world) => 0; }
  public static class Time { public static float deltaTime = 1 / 60f; }
  public static class Application { public static bool isPlaying = false, isBatchMode = true; public static string unityVersion = "none: a stand-in for its arithmetic"; }
  public static class Debug { public static void Log(object o) { Console.WriteLine(o); } public static void LogError(object o) { Console.WriteLine(o); } }
  public class DisallowMultipleComponent : Attribute {} public class AddComponentMenu : Attribute { public AddComponentMenu(string s) {} }
  public class TooltipAttribute : Attribute { public TooltipAttribute(string s) {} } public class RangeAttribute : Attribute { public RangeAttribute(float a, float b) {} }
}
namespace UnityEditor {
  public class MenuItem : Attribute { public MenuItem(string s) {} }
  public static class EditorApplication { public static int code = -1; public static void Exit(int c) { code = c; } }
}
static class Entry { static int Main() { ClioMotion.ClioMotionTests.Run(); return UnityEditor.EditorApplication.code; } }
