using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("棱镜 · 钢琴影室")]
[assembly: AssemblyProduct("钢琴影室")]
[assembly: AssemblyVersion(Build.Version)]
[assembly: AssemblyFileVersion(Build.Version)]
[assembly: AssemblyInformationalVersion(Build.ProductVersion)]

static class Boot {
    public static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PrismPiano");
    public static readonly string Runtime = Path.Combine(Home, Build.Payload);
    public static string Output;

    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main() {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using (var mutex = new Mutex(true, @"Local\PrismPianoStudio.App", out first)) {
            if (!first) {
                MessageBox.Show("钢琴影室已在运行，请从任务栏打开。", "钢琴影室");
                return;
            }
            try {
                Directory.CreateDirectory(Home);
                AppDomain.CurrentDomain.AssemblyResolve += (sender, e) => {
                    string name = new AssemblyName(e.Name).Name;
                    if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
                    return Assembly.LoadFrom(Path.Combine(Runtime, name + ".dll"));
                };
                Application.Run(new Studio());
            } catch (Exception e) { Fail(e); }
        }
    }

    public static void Fail(Exception e) {
        try { File.WriteAllText(Path.Combine(Home,"startup.log"), e.ToString()); } catch {}
        MessageBox.Show("无法启动钢琴影室。请检查可用空间和 Microsoft Edge WebView2 运行时。\n\n"+e.Message,
            "钢琴影室", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    public static void Prepare() {
        if (!Directory.Exists(Runtime)) {
            // Publish only a fully extracted version. Previous builds never share runtime files.
            string stage = Runtime + ".unpacking";
            Directory.CreateDirectory(stage);
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Read)) {
                foreach (var entry in zip.Entries) {
                    string path = Path.GetFullPath(Path.Combine(stage, entry.FullName));
                    if (!path.StartsWith(stage + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    if (entry.Name.Length > 0) entry.ExtractToFile(path, true);
                }
            }
            Directory.Move(stage, Runtime);
        }
        Output = Path.Combine(Application.StartupPath, "exports");
        try {
            Directory.CreateDirectory(Output);
            using (File.Create(Path.Combine(Output, Path.GetRandomFileName()), 4096, FileOptions.DeleteOnClose)) {}
        } catch (Exception e) {
            if (!(e is UnauthorizedAccessException || e is IOException)) throw;
            Output = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyVideos), "钢琴影室", "exports");
            Directory.CreateDirectory(Output);
        }
    }
}

class Studio : Form {
    readonly Label status = new Label { Text = "棱镜  ·  钢琴影室     正在准备演奏环境…", Dock = DockStyle.Fill,
        TextAlign = ContentAlignment.MiddleCenter, ForeColor = Color.FromArgb(150,230,255), Font = new Font("Microsoft YaHei",14) };
    readonly Process server = new Process();
    readonly string desktopToken = Guid.NewGuid().ToString("N");
    readonly TaskCompletionSource<string> listening = new TaskCompletionSource<string>();
    volatile bool busy, closing;
    IntPtr group;

