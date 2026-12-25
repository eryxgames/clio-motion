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
    public enum Mode { Ground = 0, Ladder, Ragdoll, Swim, Fly, Ledge, Ride, Fallen, Rising, OnWings }

    /// <summary>The kinds of event, in the order Events() counts them.</summary>
    public enum Event
    {
        Hit = 0, Jump, Land, Fire, Reload, Loaded, Throw, Grab, Putdown, Punch, Strike, Drop, Bite, Pounce, Pinch, Sting, Ink,
        Grip, Top, Die, Mount, Dismount, Take, Place, Fall, Bump, Impact, Splash, Dart,
        Knock, Thud, GetUp, SetDown, Up, Fetched, Trip, Slip, WingBeat, Alight, WingsFold, WingsUnfold, Pump, Met, Scabbard, Work
    }

    public enum Kit { AsItIs = 0, Rifle, Pistols, Sword, Hands, Case, Trolley, Chaingun, Chainguns, Shotgun, Rpg, Flamer, Pistol, Longsword, Katana, Hammer, Axe, Pickaxe, Shovel }

    public enum Item { None = 0, Mushroom, Teacup, Book, Apple }

    /// <summary>Where a push lands, what it did, the way somebody gets up, what meets the ground, and kinds of wings.</summary>
    public enum Where { Chest = 0, Head, Hips, Knees }
    public enum Knocked { Not = 0, Sways, Steps, Staggers, Falls }
    public enum Way { Any = 0, Sit, Knees }
    public enum Part { Hip = 0, Back, Shoulder, Head, Elbow, Hand, Knee, Foot, Gun }
    public enum Wings { None = 0, Bat, Dragon, Feathers }

    /// <summary>How somebody goes about walking, and the things that can be held.</summary>
    public enum Manner { Anybody = 0, Man, Woman, TrainedMan, TrainedWoman }
    public enum Thing { Rifle = 0, Pistol, Sword, Shield, Case, Trolley, Chaingun, Sidegun, Shotgun, Launcher, Flamer, Longsword, Katana, Hammer, Axe, Pickaxe, Shovel }

    /// <summary>What a blade can meet; and what wards a blow off, or is struck by one.</summary>
    public enum Rod { None = 0, Head, Trunk, Arm, Leg, Shield, Sword, Thing }
    public enum Ward { AsItComes = 0, Shield, Sword }

    /// <summary>The blows with a blade (Rise: from below, with both hands on the hilt; Draw: a katana out of its scabbard; a kind a sword does not have is a
    /// slash), how a sword is held with both hands between them, and a tool carried on the shoulder.</summary>
    public enum Blow { None = 0, Slash, Chop, Thrust, Backhand, Rise, Draw }
    public enum Stance { AsItComes = 0, Middle, High, Beside, Low, OnShoulder }

    /// <summary>What a tool does: it starts down, it lands; the shovel goes into the ground, comes up, and what is on it is thrown.</summary>
    public enum ToolWork { None = 0, Swing, Hit, Dig, Lift, Throw }

    public sealed class Body : IDisposable
    {
        public const int InputCount = 82;       // CM_NIN
        public const int EventCount = 45;       // CM_NEV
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

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_falls_size();
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_give_falls(IntPtr body, IntPtr room);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_wings_size();
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_give_wings(IntPtr body, IntPtr room);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_things(IntPtr body, int n, double[] things);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_floor(IntPtr body, int n, double[] places);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_minds(IntPtr body, double heed, double steady, double up, int way, double pace, int fetch);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_hull(IntPtr body, int n, double[] points);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_bulk(IntPtr body, double[] five);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_lost(IntPtr body);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_happened(IntPtr body, double[] numbers, int n);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_wing_counts(IntPtr body, int[] out4);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_wing_look(IntPtr body, int[] index, float[] color);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_wing(IntPtr body, int side, double[] frame, float[] p, float[] n, double[] joints);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_manner(IntPtr body, int which, double much, double[] own16);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_weight(IntPtr body, double felt, double mass, double back, double armour);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_ease(IntPtr body, double amount);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_low(IntPtr body, double amount);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_parcel(IntPtr body, double mass);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_thing(IntPtr body, int kind, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_thing_now(IntPtr body, int kind, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_thing_hold(IntPtr body, int kind, double[] four);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_props(IntPtr body, double[] numbers, int most);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_thing_bores(IntPtr body, int kind, int n, double[] places, int salvo);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_muzzles(IntPtr body, int i, int all, double[] places);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_blows(IntPtr body, double pace, int go);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_strike_at(IntPtr body, double[] at);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_near(IntPtr body, int n, double[] rods);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_near_body(IntPtr body, IntPtr other, int who);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_shapes(IntPtr body, int who, double[] numbers, int n);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_met(IntPtr body, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern double cm_body_coming(IntPtr body, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_parry(IntPtr body, double[] coming, int by);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_hit_on(IntPtr body, int on);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_stance(IntPtr body, int stance);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_scabbard(IntPtr body, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern double cm_body_drawn(IntPtr body);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern double cm_body_reach_of(IntPtr body, int kit);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_work(IntPtr body, double[] work);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_work_spot(IntPtr body, int side, double[] nine);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern double cm_body_work_from(IntPtr body, int kit, double[] at, double[] into, double deep, double heading, double ground, double[] three);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int cm_body_worked(IntPtr body, double[] numbers);
        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void cm_body_head(IntPtr body, double[] seven);

        IntPtr mem, fallsRoom, wingsRoom;
        GCHandle grid;                           // a ground given as a grid is not copied by the library: kept here
        Body kept;                               // the mount, while ridden
        readonly double[] state = new double[8], at = new double[3], args = new double[16];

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
            if (fallsRoom != IntPtr.Zero) { Marshal.FreeHGlobal(fallsRoom); fallsRoom = IntPtr.Zero; }
            if (wingsRoom != IntPtr.Zero) { Marshal.FreeHGlobal(wingsRoom); wingsRoom = IntPtr.Zero; }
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
        /// <summary>One blow with the blade: 1 a slash, 2 a chop, 3 a thrust, 4 a backhand, 5 from below (two hands), 6 out of the scabbard (a katana that is
        /// put away: with Armed set in the same step). The next one can follow as soon as a cut is done.</summary>
        public void Swing(int kind) { Input[54] = kind; }
        public void Swing(Blow kind) { Input[54] = (int)kind; }
        /// <summary>How a sword is held with both hands between blows, until it is said anew (AsItComes: before him, and lower when he has stood for a while).</summary>
        public void HoldSword(Stance how) { cm_body_stance(mem, (int)how); }
        /// <summary>How far a blade is drawn: 0 at home, from 0.24 on it slides, from 0.7 on its point is free, 1 in the hand (or both). Armed draws it and puts it away.</summary>
        public double Drawn => cm_body_drawn(mem);
        /// <summary>What it is drawn from, fourteen numbers: whose it is (as Thing), its mouth (x, y, z), the way it goes, the side the blade's back is on, its end,
        /// how much the left hand has it. False: there is none.</summary>
        public bool Scabbard(double[] numbers) { if (numbers == null || numbers.Length < 14) throw new ArgumentException("room for fourteen numbers"); return cm_body_scabbard(mem, numbers) != 0; }
        /// <summary>How far from him a slash with that kit lands, without the step (m): for whoever keeps his distance.</summary>
        public double ReachOf(Kit kit) { return cm_body_reach_of(mem, (int)kit); }
        // ---- work with tools: Kit.Hammer, Axe, Pickaxe, Shovel, for everybody (carried on the shoulder: HoldSword(Stance.OnShoulder))
        /// <summary>He works with the tool in his hands, from now until StopWork, as long as he stands: at something before him (WorkSpot says at what), or at
        /// that place. into: which way the tool goes into it (x, y, z; else down); rate: blows in a second (0: as people do); deep: how deep it goes in (m; below
        /// 0: as it does); hold: where his other hand holds what the hammer hits; to: where he throws what he digs up.</summary>
        public void Work() { var w = new double[19]; w[0] = 1; cm_body_work(mem, w); }
        public void Work(double x, double y, double z, double[] into = null, double rate = 0, double deep = -1, double[] hold = null, double[] to = null)
        {
            var w = new double[19]; w[0] = 2; w[1] = x; w[2] = y; w[3] = z; w[8] = rate;
            if (into != null) { w[4] = 1; Array.Copy(into, 0, w, 5, 3); }
            if (hold != null) { w[9] = 1; Array.Copy(hold, 0, w, 10, 3); }
            if (deep >= 0) { w[13] = 1; w[14] = deep; }
            if (to != null) { w[15] = 1; Array.Copy(to, 0, w, 16, 3); }
            cm_body_work(mem, w);
        }
        public void StopWork() { cm_body_work(mem, null); }
        /// <summary>What he would work on if he is not told: at, into, to (nine numbers); fromTheSide: a nail in a wall, a tree. False: he has no tool in his hands.</summary>
        public bool WorkSpot(double[] numbers, bool fromTheSide = false) { if (numbers == null || numbers.Length < 9) throw new ArgumentException("room for nine numbers"); return cm_body_work_spot(mem, fromTheSide ? 1 : 0, numbers) != 0; }
        /// <summary>Where to stand for a piece of work: place[0] x, [1] z, [2] the heading, as Place takes them. heading: which way he would rather face; ground: how
        /// high the floor is there. Gives how far off that is (m), or -1: that is no tool.</summary>
        public double WorkFrom(Kit tool, double[] at, double[] into, double[] place, double deep = -1, double heading = 0, double ground = 0)
        {
            if (at == null || at.Length < 3 || place == null || place.Length < 3) throw new ArgumentException("three numbers each");
            return cm_body_work_from(mem, (int)tool, at, into, deep, heading, ground, place);
        }
        /// <summary>What the tool did in the last step, fifteen numbers: a ToolWork, which tool (a Thing), the how manieth, where x y z, the way it goes x y z (a
        /// throw: how fast), how fast the tool is (m/s), what weighs that much (kg), where a throw comes down x y z and in how many seconds. False: nothing.</summary>
        public bool Worked(double[] numbers) { if (numbers == null || numbers.Length < 15) throw new ArgumentException("room for fifteen numbers"); return cm_body_worked(mem, numbers) != 0; }
        /// <summary>How the blows are done from now on: pace (1: as fast as people are), and whether he goes on from where one took him
        /// instead of stepping back.</summary>
        public void Blows(double pace = 1, bool goesOn = false) { cm_body_blows(mem, pace, goesOn ? 1 : 0); }
        /// <summary>Where the blows go that are asked for from now on (the input Track moves it until a cut begins); StrikeAhead: nowhere in particular again.</summary>
        public void StrikeAt(double x, double y, double z) { cm_body_strike_at(mem, new[] { x, y, z }); }
        public void StrikeAhead() { cm_body_strike_at(mem, null); }

        // ---- two who fight
        /// <summary>What his blade can meet, until others are given: another one's body as it stands now (give it before every step),
        /// or rods, ten numbers each: from x y z, to x y z, how thick, how much it gives way (0 hard, 1 the blade goes through, below 0 as
        /// usual), a Rod, and whose (a number of your own). At most 64. null: nothing.</summary>
        public void Near(Body other, int who = 1) { cm_body_near_body(mem, other == null ? IntPtr.Zero : other.mem, who); }
        public void Near(double[] rods) { cm_body_near(mem, rods == null ? 0 : rods.Length / 10, rods); }
        /// <summary>This body as a blade meets it, ten numbers a rod, as Near takes them (room for 240 is enough for anybody). How many there are.</summary>
        public int Shapes(int who, double[] numbers) { return cm_body_shapes(mem, who, numbers, numbers.Length / 10); }
        /// <summary>What the blade met in the last step: the kind of blow, a Rod, whose, where x y z, which way it went x y z, how fast (m/s),
        /// its push (N s), how much that gives way. numbers: room for twelve. False: nothing.</summary>
        public bool Met(double[] numbers) { if (numbers == null || numbers.Length < 12) throw new ArgumentException("room for twelve numbers"); return cm_body_met(mem, numbers) != 0; }
        /// <summary>His blow that is on its way: in how many seconds it lands (0: there is none); numbers: where, which way it goes there, which way
        /// the blade points (nine). The other one's Parry takes them.</summary>
        public double Coming(double[] numbers) { if (numbers == null || numbers.Length < 9) throw new ArgumentException("room for nine numbers"); return cm_body_coming(mem, numbers); }
        /// <summary>Ward that blow off, from now until StopParry: with the shield if it comes from the left, from above or straight on, with the blade if
        /// from the right.</summary>
        public void Parry(double[] coming, Ward by = Ward.AsItComes) { if (coming == null || coming.Length < 9) throw new ArgumentException("nine numbers, from Coming"); cm_body_parry(mem, coming, (int)by); }
        public void StopParry() { cm_body_parry(mem, null, 0); }
        /// <summary>A push as Hit, that falls on his shield or his blade: that is knocked aside, and he gets a part of it.</summary>
        public void HitOn(double x, double y, double z, Rod on) { Hit(x, y, z); cm_body_hit_on(mem, on == Rod.Shield ? 1 : on == Rod.Sword ? 2 : 0); }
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

        /// <summary>People: how somebody goes about walking, and how much of it (0.5: half way from the average person; up to 1.5).</summary>
        public void WalkLike(Manner who, double much = 1) { cm_body_manner(mem, (int)who, much, null); }
        /// <summary>The same with sixteen numbers of one's own (c/clio_motion.h: cm_manner).</summary>
        public void WalkLike(double[] own, double much = 1) { if (own == null || own.Length != 16) throw new ArgumentException("a manner: sixteen numbers"); cm_body_manner(mem, 0, much, own); }
        /// <summary>People: how much of what they carry is felt (0..1); what they weigh themselves (kg; 0: 75), a pack on the back, armour on the body.</summary>
        public void Weight(double felt, double mass = 0, double back = 0, double armour = 0) { cm_body_weight(mem, felt, mass, back, armour); }
        /// <summary>How much of the breaks in its movement are taken out of the pose (0..1): an offset that wears off, no delay.</summary>
        public void Ease(double amount) { cm_body_ease(mem, amount); }
        /// <summary>How far the muzzle points down while there is nothing to aim at (0..1).</summary>
        public void Low(double amount) { cm_body_low(mem, amount); }
        /// <summary>What the crates picked up from now on weigh, in kg (0: as a parcel of their size does).</summary>
        public void Parcel(double mass) { cm_body_parcel(mem, mass); }
        /// <summary>The twenty-six numbers of a thing as it is held now (c/clio_motion.h: cm_held; js/thing.js reads them off a model).</summary>
        public double[] ThingNow(Thing kind) { var v = new double[26]; cm_body_thing_now(mem, (int)kind, v); return v; }
        /// <summary>A thing of one's own in place of the built-in one; null: the built-in one again.</summary>
        public void Hold(Thing kind, double[] numbers) { if (numbers != null && numbers.Length != 26) throw new ArgumentException("a thing: twenty-six numbers"); cm_body_thing(mem, (int)kind, numbers); }
        /// <summary>What a gun for the shoulder needs besides, after Hold: how high on its rear end the middle of the butt plate is, how high above the
        /// bore the line of sight runs, the nearest place along it for the other hand, and seconds to load one round where it is loaded round
        /// by round (0: by magazines). What is left out stays as it is. js/thing.js reads the first three off a model.</summary>
        public void Shoulder(Thing kind, double butt = double.NaN, double eye = double.NaN, double near = double.NaN, double each = double.NaN) { cm_body_thing_hold(mem, (int)kind, new double[] { butt, eye, near, each }); }
        /// <summary>What is in the hands now, fourteen numbers for each thing: its kind (as Thing), its rear end (x, y, z), the way it points, its up, how
        /// far back a fore-end that is worked is (m), 1 while the other hand has a round for it, the flash at its muzzle, how much it is put
        /// away. In the library's axes: x forward, y up, z right. Returns how many things.</summary>
        public int Props(double[] numbers) { return cm_body_props(mem, numbers, numbers.Length / 14); }
        /// <summary>Where the shots come out of a gun, after Hold: three numbers for each barrel (at most eight; none: at its end), along it from its rear end,
        /// up, to the right; and how many go off together with one shot (1: they take turns). js/thing.js finds them on a model.</summary>
        public void Barrels(Thing kind, double[] places, int together = 1) { cm_body_thing_bores(mem, (int)kind, places == null ? 0 : places.Length / 3, places, together); }
        /// <summary>And where that is now, for a flash: the ends of the barrels the last shot went through, or of every one, of the i-th thing in the
        /// hands. places: room for twenty-four numbers, in the library's axes. Returns how many barrels.</summary>
        public int Muzzles(int i, bool all, double[] places) { if (places == null || places.Length < 24) throw new ArgumentException("room for twenty-four numbers"); return cm_body_muzzles(mem, i, all ? 1 : 0, places); }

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
            return CallFor(call, a) == 1;
        }
        int CallFor(int call, double[] a)
        {
            for (int i = 0; i < args.Length; i++) args[i] = i < a.Length ? a[i] : 0;
            return cm_body_call(mem, call, args);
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

        // ---- people: knocked down by a force and up again, over what lies about, on wings. The room it takes (about a
        // third of a megabyte for falls, a quarter for wings) is made the first time one of these is asked for.
        void MakeFalls() { if (fallsRoom == IntPtr.Zero) { fallsRoom = Marshal.AllocHGlobal(cm_body_falls_size()); cm_body_give_falls(mem, fallsRoom); } }
        void MakeWings() { if (wingsRoom == IntPtr.Zero) { wingsRoom = Marshal.AllocHGlobal(cm_body_wings_size()); cm_body_give_wings(mem, wingsRoom); } }

        /// <summary>A push of so many newton-seconds: for a person of 75 kg some 60 a shove in a crowd, 120 a real one,
        /// 250 a tackle, 500 a car. upAfter: up again after lying still for so many seconds (below 0: he stays down).
        /// heading: the way to face in the end. fetch: what was dropped is picked up again.</summary>
        public Knocked Knock(double x, double y, double z, Where where = Where.Chest, double upAfter = 1.2, bool knockedOut = false,
                             double mass = 0, double steady = 1, double? heading = null, Way way = Way.Any, double pace = 1, bool fetch = true)
        {
            MakeFalls();
            return (Knocked)Math.Max(CallFor(20, new double[] { x, y, z, (int)where, knockedOut ? 1 : 0, mass, steady, upAfter, heading.HasValue ? 1 : 0, heading ?? 0, (int)way, pace, fetch ? 1 : 0 }), 0);
        }
        /// <summary>Up from the ground, if he lies there.</summary>
        public bool GetUp(double? heading = null, Way way = Way.Any, double pace = 1, bool fetch = true)
        {
            return CallFor(21, new double[] { heading.HasValue ? 1 : 0, heading ?? 0, (int)way, pace, fetch ? 1 : 0 }) > 0;
        }
        /// <summary>What lies about, six numbers each: x and z of its middle, how deep, high and wide it is, its yaw (at
        /// most 64). What a person sees he steps over or onto; what he does not see he trips over.</summary>
        public void Things(double[] things) { MakeFalls(); cm_body_things(mem, (things ?? new double[0]).Length / 6, things); }
        /// <summary>Slippery places, four numbers each: x, z, radius, hold (0.25 wet tiles, 0.12 oil, 0.05 ice; it is 0.7 elsewhere). At most 32.</summary>
        public void Slippery(double[] places) { MakeFalls(); cm_body_floor(mem, (places ?? new double[0]).Length / 4, places); }
        /// <summary>heed: how often he sees what lies there, and how careful he is where it is slippery (0..1); steady: how
        /// well he catches himself (1 as people do); upAfter: up again after so many seconds (below 0: he stays down).</summary>
        public void Minds(double heed, double steady = 1, double upAfter = 1.2, Way way = Way.Any, double pace = 1, bool fetch = true) { cm_body_minds(mem, heed, steady, upAfter, (int)way, pace, fetch ? 1 : 0); }
        /// <summary>A model thicker than the stand-in: its surface, five numbers a point (c/clio_motion.h: cm_hull_point; at most 512;
        /// null: the stand-in's own), which is what he lies on; and how far its chest reaches to the front and to the sides, its
        /// hips to the side, how thick a forearm is and how high the shoulders stand, in metres: how he holds things.</summary>
        public int Surface(double[] points) { MakeFalls(); return points == null ? cm_body_hull(mem, -1, null) : cm_body_hull(mem, points.Length / 5, points); }
        public void Build(double chestFront, double chestSide, double hipSide = 0, double forearm = 0, double shoulders = 0) { cm_body_bulk(mem, new double[] { chestFront, chestSide, hipSide, forearm, shoulders }); }
        public void PlainBuild() { cm_body_bulk(mem, null); }
        /// <summary>Where such a model's head is, for aiming: how far in front the hollow of the right shoulder is (below -1: not known); where the
        /// neck begins (ahead, up from the point between the shoulders) and how long it is; where a line of sight passes the head, from its
        /// joint (ahead, up, right). js/model.js measures them (pocket, nape, face). null for the arrays: as the stand-in.</summary>
        public void Head(double pocket, double[] nape, double[] face) { cm_body_head(mem, nape == null || face == null ? null : new double[] { pocket, nape[0], nape[1], nape[2], face[0], face[1], face[2] }); }
        /// <summary>How many things he has dropped that still lie there.</summary>
        public int Dropped => cm_body_lost(mem);
        /// <summary>What happened in the last step, eleven numbers for each: the event (as Event, plus one), leg, Part, kind,
        /// how hard (m/s), share of the weight, over (1: more than he can catch; of a pump and a scabbard: its way), x, y, z, last (s). For sound and dust. Returns how many.</summary>
        public int Happened(double[] numbers) { return cm_body_happened(mem, numbers, numbers.Length / 11); }

        /// <summary>A pair of wings (span in metres, tip to tip; 0: as fits), for a person or in place of a dragon's own.</summary>
        public bool Wear(Wings kind, double span = 0) { MakeWings(); return CallFor(22, new double[] { (int)kind, span }) == 1; }
        public bool TakeOffOnWings() => Call(23);
        public bool ComeDown() => Call(24);
        /// <summary>The wings worn: how many corners each has, how many numbers its index. False for none.</summary>
        public bool WingCounts(out int corners, out int indices) { var c = new int[4]; bool has = wingsRoom != IntPtr.Zero && cm_body_wing_counts(mem, c) != 0; corners = c[0]; indices = c[1]; return has; }
        /// <summary>What stays as long as the kind does: three corners to a face, and r, g, b of each corner (0..1, linear).</summary>
        public void WingLook(int[] index, float[] colors) { cm_body_wing_look(mem, index, colors); }
        /// <summary>One wing (0 the right, 1 the left) as it is now: corners and normals, three numbers each, in the library's
        /// axes or by frame (twelve numbers: three rows of a matrix, then an offset).</summary>
        public int Wing(int side, double[] frame, float[] corners, float[] normals, double[] joints = null) { return cm_body_wing(mem, side, frame, corners, normals, joints); }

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
