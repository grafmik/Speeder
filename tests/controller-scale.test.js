const {
  createChromeMock,
  evaluateScript,
  flushAsyncWork,
  loadHtmlString
} = require("./helpers/extension-test-utils");

function bootInject(localData) {
  loadHtmlString("<!doctype html><html><body></body></html>", {
    url: "https://example.org/"
  });
  const chrome = createChromeMock({ localData });
  global.chrome = chrome;
  window.chrome = chrome;
  window.requestAnimationFrame = (callback) => setTimeout(callback, 0);
  window.cancelAnimationFrame = (id) => clearTimeout(id);
  evaluateScript("extension/shared/controller-utils.js");
  evaluateScript("extension/shared/key-bindings.js");
  evaluateScript("extension/shared/settings-core.js");
  evaluateScript("extension/shared/site-rules.js");
  evaluateScript("extension/shared/ui-icons.js");
  evaluateScript("extension/content/inject.js");
  return chrome;
}

function controlledVideo() {
  const mount = document.createElement("div");
  const video = document.createElement("video");
  video.src = "https://example.org/video.mp4";
  mount.appendChild(video);
  document.body.appendChild(mount);
  window.ensureController(video, mount);
  return video;
}

const controllerOf = (video) =>
  video.vsc.div.shadowRoot.querySelector("#controller");

describe("controller size (smaller / bigger)", () => {
  afterEach(() => {
    delete global.chrome;
  });

  it("renders the resize buttons with their icons when configured", async () => {
    bootInject();
    await flushAsyncWork(4);
    window.tc.settings.controllerButtons = ["faster", "smaller", "bigger"];
    const video = controlledVideo();
    const buttons = video.vsc.div.shadowRoot.querySelectorAll("button[data-action]");
    const actions = Array.from(buttons).map((b) => b.dataset.action);
    expect(actions).toEqual(["faster", "smaller", "bigger"]);
    expect(buttons[2].querySelector("svg")).not.toBeNull();
    expect(buttons[2].getAttribute("aria-label")).toBe("Bigger controller");
  });

  it("scales from the anchor point and persists the factor", async () => {
    const chrome = bootInject();
    await flushAsyncWork(4);
    const video = controlledVideo();
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("");

    window.runAction("bigger", 0, null, video);
    window.runAction("bigger", 0, null, video);
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("1.2");
    expect(controllerOf(video).style.getPropertyValue("transform-origin")).toBe("0 0");
    expect(chrome.storage.local._dump().mikControllerScale).toBe(1.2);

    window.runAction("smaller", 0, null, video);
    window.runAction("smaller", 0, null, video);
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("");
    expect(chrome.storage.local._dump().mikControllerScale).toBe(1);
  });

  it("keeps the location transform and clamps the factor", async () => {
    bootInject();
    await flushAsyncWork(4);
    const video = controlledVideo();
    const transform = controllerOf(video).style.transform;
    for (let i = 0; i < 40; i++) window.runAction("bigger", 0, null, video);
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("3");
    expect(controllerOf(video).style.transform).toBe(transform);
    for (let i = 0; i < 40; i++) window.runAction("smaller", 0, null, video);
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("0.5");
  });

  it("is not undone by late echoes of its own writes (rapid clicks)", async () => {
    const chrome = bootInject();
    await flushAsyncWork(4);
    const video = controlledVideo();
    const realSet = chrome.storage.local.set.getMockImplementation();
    const deferred = [];
    chrome.storage.local.set.mockImplementation((items, cb) => {
      deferred.push([items, cb]);
    });
    const flushOne = () => {
      const [items, cb] = deferred.shift();
      realSet(items, cb);
    };
    window.runAction("bigger", 0, null, video); // 1.1
    window.runAction("bigger", 0, null, video); // 1.2
    flushOne(); // the echo of 1.1 arrives after the second click
    window.runAction("bigger", 0, null, video); // 1.3
    while (deferred.length) flushOne();
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("1.3");

    // A change made in another tab still applies.
    realSet({ mikControllerScale: 2 });
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("2");
  });

  it("resizes with the default W / E shortcuts", async () => {
    bootInject();
    await flushAsyncWork(4);
    const video = controlledVideo();
    const press = (key, code) =>
      video.dispatchEvent(
        new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true })
      );
    press("e", "KeyE");
    press("e", "KeyE");
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("1.2");
    press("w", "KeyW");
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("1.1");
  });

  it("restores the stored factor on new controllers", async () => {
    bootInject({ mikControllerScale: 1.5 });
    await flushAsyncWork(4);
    const video = controlledVideo();
    expect(controllerOf(video).style.getPropertyValue("scale")).toBe("1.5");
  });
});
