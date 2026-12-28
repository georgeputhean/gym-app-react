// What the iPhone app can do that a web page can't. index.html uses window.Native when it exists.
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

const REST_ID = 1;
const log = (e) => console.error(e);

if (Capacitor.isNativePlatform()) {
  // One at a time and in order, so a quick "schedule, cancel" can't finish the wrong way round.
  let queue = Promise.resolve();
  const inOrder = (fn) => (queue = queue.then(fn).catch(log));

  const Native = window.Native = {
    canNotify: false, // whether iOS currently allows notifications
    refresh: () => LocalNotifications.checkPermissions().then((p) => { Native.canNotify = p.display === "granted"; }).catch(log),
    askToNotify: () => LocalNotifications.requestPermissions().then((p) => (Native.canNotify = p.display === "granted")),
    // iOS delivers this itself, so it arrives on time with the phone locked.
    scheduleRest: (endsAt, body) => inOrder(() => LocalNotifications.schedule({
      notifications: [{ id: REST_ID, title: "Rest done — go", body, schedule: { at: new Date(endsAt) }, sound: "default" }],
    })),
    cancelRest: () => inOrder(() => LocalNotifications.cancel({ notifications: [{ id: REST_ID }] })),
    buzz: () => Haptics.notification({ type: NotificationType.Success }).catch(log),
    async saveFile(name, text) {
      const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: name, files: [uri] });
    },
  };
  Native.refresh();
  App.addListener("resume", Native.refresh);
}
