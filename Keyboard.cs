using System;
using System.Runtime.InteropServices;

// Win64 INPUT contains an aligned union at byte 8. KEYBDINPUT.dwFlags
// follows two WORDs, before the timestamp. Both executables use this layout.
internal static class Keyboard {
    [StructLayout(LayoutKind.Sequential)]
    internal struct KeyData {
        public ushort key,scan;
        public uint flags,time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Explicit, Size=40)]
    internal struct Input {
        [FieldOffset(0)] public uint type;
        [FieldOffset(8)] public KeyData data;
    }
    [DllImport("user32.dll")] static extern uint SendInput(uint count,Input[] keys,int size);
    static Input Key(ushort key,bool up) {
        return new Input{type=1,data=new KeyData{key=key,flags=up?2u:0u}};
    }
    internal static Input[] Sequence(bool shortcut) {
        return shortcut
            ? new Input[]{Key(17,false),Key(16,false),Key(32,false),Key(32,true),Key(16,true),Key(17,true)}
            : new Input[]{Key(13,false),Key(13,true)};
    }
    internal static int Send(bool shortcut) {
        var keys=Sequence(shortcut);
        int size=Marshal.SizeOf(typeof(Input));
        int count=(int)SendInput((uint)keys.Length,keys,size);
        if(count==keys.Length)return 0;
        if(count==0)return 26;
        // A prefix was delivered. Release only outstanding keys, never repeat a press.
        int pending=Math.Min(count,keys.Length-count);
        var release=new Input[pending];
        Array.Copy(keys,keys.Length-pending,release,0,pending);
        SendInput((uint)pending,release,size);
        return 16;
    }
}
