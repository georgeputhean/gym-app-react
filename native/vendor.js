// Libraries the website loads from CDNs, packed into the iPhone app so it opens without a connection.
import * as React from "react";
import { createRoot } from "react-dom/client";
import firebase from "firebase/compat/app";
import "firebase/compat/auth";
import "firebase/compat/firestore";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence } from "firebase/auth";
import "@fontsource/dm-mono/latin-300.css";
import "@fontsource/dm-mono/latin-400.css";
import "@fontsource/dm-mono/latin-500.css";
import "@fontsource/bebas-neue/latin-400.css";

window.React = React;
window.ReactDOM = { createRoot };
window.firebase = firebase;
// Firebase's default setup loads a sign-in iframe that never finishes inside an app,
// which leaves sign-in stuck. Starting it without pop-up support avoids that.
window.prepareAuth = (app) => initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
