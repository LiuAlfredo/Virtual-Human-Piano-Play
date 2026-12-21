param([string] $OutputPath)

$ErrorActionPreference = 'Stop'
$requestedOutput = if ($OutputPath) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath) }
if ($requestedOutput -and (Test-Path -LiteralPath $requestedOutput)) { throw "Desktop output already exists: $requestedOutput" }
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
$root = (Get-Location).Path
$productVersion = (Get-Content -Raw package.json | ConvertFrom-Json).version
if ($productVersion -notmatch '^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$') { throw 'Invalid package version' }
$fileVersion = ($productVersion -split '-', 2)[0] + '.0'
$work = Join-Path $root '.work/desktop'
$stage = Join-Path $work ('package-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$version = '1.0.4402.50'
$sdk = Join-Path $work "webview-$version"
$archive = "$work/sdk.zip"
if (!(Test-Path -LiteralPath $archive)) {
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $archive
}
if ((Get-FileHash -LiteralPath $archive).Hash -ne 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B') { throw 'WebView2 SDK checksum mismatch' }
if (!(Test-Path -LiteralPath $sdk)) { Expand-Archive -LiteralPath $archive -DestinationPath $sdk }
$lib = "$sdk\lib\net462"
$node = (Get-Command node.exe).Source
$nodeVersion = & $node -v
if (!(Test-Path -LiteralPath "$work/$nodeVersion-LICENSE.txt")) {
    Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$nodeVersion/LICENSE" -OutFile "$work/$nodeVersion-LICENSE.txt"
}
if (!(Test-Path -LiteralPath "$work/GPL-3.0.txt")) {
    Invoke-WebRequest 'https://www.gnu.org/licenses/gpl-3.0.txt' -OutFile "$work/GPL-3.0.txt"
}
Copy-Item -LiteralPath $node,"$work/$nodeVersion-LICENSE.txt","$work/GPL-3.0.txt","$lib\Microsoft.Web.WebView2.Core.dll","$lib\Microsoft.Web.WebView2.WinForms.dll","$sdk/runtimes/win-x64/native/WebView2Loader.dll" -Destination $stage
Copy-Item -LiteralPath "$sdk/LICENSE.txt" -Destination "$stage/WebView2-LICENSE.txt"
Copy-Item -LiteralPath "$sdk/NOTICE.txt" -Destination "$stage/WebView2-NOTICE.txt"
Copy-Item -LiteralPath 'node_modules/three/LICENSE' -Destination "$stage/three-LICENSE.txt"
Copy-Item -LiteralPath 'assets','library','vendor','src','studio.html','render.mjs','studio.mjs','README.md','package.json' -Destination $stage -Recurse
New-Item -ItemType Directory "$stage/node_modules" | Out-Null
foreach ($module in '@tonejs','@ffmpeg-installer','@ffprobe-installer','playwright-core','safer-buffer','iconv-lite','midi-file','array-flatten') {
    Copy-Item -LiteralPath "node_modules/$module" -Destination "$stage/node_modules" -Recurse
}
& $node node_modules/esbuild/bin/esbuild src/film.js --bundle --minify --format=iife "--outfile=$stage/film.bundle.js"
if ($LASTEXITCODE) { throw 'Failed to build renderer' }
& $node node_modules/esbuild/bin/esbuild src/score-worker.mjs --bundle --platform=node --format=esm "--outfile=$stage/score-worker.bundle.mjs"
if ($LASTEXITCODE) { throw 'Failed to build score preparation worker' }

Add-Type -AssemblyName System.Drawing
$icon = [IO.BinaryWriter]::new([IO.File]::Create("$work\piano.ico"))
$sizes = @(16,32,48,64,128,256)
$icon.Write([uint16]0)
$icon.Write([uint16]1)
$icon.Write([uint16]$sizes.Count)
$images = @()
$offset = 6+16*$sizes.Count
foreach ($size in $sizes) {
    $image = [Drawing.Bitmap]::new($size,$size)
    $g = [Drawing.Graphics]::FromImage($image)
    $g.SmoothingMode = 'AntiAlias'
    $g.ScaleTransform($size/256.0,$size/256.0)
    $bounds = [Drawing.Rectangle]::new(4,4,248,248)
    $background = [Drawing.Drawing2D.LinearGradientBrush]::new($bounds,[Drawing.Color]::FromArgb(26,53,94),[Drawing.Color]::FromArgb(14,8,43),50.0)
    $g.FillEllipse($background,$bounds)
    $dark = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(16,20,55))
    $glow = [Drawing.Drawing2D.LinearGradientBrush]::new($bounds,[Drawing.Color]::Cyan,[Drawing.Color]::Violet,20.0)
    $g.DrawEllipse([Drawing.Pen]::new($glow,6),$bounds)
    for ($i=0;$i -lt 5;$i++) {
        $g.FillRectangle($glow,48+33*$i,100,28,91)
        if ($i -in 0,1,3) { $g.FillRectangle($dark,68+33*$i,99,21,52) }
    }
    $g.FillPolygon([Drawing.Brushes]::White,[Drawing.Point[]]@('128,19','136,48','165,56','136,64','128,93','120,64','91,56','120,48'))
    $mem=[IO.MemoryStream]::new()
    $image.Save($mem,[Drawing.Imaging.ImageFormat]::Png)
    $images+=,($mem.ToArray())
    $icon.Write([byte]($size%256))
    $icon.Write([byte]($size%256))
    $icon.Write([uint16]0)
    $icon.Write([uint16]1)
    $icon.Write([uint16]32)
    $icon.Write([uint32]$mem.Length)
    $icon.Write([uint32]$offset)
    $offset += $mem.Length
    $g.Dispose()
    $image.Dispose()
    $mem.Dispose()
}
foreach ($data in $images) { $icon.Write([byte[]]$data) }
$icon.Dispose()

$zip = "$work\payload.zip"
[IO.File]::Create($zip).Dispose()
$stream = [IO.File]::OpenWrite($zip)
try { [IO.Compression.ZipFile]::CreateFromDirectory($stage,$stream,[IO.Compression.CompressionLevel]::Optimal,$false) }
finally { $stream.Dispose() }
$id = (Get-FileHash $zip).Hash.Substring(0,16)
Set-Content "$work\Build.cs" @"
static class Build {
    public const string Payload = "app-$id";
    public const string Version = "$fileVersion";
    public const string ProductVersion = "$productVersion";
}
"@
$csc="$env:windir/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
& $csc /nologo /optimize+ /target:winexe /platform:x64 /codepage:65001 "/win32icon:$work\piano.ico" "/resource:$zip,payload" "/out:$work\钢琴影室.exe" /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" "$work\Build.cs" desktop\Studio.cs
if ($LASTEXITCODE) { throw 'Desktop compilation failed' }
$outExe = if ($requestedOutput) { $requestedOutput } else { Join-Path (Split-Path $root -Parent) '钢琴影室.exe' }
New-Item -ItemType Directory -Path (Split-Path $outExe -Parent) -Force | Out-Null
Copy-Item -LiteralPath "$work\钢琴影室.exe" -Destination $outExe -Force
Get-Item -LiteralPath $outExe | Select-Object FullName,Length
