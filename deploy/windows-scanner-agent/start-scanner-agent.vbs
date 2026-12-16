' Silent background launcher for DMS Local Windows USB Scanner Bridge
Option Explicit

Dim fso, shell, scriptDir, psScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = fso.BuildPath(scriptDir, "dms-local-scanner.ps1")

If fso.FileExists(psScript) Then
  cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """"
  shell.Run cmd, 0, False
End If
