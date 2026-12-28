using System;
using System.Runtime.InteropServices;

// Counts the time a game is in front while someone is using the keyboard, mouse or an XInput controller.
sealed class ActivePlay {
    public const double IdleLimit=600;
    // Sleep or a stalled timer leaves a long gap between updates. Only this much of a gap can count.
    public const double LargestCredit=5;
    const int Slots=4;

    [StructLayout(LayoutKind.Sequential)]
    struct LastInput { public uint Size,Time; }
    [StructLayout(LayoutKind.Sequential)]
    public struct Pad {
        public uint Packet;
        public ushort Buttons;
        public byte LeftTrigger,RightTrigger;
        public short LeftX,LeftY,RightX,RightY;
    }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint process);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput info);
    [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint slot,out Pad state);

    readonly int processId;
    readonly Pad?[] pads=new Pad?[Slots];
    double last,lastPadInput=Double.NegativeInfinity;
    int emptySlot;
    bool noXInput;
    public double Seconds {get;private set;}

    public ActivePlay(int processId){this.processId=processId;}

    // Call about once a second with the recording's elapsed seconds.
    public void Update(double now){
        ReadPads(now);
        Credit(now,InFront(),Math.Min(InputIdle(),now-lastPadInput));
    }
    public void Credit(double now,bool inFront,double idle){
        double passed=now-last;
        last=now;
        if(inFront && idle<=IdleLimit)Seconds+=Math.Max(0,Math.Min(passed,LargestCredit));
    }
    public bool InFront(){
        uint owner;
        GetWindowThreadProcessId(GetForegroundWindow(),out owner);
        return owner==(uint)processId;
    }
    public static double InputIdle(){
        var info=new LastInput();
        info.Size=(uint)Marshal.SizeOf(info);
        return GetLastInputInfo(ref info)?unchecked((uint)Environment.TickCount-info.Time)/1000.0:Double.PositiveInfinity;
    }
    void ReadPads(double now){
        if(noXInput)return;
        // Asking about an empty slot is slow, so look at one of them per update.
        emptySlot=(emptySlot+1)%Slots;
        try{
            for(int slot=0;slot<Slots;slot++){
                if(pads[slot]==null && slot!=emptySlot)continue;
                Pad state;
                if(XInputGetState((uint)slot,out state)!=0){pads[slot]=null;continue;}
                if(pads[slot]==null)pads[slot]=state;
                else if(PadUsed(pads[slot].Value,state)){pads[slot]=state;lastPadInput=now;}
            }
        }catch(DllNotFoundException){noXInput=true;} catch(EntryPointNotFoundException){noXInput=true;}
    }
    // A worn stick changes the packet number on its own, so a packet change also needs a real movement.
    public static bool PadUsed(Pad before,Pad now){
        const int stick=4000,trigger=30;
        return now.Packet!=before.Packet && (now.Buttons!=before.Buttons ||
            Math.Abs(now.LeftTrigger-before.LeftTrigger)>trigger || Math.Abs(now.RightTrigger-before.RightTrigger)>trigger ||
            Math.Abs(now.LeftX-before.LeftX)>stick || Math.Abs(now.LeftY-before.LeftY)>stick ||
            Math.Abs(now.RightX-before.RightX)>stick || Math.Abs(now.RightY-before.RightY)>stick);
    }
}
