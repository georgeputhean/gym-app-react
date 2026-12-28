// Runs only in the CI simulator build (SMOKE=1). Prints one line per check for the workflow to read.
window.addEventListener("load", async () => {
  const say = (name, ok, extra) => console.log("SMOKE " + (ok ? "PASS " : "FAIL ") + name + (extra ? " " + extra : ""));
  const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);
  const check = async (name, fn) => { try { say(name, await within(15000, fn())); } catch (e) { say(name, false, e.message); } };
  const button = (text) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
  const until = async (fn) => { while (!fn()) await new Promise((r) => setTimeout(r, 100)); return true; };

  await check("native bridge loaded", async () => !!window.Native);
  await check("sign-in starts", () => new Promise((done) => { const stop = Cloud.onUser((u) => { done(u === null); setTimeout(() => stop(), 0); }); }));
  await check("fonts bundled", async () => { await document.fonts.load("20px 'Bebas Neue'"); return document.fonts.check("20px 'Bebas Neue'") && [...document.fonts].some((f) => f.family.includes("Bebas") && f.status === "loaded"); });
  await check("safe area known", async () => parseFloat(getComputedStyle(document.body).paddingTop) > 20);
  await check("rest alert scheduled and cancelled", async () => {
    const pending = () => Capacitor.Plugins.LocalNotifications.getPending().then((r) => r.notifications.length);
    await Native.scheduleRest(Date.now() + 60000, "test"); const one = await pending();
    await Native.cancelRest(); const none = await pending();
    if (one !== 1 || none !== 0) throw new Error(one + " then " + none);
    return true;
  });
  await check("welcome screen", () => until(() => button("Start without an account")));
  await new Promise((r) => setTimeout(r, 4000)); // time for a screenshot
  await check("training starts without an account", async () => { button("Start without an account").click(); return until(() => button("SIGN UP")); });
  console.log("SMOKE DONE");
});
