# Happy Cars Hyderabad · Mobile 1.2.0 (build 12)

The [private fleet desk](https://happy-cars-hyderabad-fleet.archedcrab.chatgpt.site/) opens directly in Live. On Android use the browser's install option. On iPhone open the same link in Safari and choose **Share → Add to Home Screen**. Only generic shell artwork and the offline page are cached.

## Native project

The Android and iOS projects use `in.happycars.hyderabad.fleet`. Both bundle a Live launcher and quick return calculator. They open the authenticated desk in a browser session using Capacitor. The return link carries a short-lived navigation reference. The server checks identity and role again. The calculator never submits a payment. Phone-native capture and sharing capabilities depend on the browser session.

Use Node.js 24. Start in the mobile directory after extracting the whole project. This build reads shared files in the parent directory.

```sh
npm ci
npm run sync
npm test
```

Check the private host in `../lib/mobile-links.mjs` and rebuild whenever it changes. Keep signing keys and passwords outside the repository. The source package includes the synchronized web bundles. Native binaries require the owner’s toolchains and signatures.

## Android

Install the Android SDK with platform 36 and JDK 21. Confirm that version code 12 is unused for the intended Play Console package. For a signed output, configure `HC_ANDROID_KEYSTORE` with the absolute path to the upload keystore and provide `HC_ANDROID_KEY_ALIAS`, `HC_ANDROID_STORE_PASSWORD` and `HC_ANDROID_KEY_PASSWORD` through your private build environment.

```sh
cd android
./gradlew :app:bundleRelease
```

On Windows use `gradlew.bat :app:bundleRelease`. Check `app/build/outputs/bundle/release/`. If the bundle was built without signing, use `scripts/sign-android.sh` from the mobile directory with an unsigned input path and a new signed output path. Verify the signing certificate before assigning a staff-only internal testing group.

## iPhone

Use macOS and Xcode. Open `ios/App/App.xcodeproj` after sync, let Swift Package Manager resolve dependencies and choose the owner’s Apple Developer team. Confirm the bundle ID and build number. Select the App scheme and a generic iOS device. Choose **Product → Archive**. The optional `scripts/archive-ios.sh` helper takes a fresh absolute output path ending in `.xcarchive` and reads `HC_APPLE_TEAM_ID`. Use only an authorized internal TestFlight group.

## Device checks and recovery

- On both phones check the Dashboard, New Booking, staff sign-in return, sign-out, camera or gallery picker, and invoice sharing. A signed-out user must lose access to protected links.
- Use isolated storage for test transactions. The Innova check uses ₹4,499 for 300 km, 365 km driven and ₹16 per extra km. Verify ₹1,040 extra, ₹5,539 total and ₹4,539 due after a ₹1,000 advance.
- Verify resumable video uploads and owner-only deletion with a disposable file. Check that payment retries reuse the request reference.
- If a build fails these checks, halt its distribution. Restore a prior verified build where supported or release a corrected build with a higher build number. Use the private web desk in the interim.
