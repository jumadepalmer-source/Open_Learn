# Google student sign-in

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select or create your project.
2. Open **Google Auth platform → Branding**. Set the app name to OpenLearn and provide your support/contact email.
3. Under **Audience**, choose **External** for general Google accounts, or **Internal** for your own Google Workspace organization. While an external app is in Testing, add the Google accounts you want to test with.
4. Under **Clients**, create an OAuth client with application type **Web application**.
5. Add this authorized JavaScript origin: `http://localhost:3000`.
6. Add this authorized redirect URI exactly: `http://localhost:3000/api/auth/google/callback`.
7. Copy the client ID and secret into ignored `.env`:

```dotenv
APP_URL=http://localhost:3000
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
```

The supplied web credentials are configured in the ignored root `.env`. Select **Continue with Google** at `/student/login`. The default uses Multiplayer's modern, browser-native FedCM button flow without automatic account selection. **Use the standard Google popup** switches to Google's popup flow if the browser cannot complete a FedCM token request. The backend verifies a browser-bound signed nonce/CSRF challenge, Google's signed identity, verified email, issuer, audience and expiration before creating a student session. The client secret stays on the server. Google and the browser control the account chooser itself.

The **continue in this tab** fallback is always available, including when Google's script loads but its popup or account picker fails. That flow verifies state, PKCE, and nonce and uses `/api/auth/google/callback`. Administrator email/password login is at the separate `/admin/login` page. Use `http://localhost:3000` locally: `127.0.0.1`, a different port, and another hostname are separate Google origins and require their own authorized settings.

For production, set `APP_URL=https://your-domain.example`, add that HTTPS origin to the client, and add `https://your-domain.example/api/auth/google/callback` as an authorized redirect URI. Configure the same client credentials on the web service. Complete Google's publishing/verification requirements for your audience when you are ready to leave Testing. No Google client secret belongs in browser code or `NEXT_PUBLIC_` variables.

For organization-only student access, set `GOOGLE_ALLOWED_DOMAIN` to the Workspace domain. The backend checks the signed hosted-domain claim. Administrator email/password login remains separate; a student Google login cannot grant a staff role.

References: [Google's web application OAuth credential setup](https://developers.google.com/workspace/guides/create-credentials#web-application), [Google Identity Services button API](https://developers.google.com/identity/gsi/web/reference/js-reference).
