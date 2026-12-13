# Content Studio

Private personal content planner. The GitHub Pages frontend is public; all planner records are stored in Firestore, never in this repository.

## Setup

1. Create a dedicated Firebase project (Spark plan is sufficient for typical personal use), register a Web app, and enable Google as the only Authentication sign-in provider.
2. In Authentication → Settings → Authorized domains add `studentffmi.github.io`.
3. Create Cloud Firestore in production mode. Publish the restrictive rules below **before** configuring the public frontend. Replace OWNER_EMAIL with the owner's exact verified Google address in Firebase Console only. Never use test-mode rules.
4. Test that an unauthenticated request and a different verified Google address cannot read or write any planner records. Test that the owner can read/write under their own UID only.
5. Edit `config.js`: replace null with the Firebase Web app configuration object from Project settings → General → Your apps. Web config is public by design; do not add service account credentials.
6. In GitHub Settings → Pages choose Deploy from a branch, main / (root). Open https://studentffmi.github.io/Content-Studio/ once deployment succeeds.
7. Sign in with the allowed account. Choose the starting date and import the privately delivered JSON with the original 30-day plan. Do not commit that file.
8. In iPhone Safari, use Share → Add to Home Screen. Popup sign-in and standalone mode need testing on the actual device. Internet is required; private data is not persistently cached by the app.

## Firestore rules

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /studios/{uid}/items/{itemId} {
      allow read, write: if request.auth != null
        && request.auth.uid == uid
        && request.auth.token.email_verified == true
        && request.auth.token.email == 'OWNER_EMAIL'
        && request.auth.token.firebase.sign_in_provider == 'google.com';
    }
  }
}
```

Everything else is denied by default. To pin the owner to a specific immutable Firebase UID as well, add an equality check against the UID shown in Authentication → Users after the owner first signs in.

Other Google accounts may be able to authenticate with Firebase itself, but must never receive access to the planner records. This frontend checks server-side access before showing the workspace.

Records are synced through Firestore. Concurrent edits to the same item use last-write-wins; backups are manual JSON exports. Import adds records (repeat import creates duplicates). No private content is included in this repository.
