# CLIo Motion for Unity

A package (`package.json`): a component that drives bones from the library, and test scenes in the editor's menu.
See [`../README.md`](../README.md) for how to add it and what it needs.

- `Runtime/ClioMotion.cs`: the C# binding (a copy of `engines/csharp/ClioMotion.cs`; CI checks they are the same).
- `Runtime/ClioMotionBody.cs`: the component.
- `Editor/ClioMotionTests.cs`: the four test scenes.
- `Runtime/Plugins/x86_64/`: where the native library goes (not kept in this repository).
- `Standin~/`: runs the package with a stand-in for Unity's own types, for a test without Unity.

Its arithmetic is tested; it has not yet been run in Unity.
