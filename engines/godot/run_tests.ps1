# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
#
# Runs the Godot test scenes on Windows.  Godot needs no installing: download "Godot Engine - Windows" from
# godotengine.org, unzip it anywhere, and give this script the path of the program whose name ends in _console.exe
# (that one prints to the terminal):
#
#     .\engines\godot\run_tests.ps1 C:\Tools\Godot_v4.5-stable_win64_console.exe
#     .\engines\godot\run_tests.ps1 C:\Tools\Godot_v4.5-stable_win64_console.exe -Window     (then stays open to look at)
#
# The extension (project\bin\*.dll) must be there: from the Windows binaries of a release, or built (see README).
param([Parameter(Mandatory = $true)][string]$Godot, [switch]$Window)

$project = Join-Path $PSScriptRoot "project"
$dll = Join-Path $project "bin\libclio_motion_godot.windows.template_debug.x86_64.dll"
if (-not (Test-Path $Godot)) { Write-Host "No Godot at $Godot"; exit 2 }
if (-not (Test-Path $dll)) { Write-Host "The extension is not in project\bin. Unzip the Windows binaries over the repository, or build it."; exit 2 }
if (-not (Test-Path (Join-Path $PSScriptRoot "..\..\templates\3d\soldier.glb"))) { Write-Host "templates\3d is missing: run this from a copy of the whole repository."; exit 2 }

Write-Host "Letting Godot look the project over (the first time it finds the extension here) ..."
& $Godot --headless --path $project --import | Out-Null
if ($Window) { & $Godot --path $project }
else { & $Godot --headless --path $project }
exit $LASTEXITCODE
