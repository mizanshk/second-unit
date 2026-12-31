// The Mac's own window for choosing a folder or a page, run by osascript. Getting ready takes the Mac seconds, so it does
// that first and then waits for a line that says what to ask. Writes the path, or nothing when the window is closed.
ObjC.import("AppKit");

function run() {
  const app = $.NSApplication.sharedApplication, panel = $.NSOpenPanel.openPanel;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);   // a window, but nothing in the Dock
  app.finishLaunching;
  const asked = $.NSFileHandle.alloc.initWithFileDescriptor(4).availableData;
  if (!Number(asked.length)) return "";
  const { prompt, page, make } = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(asked, $.NSUTF8StringEncoding)));
  panel.message = prompt;
  panel.canChooseFiles = page;
  panel.canChooseDirectories = !page;
  panel.canCreateDirectories = !!make;
  if (page) panel.allowedFileTypes = $(["public.html"]);
  app.activateIgnoringOtherApps(true);
  return Number(panel.runModal) === 1 ? ObjC.unwrap(panel.URL.path) : "";
}
