# One qutebrowser, a window per Herdr Browser tab.
#
# Each Herdr space can have its own Browser tab; each is a window of this one
# qutebrowser (shared logins, cookies, history). herdr-browser (the helper)
# matches windows to Browser tabs by the window number at the end of the title
# ("[w3]"), and sends pages to a tab's window with :herdr-open.
#
# Sourced from config.py with config.source("herdr_windows.py").

from qutebrowser.api import cmdutils
from qutebrowser.misc import objects
from qutebrowser.utils import objreg, urlutils

c.window.title_format = "{perc}{current_title}{title_sep}qutebrowser [w{id}]"  # noqa: F821


def _tabbed_browser(window):
    try:
        return objreg.get("tabbed-browser", scope="window", window=window)
    except Exception:
        raise cmdutils.CommandError(f"No window {window}")


def herdr_open(window: int, url: str) -> None:
    """Open a URL in window WINDOW's page, without raising it.

    Args:
        window: The window number (the [wN] in its title).
        url: The URL or search terms.
    """
    _tabbed_browser(window).load_url(urlutils.fuzzy_url(url, do_search=True), newtab=False)


def herdr_reload_all() -> None:
    """Reload the page of every window (after a light/dark change)."""
    for window in list(objreg.window_registry):
        tab = _tabbed_browser(window).widget.currentWidget()
        if tab is not None:
            tab.reload()


# :config-source runs this again; a command can only be registered once.
if "herdr-open" not in objects.commands:
    cmdutils.register(name="herdr-open", maxsplit=1)(herdr_open)
if "herdr-reload-all" not in objects.commands:
    cmdutils.register(name="herdr-reload-all")(herdr_reload_all)
