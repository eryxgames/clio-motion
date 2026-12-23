// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
//
// CLIo Motion for C#: the C library (c/, built as clio_motion.dll, libclio_motion.so or libclio_motion.dylib) behind
// one class. One file, no other package: for Unity (put it in Assets, the library in Assets/Plugins), for Godot's
// .NET build, or any .NET program. It is the interface c/clio_motion.h calls "for other languages": a body is plain
// numbers, so nothing here depends on how the C structures are laid out.
//
//     var body = new ClioMotion.Body("soldier");
//     body.Speed = 1.4; body.Armed = true; body.Aim(8, 1.4, 2);
//     body.Step(1.0 / 60);
//     int n = body.Moves(moves);        // 16 numbers a joint: world = move * rest, glTF's axes, column after column
//
// Axes: the library has x forward, y up, z to the right. Joints() gives places and axes in those; Moves() gives
// matrices in glTF's axes (+Y up, +Z forward), which is what a model imported from templates/3d is in.
using System;
using System.Runtime.InteropServices;

namespace ClioMotion
{
    public enum Mode { Ground = 0, Ladder, Ragdoll, Swim, Fly, Ledge, Ride }

    /// <summary>The kinds of event, in the order Events() counts them.</summary>
    public enum Event
    {
        Hit = 0, Jump, Land, Fire, Reload, Loaded, Throw, Grab, Putdown, Punch, Strike, Drop, Bite, Pounce, Pinch, Sting, Ink,
        Grip, Top, Die, Mount, Dismount, Take, Place, Fall, Bump, Impact, Splash, Dart
    }

    public enum Kit { AsItIs = 0, Rifle, Pistols, Sword, Hands, Case, Trolley, Chaingun, Chainguns, Shotgun, Rpg, Flamer }

    public enum Item { None = 0, Mushroom, Teacup, Book, Apple }

