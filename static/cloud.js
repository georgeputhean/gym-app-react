// Firebase: accounts, sign-in and storage. Shared by the app and the admin page.
// Who may read or write what is enforced by firestore.rules, not by this file.
//
//   accounts/{uid}             name, email, plan        (the person, and admins for the plan)
//   accounts/{uid}/days/{id}   training history         (the person only, see sync.js)
//   users/{slug}               profile made by a coach  (admins, then whoever used its code)
//   users/{slug}/days/{id}     history from the old username version, waiting to be collected
//   invites/{code}             one-time code → slug
//   admins/{uid}               created by hand in the Firebase console
(function () {
  // Safe to publish: these identify the project, they don't grant access.
  const firebaseConfig = {
    apiKey: "AIzaSyA49unhsaYO9qhfHALJ8ihU6b2JtBJidAE",
    authDomain: "gym-app-react-b5c43.firebaseapp.com",
    projectId: "gym-app-react-b5c43",
    storageBucket: "gym-app-react-b5c43.firebasestorage.app",
    messagingSenderId: "163722501260",
    appId: "1:163722501260:web:fa2636064ede4975daafa9",
  };
  // Turn a button on after enabling the provider in Firebase → Authentication → Sign-in method.
  const PROVIDERS = { google: true, apple: false };
  // Google refuses to sign people in inside an app's web view; that needs a native plugin.
  // Apple also requires an equivalent to Google sign-in, so the app offers email only for now.
  if (window.Native) PROVIDERS.google = PROVIDERS.apple = false;

  if (!window.firebase) { window.Cloud = { available: false, PROVIDERS, onUser: () => () => {} }; return; }

  const app = firebase.initializeApp(firebaseConfig);
  if (window.prepareAuth) window.prepareAuth(app);
  const db = firebase.firestore();
  const auth = firebase.auth();
  // Local testing: `npm run emulators`, then localStorage.cz_emulator = "1" in the browser.
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem("cz_emulator")) {
    auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
    db.useEmulator("127.0.0.1", 8080);
  }

  const now = () => firebase.firestore.FieldValue.serverTimestamp();
  const account = (uid) => db.collection("accounts").doc(uid);
  const profile = (slug) => db.collection("users").doc(slug);
  const invite = (code) => db.collection("invites").doc(code);
  const SERVER = { source: "server" };

  async function inBatches(items, addToBatch) {
    for (let i = 0; i < items.length; i += 400) {
      const batch = db.batch();
      items.slice(i, i + 400).forEach((x) => addToBatch(batch, x));
      await batch.commit();
    }
  }
  function docData(snap) {
    const d = Object.assign({}, snap.data());
    delete d.updatedAt;
    return d;
  }
  async function readDays(ref) {
    const out = {};
    (await ref.collection("days").get(SERVER)).forEach((d) => { out[d.id] = docData(d); });
    return out;
  }
  function writeDays(ref, patch) {
    return inBatches(Object.keys(patch), (batch, id) => {
      const data = { updatedAt: now() };
      Object.keys(patch[id]).forEach((g) => {
        data[g] = {};
        Object.keys(patch[id][g]).forEach((k) => {
          const v = patch[id][g][k];
          data[g][k] = v === null ? firebase.firestore.FieldValue.delete() : v;
        });
      });
      batch.set(ref.collection("days").doc(id), data, { merge: true });
    });
  }
  async function deleteDays(ref) {
    const snap = await ref.collection("days").get(SERVER);
    await inBatches(snap.docs, (batch, d) => batch.delete(d.ref));
  }

  // Changes since `sinceMs`. Overlaps by five minutes in case writes landed out of order.
  function watchDays(uid, sinceMs, { onDocs, onOffline, onError }) {
    let q = account(uid).collection("days");
    if (sinceMs) q = q.where("updatedAt", ">", new Date(sinceMs - 5 * 60 * 1000));
    return q.onSnapshot({ includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) { onOffline(); return; }
      if (snap.metadata.hasPendingWrites) return; // wait until the server has them
      const docs = {};
      let latest = sinceMs || 0;
      snap.forEach((d) => {
        docs[d.id] = docData(d);
        const t = d.data().updatedAt;
        if (t) latest = Math.max(latest, t.toMillis());
      });
      onDocs(docs, latest);
    }, onError);
  }

  function providerFor(kind) {
    if (kind === "google") {
      const p = new firebase.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: "select_account" });
      return p;
    }
    const p = new firebase.auth.OAuthProvider("apple.com");
    p.addScope("email"); p.addScope("name");
    return p;
  }
  const signInWith = (kind) => auth.signInWithPopup(providerFor(kind)).then((r) => r.user);
  const signIn = (email, password) => auth.signInWithEmailAndPassword(email.trim(), password).then((r) => r.user);
  async function signUp(email, password, name) {
    const { user } = await auth.createUserWithEmailAndPassword(email.trim(), password);
    if (name) await user.updateProfile({ displayName: name }).catch((e) => console.error(e));
    user.sendEmailVerification().catch((e) => console.error(e));
    return user;
  }
  async function resetPassword(email) {
    try { await auth.sendPasswordResetEmail(email.trim()); }
    catch (e) { if (e.code !== "auth/user-not-found") throw e; } // don't reveal who has an account
  }
  // Older versions signed everyone in anonymously. That isn't an account.
  const onUser = (cb) => auth.onAuthStateChanged((u) => cb(u && !u.isAnonymous ? u : null));

  const signInKind = (user) => {
    const ids = user.providerData.map((p) => p.providerId);
    return ids.includes("password") ? "password" : ids.includes("apple.com") ? "apple" : "google";
  };

  const normalizeCode = (code) => String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  // Collects a coach-made profile: its plan, and any history from the old version.
  async function redeemCode(uid, rawCode) {
    const code = normalizeCode(rawCode);
    const bad = () => Object.assign(new Error("bad code"), { code: "app/bad-code" });
    if (!code) throw bad();
    const inv = await invite(code).get(SERVER);
    if (!inv.exists) throw bad();
    const ref = profile(inv.data().slug);
    try { await ref.update({ uid, inviteCode: code }); }
    catch (e) { throw e.code === "permission-denied" ? bad() : e; }
    const data = (await ref.get(SERVER)).data();
    const [old, mine] = [await readDays(ref), await readDays(account(uid))];
    // Anything already in the account wins over the older history.
    await writeDays(account(uid), Sync.diff(mine, Sync.union(old, mine)));
    const patch = { coachProfile: ref.id };
    if (data.plan) patch.plan = data.plan;
    await account(uid).update(patch);
  }

  // Asks for the password or provider again first, so nothing is deleted unless all of it can be.
  async function deleteAccount(password) {
    const user = auth.currentUser;
    const kind = signInKind(user);
    if (kind === "password") {
      await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(user.email, password));
    } else await user.reauthenticateWithPopup(providerFor(kind));
    const mine = await db.collection("users").where("uid", "==", user.uid).get(SERVER);
    for (const p of mine.docs) {
      await deleteDays(p.ref);
      if (p.data().inviteCode) await invite(p.data().inviteCode).delete();
      await p.ref.delete();
    }
    await deleteDays(account(user.uid));
    await account(user.uid).delete();
    await user.delete();
  }

  const MESSAGES = {
    "auth/email-already-in-use": "That email already has an account. Log in instead.",
    "auth/invalid-email": "That doesn't look like an email address.",
    "auth/missing-email": "Enter your email address.",
    "auth/weak-password": "Use a password of at least 8 characters.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/user-not-found": "Wrong email or password.",
    "auth/invalid-credential": "Wrong email or password.",
    "auth/invalid-login-credentials": "Wrong email or password.",
    "auth/user-mismatch": "That's a different account. Use the one you're signed in with.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
    "auth/network-request-failed": "No connection. Check your internet and try again.",
    "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups and try again.",
    "auth/operation-not-allowed": "This way of signing in isn't switched on yet.",
    "auth/unauthorized-domain": "Sign-in isn't set up for this web address yet.",
    "auth/account-exists-with-different-credential": "That email already has an account with another sign-in method. Use that one.",
    "unavailable": "No connection. Check your internet and try again.",
    "permission-denied": "The server refused that. Please tell your coach.",
    "app/bad-code": "That code is wrong, expired or already used. Ask your coach for a new one.",
  };
  function errorMessage(e) {
    console.error(e);
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return "";
    return MESSAGES[e.code] || "Something went wrong. Try again.";
  }

  window.Cloud = {
    available: true, PROVIDERS, db, now, onUser, signInWith, signIn, signUp, resetPassword, signInKind, errorMessage,
    signOut: () => auth.signOut(),
    resendVerification: () => auth.currentUser.sendEmailVerification(),
    getAccount: (uid) => account(uid).get(SERVER).then((s) => (s.exists ? s.data() : null)),
    createAccount: (uid, data) => account(uid).set(Object.assign({ createdAt: now() }, data)),
    watchAccount: (uid, cb) => account(uid).onSnapshot((s) => { if (s.exists) cb(s.data()); }, (e) => console.error(e)),
    pushDays: (uid, patch) => writeDays(account(uid), patch),
    watchDays, redeemCode, deleteAccount, writeDays, deleteDays, inBatches,
  };
})();
