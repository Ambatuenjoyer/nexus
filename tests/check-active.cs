// Checks ActivePlay. Compile with csc and src/ActivePlay.cs. Pass --window to also open a small test window and
// measure it with the real foreground and input readings. That takes window focus for a few seconds.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

static class CheckActive {
    [DllImport("user32.dll")] static extern void mouse_event(uint flags,int x,int y,uint data,UIntPtr extra);
    static void Expect(bool passed,string what){
        if(!passed){Console.Error.WriteLine("FAIL "+what);Environment.Exit(1);}
    }
    static double Credit(params object[][] updates){
        var play=new ActivePlay(1);
        foreach(var update in updates)play.Credit(Convert.ToDouble(update[0]),(bool)update[1],Convert.ToDouble(update[2]));
        return play.Seconds;
    }
    static object[] At(double now,bool front,double idle){return new object[]{now,front,idle};}
    static void Rules(){
        Expect(Credit(At(1,true,0),At(2,true,0))==2,"counts while in front");
        Expect(Credit(At(1,true,0),At(2,false,0),At(3,true,0))==2,"skips while another window is in front");
        Expect(Credit(At(1,true,600),At(2,true,600.5))==1,"stops after ten minutes without input");
        Expect(Credit(At(1,true,0),At(28801,true,0),At(28802,true,0))==1+ActivePlay.LargestCredit+1,"caps a gap such as sleep");
        Expect(Credit(At(5,true,0),At(4,true,0))==5,"ignores a clock that goes back");
        Expect(Credit(At(1,true,Double.PositiveInfinity))==0,"does not count without an input reading");
        var rest=new ActivePlay.Pad{Packet=1,LeftX=1200};
        Expect(!ActivePlay.PadUsed(rest,new ActivePlay.Pad{Packet=1,LeftX=1200}),"idle controller");
        Expect(!ActivePlay.PadUsed(rest,new ActivePlay.Pad{Packet=9,LeftX=1500}),"noise from a worn stick");
        Expect(ActivePlay.PadUsed(rest,new ActivePlay.Pad{Packet=2,LeftX=1200,Buttons=0x1000}),"button");
        Expect(ActivePlay.PadUsed(rest,new ActivePlay.Pad{Packet=2,LeftX=-32768}),"stick at its limit");
        Expect(ActivePlay.PadUsed(rest,new ActivePlay.Pad{Packet=2,LeftX=1200,RightTrigger=255}),"trigger");
        // Real readings of a process that is not in front, including the controller library.
        var hidden=new ActivePlay(-1);
        for(int i=1;i<9;i++)hidden.Update(i);
        Expect(hidden.Seconds==0,"process without the foreground window");
        Expect(ActivePlay.InputIdle()>=0 && ActivePlay.InputIdle()<Double.PositiveInfinity,"input reading");
    }
    // Returns null when another program takes or gives up the focus, because that says nothing about the counter.
    static double? Measure(ActivePlay play,Stopwatch watch,double seconds,bool front){
        double before=play.Seconds,until=watch.Elapsed.TotalSeconds+seconds,next=0;
        bool steady=true;
        while(watch.Elapsed.TotalSeconds<until){
            Application.DoEvents();
            if(play.InFront()!=front)steady=false;
            if(watch.Elapsed.TotalSeconds>=next){play.Update(watch.Elapsed.TotalSeconds);next=watch.Elapsed.TotalSeconds+.25;}
            System.Threading.Thread.Sleep(10);
        }
        return steady?(double?)(play.Seconds-before):null;
    }
    static bool Window(){
        using(var form=new Form{Text="Nexus active play check",ClientSize=new Size(320,80),StartPosition=FormStartPosition.CenterScreen}){
            form.Show();
            form.Activate();
            Application.DoEvents();
            var play=new ActivePlay(Process.GetCurrentProcess().Id);
            var watch=Stopwatch.StartNew();
            // A mouse movement of zero pixels counts as input and changes nothing.
            mouse_event(1,0,0,0,UIntPtr.Zero);
            double? active=Measure(play,watch,3,true);
            if(active==null)return false;
            Expect(active>2.5 && active<=watch.Elapsed.TotalSeconds,"window in front counted "+active);
            form.WindowState=FormWindowState.Minimized;
            Measure(play,watch,.5,false);
            double? away=Measure(play,watch,2,false);
            if(away==null)return false;
            Expect(away==0,"minimized window counted "+away);
            Console.WriteLine("Window: "+play.Seconds.ToString("0.0")+" active of "+watch.Elapsed.TotalSeconds.ToString("0.0")+" seconds open");
            return true;
        }
    }
    [STAThread] static void Main(string[] args){
        Rules();
        if(args.Length>0 && args[0]=="--window"){
            int attempt=0;
            while(attempt<4 && !Window()){
                attempt++;
                Console.WriteLine("Another window took the focus. Attempt "+attempt+" does not count.");
            }
            Expect(attempt<4,"the test window never kept the focus");
        }
        Console.WriteLine("Active play checks passed");
    }
}
