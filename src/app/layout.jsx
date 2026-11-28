import "./globals.css";
import "katex/dist/katex.min.css";
import "@/styles/landing.css";
import "@/styles/platform-preview.css";
import "@/styles/overlays.css";
import "@/styles/auth.css";
import "@/styles/public-pages.css";
import "@/styles/about.css";
import "@/styles/learning-stories.css";
import "@/styles/admin.css";
import "@/styles/platform.css";
import "@/styles/workflows.css";
import "@/styles/emails.css";
import "@/styles/support.css";
import "@/styles/account-choice.css";
import "@/styles/public-mobile.css";
import { ToastProvider } from "@/components/ToastProvider";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v15-appRouter";
import { PwaProvider } from "@/components/PwaProvider";
import { CHUNK_RECOVERY_SCRIPT } from "@/lib/chunk-recovery.mjs";

export const metadata = {
  title: {
    default: "OpenLearn | A clearer path to learning",
    template: "%s | OpenLearn",
  },
  description:
    "An organized home for your academic resources. Learn with notes, revision materials, and contextual support from Cyiper.",
  applicationName: "OpenLearn",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "OpenLearn", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icon.png", type: "image/png" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};
export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f15" },
  ],
};
const themeScript = `(function(){try{var saved=localStorage.getItem("openlearn:theme")||localStorage.getItem("househunting:theme");var dark=saved?saved==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",dark)}catch(e){}})();`;
// Capture the browser's one-shot event even if it arrives before hydration.
const installScript = `(function(){window.addEventListener("beforeinstallprompt",function(event){event.preventDefault();window.__openLearnInstallPrompt=event});window.addEventListener("appinstalled",function(){window.__openLearnInstallPrompt=null})})();`;
export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: CHUNK_RECOVERY_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: installScript }} />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <AppRouterCacheProvider>
          <ToastProvider>
            <PwaProvider>{children}</PwaProvider>
          </ToastProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
