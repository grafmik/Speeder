function setToolbarIcon(enabled) {
  var suffix = enabled === false ? "_disabled" : "";
  chrome.browserAction.setIcon({
    path: {
      19: "assets/icons/icon19" + suffix + ".png",
      38: "assets/icons/icon38" + suffix + ".png",
      48: "assets/icons/icon48" + suffix + ".png"
    }
  });
}

var pausedTabIds = new Set();

function getMessageTabId(request, sender) {
  if (request && Number.isInteger(request.tabId)) return request.tabId;
  return sender && sender.tab && Number.isInteger(sender.tab.id)
    ? sender.tab.id
    : null;
}

// MikSpeeder: the "smaller" / "bigger" controller buttons replace a userscript
// that added them to the bar. Add them once to the existing bar; after that,
// the user's choice in the options page wins.
var RESIZE_BUTTONS_FLAG = "mikResizeButtonsAdded";
chrome.storage.local.get([RESIZE_BUTTONS_FLAG], function(local) {
  if (chrome.runtime.lastError || (local && local[RESIZE_BUTTONS_FLAG])) return;
  chrome.storage.sync.get(["controllerButtons"], function(sync) {
    if (chrome.runtime.lastError) return;
    var buttons = Array.isArray(sync && sync.controllerButtons)
      ? sync.controllerButtons.slice()
      : ["rewind", "slower", "faster", "advance", "display"];
    ["smaller", "bigger"].forEach(function(id) {
      if (buttons.indexOf(id) === -1) buttons.push(id);
    });
    chrome.storage.sync.set({ controllerButtons: buttons }, function() {
      if (chrome.runtime.lastError) return;
      var flag = {};
      flag[RESIZE_BUTTONS_FLAG] = true;
      chrome.storage.local.set(flag);
    });
  });
});

// MikSpeeder: one-time W / E shortcuts for the resize actions, added to
// stored shortcut lists (fresh installs get them from the defaults). A key
// already used by another shortcut is left alone.
var RESIZE_SHORTCUTS_FLAG = "mikResizeShortcutsAdded";
chrome.storage.local.get([RESIZE_SHORTCUTS_FLAG], function(local) {
  if (chrome.runtime.lastError || (local && local[RESIZE_SHORTCUTS_FLAG])) return;
  chrome.storage.sync.get(["keyBindings"], function(sync) {
    if (chrome.runtime.lastError) return;
    var markDone = function() {
      var flag = {};
      flag[RESIZE_SHORTCUTS_FLAG] = true;
      chrome.storage.local.set(flag);
    };
    var bindings = sync && sync.keyBindings;
    if (!Array.isArray(bindings) || bindings.length === 0) {
      markDone();
      return;
    }
    bindings = bindings.slice();
    var changed = false;
    [["smaller", "KeyW"], ["bigger", "KeyE"]].forEach(function(pair) {
      var taken = bindings.some(function(b) {
        return b && (b.action === pair[0] ||
          (b.code === pair[1] && b.disabled !== true));
      });
      if (taken) return;
      bindings.push({
        action: pair[0],
        code: pair[1],
        disabled: false,
        value: 0,
        force: false,
        predefined: false
      });
      changed = true;
    });
    if (!changed) {
      markDone();
      return;
    }
    chrome.storage.sync.set({ keyBindings: bindings }, function() {
      if (!chrome.runtime.lastError) markDone();
    });
  });
});

chrome.storage.sync.get(["enabled"], function(storage) {
  if (!chrome.runtime.lastError) setToolbarIcon(storage.enabled !== false);
});

chrome.storage.onChanged.addListener(function(changes, areaName) {
  if (areaName === "sync" && changes.enabled) {
    setToolbarIcon(changes.enabled.newValue !== false);
  }
});

chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
  if (request.action === "openOptions") {
    chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html") });
    return false;
  }
  if (request.action === "get_tab_pause_state") {
    var queriedTabId = getMessageTabId(request, sender);
    sendResponse({
      paused: queriedTabId !== null && pausedTabIds.has(queriedTabId)
    });
    return false;
  }
  if (request.action === "set_tab_paused") {
    var tabId = getMessageTabId(request, sender);
    if (tabId === null) {
      sendResponse({ paused: false });
      return false;
    }
    var paused = request.paused === true;
    if (paused) pausedTabIds.add(tabId);
    else pausedTabIds.delete(tabId);
    chrome.tabs.sendMessage(
      tabId,
      { action: "set_tab_paused", paused: paused },
      function () {
        void chrome.runtime.lastError;
      }
    );
    sendResponse({ paused: paused });
    return false;
  }
  return false;
});

chrome.tabs.onRemoved.addListener(function(tabId) {
  pausedTabIds.delete(tabId);
});
