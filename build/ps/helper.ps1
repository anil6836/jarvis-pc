# Jarvis PC - Windows helper. Started once by Jarvis PC, then reads one JSON command per line on stdin
# and writes one JSON answer per line on stdout:  in {"id":1,"cmd":"volume_get","args":{}}  out {"id":1,"ok":true,"data":{...}}
# It never types text, never reads passwords, never touches files. Only: sound, media keys and Windows' own
# "now playing" sessions (pause / play / next), brightness, battery, the Start-menu app list, starting / closing
# apps, which window is in front, and sleep.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace JarvisPc {
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int f(); int g(); int h(); int i();
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int j();
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int k(); int l(); int m(); int n();
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev);
  }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int f();
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }

  public static class Audio {
    static IAudioEndpointVolume Vol() {
      var en = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
      IMMDevice dev = null;
      Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));
      IAudioEndpointVolume epv = null;
      var id = typeof(IAudioEndpointVolume).GUID;
      Marshal.ThrowExceptionForHR(dev.Activate(ref id, 23, 0, out epv));
      return epv;
    }
    public static float Level {
      get { float v = -1; Marshal.ThrowExceptionForHR(Vol().GetMasterVolumeLevelScalar(out v)); return v; }
      set { Marshal.ThrowExceptionForHR(Vol().SetMasterVolumeLevelScalar(value, Guid.Empty)); }
    }
    public static bool Mute {
      get { bool m; Marshal.ThrowExceptionForHR(Vol().GetMute(out m)); return m; }
      set { Marshal.ThrowExceptionForHR(Vol().SetMute(value, Guid.Empty)); }
    }
  }

  public static class Keys {
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    public static void Tap(byte vk) { keybd_event(vk, 0, 1, UIntPtr.Zero); keybd_event(vk, 0, 3, UIntPtr.Zero); }
  }

  public static class Screen {
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    // Screen off (on Modern Standby laptops this also starts standby). PostMessage never waits for other windows.
    public static bool Off() { return PostMessage(new IntPtr(0xFFFF), 0x0112, new IntPtr(0xF170), new IntPtr(2)); }
  }

  public static class Front {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    public static string[] Info() {
      IntPtr h = GetForegroundWindow();
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      uint pid; GetWindowThreadProcessId(h, out pid);
      string name = "";
      try { name = Process.GetProcessById((int)pid).ProcessName; } catch { }
      return new string[] { name, sb.ToString(), pid.ToString() };
    }
  }
}
'@

# ---- Windows' own "now playing" sessions (YouTube in Chrome / Edge, Spotify, VLC ...) ----
# A real pause / play for the right app, instead of a media key that only toggles (and may reach the wrong app).
# Jarvis PC's own voice is never one of them (left out by name; Electron's media-key handling is also off).
$script:smtc = $null
$script:asTask = $null
function Await($op, $type) {
  $t = $script:asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $t.Wait(5000)) { throw "media timeout" }
  return $t.Result
}
function Get-Smtc {
  if ($script:smtc) { return $script:smtc }
  try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
    $script:asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
    $script:smtc = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  } catch { $script:smtc = $null; throw "smtc_unavailable" }
  if (-not $script:smtc) { throw "smtc_unavailable" }
  return $script:smtc
}
function Status($s) { return [string]$s.GetPlaybackInfo().PlaybackStatus }
function Media($act) {
  $m = Get-Smtc
  $all = @($m.GetSessions() | Where-Object { [string]$_.SourceAppUserModelId -notmatch 'jarvis|electron' })
  if (-not $all.Count) { return @{ act = $act; none = $true } }
  $playing = @($all | Where-Object { (Status $_) -eq 'Playing' })
  $cur = $m.GetCurrentSession()
  if ($cur -and ([string]$cur.SourceAppUserModelId -match 'jarvis|electron')) { $cur = $null }
  if ($act -eq 'toggle') { if ($playing.Count) { $act = 'pause' } else { $act = 'play' } }
  $done = @()
  if ($act -eq 'pause') {
    if (-not $playing.Count) { return @{ act = $act; nothing = $true } }
    foreach ($s in $playing) { if (Await ($s.TryPauseAsync()) ([bool])) { $done += [string]$s.SourceAppUserModelId } }
  } elseif ($act -eq 'play') {
    if ($playing.Count) { return @{ act = $act; already = $true; app = [string]$playing[0].SourceAppUserModelId } }
    $t = $null
    if ($cur -and (Status $cur) -eq 'Paused') { $t = $cur }
    if (-not $t) { $t = @($all | Where-Object { (Status $_) -eq 'Paused' }) | Select-Object -First 1 }
    if (-not $t) { return @{ act = $act; nothing = $true } }
    if (Await ($t.TryPlayAsync()) ([bool])) { $done += [string]$t.SourceAppUserModelId }
  } elseif ($act -eq 'next' -or $act -eq 'previous') {
    $t = $null
    if ($playing.Count) { $t = $playing[0] } elseif ($cur) { $t = $cur } else { $t = $all[0] }
    if ($act -eq 'next') { $ok = Await ($t.TrySkipNextAsync()) ([bool]) } else { $ok = Await ($t.TrySkipPreviousAsync()) ([bool]) }
    if ($ok) { $done += [string]$t.SourceAppUserModelId }
  } else { throw "unknown media act" }
  Start-Sleep -Milliseconds 400
  $now = @($all | Where-Object { (Status $_) -eq 'Playing' }).Count
  return @{ act = $act; done = @($done); playingNow = $now }
}

