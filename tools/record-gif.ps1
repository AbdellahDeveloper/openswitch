using namespace System.Windows.Media.Imaging
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
Add-Type -AssemblyName PresentationCore
$animation = [IO.MemoryStream]::new()
foreach ($step in 1..7) {
    $encoder = [GifBitmapEncoder]::new()
    $image = [BitmapFrame]::Create([Uri]"$PWD\.local\docs-frames\$step.png")
    $encoder.Frames.Add($image)
    $buffer = [IO.MemoryStream]::new()
    $encoder.Save($buffer)
    $frame = $buffer.ToArray()
    $buffer.Dispose()
    # WPF discards frame delays. Join its local-palette images with GIF89a timing blocks.
    if ($frame[13] -ne 0x2c -or ($frame[10] -band 128) -or $frame[-1] -ne 0x3b) {
        throw 'Unexpected GIF encoder output'
    }
    if ($step -eq 1) {
        $animation.Write($frame,0,13)
        $loop = [byte[]](33,255,11) + [Text.Encoding]::ASCII.GetBytes('NETSCAPE2.0') + [byte[]](3,1,0,0,0)
        $animation.Write($loop,0,$loop.Length)
    }
    $animation.Write([byte[]](33,249,4,4,190,0,0,0),0,8)
    $animation.Write($frame,13,$frame.Length-14)
}
$animation.WriteByte(0x3b)
[IO.File]::WriteAllBytes("$PWD\docs\site\media\setup.gif",$animation.ToArray())
$animation.Dispose()
