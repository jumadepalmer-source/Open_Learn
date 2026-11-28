# Desktop and background notifications

OpenLearn uses genuine Web Push and service-worker `showNotification`, so a selected update can reach the device while all OpenLearn tabs are closed. The browser must be allowed to keep its background notification service running. Fully quitting the browser or disabling its OS notifications can prevent or delay delivery. The operating system controls banner position and appearance; a website cannot choose the bottom-left corner.

An authenticated user can choose **Enable desktop notifications** from the overview offer or from **Account menu → Desktop notifications**. Permission is requested after that click. Profile includes category choices, registered devices, turn-off actions, notification history, and a backend **Send test notification** action. The header notification bell is intentionally removed. Installation and notification permission remain independent.

| Event | Audience and behavior |
| --- | --- |
| Resource published or updated, including a new file on a published item | Active matching students who allow learning-material updates; all their registered devices. Drafts stay private. |
| Successful administrator file upload | The uploading staff member, including draft uploads. Rejected uploads produce no success alert. |
| Completed Cyiper reply | Only devices associated with the originating sign-in session. Stopped, failed or purged executions do not queue a reply alert. The prompt and answer never appear in the notification. |
| File ready for download | Only the originating sign-in session, after access checks and successful file retrieval. Rapid requests deduplicate. The wording confirms preparation, because only the browser knows whether the file was saved. |
| Successful sign-in | The account’s registered devices, after successful Google login, password login or completed MFA. A password accepted before required MFA does not create this alert. |
| App installed | An authenticated browser installation event creates a session-specific confirmation. Repeated events in that session deduplicate. Clicking Install alone does not claim installation. |
| Successful feedback submission | A session-specific, fixed-wording confirmation is queued only after the feedback is committed. Invalid submissions create no success alert. |
| Existing platform events | Announcements, assignment reminders, feedback replies and saved-document readiness continue through their existing categories. |

All categories can be disabled. Existing choices are preserved. New preference rows include Cyiper and activity categories; enabling native push still requires explicit browser permission. Every delivery rechecks active accounts, subscriptions and preferences. File-action alerts also recheck publication, downloads and staff scope. Lock-screen previews use short fixed wording rather than private document or conversation content. Subscriptions remain encrypted; logout disconnects the current device.

The installation reporting endpoint accepts only a fixed self-notification event, requires sign-in and same-origin requests, and is rate-limited. It cannot send arbitrary titles, messages or notifications to other users. Browser installation events are informational signals, never evidence for account privileges or payments.

A slow browser push-service connection returns a clean retry toast after 25 seconds. Retrying shares the outstanding native subscription task, avoiding duplicate registrations. A late result does not silently enable an account.

Real installed-Chrome verification obtained a subscription, delivered a backend test, observed a native notification, then confirmed a second service-worker receipt with every OpenLearn tab closed. These were genuine browser-service pushes, with no simulated push event. The latest run completed successfully; earlier registration attempts required a retry. The Windows banner was not visually inspected, and macOS/iOS notification centres have not been tested. Reports are in `test-results/native-push-verification.json` and `test-results/notification-activities-verification.json`.

See [MDN Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) and [Chrome notification settings](https://support.google.com/chrome/answer/3220216) for browser support and device controls.

## Opening a notification

The service worker focuses an existing dashboard window and sends an acknowledged navigation message to Next.js. The current app handles the route without document reloads, preserving session memory, drafts and cached API data. Only a missing window opens a new one. An older unresponsive app version has a bounded navigation fallback.

Completed Cyiper alerts carry a hashed reply reference, never the prompt, answer, message ID or session credential. The app reuses the displayed response when available; otherwise a private, uncached resolver retrieves the exact temporary conversation within the same account and login session. The panel opens, scrolls to and focuses that response. Expired or signed-out conversations remain unavailable. Existing server-side authorization and resource access checks apply to every actual read/write.
