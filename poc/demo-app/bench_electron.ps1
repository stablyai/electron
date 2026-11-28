Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W32E {
    [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,R2,B; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[W32E]::SetProcessDPIAware() | Out-Null

$electronExe = "C:\electron-poc\src\out\Testing\electron.exe"
$appDir = "C:\electron-poc\test-app"

function Get-ElectronTreeCpu {
    $procs = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.ExecutablePath -eq $electronExe }
    $res = @{ browser = 0.0; gpu = 0.0; renderer = 0.0; other = 0.0 }
    foreach ($p in $procs) {
        try {
            $gp = Get-Process -Id $p.ProcessId -ErrorAction Stop
            $ms = $gp.TotalProcessorTime.TotalMilliseconds
            $cmd = [string]$p.CommandLine
            if ($cmd -match "--type=gpu-process") { $res.gpu += $ms }
            elseif ($cmd -match "--type=renderer") { $res.renderer += $ms }
            elseif ($cmd -match "--type=") { $res.other += $ms }
            else { $res.browser += $ms }
        } catch {}
    }
    return $res
}

function Kill-TestElectron {
    $procs = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.ExecutablePath -eq $electronExe }
    foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 600
}

function Capture-Win($hwnd, $path) {
    $r = New-Object W32E+R
    [W32E]::GetWindowRect($hwnd, [ref]$r) | Out-Null
    $w = $r.R2 - $r.L; $ht = $r.B - $r.T
    if ($w -le 0 -or $ht -le 0) { return }
    $bmp = New-Object System.Drawing.Bitmap($w, $ht)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}

Kill-TestElectron
Write-Output ("{0,-16} {1,9} {2,9} {3,9} {4,9}   (6.0s window, 4.0s warmup)" -f "Mode", "Total%", "Renderer%", "GPU/Viz%", "Browser%")
Write-Output ("-" * 60)

foreach ($mode in @("idle", "css_50", "js10_50", "dcomp_50", "dcomp_showcase")) {
    $env:POC_MODE = $mode
    $p = Start-Process -FilePath $electronExe -ArgumentList $appDir -PassThru
    Start-Sleep -Milliseconds 4000

    if ($mode -eq "dcomp_showcase") {
        $p.Refresh()
        $h = $p.MainWindowHandle
        Capture-Win $h "$appDir\electron_dcomp_f1.png"
        Start-Sleep -Milliseconds 350
        Capture-Win $h "$appDir\electron_dcomp_f2.png"
    }

    $c0 = Get-ElectronTreeCpu
    Start-Sleep -Milliseconds 6000
    $c1 = Get-ElectronTreeCpu

    $dr = [math]::Max(0.0, ($c1.renderer - $c0.renderer) / 60.0)
    $dg = [math]::Max(0.0, ($c1.gpu - $c0.gpu) / 60.0)
    $db = [math]::Max(0.0, ($c1.browser - $c0.browser) / 60.0)
    $do = [math]::Max(0.0, ($c1.other - $c0.other) / 60.0)
    $dt = $dr + $dg + $db + $do
    Write-Output ("{0,-16} {1,8:N2}% {2,8:N2}% {3,8:N2}% {4,8:N2}%" -f $mode, $dt, $dr, $dg, $db)

    Kill-TestElectron
}

# Verify frame 1 and frame 2 differ (proving live DComp animation!)
if ((Test-Path "$appDir\electron_dcomp_f1.png") -and (Test-Path "$appDir\electron_dcomp_f2.png")) {
    $h1 = (Get-FileHash "$appDir\electron_dcomp_f1.png").Hash
    $h2 = (Get-FileHash "$appDir\electron_dcomp_f2.png").Hash
    Write-Output "ANIMATION_CHECK: frame1_vs_frame2_different=$($h1 -ne $h2)"
}
Write-Output "__BENCH_DONE__"
