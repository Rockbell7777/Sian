import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'

export function checkIcon(pid,reference) {
  // Compare both HICONs to the shared ICO or the packaged launcher.
  const command=String.raw`
    $ErrorActionPreference='Stop'
    Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class WindowIcons {
  [DllImport("shell32.dll", CharSet=CharSet.Unicode)]
  static extern uint ExtractIconEx(string path,int index,out IntPtr large,out IntPtr small,uint count);
  [DllImport("user32.dll")]
  static extern IntPtr SendMessageTimeout(IntPtr w,uint message,IntPtr type,IntPtr value,uint flags,uint timeout,out IntPtr result);
  static bool Match(IntPtr hwnd, int type, IntPtr expected) {
    IntPtr actual;
    SendMessageTimeout(hwnd,0x7f,new IntPtr(type),IntPtr.Zero,2,500,out actual);
    if(actual==IntPtr.Zero) {Console.Error.WriteLine("No HICON "+type);return false;}
    using(var a=Icon.FromHandle(actual).ToBitmap())
    using(var b=Icon.FromHandle(expected).ToBitmap()) {
      if(a.Size!=b.Size) {Console.Error.WriteLine("HICON "+type+" "+a.Size+" / "+b.Size);return false;}
      for(int y=0;y<a.Height;y++) for(int x=0;x<a.Width;x++)
        if(a.GetPixel(x,y)!=b.GetPixel(x,y)) {Console.Error.WriteLine("HICON "+type+" first mismatch "+x+","+y);return false;}
      return true;
    }
  }
  public static bool Check(IntPtr hwnd,string path) {
    IntPtr large,small;
    ExtractIconEx(path,0,out large,out small,1);
    if (large==IntPtr.Zero || small==IntPtr.Zero) throw new Exception("Missing reference icon");
    return Match(hwnd,0,small) && Match(hwnd,1,large);
  }
}
'@
    $app=Get-Process -Id $env:SIAN_APP_PID
    for($i=0;$i -lt 15;$i++) {
      if ([WindowIcons]::Check($app.MainWindowHandle,$env:SIAN_CHECK_ICON)) {exit 0}
      Start-Sleep -Milliseconds 200
    }
    throw 'Unexpected window icon'
  `
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{
    env:{...process.env,SIAN_APP_PID:String(pid),SIAN_CHECK_ICON:reference},
    windowsHide:true,encoding:'utf8',timeout:15000})
  assert.equal(result.status,0,result.stderr)
}
