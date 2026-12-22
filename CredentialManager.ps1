$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class XmuVault {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct Credential {
        public uint Flags, Type;
        public string TargetName, Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist, AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias, UserName;
    }
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredWriteW(ref Credential item, uint flags);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredReadW(string target, uint type, uint flags, out IntPtr item);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredDeleteW(string target, uint type, uint flags);
    [DllImport("advapi32.dll")]
    static extern void CredFree(IntPtr item);
    public static void Run(string action, string id) {
        string target = "Magpie XMU Token/" + Guid.Parse(id).ToString();
        if (action == "remove") {
            if (!CredDeleteW(target, 1, 0) && Marshal.GetLastWin32Error() != 1168) throw new Exception();
        } else if (action == "add") {
            using (var input = new System.IO.MemoryStream()) {
                Console.OpenStandardInput().CopyTo(input);
                if (input.Length == 0 || input.Length > 2560) throw new Exception();
                var pin = GCHandle.Alloc(input.GetBuffer(), GCHandleType.Pinned);
                try {
                    var item = new Credential { Type = 1, TargetName = target, Persist = 2,
                        UserName = "XMU Token", CredentialBlob = pin.AddrOfPinnedObject(),
                        CredentialBlobSize = (uint)input.Length };
                    if (!CredWriteW(ref item, 0)) throw new Exception();
                } finally { pin.Free(); }
            }
        } else if (action == "read") {
            IntPtr ptr;
            if (!CredReadW(target, 1, 0, out ptr)) throw new Exception();
            try {
                var item = (Credential)Marshal.PtrToStructure(ptr, typeof(Credential));
                var data = new byte[item.CredentialBlobSize];
                Marshal.Copy(item.CredentialBlob, data, 0, data.Length);
                Console.OpenStandardOutput().Write(data, 0, data.Length);
            } finally { CredFree(ptr); }
        } else throw new Exception();
    }
}
'@
[XmuVault]::Run($env:XMU_VAULT_ACTION, $env:XMU_VAULT_ID)
