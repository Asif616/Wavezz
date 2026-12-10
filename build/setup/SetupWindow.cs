using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed class SetupWindow : Form
{
    private const int LayoutWidth = 700;
    private const int LayoutHeight = 402;
    private const int BrandWidth = 220;
    private const int ContentLeft = 252;
    private const int ContentRight = 668;
    private const int PathTop = 251;
    private const int PathHeight = 49;
    private const int ChangeWidth = 76;
    private const int RowGap = 8;
    internal static readonly Color Background = ColorTranslator.FromHtml("#100D17");
    internal static readonly Color Well = ColorTranslator.FromHtml("#191423");
    internal static readonly Color Edge = ColorTranslator.FromHtml("#382E49");
    internal static readonly Color Lavender = ColorTranslator.FromHtml("#B6A4E1");
    internal static readonly Color Ink = ColorTranslator.FromHtml("#F8F4FF");
    internal static readonly Color Muted = ColorTranslator.FromHtml("#B6ADC5");
    private static readonly Color Error = ColorTranslator.FromHtml("#F4ACBF");
    private readonly float scale;
    private readonly Bitmap logo;
    private readonly bool upgrading;
    private readonly Action remove;
    private readonly Label versionLabel;
    private readonly Label title;
    private readonly Label description;
    private readonly Label pathLabel;
    private readonly TextBox path;
    private readonly Label status;
    private readonly SetupButton change;
    private readonly SetupButton action;
    private readonly SetupButton close;
    private readonly ActivityBar activity;
    private readonly ToolTip hint = new ToolTip();
    private string selected;
    private string executable;
    private bool finished;
    private bool busy;

    internal SetupWindow(string existing, Action remove = null)
    {
        this.remove = remove;
        upgrading = existing != null && remove == null;
        if (remove == null) selected = existing ?? Setup.DefaultLocation();
        Text = remove == null ? "Wavezz Setup" : "Wavezz Uninstall";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        FormBorderStyle = FormBorderStyle.None;
        MinimizeBox = true;
        MaximizeBox = false;
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual;
        BackColor = Background;
        DoubleBuffered = true;
        KeyPreview = true;

        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        using (var graphics = CreateGraphics())
            scale = Math.Min(graphics.DpiX / 96f, Math.Min((area.Width - 24) / (float)LayoutWidth, (area.Height - 24) / (float)LayoutHeight));
        ClientSize = new Size(Px(LayoutWidth), Px(LayoutHeight));
        Location = new Point(area.Left + (area.Width - Width) / 2, area.Top + (area.Height - Height) / 2);

        using (var image = Assembly.GetExecutingAssembly().GetManifestResourceStream("Wavezz.Logo"))
        using (var bitmap = new Bitmap(image))
            logo = new Bitmap(bitmap);

        var caption = Label(remove == null ? "Setup" : "Uninstall", ContentLeft, 13, 220, 23, 10, Muted, FontStyle.Bold);
        caption.MouseDown += (sender, e) => CaptionDrag(e);
        var minimize = Button("Minimize", LayoutWidth - 92, 1, 45, 44, ButtonKind.Minimize);
        minimize.Click += (sender, e) => WindowState = FormWindowState.Minimized;
        hint.SetToolTip(minimize, "Minimize");
        close = Button("Close", LayoutWidth - 47, 1, 46, 44, ButtonKind.Close);
        close.Click += (sender, e) => Close();
        hint.SetToolTip(close, "Close");

        versionLabel = Label("WINDOWS   /   V" + Setup.Version, ContentLeft, remove == null ? 72 : 96, 350, 20, 9, Lavender, FontStyle.Bold);
        title = Label(remove == null ? (upgrading ? "Update in place" : "Install the app") : "Remove this app?",
            ContentLeft - 3, remove == null ? 100 : 124, ContentRight - ContentLeft + 3, 56, 30, Ink, FontStyle.Bold);
        description = Label(remove == null
            ? (upgrading ? "Your playlists and settings will stay as they are." :
                "Choose an install folder. Setup adds desktop and Start menu shortcuts.")
            : "This removes the app and its shortcuts, but keeps your playlists and settings.",
            ContentLeft, remove == null ? 160 : 184, ContentRight - ContentLeft, 48, 11, Muted);

        pathLabel = Label("INSTALL FOLDER", ContentLeft, 227, 200, 19, 9, Lavender, FontStyle.Bold);
        pathLabel.Visible = remove == null;
        change = Button("Change", ContentRight - ChangeWidth, PathTop, ChangeWidth, PathHeight, ButtonKind.Secondary);
        hint.SetToolTip(change, "Choose a different install folder");
        change.Visible = existing == null && remove == null;
        change.Click += (sender, e) => ChooseLocation();
        path = new TextBox
        {
            AccessibleName = "Install location",
            Bounds = Box(ContentLeft + 29, PathTop + 16, PathRight - ContentLeft - 40, 21),
            BorderStyle = BorderStyle.None,
            Font = UiFont("Segoe UI", 9.5f),
            ReadOnly = true,
            BackColor = Well,
            ForeColor = Ink,
            TabIndex = 1,
            Visible = remove == null
        };
        Controls.Add(path);
        if (remove == null) ShowPath();

        status = Label("", ContentLeft, 342, 266, 40, 10, Muted);
        activity = new ActivityBar { Bounds = Box(ContentLeft, 381, 266, 4), Visible = false, AccessibleName = "Working" };
        Controls.Add(activity);
        action = Button(remove == null ? (upgrading ? "Update" : "Install") : "Uninstall",
            ContentRight - 132, 337, 132, 43, ButtonKind.Primary);
        action.TabIndex = 0;
        change.TabIndex = 2;
        minimize.TabIndex = 3;
        close.TabIndex = 4;
        action.Click += async (sender, e) => await PerformAction();
        AcceptButton = action;

        KeyDown += (sender, e) => { if (e.KeyCode == Keys.Escape && !busy) Close(); };
        FormClosing += (sender, e) => { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
        Shown += (sender, e) =>
        {
            // Windows 11 honors rounded corners; Windows 10 ignores the attribute.
            var rounded = 2;
            DwmSetWindowAttribute(Handle, 33, ref rounded, sizeof(int));
            action.Focus();
        };
    }

    private int PathRight { get { return upgrading ? ContentRight : ContentRight - ChangeWidth - RowGap; } }

    private void ShowPath()
    {
        path.Text = selected;
        path.Select(0, 0);
        hint.SetToolTip(path, selected);
    }

    private int Px(int value) { return (int)Math.Round(value * scale); }

    private Rectangle Box(int x, int y, int width, int height)
    {
        return new Rectangle(Px(x), Px(y), Px(width), Px(height));
    }

    private Font UiFont(string name, float points, FontStyle style = FontStyle.Regular)
    {
        return new Font(name, points * (96f / 72f) * scale, style, GraphicsUnit.Pixel);
    }

    private Label Label(string text, int x, int y, int width, int height, float point, Color color, FontStyle style = FontStyle.Regular)
    {
        var label = new Label
        {
            Text = text, Bounds = Box(x, y, width, height), Font = UiFont("Segoe UI", point, style),
            ForeColor = color, BackColor = Background
        };
        Controls.Add(label);
        return label;
    }

    private SetupButton Button(string text, int x, int y, int width, int height, ButtonKind kind)
    {
        var button = new SetupButton(kind, scale)
        {
            Text = text, AccessibleName = text, Bounds = Box(x, y, width, height),
            Font = UiFont("Segoe UI Semibold", 10), Cursor = Cursors.Hand
        };
        Controls.Add(button);
        return button;
    }

    private void ChooseLocation()
    {
        using (var dialog = new FolderBrowserDialog
        {
            Description = "Choose where to create the app folder.",
            SelectedPath = Path.GetDirectoryName(selected),
            ShowNewFolderButton = true
        })
        {
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            selected = Path.Combine(dialog.SelectedPath, "Wavezz");
            ShowPath();
            SetStatus("", false);
        }
    }

    private void SetStatus(string text, bool error)
    {
        status.ForeColor = error ? Error : Muted;
        status.Text = text;
    }

    private void ActionText(string text)
    {
        action.Text = text;
        action.AccessibleName = text;
    }

    private async Task PerformAction()
    {
        if (busy) return;
        if (finished)
        {
            try
            {
                if (executable != null)
                    Process.Start(new ProcessStartInfo(executable) { UseShellExecute = true }).Dispose();
                Close();
            }
            catch (Win32Exception) { SetStatus("Couldn’t open the app. Try the Start menu.", true); }
            return;
        }

        busy = true;
        action.Enabled = close.Enabled = change.Enabled = false;
        activity.Start();
        ActionText(remove == null ? (upgrading ? "Updating…" : "Installing…") : "Uninstalling…");
        SetStatus(remove == null ? (upgrading ? "Replacing app files…" : "Copying app files…") :
            "Removing app files and shortcuts…", false);
        try
        {
            if (remove == null)
            {
                var destination = String.Equals(selected, Setup.DefaultLocation(), StringComparison.OrdinalIgnoreCase) ? null : selected;
                executable = await Task.Run(() => Setup.Install(destination));
            }
            else await Task.Run(remove);
            finished = true;
            versionLabel.Visible = pathLabel.Visible = path.Visible = change.Visible = false;
            title.Text = remove == null ? "Ready to listen" : "App removed";
            title.Top = Px(124);
            description.Text = remove == null
                ? "Open it now or find it in the Start menu."
                : "Your playlists and settings are still on this device.";
            description.Top = Px(184);
            ActionText(remove == null ? "Open app" : "Done");
            SetStatus("", false);
            Invalidate();
        }
        catch (Win32Exception error)
        {
            SetStatus(error.NativeErrorCode == 1223 ? "Windows permission was canceled." : "Windows couldn’t finish. Try again.", true);
            ActionText("Try again");
        }
        catch (Exception error)
        {
            SetStatus(error is InvalidOperationException ? error.Message : "Setup couldn’t access this location. Check Windows permissions.", true);
            ActionText("Try again");
        }
        finally
        {
            activity.Stop();
            busy = false;
            action.Enabled = close.Enabled = change.Enabled = true;
            action.Focus();
        }
    }

    private void CaptionDrag(MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        ReleaseCapture();
        SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero);
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (e.Y < Px(45)) CaptionDrag(e);
    }

    internal static GraphicsPath Rounded(RectangleF box, float radius)
    {
        var path = new GraphicsPath();
        var d = radius * 2;
        path.AddArc(box.Left, box.Top, d, d, 180, 90);
        path.AddArc(box.Right - d, box.Top, d, d, 270, 90);
        path.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
        path.AddArc(box.Left, box.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.ScaleTransform(ClientSize.Width / (float)LayoutWidth, ClientSize.Height / (float)LayoutHeight);
        var brand = new Rectangle(0, 0, BrandWidth, LayoutHeight);
        using (var edge = new Pen(Edge))
        using (var tint = new LinearGradientBrush(brand, Color.FromArgb(47, 35, 68), Color.FromArgb(25, 19, 36), 72))
        {
            g.FillRectangle(tint, brand);
            var state = g.Save();
            g.SetClip(brand);
            using (var wave = new Pen(Color.FromArgb(68, Lavender), 1))
                for (var i = 0; i < 6; i++)
                    g.DrawBezier(wave, -20, 309 + i * 11, 70, 237 + i * 11, 146, 414 + i * 11, 240, 317 + i * 11);
            g.DrawImage(logo, new Rectangle((BrandWidth - 124) / 2, 104, 124, 124));
            using (var wordmark = new Font("Segoe UI Semibold", 27, GraphicsUnit.Pixel))
            using (var ink = new SolidBrush(Ink))
            using (var center = new StringFormat { Alignment = StringAlignment.Center })
                g.DrawString("Wavezz", wordmark, ink, new RectangleF(0, 220, BrandWidth, 42), center);
            g.Restore(state);

            g.DrawRectangle(edge, .5f, .5f, LayoutWidth - 1, LayoutHeight - 1);
            g.DrawLine(edge, BrandWidth, 0, BrandWidth, LayoutHeight);
            g.DrawLine(edge, BrandWidth, 45, LayoutWidth - 2, 45);
            g.DrawLine(edge, BrandWidth, 319, LayoutWidth - 2, 319);
            if (finished)
            {
                using (var badge = new SolidBrush(Color.FromArgb(36, Lavender)))
                using (var check = new Pen(Lavender, 2) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                {
                    g.FillEllipse(badge, ContentLeft, 75, 39, 39);
                    g.DrawLines(check, new[] { new PointF(ContentLeft + 11, 94), new PointF(ContentLeft + 17, 100),
                        new PointF(ContentLeft + 28, 89) });
                }
            }
            else if (remove == null)
            {
                using (var well = new SolidBrush(Well))
                using (var field = Rounded(new RectangleF(ContentLeft, PathTop, PathRight - ContentLeft, PathHeight), 8))
                {
                    g.FillPath(well, field);
                    g.DrawPath(edge, field);
                }
                var x = ContentLeft + 12;
                using (var folder = new Pen(Lavender, 1.25f))
                    g.DrawLines(folder, new[] { new PointF(x, PathTop + 31), new PointF(x, PathTop + 20), new PointF(x + 5, PathTop + 20),
                        new PointF(x + 7, PathTop + 22), new PointF(x + 13, PathTop + 22), new PointF(x + 13, PathTop + 31),
                        new PointF(x, PathTop + 31) });
            }
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            if (logo != null) logo.Dispose();
            hint.Dispose();
        }
        base.Dispose(disposing);
    }

    [DllImport("user32.dll")] private static extern bool ReleaseCapture();
    [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam);
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
}

internal enum ButtonKind { Primary, Secondary, Minimize, Close }

internal sealed class SetupButton : Button
{
    private readonly ButtonKind kind;
    private readonly float scale;
    private bool hover;
    private bool down;

    internal SetupButton(ButtonKind kind, float scale)
    {
        this.kind = kind;
        this.scale = scale;
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
        MouseEnter += (sender, e) => { hover = true; Invalidate(); };
        MouseLeave += (sender, e) => { hover = false; down = false; Invalidate(); };
        MouseDown += (sender, e) => { down = true; Invalidate(); };
        MouseUp += (sender, e) => { down = false; Invalidate(); };
        GotFocus += (sender, e) => Invalidate();
        LostFocus += (sender, e) => Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.Clear(SetupWindow.Background);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        var chrome = kind == ButtonKind.Minimize || kind == ButtonKind.Close;
        var primary = kind == ButtonKind.Primary;
        var fill = chrome
            ? (hover && Enabled ? (kind == ButtonKind.Close ? Color.FromArgb(135, 40, 61) : SetupWindow.Edge) : SetupWindow.Background)
            : (primary && Enabled ? (down ? Color.FromArgb(167, 145, 215) : hover ? Color.FromArgb(210, 194, 244) : SetupWindow.Lavender)
                : hover && Enabled ? SetupWindow.Edge : SetupWindow.Well);
        var ink = !Enabled ? Color.FromArgb(124, 111, 143) : primary ? SetupWindow.Background : SetupWindow.Ink;
        using (var shape = SetupWindow.Rounded(RectangleF.Inflate(ClientRectangle, -1, -1), (chrome ? 5 : 8) * scale))
        using (var brush = new SolidBrush(fill))
        using (var border = new Pen(Focused && ShowFocusCues ? SetupWindow.Ink : SetupWindow.Edge))
        {
            g.FillPath(brush, shape);
            if (!chrome || Focused && ShowFocusCues) g.DrawPath(border, shape);
        }
        if (!chrome)
        {
            TextRenderer.DrawText(g, Text, Font, ClientRectangle, ink, TextFormatFlags.HorizontalCenter |
                TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix);
            return;
        }
        var x = Width / 2f;
        var y = Height / 2f;
        var r = 4.7f * scale;
        using (var pen = new Pen(ink, Math.Max(1f, 1.25f * scale)))
        {
            g.DrawLine(pen, x - r, kind == ButtonKind.Close ? y - r : y, x + r, kind == ButtonKind.Close ? y + r : y);
            if (kind == ButtonKind.Close) g.DrawLine(pen, x - r, y + r, x + r, y - r);
        }
    }
}

internal sealed class ActivityBar : Control
{
    private readonly Timer timer = new Timer { Interval = 16 };
    private readonly Stopwatch clock = new Stopwatch();

    internal ActivityBar()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
        timer.Tick += (sender, e) => Invalidate();
    }

    internal void Start()
    {
        Visible = true;
        bool enabled;
        if (!SystemInformation.HighContrast && SystemParametersInfo(0x1042, 0, out enabled, 0) && enabled)
        {
            clock.Restart();
            timer.Start();
        }
    }

    internal void Stop()
    {
        clock.Reset();
        timer.Stop();
        Visible = false;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var band = Width / 4f;
        var x = clock.IsRunning ? (float)(clock.Elapsed.TotalSeconds % 1.4 / 1.4) * (Width + band) - band : 0;
        using (var track = new SolidBrush(SetupWindow.Edge))
        using (var fill = new SolidBrush(SetupWindow.Lavender))
        {
            e.Graphics.FillRectangle(track, ClientRectangle);
            e.Graphics.FillRectangle(fill, x, 0, band, Height);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) timer.Dispose();
        base.Dispose(disposing);
    }

    [DllImport("user32.dll")]
    private static extern bool SystemParametersInfo(uint action, uint param, [MarshalAs(UnmanagedType.Bool)] out bool value, uint flags);
}