    public sealed class Body : IDisposable
    {
        public const int InputCount = 82;       // CM_NIN
        public const int EventCount = 29;       // CM_NEV
        public const int MaxJoints = 56;
        public const int MaxParts = 64;
        const string Lib = "clio_motion";

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr cm_version();
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_size();
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_init(IntPtr body, byte[] character, double[] style);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_ground_flat(IntPtr body);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_ground_waves(IntPtr body, int n, double[] waves, int hasWall, double wallX, double wallH);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_ground_steps(IntPtr body, double x, double rise, double deep, int n, double top);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_ground_grid(IntPtr body, double x0, double z0, double cell, int nx, int nz, IntPtr heights);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_reset(IntPtr body);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_place(IntPtr body, double x, double z, double heading);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_step(IntPtr body, double[] input, double dt);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_take(IntPtr body, double[] at, int hand, int item);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_put(IntPtr body, double[] at);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_water(IntPtr body, int has, double level);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_dive(IntPtr body, double metres);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_life(IntPtr body, double amount, int seed);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_look(IntPtr body, double[] at);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_dart(IntPtr body);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_item(IntPtr body, double[] out5);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_call(IntPtr body, int call, double[] args);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_mount(IntPtr rider, IntPtr mount);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_state(IntPtr body, double[] out8);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_events_n(IntPtr body, int[] counts, int n);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr cm_body_rig(IntPtr body);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_joints(IntPtr body, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_moves(IntPtr body, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr cm_body_joint_name(IntPtr body, int j);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_joint_parent(IntPtr body, int j);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_rest(IntPtr body, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_capsules(IntPtr body, double[] numbers);

        IntPtr mem;
        GCHandle grid;                           // a ground given as a grid is not copied by the library: kept here
        Body kept;                               // the mount, while ridden
        readonly double[] state = new double[8], at = new double[3], args = new double[6];

        /// <summary>The inputs of the next step as numbers (c/clio_motion.h lists them). The properties below set the
        /// usual ones; what is asked for once (a jump, a reload, a bite) is cleared by Step.</summary>
        public readonly double[] Input = new double[InputCount];

        public static string Version => Marshal.PtrToStringAnsi(cm_version());

        /// <param name="style">Seven numbers (bounce stride arm lean step snap still), or null for the plain one.</param>
        public Body(string character, double[] style = null)
        {
            if (style != null && style.Length != 7) throw new ArgumentException("style: seven numbers (bounce stride arm lean step snap still)");
            mem = Marshal.AllocHGlobal(cm_body_size());
            if (cm_body_init(mem, System.Text.Encoding.ASCII.GetBytes(character + "\0"), style) != 0)
            {
                Marshal.FreeHGlobal(mem); mem = IntPtr.Zero;
                throw new ArgumentException("CLIo Motion " + Version + " has no character '" + character + "'.");
            }
        }

        public void Dispose()
        {
            if (mem != IntPtr.Zero) { Marshal.FreeHGlobal(mem); mem = IntPtr.Zero; }
            if (grid.IsAllocated) grid.Free();
            GC.SuppressFinalize(this);
        }
        ~Body() { Dispose(); }

        // ---- the ground and the water. After changing the ground, Reset() stands the body on it at the origin.
        public void GroundFlat() { cm_body_ground_flat(mem); FreeGrid(); }

        /// <summary>A sum of up to eight waves, four numbers each: height kx kz phase (height * sin(kx x + kz z + phase)).</summary>
        public void GroundWaves(double[] waves, bool wall = false, double wallX = 0, double wallH = 0)
        {
            if (cm_body_ground_waves(mem, waves.Length / 4, waves.Length > 0 ? waves : new double[4], wall ? 1 : 0, wallX, wallH) != 0)
                throw new ArgumentException("at most eight waves");
            FreeGrid();
        }

        /// <summary>Stairs on the waves last given (or on flat ground): from x on, n steps, each rise high and deep
        /// deep; top metres beyond the last edge as many the other way. A rise below 0 goes down first.</summary>
        public void GroundSteps(double x, double rise, double deep, int n, double top = 1)
        {
            if (cm_body_ground_steps(mem, x, rise, deep, n, top) != 0) throw new ArgumentException("steps need a depth above 0");
            FreeGrid();
        }

        /// <summary>Heights on a grid, nx by nz, cell apart, from (x0, z0), row after row along x (the height at
        /// column i, row j is heights[j * nx + i]): an engine's terrain sampled once. Between the points the height is blended; beyond the edge it is the edge's.</summary>
        public void GroundGrid(double x0, double z0, double cell, int nx, int nz, double[] heights)
        {
            if (heights.Length < nx * nz) throw new ArgumentException("the grid needs nx * nz heights");
            var h = GCHandle.Alloc(heights, GCHandleType.Pinned);
            if (cm_body_ground_grid(mem, x0, z0, cell, nx, nz, h.AddrOfPinnedObject()) != 0) { h.Free(); throw new ArgumentException("a grid of at least 2 by 2, with a cell wider than nothing"); }
            FreeGrid(); grid = h;
        }
        void FreeGrid() { if (grid.IsAllocated) grid.Free(); }

        public void Water(double level) { cm_body_water(mem, 1, level); }
        public void NoWater() { cm_body_water(mem, 0, 0); }
        public void Reset() { cm_body_reset(mem); }
        public void Place(double x, double z, double heading = 0) { cm_body_place(mem, x, z, heading); }

        // ---- the inputs
        public double Speed { get => Input[0]; set => Input[0] = value; }
        public double Crouch { get => Input[1]; set => Input[1] = value; }
        public double Steer { get => Input[2]; set => Input[2] = value; }
        /// <summary>The way to face, radians from +x towards +z; null: steered by Steer.</summary>
        public double? Heading { get => Input[3] != 0 ? Input[4] : (double?)null; set { Input[3] = value.HasValue ? 1 : 0; Input[4] = value ?? 0; } }
        /// <summary>The way to go, measured from the facing (0: forwards).</summary>
        public double Dir { get => Input[5]; set => Input[5] = value; }
        public bool Fire { get => Input[23] != 0; set => Input[23] = value ? 1 : 0; }
        public bool Armed { get => Input[24] != 0; set => Input[24] = value ? 1 : 0; }
        public Kit Kit { get => (Kit)(int)Input[25]; set => Input[25] = (int)value; }
        public bool Guard { get => Input[43] != 0; set => Input[43] = value ? 1 : 0; }
        public bool Block { get => Input[44] != 0; set => Input[44] = value ? 1 : 0; }
        /// <summary>A swimmer's or a fish's height above the bottom; a flier's above the ground. null: as it likes.</summary>
        public double? Depth { get => Input[72] != 0 ? Input[73] : (double?)null; set { Input[72] = value.HasValue ? 1 : 0; Input[73] = value ?? 0; } }
        public double? Height { get => Input[74] != 0 ? Input[75] : (double?)null; set { Input[74] = value.HasValue ? 1 : 0; Input[75] = value ?? 0; } }
        public double Climb { get => Input[76]; set => Input[76] = value; }

        /// <summary>A point of the world to aim at (and look at); NoAim() lets it go.</summary>
        public void Aim(double x, double y, double z) { Input[19] = 3; Input[20] = x; Input[21] = y; Input[22] = z; }
        public void NoAim() { Input[19] = 0; }

        // asked for once: cleared after the next step
        public void Jump(double part = 1) { Input[6] = part; }
        public void Hit(double x, double y, double z) { Input[7] = 1; Input[8] = x; Input[9] = y; Input[10] = z; }
        public void Reload() { Input[26] = 1; }
        public void Throw(double x, double y, double z) { Input[27] = 2; Input[28] = x; Input[29] = y; Input[30] = z; }
        public void Punch(int kind, double x, double y, double z) { Input[45] = kind; Input[46] = 1; Input[47] = x; Input[48] = y; Input[49] = z; }
        public void Swing(int kind) { Input[54] = kind; }
        public void Bite() { Input[55] = 1; }
        public void Bite(double x, double y, double z) { Input[55] = 2; Input[56] = x; Input[57] = y; Input[58] = z; }
        public void Ink() { Input[71] = 1; }
        public void Die() { Input[78] = 1; }
        public void Die(double x, double y, double z) { Input[78] = 2; Input[79] = x; Input[80] = y; Input[81] = z; }
        static readonly int[] Once = { 6, 7, 26, 27, 45, 54, 55, 59, 63, 67, 71, 31, 42, 14, 78 };

        public void Take(double x, double y, double z, Item item, int hand = 0) { at[0] = x; at[1] = y; at[2] = z; cm_body_take(mem, at, hand, (int)item); }
        public void Put(double x, double y, double z) { at[0] = x; at[1] = y; at[2] = z; cm_body_put(mem, at); }
        public void Dive(double metres) { cm_body_dive(mem, metres); }
        public void Dart() { cm_body_dart(mem); }

        /// <summary>People: how alive they are (0..1; 0, as a new body has it: every stride the same) and whose ways they
        /// have (a whole number; 0: the average person's; the same number, the same person). Both stay through a Reset.</summary>
        public void Life(double amount, int seed = 0) { cm_body_life(mem, amount, seed); }
        /// <summary>A point of the world to look at without aiming at it, from now on; LookAnywhere() lets it go.</summary>
        public void LookAt(double x, double y, double z) { at[0] = x; at[1] = y; at[2] = z; cm_body_look(mem, at); }
        public void LookAnywhere() { cm_body_look(mem, null); }

        /// <summary>One step of dt seconds with Input. False if the step failed.</summary>
        public bool Step(double dt)
        {
            bool ok = cm_body_step(mem, Input, dt) == 0;
            foreach (int k in Once) Input[k] = 0;
            return ok;
        }

        /// <summary>One step with the inputs given as they are (nothing cleared): for replaying a recorded run.</summary>
        public bool StepNumbers(double[] numbers, double dt) { return cm_body_step(mem, numbers, dt) == 0; }

        // ---- changes of what the body is doing (c/clio_motion.h: cm_body_call)
        public bool Call(int call, params double[] a)
        {
            for (int i = 0; i < 6; i++) args[i] = i < a.Length ? a[i] : 0;
            return cm_body_call(mem, call, args) == 1;
        }
        public bool EnterSwim() => Call(1);
        public bool LeaveSwim() => Call(2);
        public bool TakeOff() => Call(3);
        public bool Land() => Call(4);
        public bool GrabLedge(double x, double y, double z) => Call(7, x, y, z);
        public bool StandUp() => Call(9);
        public bool Dismount() { bool ok = Call(11); kept = null; return ok; }
        /// <summary>Riding: each step, step the mount first, then the rider.</summary>
        public bool Mount(Body mount) { bool ok = cm_body_mount(mem, mount.mem) != 0; if (ok) kept = mount; return ok; }

        // ---- what came of it
        double[] State() { cm_body_state(mem, state); return state; }
        public double X => State()[0];
        public double Z => State()[1];
        public double Facing => State()[2];
        public double Velocity => State()[3];
        public double RootHeight => State()[4];
        public Mode Mode => (Mode)(int)State()[5];
        public bool AtRest => State()[6] != 0;

        /// <summary>How many of each kind of event since the last call: counts[(int)Event.Fire] and so on.</summary>
        public void Events(int[] counts) { cm_body_events_n(mem, counts, Math.Min(counts.Length, EventCount)); }

        /// <summary>The rig the pose is on ("soldier_pistols"): templates/3d/&lt;name&gt;.rig.json names its joints.</summary>
        public string Rig => Marshal.PtrToStringAnsi(cm_body_rig(mem));

        /// <summary>Twelve numbers a joint: its place, then its x, y and z axes (the library's axes). Returns the
        /// number of joints, or -1 if the pose fits no rig. numbers: room for 12 * MaxJoints.</summary>
        public int Joints(double[] numbers) { return cm_body_joints(mem, numbers); }

        /// <summary>Sixteen numbers a joint: the matrix that takes anything bound to it from the template pose to
        /// where it is now (glTF's axes, column after column). numbers: room for 16 * MaxJoints.</summary>
        public int Moves(double[] numbers) { return cm_body_moves(mem, numbers); }

        /// <summary>Joint j of the rig the pose is on now: its name ("" past the end) and its parent (-1: none).</summary>
        public string JointName(int j) { return Marshal.PtrToStringAnsi(cm_body_joint_name(mem, j)); }
        public int JointParent(int j) { return cm_body_joint_parent(mem, j); }

        /// <summary>The joints in the template pose, twelve numbers each as Joints() gives them.</summary>
        public int Rest(double[] numbers) { return cm_body_rest(mem, numbers); }

        /// <summary>The stand-in model's solid parts in the template pose, nine numbers each: the joint that carries
        /// it, the capsule's two ends (glTF's axes; a ball has them the same), its radius, its colour as 0xRRGGBB.
        /// Moved by its joint's move a part is where the pose has it. numbers: room for 9 * MaxParts; null: how many.</summary>
        public int Capsules(double[] numbers) { return cm_body_capsules(mem, numbers); }

        public bool Holds(out double x, out double y, out double z, out Item item)
        {
            var o = new double[5]; bool has = cm_body_item(mem, o) != 0;
            x = o[0]; y = o[1]; z = o[2]; item = has ? (Item)(int)o[4] : Item.None;
            return has;
        }
    }
}