    public Studio() {
        Text = "棱镜 · 钢琴影室";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(7,12,20);
        StartPosition = FormStartPosition.CenterScreen;
        var screen = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1480,screen.Width-50),Math.Min(980,screen.Height-50));
        MinimumSize = new Size(780,570);
        Controls.Add(status);
        Shown += Start;
    }

    async void Start(object sender, EventArgs args) {
        try {
            await Task.Run((Action)Boot.Prepare);
            if (closing) return;
            var start = new ProcessStartInfo(Path.Combine(Boot.Runtime,"node.exe"),"studio.mjs --no-open") {
                UseShellExecute=false, CreateNoWindow=true, WorkingDirectory=Boot.Runtime,
                RedirectStandardOutput=true, RedirectStandardError=true,
                StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8
            };
            start.EnvironmentVariables["PRISM_EXPORTS"]=Boot.Output;
            start.EnvironmentVariables["PRISM_DESKTOP_TOKEN"]=desktopToken;
            start.EnvironmentVariables.Remove("NODE_OPTIONS");
            start.EnvironmentVariables.Remove("NODE_PATH");
            server.StartInfo=start;
            server.OutputDataReceived += (o,e) => {
                if (e.Data==null) return;
                if (e.Data.StartsWith("PRISM_URL ")) listening.TrySetResult(e.Data.Substring(10));
                if (e.Data=="PRISM_BUSY") busy=true;
                if (e.Data=="PRISM_IDLE") busy=false;
            };
            server.ErrorDataReceived += (o,e) => {
                if (e.Data!=null) try { File.AppendAllText(Path.Combine(Boot.Home,"studio.log"),e.Data+Environment.NewLine); } catch {}
            };
            server.EnableRaisingEvents=true;
            server.Exited += (o,e) => {
                if (!closing) listening.TrySetException(new Exception("本机服务意外退出，请查看 "+Path.Combine(Boot.Home,"studio.log")));
            };
            server.Start();
            group=Job.Own(server);
            server.BeginOutputReadLine();
            server.BeginErrorReadLine();
            if (await Task.WhenAny(listening.Task,Task.Delay(18000))!=listening.Task) throw new TimeoutException("本机服务启动超时");
            string url=await listening.Task;
            if(!closing) await OpenView(url);
        } catch (Exception e) {
            if(!closing) { Boot.Fail(e); Close(); }
        }
    }

    async Task OpenView(string url) {
        CoreWebView2Environment.SetLoaderDllFolderPath(Boot.Runtime);
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Boot.Home,"WebView"));
        var view=new WebView2 {Dock=DockStyle.Fill, DefaultBackgroundColor=BackColor, AllowExternalDrop=true};
        Controls.Add(view);
        await view.EnsureCoreWebView2Async(env);
        var core=view.CoreWebView2;
        core.Settings.IsStatusBarEnabled=false;
        core.Settings.AreDevToolsEnabled=false;
        core.Settings.AreHostObjectsAllowed=false;
        core.NavigationStarting += (o,e) => { e.Cancel = !e.Uri.StartsWith(url,StringComparison.Ordinal); };
        core.NewWindowRequested += (o,e) => {
            e.Handled=true;
            Uri target;
            if (e.IsUserInitiated && Uri.TryCreate(e.Uri,UriKind.Absolute,out target) && target.Scheme=="https" &&
                (target.Host=="www.midiclouds.com" || target.Host=="bitmidi.com" || target.Host=="www.hamienet.com"))
                Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute=true });
        };
        core.WebMessageReceived += async (o,e) => {
            if(e.Source!=url) return;
            if(e.WebMessageAsJson=="\"open-exports\"")
                Process.Start(new ProcessStartInfo(Boot.Output) { UseShellExecute=true });
            if(e.WebMessageAsJson=="\"reference-midi\"") await ReferenceMidi(url,core,null);
            string message=e.WebMessageAsJson.Trim('"');
            if(System.Text.RegularExpressions.Regex.IsMatch(message,@"\Areference-midi:[a-f0-9]{64}\z"))
                await ReferenceMidi(url,core,message.Substring(15));
        };
        core.DownloadStarting += (o,e) => {
            var deferral=e.GetDeferral();
            BeginInvoke((Action)(() => {
                try {
                    bool image=String.Equals(Path.GetExtension(e.ResultFilePath), ".jpg", StringComparison.OrdinalIgnoreCase);
                    using (var dialog=new SaveFileDialog { Filter=image?"JPEG 封面|*.jpg":"MP4 视频|*.mp4", DefaultExt=image?"jpg":"mp4", FileName=Path.GetFileName(e.ResultFilePath) }) {
                        if(dialog.ShowDialog(this)!=DialogResult.OK) e.Cancel=true;
                        else e.ResultFilePath=dialog.FileName;
                    }
                } finally { deferral.Complete(); }
            }));
        };
        core.NavigationCompleted += (o,e) => {
            if(e.IsSuccess) { status.Visible=false; view.BringToFront(); view.Focus(); }
            else status.Text="加载失败，请重新打开钢琴影室。";
        };
        core.Navigate(url);
    }

    async Task ReferenceMidi(string url,CoreWebView2 core,string expected) {
        using (var dialog=new OpenFileDialog { Filter="MIDI 曲谱|*.mid;*.midi", CheckFileExists=true }) {
            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
            try {
                using(var client=new WebClient {Encoding=Encoding.UTF8}) {
                    client.Headers["Origin"]=url.TrimEnd('/');
                    client.Headers["X-Prism-Desktop"]=desktopToken;
                    if(expected!=null)client.Headers["X-Prism-Expected"]=expected;
                    string result=await client.UploadStringTaskAsync(new Uri(url+"desktop-reference"),"POST",dialog.FileName);
                    core.PostWebMessageAsJson(result);
                }
            } catch(WebException error) {
                string message="无法读取所选曲谱。";
                if(error.Response!=null)using(var stream=error.Response.GetResponseStream())using(var reader=new StreamReader(stream,Encoding.UTF8))message=reader.ReadToEnd();
                MessageBox.Show(this,message,"钢琴影室",MessageBoxButtons.OK,MessageBoxIcon.Warning);
            }
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e) {
        if(busy && e.CloseReason==CloseReason.UserClosing &&
           MessageBox.Show(this,"视频正在生成。现在退出会中断渲染，确定退出吗？","钢琴影室",
              MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) {
            e.Cancel=true;
            return;
        }
        closing=true;
        if(group!=IntPtr.Zero) Job.CloseHandle(group);
        else try { if(!server.HasExited)server.Kill(); } catch (InvalidOperationException) {}
        server.Dispose();
        base.OnFormClosing(e);
    }
}

// Windows closes the entire private rendering process tree if its owning window exits.
static class Job {
    [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int type,byte[] data,int size);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
    public static IntPtr Own(Process process) {
        IntPtr job=CreateJobObject(IntPtr.Zero,null);
        // x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION, BasicLimitInformation.LimitFlags.
        byte[] limits=new byte[144];
        BitConverter.GetBytes(0x2000).CopyTo(limits,16);
        if(!SetInformationJobObject(job,9,limits,limits.Length) || !AssignProcessToJobObject(job,process.Handle)) {
            CloseHandle(job);
            throw new Exception("无法管理渲染进程。");
        }
        return job;
    }
}
