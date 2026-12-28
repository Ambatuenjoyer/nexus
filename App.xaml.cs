using Microsoft.UI.Xaml;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using System;
using System.IO;
using System.Text.Json;

namespace Nexus;

public partial class App : Application
{
    private Window window;
    public App() => InitializeComponent();

    protected override async void OnLaunched(LaunchActivatedEventArgs args)
    {
        var browser = new WebView2();
        window = new Window { Title = "Nexus · Library preview", Content = browser };
        window.AppWindow.SetIcon(Path.Combine(AppContext.BaseDirectory, "ui", "orbit.ico"));
        window.AppWindow.Closing += (sender, e) =>
        {
            if (sender.Presenter is OverlappedPresenter presenter)
            {
                e.Cancel = true;
                presenter.Minimize();
            }
        };
        window.Activate();
        try
        {
            await browser.EnsureCoreWebView2Async();
            var core = browser.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("nexus.example",
                Path.Combine(AppContext.BaseDirectory, "ui"), CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (_, e) =>
            {
                if (!e.Uri.StartsWith("https://nexus.example/", StringComparison.OrdinalIgnoreCase))
                    e.Cancel = true;
            };
            core.WebMessageReceived += async (_, e) =>
            {
                if (e.Source != "https://nexus.example/index.html") return;
                using var message = JsonDocument.Parse(e.WebMessageAsJson);
                var request = message.RootElement;
                if (request.ValueKind != JsonValueKind.Object ||
                    !request.TryGetProperty("op", out var operation) || operation.ValueKind != JsonValueKind.String ||
                    operation.GetString() != "catalog" ||
                    !request.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.Number ||
                    !id.TryGetInt32(out var catalogId) ||
                    !request.TryGetProperty("url", out var url) || url.ValueKind != JsonValueKind.String) return;
                var catalogBody = await CatalogTransport.Fetch(url.GetString());
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new { catalogId, catalogBody }));
            };
            core.Navigate("https://nexus.example/index.html");
        }
        catch (Exception error)
        {
            window.Content = new TextBlock { Text = "Could not load Nexus. Check WebView2. " + error.Message,
                Margin = new Thickness(24), TextWrapping = TextWrapping.Wrap };
        }
    }
}