function Answer($id, $ok, $data, $err) {
  $o = [ordered]@{ id = $id; ok = $ok }
  if ($ok) { $o.data = $data } else { $o.error = "$err" }
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}

function Run($cmd, $a) {
  switch ($cmd) {
    'ping' { return @{ pong = $true; ps = $PSVersionTable.PSVersion.ToString() } }
    'volume_get' { return @{ level = [int][math]::Round([JarvisPc.Audio]::Level * 100); muted = [JarvisPc.Audio]::Mute } }
    'volume_set' {
      $l = [math]::Max(0, [math]::Min(100, [int]$a.level))
      [JarvisPc.Audio]::Level = [single]($l / 100)
      if ($l -gt 0) { [JarvisPc.Audio]::Mute = $false }
      return @{ level = $l; muted = [JarvisPc.Audio]::Mute }
    }
    'mute' { [JarvisPc.Audio]::Mute = [bool]$a.on; return @{ muted = [JarvisPc.Audio]::Mute } }
    'key' {
      $vk = @{ play_pause = 0xB3; next = 0xB0; previous = 0xB1; stop = 0xB2 }[[string]$a.key]
      if (-not $vk) { throw "unknown key" }
      [JarvisPc.Keys]::Tap([byte]$vk); return @{ sent = [string]$a.key }
    }
    'brightness_get' {
      $b = $null
      try { $b = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1 } catch { }
      if (-not $b) { throw "no built-in screen brightness" }
      return @{ level = [int]$b.CurrentBrightness }
    }
    'brightness_set' {
      $l = [math]::Max(0, [math]::Min(100, [int]$a.level))
      $m = $null
      try { $m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1 } catch { }
      if (-not $m) { throw "no built-in screen brightness" }
      Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte]$l } | Out-Null
      Start-Sleep -Milliseconds 350
      $now = -1
      try { $now = [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness } catch { }
      return @{ level = $l; now = $now }
    }
    'battery' {
      $b = Get-CimInstance -ClassName Win32_Battery | Select-Object -First 1
      if (-not $b) { return @{ present = $false } }
      $st = [int]$b.BatteryStatus
      return @{ present = $true; percent = [int]$b.EstimatedChargeRemaining; charging = ($st -eq 2 -or ($st -ge 6 -and $st -le 9)) }
    }
    'apps' {
      $list = Get-StartApps | ForEach-Object { @{ name = $_.Name; id = $_.AppID } }
      return @{ apps = @($list) }
    }
    'launch' {
      $id = [string]$a.id
      if (-not $id) { throw "no app id" }
      Start-Process -FilePath 'explorer.exe' -ArgumentList ('"shell:AppsFolder\' + $id + '"')
      return @{ started = $true }
    }
    'windows' {
      $w = Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { @{ name = $_.ProcessName; pid = $_.Id; title = $_.MainWindowTitle } }
      return @{ windows = @($w) }
    }
    'close' {
      $p = Get-Process -Id ([int]$a.pid)
      $done = $p.CloseMainWindow()
      return @{ asked = $done }
    }
    'media' { return Media ([string]$a.act) }
    'front' { $f = [JarvisPc.Front]::Info(); return @{ name = $f[0]; title = $f[1]; pid = [int]$f[2] } }
    'screen_off' { return @{ off = [JarvisPc.Screen]::Off() } }
    default { throw "unknown command" }
  }
}

[Console]::Out.WriteLine('{"id":0,"ok":true,"data":{"ready":true}}')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if (-not $line.Trim()) { continue }
  $id = $null
  try {
    $m = $line | ConvertFrom-Json
    $id = $m.id
    $data = Run ([string]$m.cmd) $m.args
    Answer $id $true $data $null
  } catch {
    Answer $id $false $null ($_.Exception.Message)
  }
}
