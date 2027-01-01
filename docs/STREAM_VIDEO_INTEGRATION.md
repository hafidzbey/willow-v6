# Stream Video Calling Integration — Willow v6

**Stream App ID:** `1741762`  
**Capabilities Enabled:**
- Recording (`startRecording` / `stopRecording`)
- Transcription & Live Closed Captions (`startTranscription` / `startClosedCaptions`)
- Noise Cancellation (`@stream-io/audio-filters-web` / native Krisp-based audio filters)
- Screen Sharing (`screenShare.toggle()`)
- Broadcast to HLS & RTMP (`startHLS` / `startRTMPBroadcasts`)
- Phone Dial-In (SIP ingress via Stream Call Type `sip.enabled: true`)

---

## 1. Backend Token & Call Type Provisioning (`services/stream-token/`)

All 6 client platforms fetch a signed JWT user token from `POST /api/stream/token` (never embed `STREAM_API_SECRET` in client code).

```bash
export STREAM_APP_ID=1741762
export STREAM_API_KEY=<your-stream-api-key>
export STREAM_API_SECRET=<your-stream-api-secret>
cd services/stream-token && npm install && npm start
```

---

## 2. React (`apps/web`)
Packages: `@stream-io/video-react-sdk`, `@stream-io/audio-filters-web`
- Implemented in `apps/web/src/components/StreamCallOverlay.tsx` and `apps/web/src/lib/streamConfig.ts`.
- Noise cancellation: `useNoiseCancellation()` + `<NoiseCancellationProvider>` from `@stream-io/audio-filters-web`.
- Recording: `call.startRecording()` / `call.stopRecording()`
- Transcription & Captions: `call.startTranscription()` / `call.startClosedCaptions()`
- Screen Share: `call.screenShare.toggle()`
- HLS / RTMP: `call.startHLS()` / `call.startRTMPBroadcasts({ broadcasts: [{ name, stream_url, stream_key }] })`

---

## 3. JavaScript (`@stream-io/video-client`)
```ts
import { StreamVideoClient } from '@stream-io/video-client'

const client = StreamVideoClient.getOrCreateInstance({
  apiKey: STREAM_API_KEY,
  user: { id: userId, name: displayName },
  token,
})
const call = client.call('default', callId)
await call.join({ create: true })
await call.startRecording()
await call.startTranscription()
await call.startHLS()
```

---

## 4. React Native (`@stream-io/video-react-native-sdk`)
```tsx
import { StreamVideo, StreamVideoClient, StreamCall, CallContent } from '@stream-io/video-react-native-sdk'

const client = new StreamVideoClient({ apiKey: STREAM_API_KEY, user, token })
// Supports CallKit (iOS) & Telecom (Android), screen sharing, recording, transcription, HLS/RTMP
```

---

## 5. Android Kotlin (`apps/android` — `io.getstream:stream-video-android-compose`)
```kotlin
// build.gradle.kts: implementation("io.getstream:stream-video-android-compose:1.x.x")
val client = StreamVideoBuilder(
    context = applicationContext,
    apiKey = BuildConfig.STREAM_API_KEY, // App ID: 1741762
    user = User(id = userId, name = displayName),
    token = userToken,
).build()

val call = client.call("default", callId)
call.join(create = true)
// Controls: call.startRecording(), call.startTranscription(), call.setScreenShareEnabled(true), call.startHLS()
```

---

## 6. iOS Swift (`StreamVideo` + `StreamVideoSwiftUI`)
```swift
import StreamVideo
import StreamVideoSwiftUI

let client = StreamVideo(
    apiKey: streamApiKey, // App ID: 1741762
    user: User(id: userId, name: displayName),
    token: .init(rawValue: userToken)
)
let call = client.call(callType: "default", callId: callId)
try await call.join(create: true)
// Supports CallKit, ReplayKit screen share, recording, transcription, HLS/RTMP, SIP dial-in
```

---

## 7. Flutter (`stream_video_flutter`)
```dart
import 'package:stream_video_flutter/stream_video_flutter.dart';

final client = StreamVideo(
  streamApiKey, // App ID: 1741762
  user: User.regular(userId: userId, name: displayName),
  userToken: userToken,
);
final call = client.makeCall(callType: StreamCallType.defaultType(), id: callId);
await call.joinOrCreate();
await call.startHLS();
// Broadcast URL: call.state.value.egress.hlsPlaylistUrl
```
