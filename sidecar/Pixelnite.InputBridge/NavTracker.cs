namespace Pixelnite.InputBridge;

public sealed class NavTracker
{
    private const long RepeatMs = 200;
    private const long ScrollRepeatMs = 60;

    private bool _prevConfirm;
    private bool _prevBack;
    private bool _prevEdit;
    private bool _prevMetadata;
    private bool _prevHome;
    private bool _prevLeftShoulder;
    private bool _prevRightShoulder;
    private bool _prevOptions;
    private string? _lastDir;
    private long _lastDirAt;
    private string? _lastScroll;
    private long _lastScrollAt;

    public void Update(
        string? dir,
        bool confirm,
        bool back,
        bool edit,
        bool metadata,
        bool home,
        bool prevTab,
        bool nextTab,
        bool options,
        Action<string> onAction,
        string? rightScroll = null)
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

        if (rightScroll is not null)
        {
            if (rightScroll != _lastScroll || now - _lastScrollAt >= ScrollRepeatMs)
            {
                _lastScroll = rightScroll;
                _lastScrollAt = now;
                onAction(rightScroll);
            }
        }
        else
        {
            _lastScroll = null;
            _lastScrollAt = 0;
        }

        if (confirm && !_prevConfirm) onAction("confirm");
        if (back && !_prevBack) onAction("back");
        if (edit && !_prevEdit) onAction("edit");
        if (metadata && !_prevMetadata) onAction("metadata");
        if (prevTab && !_prevLeftShoulder) onAction("prev_tab");
        if (nextTab && !_prevRightShoulder) onAction("next_tab");
        if (options && !_prevOptions) onAction("options");

        _prevConfirm = confirm;
        _prevBack = back;
        _prevEdit = edit;
        _prevMetadata = metadata;
        _prevHome = home;
        _prevLeftShoulder = prevTab;
        _prevRightShoulder = nextTab;
        _prevOptions = options;
    }

    public void Reset()
    {
        _prevConfirm = false;
        _prevBack = false;
        _prevEdit = false;
        _prevMetadata = false;
        _prevHome = false;
        _prevLeftShoulder = false;
        _prevRightShoulder = false;
        _prevOptions = false;
        _lastDir = null;
        _lastDirAt = 0;
        _lastScroll = null;
        _lastScrollAt = 0;
    }
}
