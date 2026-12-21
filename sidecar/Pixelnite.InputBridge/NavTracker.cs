namespace Pixelnite.InputBridge;

public sealed class NavTracker
{
    private const long RepeatMs = 200;

    private bool _prevConfirm;
    private bool _prevBack;
    private bool _prevEdit;
    private bool _prevMetadata;
    private bool _prevHome;
    private string? _lastDir;
    private long _lastDirAt;

    public void Update(
        string? dir,
        bool confirm,
        bool back,
        bool edit,
        bool metadata,
        bool home,
        Action<string> onAction)
    {
        long now = Environment.TickCount64;

        if (dir is not null)
        {
            if (dir != _lastDir || now - _lastDirAt >= RepeatMs)
            {
                _lastDir = dir;
                _lastDirAt = now;
                onAction(dir);
            }
        }
        else
        {
            _lastDir = null;
            _lastDirAt = 0;
        }

        if (confirm && !_prevConfirm) onAction("confirm");
        if (back && !_prevBack) onAction("back");
        if (edit && !_prevEdit) onAction("edit");
        if (metadata && !_prevMetadata) onAction("metadata");
        if (home && !_prevHome) onAction("home");

        _prevConfirm = confirm;
        _prevBack = back;
        _prevEdit = edit;
        _prevMetadata = metadata;
        _prevHome = home;
    }

    public void Reset()
    {
        _prevConfirm = false;
        _prevBack = false;
        _prevEdit = false;
        _prevMetadata = false;
        _prevHome = false;
        _lastDir = null;
        _lastDirAt = 0;
    }
}
